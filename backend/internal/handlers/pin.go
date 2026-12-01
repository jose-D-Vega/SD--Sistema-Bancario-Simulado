package handlers

import (
	"fmt"
	"log"

	"github.com/jmoiron/sqlx"
	"golang.org/x/crypto/bcrypt"

	"github.com/sudameris/backend/internal/models"
)

// pinSalt es el prefijo que también usa el frontend para derivar el PIN.
// El PIN no se guarda en claro: acá se hashea con bcrypt y el frontend lo
// recalcula con la misma regla para poder mostrarlo.
const pinSalt = "SUDAMERIS-PIN-BCO3:"

// generarPinTarjeta deriva el PIN de 4 dígitos del número de cuenta con
// FNV-1a de 32 bits. El frontend implementa exactamente la misma función,
// así el PIN que muestra la app es el mismo que valida el cajero.
func generarPinTarjeta(numeroCuenta string) string {
	h := uint32(2166136261)
	for i := 0; i < len(pinSalt); i++ {
		h ^= uint32(pinSalt[i])
		h *= 16777619
	}
	for i := 0; i < len(numeroCuenta); i++ {
		h ^= uint32(numeroCuenta[i])
		h *= 16777619
	}
	return fmt.Sprintf("%04d", h%10000)
}

// AsegurarPines completa pin_hash en las cuentas que no lo tengan (cuentas
// creadas antes de esta regla o por el endpoint admin sin PIN). Es
// idempotente: no toca las cuentas que ya tienen PIN.
func AsegurarPines(dbConn *sqlx.DB) {
	var cuentas []models.Cuenta
	if err := dbConn.Select(&cuentas, `SELECT * FROM cuentas WHERE pin_hash IS NULL`); err != nil {
		log.Printf("aviso: no se pudieron buscar cuentas sin PIN: %v", err)
		return
	}
	for _, cuenta := range cuentas {
		hash, err := bcrypt.GenerateFromPassword(
			[]byte(generarPinTarjeta(cuenta.NumeroCuenta)), bcrypt.DefaultCost)
		if err != nil {
			log.Printf("aviso: no se pudo hashear el PIN de la cuenta %s: %v", cuenta.NumeroCuenta, err)
			continue
		}
		if _, err := dbConn.Exec(
			`UPDATE cuentas SET pin_hash = $1 WHERE id = $2`, string(hash), cuenta.ID); err != nil {
			log.Printf("aviso: no se pudo guardar el PIN de la cuenta %s: %v", cuenta.NumeroCuenta, err)
		}
	}
	if len(cuentas) > 0 {
		log.Printf("PIN: se completaron %d cuentas sin PIN", len(cuentas))
	}
}
