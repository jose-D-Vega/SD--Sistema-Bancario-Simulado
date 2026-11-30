# Cajero Sudameris

El cajero se sirve junto con su proxy local para mantener `ATM_API_KEY` fuera del navegador. No abrir `index.html` directamente ni usar Live Server.

## Inicio local

1. Configurá `ATM_API_KEY` en el backend BCO3 y arrancá Docker Compose desde `C:\backend_sd\SD--Sistema-Bancario-Simulado\backend` como indica su README.
2. Desde `cajero/`, copiá `.env.example` a `.env` y colocá en `ATM_API_KEY` el mismo valor local configurado en el backend. No agregues `.env` a Git.
3. Iniciá el cajero con Node.js:

```powershell
cd C:\SD--Sistema-Bancario-Simulado\cajero
node proxy.js
```

4. Abrí `http://localhost:5500`.

El proxy solo admite las rutas del cajero para consulta de cuentas, validación de PIN y operaciones/reconciliación. El navegador habla con el mismo origen; el proxy agrega el header secreto en la llamada servidor a servidor. `ATM_BACKEND_URL` y `ATM_PROXY_PORT` se pueden ajustar en `.env` si hiciera falta.

Las tarjetas visuales Sudameris `sud-ca` y `sud-cc` están asociadas respectivamente a `BCO3 / 001-000001` y `BCO3 / 001-000002`. Las tarjetas de otros bancos se conservan como elementos visuales, sin cuentas asociadas y sin operaciones habilitadas.

## Estado pendiente

El backend actual serializa el estado de una operación como `AUTORIZADO` si está completada y `RECHAZADO` para cualquier otro estado interno. Esto incluye operaciones internas pendientes. La pantalla del cajero conserva el manejo de `PENDIENTE` que describe el contrato y puede consultar el mismo identificador, pero el backend debe preservar ese estado en su respuesta para que la interfaz pueda distinguirlo de un rechazo real.
