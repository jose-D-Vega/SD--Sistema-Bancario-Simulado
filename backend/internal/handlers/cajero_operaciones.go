package handlers

import (
	"context"
	"database/sql"
	"errors"
	"log"
	"net/http"

	"github.com/gin-gonic/gin"
	"github.com/jmoiron/sqlx"

	"github.com/sudameris/backend/internal/config"
	"github.com/sudameris/backend/internal/interbanco"
	"github.com/sudameris/backend/internal/models"
)

// Este archivo implementa el rol de "cajero-cliente": nuestra propia UI de
// cajero (cajero/js) habla con ESTAS rutas (protegidas con RequireATMKey,
// nunca con VerifyBankSignature ni RequireSesion), y este backend decide
// -- según de qué banco es la tarjeta -- si resuelve todo en el acto
// contra su propia base (ejecutarRetiroLocal, cajero.go) o si firma con
// nuestra clave privada y llama al banco emisor real (interbanco.Cliente).
//
// La clave privada NUNCA sale de este proceso: el navegador/kiosko solo
// manda banco_cuenta + numero_cuenta + pin + importe, igual que describe
// el doc 03 -- firmar y despachar es trabajo exclusivo del backend.

// OperarCajero implementa POST /cajero/operaciones: el punto de entrada
// único para cualquier operación de cajero que origine NUESTRA propia UI,
// sea la tarjeta nuestra o de otro de los 4 bancos.
func OperarCajero(dbConn *sqlx.DB, bancoID string, cliente *interbanco.Cliente, registro map[string]config.BancoRegistrado) gin.HandlerFunc {
	return func(c *gin.Context) {
		var req autorizacionCajeroRequest
		if err := c.ShouldBindJSON(&req); err != nil {
			responderErrorContrato(c, ErrSolicitudInvalida, err.Error())
			return
		}
		if req.Importe <= 0 {
			responderErrorContrato(c, ErrSolicitudInvalida, "importe debe ser mayor a 0")
			return
		}

		// Caso 1: tarjeta de nuestro propio banco. Nada de red, nada de
		// firma -- mismo principio que las transferencias internas (doc
		// 02, sección 2): no hay dos sistemas que coordinar.
		if req.BancoCuenta == bancoID {
			op, yaRespondido := ejecutarRetiroLocal(c, dbConn, bancoID, bancoID, req)
			if yaRespondido {
				return
			}
			responderAutorizacion(c, req.OperacionID, op)
			return
		}

		// Caso 2: tarjeta de otro banco. Acá sí actuamos como el "origen"
		// del protocolo del doc 03: firmamos con nuestra clave y llamamos
		// al banco emisor real.
		destino, ok := registro[req.BancoCuenta]
		if !ok {
			responderErrorContrato(c, ErrBancoNoReconocido, "banco_cuenta desconocido: "+req.BancoCuenta)
			return
		}
		if cliente == nil {
			responderErrorContrato(c, ErrInterno, "este banco todavía no tiene configurada su clave privada para hablar con otros bancos")
			return
		}

		existente, encontrada, err := buscarOperacionPorIdempotencia(dbConn, bancoID, req.OperacionID)
		if err != nil {
			responderErrorContrato(c, ErrInterno, "error verificando idempotencia")
			return
		}
		if encontrada {
			if !coincideRetiroCajero(existente, req) {
				responderErrorContrato(c, ErrConflictoIdempotencia, "el operacion_id ya se usó con datos distintos")
				return
			}
			responderAutorizacion(c, req.OperacionID, existente)
			return
		}

		// Dejamos registrada nuestra propia intención ANTES de llamar
		// afuera: si el proceso se cae a mitad de la llamada, la fila
		// queda en RESERVADA y el job de reconciliación la toma -- igual
		// que reservarYDebitar en transferencias_interbancarias.go, pero
		// sin tocar ningún saldo (la cuenta no es nuestra, no hay nada que
		// reservar de nuestro lado).
		var op models.Operacion
		err = dbConn.Get(&op, `
			INSERT INTO operaciones (tipo, idempotency_key, banco_origen, numero_cuenta_origen,
				banco_destino, importe, estado)
			VALUES ($1, $2, $3, $4, $5, $6, $7)
			RETURNING *
		`, models.TipoRetiroCajero, req.OperacionID, bancoID, req.NumeroCuenta,
			req.BancoCuenta, req.Importe, models.OperacionReservada)
		if err != nil {
			var opCarrera models.Operacion
			var callbackLlamado bool
			huboCarrera := manejarCarreraDeIdempotencia(c, dbConn, bancoID, req.OperacionID, err,
				"el operacion_id ya se usó con datos distintos",
				func(e models.Operacion) bool { return coincideRetiroCajero(e, req) },
				func(e models.Operacion) { opCarrera = e; callbackLlamado = true },
			)
			if huboCarrera {
				if callbackLlamado {
					responderAutorizacion(c, req.OperacionID, opCarrera)
				}
				// si no, manejarCarreraDeIdempotencia ya respondió CONFLICTO_IDEMPOTENCIA
				return
			}
			responderErrorContrato(c, ErrInterno, "error registrando operación")
			return
		}

		ctx, cancel := context.WithTimeout(context.Background(), timeoutLlamadaBanco)
		defer cancel()

		payload := interbanco.RetiroCajeroPayload{
			OperacionID:  req.OperacionID,
			BancoCuenta:  req.BancoCuenta,
			NumeroCuenta: req.NumeroCuenta,
			Pin:          req.Pin,
			Importe:      req.Importe,
			Moneda:       "PYG",
		}
		resp, callErr := cliente.SolicitarRetiroCajero(ctx, destino.URL, payload)
		op = resolverResultadoCajero(dbConn, op, resp, callErr, cliente, destino.URL)

		responderAutorizacion(c, req.OperacionID, op)
	}
}

// resolverResultadoCajero interpreta la respuesta del banco emisor (o su
// ausencia) para un retiro que NOSOTROS iniciamos sobre una cuenta ajena.
// Calca a resolverResultado (transferencias_interbancarias.go) con una
// diferencia deliberada: nunca llama revertirReserva. Esa cuenta nunca fue
// nuestra, nunca reservamos ni debitamos nada de nuestro lado -- llamar a
// revertirReserva acá sería un bug real: "op.NumeroCuentaOrigen" es un
// número de cuenta DEL OTRO BANCO, y si por coincidencia existiera una
// cuenta con ese mismo número en nuestra propia base, le acreditaríamos
// plata que no le corresponde.
func resolverResultadoCajero(dbConn *sqlx.DB, op models.Operacion, resp *interbanco.RespuestaCajero, callErr error, cliente *interbanco.Cliente, baseURL string) models.Operacion {
	if callErr == nil && resp.Estado == "AUTORIZADO" {
		return actualizarEstado(dbConn, op, models.OperacionCompletada, nil)
	}

	if callErr == nil && resp.Estado == "RECHAZADO" {
		motivo := resp.MotivoRechazo
		return actualizarEstado(dbConn, op, models.OperacionRechazada, &motivo)
	}

	if ibErr, ok := callErr.(*interbanco.ErrorInterbancario); ok {
		log.Printf("retiro de cajero %s rechazado por el emisor: %v", op.IdempotencyKey, ibErr)
		motivo := ibErr.Mensaje
		return actualizarEstado(dbConn, op, models.OperacionRechazada, &motivo)
	}

	log.Printf("retiro de cajero %s: error de red/parseo llamando al emisor: %v", op.IdempotencyKey, callErr)

	ctx, cancel := context.WithTimeout(context.Background(), timeoutLlamadaBanco)
	defer cancel()

	consulta, consultaErr := cliente.ConsultarAutorizacionCajero(ctx, baseURL, op.IdempotencyKey)
	if consultaErr != nil {
		log.Printf("retiro de cajero %s: la consulta de verificación también falló: %v", op.IdempotencyKey, consultaErr)
	}
	if consultaErr == nil {
		if consulta.Estado == "AUTORIZADO" {
			return actualizarEstado(dbConn, op, models.OperacionCompletada, nil)
		}
		motivo := consulta.MotivoRechazo
		if motivo == "" {
			motivo = "rechazado por el banco emisor (confirmado por consulta)"
		}
		return actualizarEstado(dbConn, op, models.OperacionRechazada, &motivo)
	}

	return actualizarEstado(dbConn, op, models.OperacionPendiente, nil)
}

// ReconciliarRetiroCajero vuelve a consultar el estado de un retiro de
// cajero PENDIENTE (uno que NOSOTROS iniciamos sobre una cuenta ajena)
// contra el banco emisor real. La usan tanto el job en background como
// ConsultarOperacionCajero (consulta "perezosa" al vuelo).
//
// A diferencia de ReconciliarOperacion (transferencias), esta función
// NUNCA reintenta el envío original si el emisor dice "no tengo
// registro de esa operación": reenviar requeriría volver a mandar el
// PIN, y el PIN nunca se guarda en ningún lado (doc 01, sección 6) --ni
// siquiera en esta misma fila de "operaciones", que es justamente por
// qué no se puede. Si el emisor no tiene registro, la operación queda
// PENDIENTE para que el usuario reintente desde el cajero con un
// operacion_id nuevo (y su PIN tecleado de nuevo), nunca de forma
// automática.
func ReconciliarRetiroCajero(dbConn *sqlx.DB, cliente *interbanco.Cliente, registro map[string]config.BancoRegistrado, op models.Operacion) models.Operacion {
	if op.Estado != models.OperacionPendiente || op.BancoDestino == nil || *op.BancoDestino == op.BancoOrigen {
		return op
	}
	destino, ok := registro[*op.BancoDestino]
	if !ok {
		log.Printf("reconciliación de retiro %s: banco emisor %s ya no está en el registro", op.IdempotencyKey, *op.BancoDestino)
		return op
	}

	ctx, cancel := context.WithTimeout(context.Background(), timeoutLlamadaBanco)
	defer cancel()

	consulta, err := cliente.ConsultarAutorizacionCajero(ctx, destino.URL, op.IdempotencyKey)
	if err != nil {
		log.Printf("reconciliación de retiro %s: todavía sin resolverse: %v", op.IdempotencyKey, err)
		return op
	}

	if consulta.Estado == "AUTORIZADO" {
		return actualizarEstado(dbConn, op, models.OperacionCompletada, nil)
	}
	motivo := consulta.MotivoRechazo
	if motivo == "" {
		motivo = "rechazado por el banco emisor (confirmado por reconciliación)"
	}
	return actualizarEstado(dbConn, op, models.OperacionRechazada, &motivo)
}

// ConsultarOperacionCajero implementa GET /cajero/operaciones/:operacion_id:
// la UI del cajero consulta acá el resultado real de una operación propia
// (tarjeta nuestra o ajena) que quedó sin resolver por timeout. Si está
// PENDIENTE, intenta reconciliarla al vuelo antes de responder -- no hace
// falta esperar al próximo ciclo del job en background para dar una
// respuesta fresca.
func ConsultarOperacionCajero(dbConn *sqlx.DB, bancoID string, cliente *interbanco.Cliente, registro map[string]config.BancoRegistrado) gin.HandlerFunc {
	return func(c *gin.Context) {
		operacionID := c.Param("operacion_id")

		var op models.Operacion
		err := dbConn.Get(&op, `
			SELECT * FROM operaciones WHERE banco_origen = $1 AND idempotency_key = $2 AND tipo = $3
		`, bancoID, operacionID, models.TipoRetiroCajero)
		if errors.Is(err, sql.ErrNoRows) {
			responderErrorContrato(c, ErrNoEncontrado, "no existe una operación de cajero con ese operacion_id")
			return
		}
		if err != nil {
			responderErrorContrato(c, ErrInterno, "error consultando la operación")
			return
		}

		if op.Estado == models.OperacionPendiente && cliente != nil {
			op = ReconciliarRetiroCajero(dbConn, cliente, registro, op)
		}

		responderAutorizacion(c, operacionID, op)
	}
}

// ---------------------------------------------------------------------
// Validación de PIN (solo tarjetas propias)
// ---------------------------------------------------------------------

type validarPinRequest struct {
	NumeroCuenta string `json:"numero_cuenta" binding:"required"`
	Pin          string `json:"pin" binding:"required"`
}

// ValidarPinCajero implementa POST /cajero/pin/validar: habilita el menú
// del cajero para una tarjeta PROPIA sin debitar ni llamar a nadie. No
// existe (ni puede existir) un equivalente para tarjetas de otro banco --
// ver validarPinLocal en cajero.go para el porqué.
func ValidarPinCajero(dbConn *sqlx.DB, bancoID string) gin.HandlerFunc {
	return func(c *gin.Context) {
		var req validarPinRequest
		if err := c.ShouldBindJSON(&req); err != nil {
			responderErrorContrato(c, ErrSolicitudInvalida, err.Error())
			return
		}

		ok, motivoRechazo, err := validarPinLocal(dbConn, bancoID, req.NumeroCuenta, req.Pin)
		if err != nil {
			responderErrorContrato(c, ErrInterno, "error validando el pin")
			return
		}
		if !ok {
			c.JSON(http.StatusOK, gin.H{"valido": false, "motivo_rechazo": motivoRechazo})
			return
		}
		c.JSON(http.StatusOK, gin.H{"valido": true})
	}
}

// ---------------------------------------------------------------------
// Consulta de cuenta (pantalla "Consultar Cuenta" / datos de tarjeta)
// ---------------------------------------------------------------------

type cuentaCajeroResponse struct {
	BancoID      string `json:"banco_id"`
	NumeroCuenta string `json:"numero_cuenta"`
	Titular      string `json:"titular,omitempty"`
	Estado       string `json:"estado"`
	Tipo         string `json:"tipo,omitempty"`
	// Saldo es puntero a propósito: para una cuenta ajena, el banco
	// emisor puede no exponerlo (doc 02, sección 5, no lo garantiza). Un
	// saldo ausente en la respuesta JSON (omitempty) debe mostrarse en la
	// UI como "no disponible", nunca interpretarse como 0.
	Saldo *int64 `json:"saldo,omitempty"`
}

// ConsultarCuentaCajero implementa GET /cajero/cuentas/:numero_cuenta
// (con ?banco_cuenta=BCOx): la pantalla de "Consultar Cuenta" / datos de
// tarjeta del cajero, para tarjeta propia o ajena.
func ConsultarCuentaCajero(dbConn *sqlx.DB, bancoID string, cliente *interbanco.Cliente, registro map[string]config.BancoRegistrado) gin.HandlerFunc {
	return func(c *gin.Context) {
		numeroCuenta := c.Param("numero_cuenta")
		bancoCuenta := c.Query("banco_cuenta")
		if bancoCuenta == "" {
			responderErrorContrato(c, ErrSolicitudInvalida, "falta el parámetro banco_cuenta")
			return
		}

		if bancoCuenta == bancoID {
			consultarCuentaCajeroLocal(c, dbConn, bancoID, numeroCuenta)
			return
		}
		consultarCuentaCajeroRemota(c, bancoCuenta, numeroCuenta, cliente, registro)
	}
}

func consultarCuentaCajeroLocal(c *gin.Context, dbConn *sqlx.DB, bancoID, numeroCuenta string) {
	var cuenta models.Cuenta
	err := dbConn.Get(&cuenta, `
		SELECT * FROM cuentas WHERE banco_id = $1 AND numero_cuenta = $2
	`, bancoID, numeroCuenta)
	if errors.Is(err, sql.ErrNoRows) {
		responderErrorContrato(c, ErrCuentaNoExiste, "la cuenta no existe en este banco")
		return
	}
	if err != nil {
		responderErrorContrato(c, ErrInterno, "error consultando la cuenta")
		return
	}

	saldo := cuenta.Saldo
	c.JSON(http.StatusOK, cuentaCajeroResponse{
		BancoID:      bancoID,
		NumeroCuenta: cuenta.NumeroCuenta,
		Titular:      cuenta.Titular,
		Estado:       cuenta.Estado,
		Tipo:         cuenta.Tipo,
		Saldo:        &saldo,
	})
}

func consultarCuentaCajeroRemota(c *gin.Context, bancoCuenta, numeroCuenta string, cliente *interbanco.Cliente, registro map[string]config.BancoRegistrado) {
	destino, ok := registro[bancoCuenta]
	if !ok {
		responderErrorContrato(c, ErrBancoNoReconocido, "banco_cuenta desconocido: "+bancoCuenta)
		return
	}
	if cliente == nil {
		responderErrorContrato(c, ErrInterno, "este banco todavía no tiene configurada su clave privada para hablar con otros bancos")
		return
	}

	ctx, cancel := context.WithTimeout(context.Background(), timeoutLlamadaBanco)
	defer cancel()

	cuenta, err := cliente.ConsultarCuenta(ctx, destino.URL, numeroCuenta)
	if err != nil {
		var ibErr *interbanco.ErrorInterbancario
		if errors.As(err, &ibErr) {
			responderErrorContrato(c, ibErr.Codigo, ibErr.Mensaje)
			return
		}
		responderErrorContrato(c, ErrInterno, "no se pudo contactar al banco emisor, probá de nuevo")
		return
	}

	c.JSON(http.StatusOK, cuentaCajeroResponse{
		BancoID:      cuenta.BancoID,
		NumeroCuenta: cuenta.NumeroCuenta,
		Titular:      cuenta.Titular,
		Estado:       cuenta.Estado,
		Saldo:        cuenta.Saldo, // puede venir nil: ese banco no está obligado a exponerlo
	})
}
