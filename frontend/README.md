# SUDAMERIS · esta vez, funcional.

Interfaz inspirada en el PDF del equipo, con acceso local validado, cuentas
corrientes y cajas de ahorro. Servir `dist` con cualquier servidor HTTP
estático. Vue y el generador QR están incluidos localmente.

## Modo conectado (opcional)

`dist/config.js` decide de dónde salen los datos:

- `api: ""` → **demo local**: todo vive en `localStorage`, como antes.
- `api: "http://localhost:8080"` → **conectado**: login, cuentas, movimientos,
  transferencias internas, alias y perfil contra el backend real.

Con el backend levantado (`docker compose up -d` en
`SD--Sistema-Bancario-Simulado-backend/backend`), la app:

1. Prueba `GET /health`; si responde, entra en modo conectado.
2. Hace login con `POST /usuarios/login` y guarda el token en `localStorage`
   (`sudameris-token`).
3. Lista las cuentas con `GET /usuarios/me/cuentas` y los movimientos con
   `GET /cuentas/:numero/movimientos`.
4. Transfiere con `POST /transferencias/internas` (resolviendo el alias con
   `GET /transferencias/resolver-destino`).
5. Cambia el alias con `PATCH /cuentas/:numero/alias` y el perfil con
   `PATCH /usuarios/me`.
6. Abre cuentas nuevas con `POST /usuarios/me/cuentas` (máximo 5 por usuario).

El backend sólo acepta los orígenes configurados en `CORS_ALLOWED_ORIGINS`
(por ejemplo `http://localhost:5500` para Live Server o `:8930` para el
servidor estático de pruebas). Si servís el frontend en otro puerto, agregalo
en el `.env` del backend.

Si el servidor no responde, la app **cae sola al modo demo** y muestra
"Servidor no disponible · modo demo" en la pantalla de acceso.

### Lo que todavía no está conectado

- **Pago QR**: no hay cuenta de comercio en la base.
- **Transferencias interbancarias**: el selector de otros bancos queda sólo
  para el modo demo hasta cargar los bancos en `registro_bancos.json`.
- **Tarjeta y notificaciones**: se guardan sólo en el navegador.

## Cómo entrar

Contraseña para todos: `Esmeralda123!`

| Usuario (@) | Cédula | Alias cargado |
|---|---|---|
| `@maria` | 4567890 | CI `4567890` (cuenta corriente) y celular (caja de ahorro) |
| `@lucia` | 4567891 | celular `595981222222` (su CI la usa el Banco 2) |
| `@martin` | 4567892 | ninguno (sin celular cargado) |
| `@ana` | 4567893 | CI `4567893` (cuenta bloqueada y otra cerrada) |

Se puede entrar con el **@usuario** o con la **cédula**. Abrir
`?restablecer=1` restaura los datos iniciales de este navegador.

## Usuario (@) y alias son cosas distintas

- **Usuario (@)**: identidad **dentro de la app**. Sirve para entrar, para el
  saludo y para que te encuentren los contactos. **No sirve para transferir.**
- **Alias**: la **cédula o el celular** del titular. Es **uno por cuenta** y
  **único en todo el sistema**: si ese dato ya se usa en otro banco, no se
  puede elegir. Sirve para recibir transferencias desde cualquier banco sin
  pasar el número de cuenta.

Por eso una persona puede tener cuentas en los cinco bancos, pero no alias en
todos: sus datos (cédula y celular) alcanzan para dos alias como máximo.

## Cuentas

- Se puede tener **cuenta corriente y caja de ahorro a la vez** sin volver a
  registrarse: "Solicitar nuevo producto" en Inicio o en "Mis alias" (máximo 5
  por persona).
- El tipo se guarda como `CUENTA_CORRIENTE` / `CAJA_AHORRO` y el estado como
  `ACTIVA` / `BLOQUEADA` / `CERRADA`, igual que en la base del backend.
- Al abrir una cuenta nueva la app pide el alias enseguida; si ya no quedan
  datos disponibles, avisa y deja la cuenta sin alias.

## Límites de implementación

En **modo demo** los datos persisten en `localStorage` por navegador, no en
CockroachDB, y la validación de credenciales del cliente no es autenticación
segura de producción. En **modo conectado** la sesión, las cuentas y los
movimientos vienen del backend (CockroachDB), pero la app sigue siendo un
prototipo: no hay HTTPS, el token se guarda en `localStorage` y las funciones
marcadas arriba todavía no tienen backend.

Los cambios que necesita el backend para conectar esto son: abrir cuentas
adicionales, alias único entre bancos, formato del alias y resolución de
alias remotos.

La cuenta corriente y la caja de ahorro pueden operar cuando están activas y
tienen saldo suficiente. Las cuentas bloqueadas o cerradas rechazan débitos y
créditos. Hay validación de importes enteros, saldo, límite diario,
destinatarios registrados e idempotencia en el modelo local. Las transferencias
pendientes reservan el importe y se mantienen en ese estado. El cajero ATM y la
conciliación no forman parte de este cliente móvil.

El QR de recepción es un código legible con los datos de la cuenta; no
pertenece a una red de pagos real. El pago usa el código de comercio
`ESM-CANTINA-5500` y el alias `80012345`. La consulta de ayuda se guarda
localmente y no se envía. El sitio funciona en navegadores móviles; falta
empaquetar y probar las aplicaciones nativas de Capacitor en Android/iOS.
