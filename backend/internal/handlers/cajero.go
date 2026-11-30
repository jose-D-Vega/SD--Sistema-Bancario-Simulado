package handlers

import (
	"database/sql"
	"errors"
	"net/http"

	"github.com/gin-gonic/gin"
	"github.com/jmoiron/sqlx"
	"golang.org/x/crypto/bcrypt"

	"github.com/sudameris/backend/internal/models"
)

type autorizacionCajeroRequest struct {
	OperacionID  string `json:"operacion_id" binding:"required"`
	BancoCuenta  string `json:"banco_cuenta" binding:"required"`
	NumeroCuenta string `json:"numero_cuenta" binding:"required"`
	Pin          string `json:"pin" binding:"required"`
	Importe      int64  `json:"importe" binding:"required"`
	Moneda       string `json:"moneda"`
}

// estadoExternoCajero traduce el estado interno de la operación al valor
// que ve el cajero. OperacionPendiente es un caso real y distinto de un
// rechazo: significa que todavía no sabemos si el banco emisor autorizó o
// no (timeout y la consulta de verificación también falló -- ver
// resolverResultadoCajero). El doc 03, sección 3, es explícito: "si no hay
// respuesta, el cajero no debe asumir que el retiro falló ni que fue
// exitoso [...] debe poder consultar el estado". Devolver RECHAZADO acá
// sería mentirle al cajero (y de rebote al usuario) un resultado que en
// realidad no se conoce todavía.
func estadoExternoCajero(interno string) string {
	switch interno {
	case models.OperacionCompletada:
		return "AUTORIZADO"
	case models.OperacionPendiente:
		return "PENDIENTE"
	default:
		return "RECHAZADO"
	}
}

func responderAutorizacion(c *gin.Context, operacionID string, op models.Operacion) {
	body := gin.H{"operacion_id": operacionID, "estado": estadoExternoCajero(op.Estado)}
	if op.MotivoRechazo != nil {
		body["motivo_rechazo"] = *op.MotivoRechazo
	}
	c.JSON(http.StatusOK, body)
}

// coincideRetiroCajero compara una operación ya registrada con los datos
// de esta solicitud: si coinciden, es un reintento legítimo del mismo
// retiro; si no, es un conflicto real de idempotencia. La usan tanto el
// fast path normal como manejarCarreraDeIdempotencia.
func coincideRetiroCajero(existente models.Operacion, req autorizacionCajeroRequest) bool {
	return existente.NumeroCuentaOrigen == req.NumeroCuenta && existente.Importe == req.Importe
}

// AutorizarRetiroCajero implementa POST /cajero/autorizaciones (doc 03):
// el cajero (de este banco o de cualquier otro) le pide al banco emisor
// que autorice y debite un retiro de una cuenta propia. Es un adaptador
// delgado sobre ejecutarRetiroLocal: todo lo que importa para el
// contrato (validaciones, idempotencia, débito atómico) vive ahí, porque
// también lo necesita OperarCajero cuando nuestro propio cajero recibe
// una tarjeta nuestra (ver cajero_operaciones.go) -- ese caso no tiene
// ningún request HTTP firmado del que sacar "bankID", así que no puede
// pasar por este handler.
func AutorizarRetiroCajero(dbConn *sqlx.DB, bancoID string) gin.HandlerFunc {
	return func(c *gin.Context) {
		bankID := c.GetString("bankID") // dueño del cajero, seteado por VerifyBankSignature

		var req autorizacionCajeroRequest
		if err := c.ShouldBindJSON(&req); err != nil {
			responderErrorContrato(c, ErrSolicitudInvalida, err.Error())
			return
		}
		if req.BancoCuenta != bancoID {
			responderErrorContrato(c, ErrSolicitudInvalida, "banco_cuenta no corresponde a este banco")
			return
		}
		if req.Importe <= 0 {
			responderErrorContrato(c, ErrSolicitudInvalida, "importe debe ser mayor a 0")
			return
		}

		op, yaRespondido := ejecutarRetiroLocal(c, dbConn, bancoID, bankID, req)
		if yaRespondido {
			return
		}
		responderAutorizacion(c, req.OperacionID, op)
	}
}

// ejecutarRetiroLocal es el núcleo del doc 03, sección 2 (pasos 3-5):
// valida en orden (cuenta existe y es de bancoID, PIN, cuenta activa,
// límite por retiro, límite diario, fondos) y, si todo está bien, debita
// de forma atómica -- todo dentro de la misma transacción e idempotente
// por (bankIDQueOpera, req.OperacionID).
//
// bankIDQueOpera identifica, para la fila de "operaciones" y para la
// idempotencia, A QUIÉN LE PERTENECE ESTE PEDIDO DE RETIRO -- no a quién
// pertenece la cuenta (eso siempre es bancoID, el dueño de este backend).
// Cuando llega de otro banco por HTTP (AutorizarRetiroCajero) es el
// bankID que verificó la firma; cuando lo origina nuestro propio cajero
// sobre una cuenta nuestra (OperarCajero) es el propio bancoID -- mismo
// banco en ambos lados del pedido, lo cual es exactamente el caso
// "transferencia interna" trasladado a retiros: no hay dos sistemas que
// coordinar, por eso esto nunca sale por HTTP ni se firma.
//
// Devuelve (operación, yaRespondido): si yaRespondido es true, la
// respuesta HTTP ya se mandó (error de validación de contrato o de
// idempotencia) y el llamador no debe hacer nada más.
func ejecutarRetiroLocal(c *gin.Context, dbConn *sqlx.DB, bancoID, bankIDQueOpera string, req autorizacionCajeroRequest) (models.Operacion, bool) {
	existente, encontrada, err := buscarOperacionPorIdempotencia(dbConn, bankIDQueOpera, req.OperacionID)
	if err != nil {
		responderErrorContrato(c, ErrInterno, "error verificando idempotencia")
		return models.Operacion{}, true
	}
	if encontrada {
		if !coincideRetiroCajero(existente, req) {
			responderErrorContrato(c, ErrConflictoIdempotencia, "el operacion_id ya se usó con datos distintos")
			return models.Operacion{}, true
		}
		return existente, false
	}

	tx, err := dbConn.Beginx()
	if err != nil {
		responderErrorContrato(c, ErrInterno, "error iniciando transacción")
		return models.Operacion{}, true
	}
	defer tx.Rollback()

	var cuenta models.Cuenta
	err = tx.Get(&cuenta, `
		SELECT * FROM cuentas WHERE banco_id = $1 AND numero_cuenta = $2 FOR UPDATE
	`, bancoID, req.NumeroCuenta)

	var salidoHoy int64
	if err == nil {
		salidoHoy, err = totalSalidoHoy(tx, bancoID, req.NumeroCuenta)
	}

	var codigoRechazo string
	switch {
	case errors.Is(err, sql.ErrNoRows):
		codigoRechazo = ErrCuentaNoExiste
	case err != nil:
		responderErrorContrato(c, ErrInterno, "error consultando la cuenta")
		return models.Operacion{}, true
	case cuenta.Estado != models.EstadoActiva:
		codigoRechazo = ErrCuentaInactiva
	case cuenta.PinHash == nil || bcrypt.CompareHashAndPassword([]byte(*cuenta.PinHash), []byte(req.Pin)) != nil:
		codigoRechazo = ErrPinIncorrecto
	case req.Importe > LimiteMaximoRetiroCajero:
		codigoRechazo = ErrLimiteExcedido
	case salidoHoy+req.Importe > LimiteDiarioCombinado:
		codigoRechazo = ErrLimiteExcedido
	case cuenta.Saldo < req.Importe:
		codigoRechazo = ErrFondosInsuficientes
	}

	if codigoRechazo != "" {
		var op models.Operacion
		insErr := tx.Get(&op, `
			INSERT INTO operaciones (tipo, idempotency_key, banco_origen, numero_cuenta_origen,
				banco_destino, importe, estado, motivo_rechazo)
			VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
			RETURNING *
		`, models.TipoRetiroCajero, req.OperacionID, bankIDQueOpera, req.NumeroCuenta,
			bancoID, req.Importe, models.OperacionRechazada, codigoRechazo)
		if insErr != nil {
			var opCarrera models.Operacion
			var callbackLlamado bool
			huboCarrera := manejarCarreraDeIdempotencia(c, dbConn, bankIDQueOpera, req.OperacionID, insErr,
				"el operacion_id ya se usó con datos distintos",
				func(e models.Operacion) bool { return coincideRetiroCajero(e, req) },
				func(e models.Operacion) { opCarrera = e; callbackLlamado = true },
			)
			if huboCarrera {
				if callbackLlamado {
					return opCarrera, false // reintento legítimo: el llamador responde con los datos ya guardados
				}
				return models.Operacion{}, true // manejarCarreraDeIdempotencia ya respondió CONFLICTO_IDEMPOTENCIA
			}
			responderErrorContrato(c, ErrInterno, "error registrando operación")
			return models.Operacion{}, true
		}
		if err := tx.Commit(); err != nil {
			responderErrorContrato(c, ErrInterno, "error confirmando operación")
			return models.Operacion{}, true
		}
		return op, false
	}

	if _, err := tx.Exec(`UPDATE cuentas SET saldo = saldo - $1 WHERE id = $2`, req.Importe, cuenta.ID); err != nil {
		responderErrorContrato(c, ErrInterno, "error debitando la cuenta")
		return models.Operacion{}, true
	}
	var op models.Operacion
	err = tx.Get(&op, `
		INSERT INTO operaciones (tipo, idempotency_key, banco_origen, numero_cuenta_origen,
			banco_destino, importe, estado)
		VALUES ($1, $2, $3, $4, $5, $6, $7)
		RETURNING *
	`, models.TipoRetiroCajero, req.OperacionID, bankIDQueOpera, req.NumeroCuenta,
		bancoID, req.Importe, models.OperacionCompletada)
	if err != nil {
		var opCarrera models.Operacion
		var callbackLlamado bool
		huboCarrera := manejarCarreraDeIdempotencia(c, dbConn, bankIDQueOpera, req.OperacionID, err,
			"el operacion_id ya se usó con datos distintos",
			func(e models.Operacion) bool { return coincideRetiroCajero(e, req) },
			func(e models.Operacion) { opCarrera = e; callbackLlamado = true },
		)
		if huboCarrera {
			if callbackLlamado {
				return opCarrera, false
			}
			return models.Operacion{}, true // manejarCarreraDeIdempotencia ya respondió CONFLICTO_IDEMPOTENCIA
		}
		responderErrorContrato(c, ErrInterno, "error registrando operación")
		return models.Operacion{}, true
	}
	if err := tx.Commit(); err != nil {
		responderErrorContrato(c, ErrInterno, "error confirmando retiro")
		return models.Operacion{}, true
	}

	return op, false
}

// validarPinLocal verifica el PIN de una cuenta PROPIA sin debitar ni
// registrar nada -- de solo lectura a propósito. Existe únicamente para
// el caso "tarjeta propia" del cajero (ver handlers.ValidarPinCajero):
// como no hay red ni otro banco de por medio, no hace falta pasar por el
// protocolo de autorización completo (que sí debita) solo para decidir
// si se habilita el menú. Para una tarjeta AJENA esto no existe ni puede
// existir: el contrato (doc 02/03) no define ninguna forma de validar un
// PIN sin, en el mismo paso, autorizar y debitar -- ver la conversación
// de diseño antes de este código. No inventar un atajo equivalente para
// otros bancos.
func validarPinLocal(dbConn *sqlx.DB, bancoID, numeroCuenta, pin string) (ok bool, motivoRechazo string, err error) {
	var cuenta models.Cuenta
	err = dbConn.Get(&cuenta, `
		SELECT * FROM cuentas WHERE banco_id = $1 AND numero_cuenta = $2
	`, bancoID, numeroCuenta)
	switch {
	case errors.Is(err, sql.ErrNoRows):
		return false, ErrCuentaNoExiste, nil
	case err != nil:
		return false, "", err
	case cuenta.Estado != models.EstadoActiva:
		return false, ErrCuentaInactiva, nil
	case cuenta.PinHash == nil || bcrypt.CompareHashAndPassword([]byte(*cuenta.PinHash), []byte(pin)) != nil:
		return false, ErrPinIncorrecto, nil
	}
	return true, "", nil
}

// ConsultarAutorizacionCajero implementa GET /cajero/autorizaciones/{operacion_id}
// (doc 03, sección 3): para cuando el cajero no recibió respuesta a tiempo.
func ConsultarAutorizacionCajero(dbConn *sqlx.DB, bancoID string) gin.HandlerFunc {
	return func(c *gin.Context) {
		bankID := c.GetString("bankID")
		operacionID := c.Param("operacion_id")

		var op models.Operacion
		err := dbConn.Get(&op, `
			SELECT * FROM operaciones
			WHERE banco_origen = $1 AND idempotency_key = $2 AND banco_destino = $3 AND tipo = $4
		`, bankID, operacionID, bancoID, models.TipoRetiroCajero)

		if errors.Is(err, sql.ErrNoRows) {
			responderErrorContrato(c, ErrNoEncontrado, "no existe una autorización con ese operacion_id")
			return
		}
		if err != nil {
			responderErrorContrato(c, ErrInterno, "error consultando la operación")
			return
		}

		responderAutorizacion(c, operacionID, op)
	}
}
