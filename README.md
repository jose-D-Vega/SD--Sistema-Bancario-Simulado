# SD--Sistema-Bancario-Simulado
Proyecto final de sistemas distribuidos - 2026 - Grupo Sudameris

Simulación de un banco (Sudameris) para la cátedra: 4 grupos, cada uno con
su propio banco (backend + frontend + base propia), interoperando entre sí
para transferencias y una red de cajeros compartida según el contrato que
define el BCP simulado (el grupo líder del proyecto). Este repo es
**solo nuestro banco** — el contrato en sí (reglamento, especificación de
interoperabilidad, OpenAPI, plan de pruebas) vive en un repo aparte,
provisto por el BCP.

## Estructura

```
.
├── backend/   # API del banco: todo el contrato del BCP + banca personal
│              # (usuarios, login, movimientos, alias). Ver backend/README.md.
├── frontend/  # Prototipo visual (Vue), con un modelo bancario simulado
│              # en el propio navegador (localStorage), sin conectarse
│              # todavía al backend real. Ver frontend/README.md.
├── cajero/    # Interfaz del cajero automático (HTML/CSS/JS), también con
│              # datos y lógica simulados en memoria, sin conectarse
│              # todavía al backend real. Ver cajero/README.md.
└── docs/      # Notas técnicas internas del equipo (no el contrato del
               # BCP en sí, que es un repo aparte).
```

## Estado del proyecto

| Parte | Implementado | Conectado al backend real | Falta |
|---|---|---|---|
| `backend/` | Contrato BCP completo (01-03) + banca personal | — | Validar de punta a punta contra los otros 3 bancos |
| `frontend/` | Prototipo de UI (Vue) con modelo bancario propio | ❌ (usa `localStorage`) | Conectar a la API real del backend |
| `cajero/` | Prototipo de UI (HTML/CSS/JS) con datos y PIN simulados en memoria | ❌ (todo hardcodeado, un solo banco/cuenta) | Conectar a `POST /cajero/autorizaciones` y soportar cuentas de otros bancos |

- **`backend/`** es la única parte que implementa el contrato obligatorio
  del BCP (cuentas, transferencias internas e interbancarias con
  reconciliación automática, recepción de créditos, cajero, firma
  Ed25519), además de una capa de banca personal propia (usuarios con
  login, perfil, cuentas propias con alias, historial de movimientos).
  Tiene tests automatizados (`go test ./...`) cubriendo ambas partes. El
  detalle completo, cómo levantarlo y qué falta están en
  [`backend/README.md`](backend/README.md).
- **`frontend/`** y **`cajero/`** son dos prototipos de interfaz hechos por
  separado, cada uno con su propio modelo de datos simulado (no llaman al
  backend todavía). Sirven para validar la experiencia de usuario; en
  ninguno de los dos hay firma Ed25519, ni soporte real de los otros 3
  bancos, ni persistencia compartida. Conectarlos al backend real es el
  trabajo que sigue. Detalle en [`frontend/README.md`](frontend/README.md)
  y [`cajero/README.md`](cajero/README.md).
- Los 20 casos del plan de pruebas del BCP (documento 04) corrieron contra
  un segundo backend de prueba local, pero no se ejecutaron todavía de
  punta a punta contra los bancos de los otros 3 grupos.
