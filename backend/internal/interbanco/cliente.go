// Package interbanco implementa el lado "origen" del protocolo del doc
// 02: llamadas HTTP salientes a otros bancos, firmadas con nuestra
// clave Ed25519.
package interbanco

import (
	"bytes"
	"context"
	"crypto/ed25519"
	"encoding/json"
	"fmt"
	"net/http"
	"time"

	"github.com/google/uuid"

	"github.com/sudameris/backend/internal/crypto"
)

type Cliente struct {
	BancoID    string
	PrivateKey ed25519.PrivateKey
	HTTPClient *http.Client
}

func NuevoCliente(bancoID string, priv ed25519.PrivateKey) *Cliente {
	return &Cliente{
		BancoID:    bancoID,
		PrivateKey: priv,
		HTTPClient: &http.Client{Timeout: 5 * time.Second},
	}
}

type CreditoPayload struct {
	TransferID    string `json:"transfer_id"`
	CuentaDestino string `json:"cuenta_destino"`
	BancoOrigen   string `json:"banco_origen"`
	CuentaOrigen  string `json:"cuenta_origen"`
	Importe       int64  `json:"importe"`
	Moneda        string `json:"moneda"`
	Concepto      string `json:"concepto"`
}

type RespuestaCredito struct {
	TransferID    string `json:"transfer_id"`
	Estado        string `json:"estado"`
	MotivoRechazo string `json:"motivo_rechazo"`
}

// ErrorInterbancario es una respuesta de error explícita del banco
// destino (4xx/5xx con el formato del catálogo), a diferencia de un
// error de red/timeout donde no sabemos si el otro banco llegó a
// procesar la solicitud o no.
type ErrorInterbancario struct {
	Codigo  string
	Mensaje string
	Status  int
}

func (e *ErrorInterbancario) Error() string {
	return fmt.Sprintf("%s (%d): %s", e.Codigo, e.Status, e.Mensaje)
}

func (c *Cliente) EnviarCredito(ctx context.Context, baseURL string, payload CreditoPayload) (*RespuestaCredito, error) {
	body, err := json.Marshal(payload)
	if err != nil {
		return nil, fmt.Errorf("armando payload: %w", err)
	}
	return c.request(ctx, http.MethodPost, baseURL, "/interbancario/creditos", payload.TransferID, body)
}

func (c *Cliente) ConsultarCredito(ctx context.Context, baseURL, transferID string) (*RespuestaCredito, error) {
	return c.request(ctx, http.MethodGet, baseURL, "/interbancario/creditos/"+transferID, transferID, nil)
}

// CuentaRemota es la respuesta de GET /cuentas/:numero_cuenta de OTRO
// banco. El doc 02, sección 5, solo garantiza "existe, activa" y deja el
// titular "a criterio de cada banco" -- nunca promete un saldo. Saldo
// queda como puntero a propósito: si el banco remoto no lo expone (está
// en todo su derecho según el contrato), acá llega nil y quien arma la
// respuesta para el cajero (ver handlers.ConsultarCuentaCajero) tiene que
// poder distinguir "no vino" de "vino en cero".
type CuentaRemota struct {
	BancoID      string `json:"banco_id"`
	NumeroCuenta string `json:"numero_cuenta"`
	Titular      string `json:"titular"`
	Estado       string `json:"estado"`
	Saldo        *int64 `json:"saldo,omitempty"`
}

// ConsultarCuenta llama a GET /cuentas/:numero_cuenta de otro banco (la
// misma ruta firmada que usa el cajero/otro banco para verificar que una
// cuenta existe). Se usa para resolver el destinatario de una
// transferencia interbancaria ANTES de ejecutarla (ver
// handlers.ResolverDestino, banca personal) — es de solo lectura, no
// reserva ni mueve nada.
func (c *Cliente) ConsultarCuenta(ctx context.Context, baseURL, numeroCuenta string) (*CuentaRemota, error) {
	// No hay una clave de idempotencia natural para una consulta de solo
	// lectura (no hay nada que "reintentar sin duplicar"); el header lo
	// exige igual VerifyBankSignature de parte del banco destino, así que
	// generamos una al vuelo.
	idempotencyKey := uuid.NewString()

	path := "/cuentas/" + numeroCuenta
	timestamp := time.Now().UTC().Format(time.RFC3339)
	canonical := crypto.CanonicalString(http.MethodGet, path, c.BancoID, idempotencyKey, timestamp, nil)
	signature := crypto.Sign(c.PrivateKey, canonical)

	req, err := http.NewRequestWithContext(ctx, http.MethodGet, baseURL+path, bytes.NewReader([]byte{}))
	if err != nil {
		return nil, err
	}
	req.Header.Set("X-Bank-Id", c.BancoID)
	req.Header.Set("X-Timestamp", timestamp)
	req.Header.Set("X-Idempotency-Key", idempotencyKey)
	req.Header.Set("X-Signature", signature)

	resp, err := c.HTTPClient.Do(req)
	if err != nil {
		return nil, err // error de red/timeout: el llamador decide cómo reaccionar
	}
	defer resp.Body.Close()

	if resp.StatusCode != http.StatusOK {
		var parsed struct {
			Error   string `json:"error"`
			Mensaje string `json:"mensaje"`
		}
		_ = json.NewDecoder(resp.Body).Decode(&parsed) // si no se puede parsear, igual devolvemos el status
		return nil, &ErrorInterbancario{Codigo: parsed.Error, Mensaje: parsed.Mensaje, Status: resp.StatusCode}
	}

	var cuenta CuentaRemota
	if err := json.NewDecoder(resp.Body).Decode(&cuenta); err != nil {
		return nil, fmt.Errorf("respuesta inválida del banco destino: %w", err)
	}
	return &cuenta, nil
}

// RetiroCajeroPayload es el body de POST /cajero/autorizaciones (doc 03,
// sección 2) tal cual lo definió el banco emisor de la cuenta -- lo usamos
// acá para llamar a OTRO banco cuando nuestro propio cajero recibió una
// tarjeta que no es nuestra (ver handlers.OperarCajero).
type RetiroCajeroPayload struct {
	OperacionID  string `json:"operacion_id"`
	BancoCuenta  string `json:"banco_cuenta"`
	NumeroCuenta string `json:"numero_cuenta"`
	Pin          string `json:"pin"`
	Importe      int64  `json:"importe"`
	Moneda       string `json:"moneda"`
}

// RespuestaCajero es la respuesta de POST/GET /cajero/autorizaciones (doc
// 03): la misma idea que RespuestaCredito, pero con el campo que usa el
// protocolo de cajero (operacion_id) en vez del de transferencias
// (transfer_id), y "AUTORIZADO"/"RECHAZADO" en vez de
// "ACREDITADO"/"RECHAZADO".
type RespuestaCajero struct {
	OperacionID   string `json:"operacion_id"`
	Estado        string `json:"estado"`
	MotivoRechazo string `json:"motivo_rechazo"`
}

// SolicitarRetiroCajero llama a POST /cajero/autorizaciones del banco
// emisor de la cuenta (doc 03, sección 2). Es la contraparte saliente de
// handlers.AutorizarRetiroCajero: ese endpoint recibe este mismo pedido
// cuando el cajero que llama es de OTRO banco; esto es lo que usamos
// cuando el cajero somos nosotros y la tarjeta es ajena.
func (c *Cliente) SolicitarRetiroCajero(ctx context.Context, baseURL string, payload RetiroCajeroPayload) (*RespuestaCajero, error) {
	body, err := json.Marshal(payload)
	if err != nil {
		return nil, fmt.Errorf("armando payload: %w", err)
	}
	return c.requestCajero(ctx, http.MethodPost, baseURL, "/cajero/autorizaciones", payload.OperacionID, body)
}

// ConsultarAutorizacionCajero llama a GET
// /cajero/autorizaciones/{operacion_id} del banco emisor (doc 03, sección
// 3): para cuando SolicitarRetiroCajero no respondió a tiempo y hay que
// verificar el resultado real antes de asumir nada (mismo principio que
// ConsultarCredito para transferencias).
func (c *Cliente) ConsultarAutorizacionCajero(ctx context.Context, baseURL, operacionID string) (*RespuestaCajero, error) {
	return c.requestCajero(ctx, http.MethodGet, baseURL, "/cajero/autorizaciones/"+operacionID, operacionID, nil)
}

func (c *Cliente) requestCajero(ctx context.Context, method, baseURL, path, idempotencyKey string, body []byte) (*RespuestaCajero, error) {
	timestamp := time.Now().UTC().Format(time.RFC3339)
	canonical := crypto.CanonicalString(method, path, c.BancoID, idempotencyKey, timestamp, body)
	signature := crypto.Sign(c.PrivateKey, canonical)

	var reader *bytes.Reader
	if body != nil {
		reader = bytes.NewReader(body)
	} else {
		reader = bytes.NewReader([]byte{})
	}

	req, err := http.NewRequestWithContext(ctx, method, baseURL+path, reader)
	if err != nil {
		return nil, err
	}
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("X-Bank-Id", c.BancoID)
	req.Header.Set("X-Timestamp", timestamp)
	req.Header.Set("X-Idempotency-Key", idempotencyKey)
	req.Header.Set("X-Signature", signature)

	resp, err := c.HTTPClient.Do(req)
	if err != nil {
		return nil, err // error de red/timeout: el llamador decide cómo reaccionar
	}
	defer resp.Body.Close()

	var parsed struct {
		OperacionID   string `json:"operacion_id"`
		Estado        string `json:"estado"`
		MotivoRechazo string `json:"motivo_rechazo"`
		Error         string `json:"error"`
		Mensaje       string `json:"mensaje"`
	}
	if err := json.NewDecoder(resp.Body).Decode(&parsed); err != nil {
		return nil, fmt.Errorf("respuesta inválida del banco destino: %w", err)
	}

	if resp.StatusCode != http.StatusOK {
		return nil, &ErrorInterbancario{Codigo: parsed.Error, Mensaje: parsed.Mensaje, Status: resp.StatusCode}
	}
	return &RespuestaCajero{OperacionID: parsed.OperacionID, Estado: parsed.Estado, MotivoRechazo: parsed.MotivoRechazo}, nil
}

func (c *Cliente) request(ctx context.Context, method, baseURL, path, idempotencyKey string, body []byte) (*RespuestaCredito, error) {
	timestamp := time.Now().UTC().Format(time.RFC3339)
	canonical := crypto.CanonicalString(method, path, c.BancoID, idempotencyKey, timestamp, body)
	signature := crypto.Sign(c.PrivateKey, canonical)

	var reader *bytes.Reader
	if body != nil {
		reader = bytes.NewReader(body)
	} else {
		reader = bytes.NewReader([]byte{})
	}

	req, err := http.NewRequestWithContext(ctx, method, baseURL+path, reader)
	if err != nil {
		return nil, err
	}
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("X-Bank-Id", c.BancoID)
	req.Header.Set("X-Timestamp", timestamp)
	req.Header.Set("X-Idempotency-Key", idempotencyKey)
	req.Header.Set("X-Signature", signature)

	resp, err := c.HTTPClient.Do(req)
	if err != nil {
		return nil, err // error de red/timeout: el llamador decide cómo reaccionar
	}
	defer resp.Body.Close()

	var parsed struct {
		TransferID    string `json:"transfer_id"`
		Estado        string `json:"estado"`
		MotivoRechazo string `json:"motivo_rechazo"`
		Error         string `json:"error"`
		Mensaje       string `json:"mensaje"`
	}
	if err := json.NewDecoder(resp.Body).Decode(&parsed); err != nil {
		return nil, fmt.Errorf("respuesta inválida del banco destino: %w", err)
	}

	if resp.StatusCode != http.StatusOK {
		return nil, &ErrorInterbancario{Codigo: parsed.Error, Mensaje: parsed.Mensaje, Status: resp.StatusCode}
	}
	return &RespuestaCredito{TransferID: parsed.TransferID, Estado: parsed.Estado, MotivoRechazo: parsed.MotivoRechazo}, nil
}
