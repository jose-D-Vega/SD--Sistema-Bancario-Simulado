# Cajero Sudameris

El cajero se sirve junto con su proxy local para mantener `ATM_API_KEY` fuera del navegador. No abrir `index.html` directamente ni usar Live Server.

## Inicio local

1. Configurá `ATM_API_KEY` en el backend BCO3 y arrancá Docker Compose desde `C:\SD--Sistema-Bancario-Simulado\backend` como indica su README.
2. Desde `cajero/`, copiá `.env.example` a `.env` y colocá en `ATM_API_KEY` el mismo valor local configurado en el backend. No agregues `.env` a Git.
3. Iniciá el cajero con Node.js:

```powershell
cd C:\SD--Sistema-Bancario-Simulado\cajero
node proxy.js
```

4. Abrí `http://localhost:5500`.

El proxy enruta las solicitudes ATM permitidas y sirve desde el mismo origen el cajero y el frontend bancario. El navegador habla con el proxy; este agrega el header secreto en la llamada servidor a servidor. `ATM_BACKEND_URL` y `ATM_PROXY_PORT` se pueden ajustar en `.env` si hiciera falta.

## Tarjetas de prueba

La configuración única está en `cajero/data/tarjetas.json`. Contiene los cinco registros que muestra el selector. Para cambiar una tarjeta, editá ese archivo conservando JSON válido; no hace falta modificar JavaScript.

Campos de cada registro:

- `id`: identificador único y estable usado por la selección y la recuperación de operaciones pendientes. Conservá los IDs existentes.
- `bancoId`: código del banco emisor que utiliza el backend para resolver la cuenta y aplicar el flujo correspondiente.
- `banco` y `emisor`: nombres para mostrar en las tarjetas y comprobantes.
- `titular`: texto visual inicial; después de consultar la cuenta, el cajero muestra el titular devuelto por el backend.
- `numero`: número o máscara visual de la tarjeta. No se usa para buscar la cuenta en el backend.
- `cuentaNumero`: número de cuenta del banco emisor como texto JSON (entre comillas). Debe existir en la base de datos local correspondiente y estar activa. Usá `null` para conservar la tarjeta como elemento visual no operativo.
- `tipoCuenta`: texto visual inicial; la respuesta del backend determina el tipo de cuenta mostrado después de la consulta.
- `ultimos4`: cuatro dígitos que se muestran en la tarjeta y se guardan para validar una operación pendiente. Mantenelos consistentes con el número visual y no los cambies si hay una operación pendiente que deba recuperarse.
- `vencimiento`: fecha visual de vencimiento.
- `color`: estilo visual. Los valores admitidos son `green`, `green dark`, `blue`, `gray` y `orange`.
- `tipo` y `estado`: etiquetas descriptivas conservadas por compatibilidad; el estado operativo se consulta al backend.

Para habilitar una tarjeta, asignale un `cuentaNumero` existente junto con el `bancoId` correcto. En cada entorno local pueden existir cuentas distintas, así que cada integrante debe configurar los números que correspondan a su base CockroachDB. Una cuenta inexistente, inactiva o asociada a otro banco será rechazada por las validaciones actuales.

Las tarjetas de bancos externos pueden tener una cuenta configurada sin cambiar JavaScript, siempre que el backend local tenga registrada y disponible la integración con ese banco. El PIN de una cuenta externa conserva el flujo existente: se solicita al preparar la extracción y se envía al banco emisor con la operación; no se valida como PIN local Sudameris. No agregues PIN, claves API ni otras credenciales a este JSON.

## Estado pendiente

El backend actual serializa el estado de una operación como `AUTORIZADO` si está completada y `RECHAZADO` para cualquier otro estado interno. Esto incluye operaciones internas pendientes. La pantalla del cajero conserva el manejo de `PENDIENTE` que describe el contrato y puede consultar el mismo identificador, pero el backend debe preservar ese estado en su respuesta para que la interfaz pueda distinguirlo de un rechazo real.
