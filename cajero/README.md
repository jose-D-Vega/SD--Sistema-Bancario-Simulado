# Cajero ATM — Sudameris

Interfaz de cajero automático simulado, inspirada visualmente en un ATM
físico (gabinete, botones laterales, ranuras). Pensada para validar las
pantallas y el flujo de usuario antes de conectarla al backend real.

## Cómo entrar

Abrir `index.html` directamente en el navegador (no necesita servidor).
PIN de prueba: `1234`.

## Qué hace hoy

Todo el comportamiento vive en `js/api.js` como datos y lógica en memoria:
una sola tarjeta, dos cuentas fijas (caja de ahorro y cuenta corriente),
validación de PIN contra un valor fijo, y validación de montos (mínimo,
máximo, múltiplo de billete, saldo y "efectivo disponible" del cajero).
Las pantallas (`pantallas/*.js`) consumen esos datos para el flujo de
bienvenida → validación de tarjeta → PIN → menú → extracción → procesando
→ recibo/finalizada.

## Qué NO hace todavía (y sí exige el contrato del BCP)

Nada de esto está implementado; hoy es solo una maqueta visual:

- No llama a `POST /cajero/autorizaciones` del backend (doc 02/03): la
  "extracción" solo resta saldo en un objeto JS en memoria.
- No firma solicitudes con Ed25519 ni envía los headers `X-Bank-Id` /
  `X-Timestamp` / `X-Idempotency-Key` / `X-Signature`.
- No opera con cuentas de **otros bancos** (requisito central del cajero
  según el doc 03) — solo conoce las dos cuentas fijas de la tarjeta de
  demo, todas del propio Sudameris.
- No hay catálogo de errores real (`PIN_INCORRECTO`, `FONDOS_INSUFICIENTES`,
  etc.), ni manejo de timeout/reconciliación, ni idempotencia real ante
  reintentos.
- El PIN vive en una variable JS del navegador, nunca se hashea ni se
  valida contra un servidor.

## Qué falta para cumplir el contrato del BCP

- Reemplazar `js/api.js` por llamadas reales a `POST /cajero/autorizaciones`
  y `GET /cajero/autorizaciones/{operacion_id}` del backend.
- Agregar la firma Ed25519 de las solicitudes salientes (puede reusar
  lógica equivalente a `backend/internal/crypto`, adaptada a JS).
- Permitir elegir `banco_id` de la cuenta a operar (hoy no existe ese
  selector) y resolver contra el registro de bancos (`06_registro_bancos_v2.json`).
- Reemplazar la validación local de PIN y montos por la respuesta real del
  banco emisor, mostrando `motivo_rechazo` tal cual lo define el doc 02.

## Estructura

```
cajero/
├── index.html         # Gabinete del ATM + contenedor de pantallas
├── css/cajero.css      # Estilos del gabinete y las pantallas
├── js/
│   ├── estado.js        # Estado de la sesión del cajero en memoria
│   ├── api.js            # Datos y lógica simulados (ver arriba)
│   └── app.js             # Orquestación de pantallas
└── pantallas/           # Una pantalla por archivo (bienvenida, pin,
                          # menu, extraccion, recibo, etc.)
```
