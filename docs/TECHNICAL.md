# Documentación Técnica — Gestor de Impresión PiSA Texcoco (V1)

Referencia técnica del código para el monorepo `pisa-print-hub`, acotado a **PiSA Texcoco** y clientes **IMSS** e **IMSS-Bienestar**.

---

## 1. Estructura del monorepo

```text
.
├── packages/shared/          # Contratos Zod y tipos TypeScript (@pisa/shared)
├── apps/api/                 # Backend NestJS 11, Prisma, pdfme y pruebas Vitest (@pisa/api)
│   ├── prisma/               # Esquema PostgreSQL y seed CLI
│   └── src/
│       ├── auth/             # Login JWT (HS256) y hashing scrypt
│       ├── common/           # CorrelationMiddleware (X-Correlation-Id)
│       ├── db/               # DataStoreService (PostgreSQL/Prisma o node:sqlite) y seed inicial
│       ├── health/           # Endpoint GET /health
│       ├── maintenance/      # CRUD direcciones alternas y representantes por turno
│       ├── print/            # Generación y consolidación PDF (@pdfme) + bitácora SHA-256
│       ├── rules/            # Resolución de planta permitida y documentos por cliente
│       ├── sap/              # Proveedores (mock / cpi), caché TTL y mapper SAP
│       ├── templates/        # Registro de plantillas y definiciones JSON (pdfme)
│       └── audit/            # Consulta de bitácora append-only (print_logs)
├── apps/web/                 # Frontend React 19 + Vite 6 + Tailwind CSS 4 (@pisa/web)
│   └── src/
│       ├── components/       # UI base, ErrorBoundary y PisaLogo
│       ├── lib/api.ts        # Cliente HTTP, manejo de token y triggerPdfPrint
│       └── pages/            # LoginPage, PrintDeliveryPage, MaintenancePage
├── infra/                    # Guía Google Cloud, plantilla Compose y scripts de respaldo local
├── scripts/dev.mjs           # Arranque concurrente local (build shared -> api + web)
└── docs/                     # Documentación técnica, diagramas .drawio y mockups-svg/
```

Recursos visuales en `docs/`:
- Arquitectura objetivo: [arquitectura-pisa-google-cloud.drawio](arquitectura-pisa-google-cloud.drawio). Los diagramas [v1](arquitectura-pisa-v1.drawio), [SAP](arquitectura-pisa-sap.drawio) y [Azure](arquitectura-pisa-azure.drawio) son referencias, no el destino de despliegue actual.
- Mockups de pantallas y documentos: [mockups-svg/](mockups-svg/).

---

## 2. Stack y requisitos

| Componente | Tecnología / Versión | Notas |
| :--- | :--- | :--- |
| Runtime | Node.js `>=22` (`package.json`) / **Node 24** | Requerido Node 24 si se usa `node:sqlite` en desarrollo local sin Docker; imágenes Docker usan `node:24-alpine`. |
| Monorepo | npm workspaces | Workspaces: `packages/shared`, `apps/api`, `apps/web`. |
| Backend | NestJS 11 (`@nestjs/platform-express`, `@nestjs/swagger`) + `helmet` | OpenAPI en `/api/docs`. |
| Persistencia | Prisma 6 (`@prisma/client`) + PostgreSQL 16 | Cloud SQL con IP privada es el objetivo; Compose usa `postgres:16-alpine` y el desarrollo local admite `node:sqlite`. |
| PDF | `@pdfme/generator`, `@pdfme/manipulator`, `@pdfme/schemas` (`5.3.x`) | Plugins habilitados: `text`, `table`, `line`, `rectangle`. |
| Seguridad / Validación | `jose` 6 (JWT HS256), `node:crypto` (`scryptSync`), `zod` 3 | Contratos compartidos en `packages/shared/src/index.ts`. |
| Frontend | React 19, Vite 6, Tailwind CSS 4, `lucide-react`, `sonner` | Nginx `1.27-alpine`; configuración separada para Compose y Cloud Run. |
| Pruebas | Vitest 3 (`apps/api/vitest.config.ts`) | Suites en `apps/api/src/**/*.spec.ts`. |

---

## 3. Flujo de datos y destino de despliegue

Flujo aplicativo simplificado; en desarrollo local el proxy es Vite o Nginx de Compose:

```mermaid
flowchart LR
  Web["Web (React / Vite)"] --> Proxy["Proxy local"]
  Proxy --> API["API NestJS (CorrelationMiddleware + JwtAuthGuard)"]
  API --> Sap["SapService (caché TTL en memoria + MockSapProvider / CpiSapProvider)"]
  Sap --> Mapper["sap.mapper.ts (normalización y filtros planta/cliente)"]
  Mapper --> DB["DataStoreService (dirección alterna + remisión)"]
  DB --> Print["PrintService (@pdfme/generator + merge por entrega)"]
  Print --> Audit["print_logs (append-only + SHA-256)"]
```

En Google Cloud se prevén servicios Cloud Run separados detrás de un Application Load Balancer interno: `/api/*`, `/health` y `/health/*` irán a la API, y el resto a la Web. La API usará Cloud SQL privado y SAP CPI por una ruta autorizada. El diagrama y los requisitos de red, secretos y operación se detallan en [infra/README.md](../infra/README.md); el repositorio todavía no aprovisiona esos recursos.

El Dockerfile de la API inicia Node sin modificar el esquema y escucha en `PORT` (8080 por defecto en la imagen). El Dockerfile de Web construye por defecto la variante Cloud Run, que también escucha en `PORT` y devuelve 404 si recibe rutas reservadas para la API; el destino `local` mantiene el proxy Nginx usado por Compose. El balanceador debe enrutar ambas clases de solicitudes antes de llegar a estos servicios.

---

## 4. Arquitectura Backend (`apps/api`) y Endpoints REST

### Endpoints

| Método y Ruta | Auth | Request / Query | Respuesta |
| :--- | :--- | :--- | :--- |
| `GET /health` | Público | — | `HealthResponse` (`status`, `database`, `sapProvider`, `plant`); no comprueba conectividad |
| `GET /api/docs` | Público | — | Interfaz Swagger OpenAPI |
| `POST /api/v1/auth/login` | Público | `{ username, password }` | `LoginResponse` (`accessToken` JWT 12h + `user`) |
| `GET /api/v1/auth/me` | Bearer | — | `AuthUser` (`id`, `username`, `name`) |
| `GET /api/v1/deliveries/:deliveryNumber` | Bearer | Param `deliveryNumber` | `NormalizedDelivery` |
| `POST /api/v1/deliveries/lookup` | Bearer | `{ deliveryNumbers }` (1..50, deduplicadas) | `BatchLookupResponse` (`found`, `errors`) |
| `PUT /api/v1/deliveries/:deliveryNumber/remission` | Bearer | `{ remissionNumber }` (1..64 chars) | `NormalizedDelivery` actualizado |
| `POST /api/v1/print/single` | Bearer | `{ deliveryNumber, templateId }` | Binario `application/pdf` |
| `POST /api/v1/print/batch` | Bearer | `{ deliveryNumbers }` (1..50) | Binario `application/pdf` consolidado |
| `GET /api/v1/maintenance/addresses` | Bearer | — | `AlternateAddress[]` |
| `POST /api/v1/maintenance/addresses` | Bearer | `UpsertAlternateAddress` | `AlternateAddress` (409 si `sapClientId` duplicado) |
| `PUT /api/v1/maintenance/addresses/:id` | Bearer | `UpsertAlternateAddress` | `AlternateAddress` |
| `DELETE /api/v1/maintenance/addresses/:id` | Bearer | — | `{ deleted: true }` |
| `GET /api/v1/maintenance/shifts` | Bearer | — | `ShiftRepresentative[]` (`MATUTINO`, `VESPERTINO`, `NOCTURNO`) |
| `PUT /api/v1/maintenance/shifts/:shiftCode` | Bearer | `UpdateShiftRepresentative` | `ShiftRepresentative` |
| `POST /api/v1/maintenance/shifts/:shiftCode/activate` | Bearer | — | `ShiftRepresentative` activo (desactiva los demás) |
| `GET /api/v1/templates` | Bearer | `?clientType=IMSS\|BIENESTAR` (opcional) | `DocumentDescriptor[]` |
| `GET /api/v1/rules/resolve` | Bearer | `?clientType=IMSS\|BIENESTAR` (requerido) | `{ plantCode, plantName, clientType, documents }` |
| `GET /api/v1/audit` | Bearer | `?delivery=...&limit=1..200` (default `50`) | `PrintLogEntry[]` |

### Headers y seguridad
- **`CorrelationMiddleware`** (`apps/api/src/common/correlation.middleware.ts`): lee `X-Correlation-Id` entrante o genera UUID y lo devuelve en las respuestas. Las consultas y la captura de remisión lo propagan hacia SAP CPI; las consultas SAP realizadas durante la impresión generan su propio identificador.
- **Headers de emisión PDF** (expuestos en CORS desde `apps/api/src/main.ts`): `Content-Disposition`, `X-Pdf-Sha256`, `X-Total-Documents`, `X-Correlation-Id`.
- **Autenticación y contraseñas**:
  - `JwtAuthGuard` valida `Authorization: Bearer <token>` con `jose` (`HS256`, expiración `12h`) y verifica que el usuario siga activo en BD (`AuthService.verifyToken`).
  - `apps/api/src/auth/password.util.ts` almacena contraseñas como `<salt_16B_hex>:<scrypt_64B_hex>` y compara con `timingSafeEqual`.
  - `helmet()` habilitado globalmente y CORS restringido por `CORS_ORIGIN`.

---

## 5. Integración SAP CPI (`apps/api/src/sap/`)

- **Selección de proveedor (`SapService`)**:
  - `SAP_PROVIDER=mock` (por defecto): `MockSapProvider` incluye entregas simuladas `293286004`, `293284063`, `0080412377`, `0080412380`, `0080412385` (IMSS), `0080412401`, `0080412405` (BIENESTAR) y `0080412499` (`PiSA Tlajomulco`, para validar bloqueo por planta). Normaliza con `padStart(10, '0')` si es numérico y existe esa clave.
  - `SAP_PROVIDER=cpi` (alias `http`): `CpiSapProvider` consume `SAP_ENDPOINT_URL` por `GET` (`?{SAP_DELIVERY_PARAM}={entrega}`) o `POST` JSON (`{ [SAP_DELIVERY_PARAM]: entrega }`).
- **Autenticación CPI (`SAP_AUTH_TYPE`)**: `none`, `bearer` (`SAP_AUTH_TOKEN`), `basic` (`SAP_AUTH_USER` / `SAP_AUTH_PASSWORD`), `apikey` (`SAP_API_KEY_HEADER`, default `x-api-key`, con `SAP_AUTH_TOKEN`).
- **Resiliencia**:
  - Timeout por intento: `SAP_TIMEOUT_MS` (default `10000`).
  - Reintentos: `SAP_MAX_RETRIES` (default `2`) con espera `200 ms`, `500 ms` (y backoff exponencial si hay más intentos) únicamente ante errores de red/timeout o HTTP `502`, `503`, `504`.
  - Mapeo directo sin reintento: `400` → `BadRequestException`, `401`/`403` → `UnauthorizedException`, `404` → `NotFoundException`.
- **Caché TTL en memoria**: `SAP_CACHE_TTL_MS` (default `30000`) cachea únicamente el objeto crudo de SAP; las consultas a `alternate_addresses` y `delivery_remissions` siempre se ejecutan frescas contra la BD. La caché no se comparte entre instancias de Cloud Run.
- **Mapeo único (`apps/api/src/sap/sap.mapper.ts`)**: `mapSapResponseToDelivery` traduce el JSON crudo de SAP al contrato interno aceptando estos alias:

| Campo interno | Alias aceptados en JSON SAP |
| :--- | :--- |
| `deliveryNumber` | `deliveryNumber`, `entrega`, `VBELN` |
| `plantCode` / `plantName` | `plantCode`, `planta`, `WERKS` / `plantName`, `nombrePlanta` |
| `clientType` / `clientName` | Para clasificar: `clientType`, `cliente`, `clientName`; para el nombre: `clientName`, `solicitante` |
| `orderNumber` / `orderReference` | `orderNumber`, `pedido`, `BSTNK` / `orderReference`, `referencia2` |
| `contractNumber` | `contractNumber`, `contrato`, `licitacion`, `BSTKD` |
| `supplyOrder` / `remissionNumber` / `clues` | `supplyOrder`, `ordenSuministro` / `remissionNumber`, `remision`, `ordenRemision` / `clues`, `cluesDestino` |
| `societyName` | `societyName`, `sociedad` (default `Laboratorios PISA S.A. de C.V.`) |
| `sapClientId` / `destinationName` / `sapAddress` | `sapClientId`, `clienteSap`, `KUNNR` / `destinationName`, `destino` / `sapAddress`, `direccion` |
| `deliveryDate` | `deliveryDate`, `fechaEntrega` (default fecha actual ISO) |
| `items` | `items`, `posiciones` (requiere ≥ 1 partida) |
| Campos de partida (`item`) | `lineNumber`/`posicion`/`POSNR`, `materialCode`/`clave`/`MATNR`, `description`/`descripcion`/`ARKTX`, `batch`/`lote`/`CHARG`, `manufactureDate`/`fechaFabricacion`, `expiryDate`/`caducidad`/`VFDAT`, `quantity`/`cantidad`/`LFIMG`, `unit`/`unidad`/`MEINS` |

---

## 6. Reglas de negocio y Plantillas PDF

### Validaciones (`apps/api/src/sap/sap.mapper.ts` y `apps/api/src/print/print.service.ts`)
- **Planta autorizada**: solo se admiten entregas cuya planta (`plantCode` + `plantName`) contenga `TEXCOCO`, `PISA_TEXCOCO` o `TXC`; cualquier otra responde `422 Unprocessable Entity`.
- **Clientes permitidos**: solo `IMSS` o `BIENESTAR` (detectados por subcadena en `clientType`/`cliente`/`clientName`); cualquier otro responde `422`.
- **Partidas obligatorias**: una entrega sin partidas responde `422`.
- **Normalización de fechas (`normalizeExpiryDate`)**:
  - `MM/AAAA` o `MM-AAAA` → `01/MM/AAAA`
  - `AAAA-MM` → `01/MM/AAAA`
  - `AAAA-MM-DD` → `DD/MM/AAAA`
- **Remisión obligatoria para Bienestar (`PrintService.assertPrintable`)**: si `clientType === 'BIENESTAR'` y no existe `remissionNumber` (ni en SAP ni capturada en `delivery_remissions`), rechaza la impresión con `400 Bad Request`.
- **Dirección efectiva**: si `alternate_addresses` tiene registro para `sapClientId`, `effectiveAddress` toma `overrideAddress` y `hasAlternateAddress = true`.

### Plantillas `pdfme` (`apps/api/src/templates/`)
Todas las plantillas están en tamaño carta (`215.9 x 279.4 mm`) bajo `apps/api/src/templates/definitions/`:
- **`imss_cartas_entrega`** ([imss-cartas-entrega.template.json](../apps/api/src/templates/definitions/imss-cartas-entrega.template.json)): formato único de 3 hojas — Hoja 1 Vicios Ocultos (`ZCV1`), Hoja 2 Compromiso de Canje (`ZCC1`), Hoja 3 Garantía (`ZCV6`).
- **`bienestar_cartas_entrega`** ([bienestar-cartas-entrega.template.json](../apps/api/src/templates/definitions/bienestar-cartas-entrega.template.json)): formato único de 3 hojas — Hoja 1 Garantía (`ZCV7`), Hoja 2 Vicios Ocultos (`Vicios ODL`), Hoja 3 Compromiso de Canje (`Canje OPL`).
- **Consolidación en lote (`PrintService.generateBatch`)**: procesa las entregas deduplicadas manteniendo el orden seleccionado, genera cada documento en secuencia (`entrega 1` completa → `entrega 2` completa → …), une los PDFs con `merge` de `@pdfme/manipulator`, calcula SHA-256 y registra la emisión en `print_logs`.

---

## 7. Persistencia (`apps/api/prisma/schema.prisma` y `DataStoreService`)

`DataStoreService` (`apps/api/src/db/datastore.service.ts`) selecciona el motor según `DATABASE_URL`:
- **PostgreSQL** (vía Prisma) cuando `DATABASE_URL` inicia con `postgres://` o `postgresql://`. El contenedor de API inicia Node sin modificar el esquema; solo el comando de Docker Compose local ejecuta `prisma db push` antes de iniciar.
- **SQLite integrado (`node:sqlite`)** en cualquier otro caso (por defecto `file:./data/pisa.sqlite`; en pruebas `:memory:`). La ruta relativa se resuelve desde el directorio de trabajo de la API: con `npm run dev` desde la raíz corresponde a `apps/api/data/pisa.sqlite`.

En un servicio Cloud Run (`K_SERVICE` definido), una `DATABASE_URL` ausente o que no sea PostgreSQL detiene el arranque para evitar persistencia efímera. Antes de desplegar se requieren migraciones controladas y una estrategia de inicialización de datos que no dependa de múltiples instancias.

Tablas:
1. `users`: cuentas operativas (`id`, `username` único, `name`, `password_hash`, `active`, `created_at`).
2. `alternate_addresses`: overrides de dirección por `sap_client_id` único (`hospital_name`, `sap_address_ref`, `override_address`, `updated_at`).
3. `shift_representatives`: turnos `MATUTINO`, `VESPERTINO`, `NOCTURNO` (`shift_code` PK, `representative_name`, `role_title`, `notary_power`, `seal_code`, `is_active`). Solo un turno activo a la vez.
4. `print_logs`: bitácora append-only (`delivery_numbers`, `client_types`, `templates_used` serializados en JSON, `pdf_sha256`, `status`, `created_at` indexado).
5. `delivery_remissions`: órdenes de remisión capturadas por operador (`delivery_number` PK, `remission_number`, `updated_at`).

**Seed inicial automático**: al arrancar se comprueba cada tabla por separado. Si `users` está vacía, se exige `SEED_DEFAULT_PASSWORD` (≥ 12 caracteres) para crear `operador` y `texcoco`; si `shift_representatives` o `alternate_addresses` está vacía, se insertan respectivamente los 3 turnos o las 2 direcciones de ejemplo. Si se vacía una tabla completa, volverá a poblarse en el siguiente arranque.

`npm run db:seed` es un comando Prisma para PostgreSQL independiente del arranque: requiere `SEED_DEFAULT_PASSWORD` e inserta mediante `upsert` los registros de ejemplo faltantes sin actualizar los existentes. No es el seed de SQLite. Estos datos deben ser validados por PiSA antes de la operación real.

---

## 8. Frontend (`apps/web`)

- **Vistas**:
  - `LoginPage`: autenticación JWT y aviso de modo de prueba si `SAP_PROVIDER=mock`.
  - `PrintDeliveryPage`: captura de entregas (individual o múltiple por escáner/lote), tabla de cola con selección, detalle por partidas, captura inline de orden de remisión para `BIENESTAR`, vista previa y emisión individual o consolidada.
  - `MaintenancePage`: pestañas de **Direcciones alternas** (CRUD por `sapClientId`) y **Representantes por turno** (edición y activación con diálogo de confirmación).
  - `ErrorBoundary` y sistema de diseño en [DESIGN.md](../DESIGN.md).
- **Estado en el navegador**:
  - `localStorage`: `pisa_print_token` (JWT).
  - `sessionStorage`: `pisa_queue_numbers`, `pisa_selected_numbers`, `pisa_recent_deliveries` (máximo 10 entregas recientes).
- **Impresión directa (`triggerPdfPrint` en `apps/web/src/lib/api.ts`)**: inyecta un `<iframe>` oculto con el Blob PDF y llama `contentWindow.print()`; si el navegador bloquea o excede `15 000 ms`, expone URL temporal de respaldo para descarga/apertura manual.

---

## 9. Variables de entorno

| Variable | Requerida | Default | Uso |
| :--- | :--- | :--- | :--- |
| `PORT` | No | `3001` en Node; `8080` en imagen | Puerto HTTP; Cloud Run lo proporciona al contenedor |
| `JWT_SECRET` | **Sí** | — | Clave HS256 (mínimo 32 caracteres) |
| `SEED_DEFAULT_PASSWORD` | **Sí** (si BD vacía) | — | Contraseña inicial para usuarios semilla (mínimo 12 caracteres) |
| `CORS_ORIGIN` | No | `http://localhost:5173` | Orígenes CORS separados por coma |
| `DATABASE_URL` | Sí en Cloud Run | `file:./data/pisa.sqlite` en local | Cadena PostgreSQL para Cloud SQL o ruta SQLite local |
| `POSTGRES_USER` / `POSTGRES_PASSWORD` / `POSTGRES_DB` | Solo Compose local | `pisa` / — / `pisa_print` | Usadas por `docker-compose.yml` para construir `DATABASE_URL` local |
| `WEB_PORT` | Solo Compose local | `8080` | Puerto expuesto por Nginx local |
| `SAP_PROVIDER` | Sí en Cloud Run | `mock` en local | `mock`, `cpi` o `http`; valores desconocidos detienen el arranque en Cloud Run |
| `SAP_ENDPOINT_URL` | Si `cpi`/`http` | — | URL del servicio JSON en SAP CPI |
| `SAP_HTTP_METHOD` | No | `GET` | `GET` o `POST` |
| `SAP_DELIVERY_PARAM` | No | `entrega` | Nombre de parámetro query o propiedad JSON |
| `SAP_AUTH_TYPE` | No | `none` | `none`, `bearer`, `basic`, `apikey` |
| `SAP_AUTH_TOKEN` | Según auth | — | Token Bearer o valor de API Key |
| `SAP_AUTH_USER` / `SAP_AUTH_PASSWORD` | Si `basic` | — | Credenciales HTTP Basic hacia CPI |
| `SAP_API_KEY_HEADER` | No | `x-api-key` | Header cuando `SAP_AUTH_TYPE=apikey` |
| `SAP_TIMEOUT_MS` | No | `10000` | Timeout por intento hacia SAP (ms) |
| `SAP_MAX_RETRIES` | No | `2` | Reintentos ante red/timeout o `502`/`503`/`504` |
| `SAP_CACHE_TTL_MS` | No | `30000` | TTL de caché en memoria para payload SAP crudo (ms) |
| `EMISSION_PLACE` | No | `Guadalajara, Jal.` | Lugar de emisión impreso en cartas |
| `REPRESENTATIVE_PHONE` | No | `5533327972` | Teléfono de contacto en cartas Bienestar |
| `REPRESENTATIVE_EMAIL` | No | `amoreno@pisa.com.mx` | Correo de contacto en cartas Bienestar |

`docker-compose.yml` reenvía estas variables a la API local. En Cloud Run deben configurarse por entorno; los secretos deben provenir de Secret Manager. `K_SERVICE` es suministrada por Cloud Run y activa las validaciones de base de datos y proveedor. Para las opciones de datos impresos, un valor vacío usa el predeterminado de la aplicación.

---

## 10. Deuda técnica documentada (`shortcut:` en código)

Atajos explícitos dejados en el código fuente para evolución controlada:
1. `apps/api/src/db/datastore.service.ts`: fallback a `node:sqlite` integrado en Node 24 para desarrollo local sin PostgreSQL; retirar cuando todos los entornos usen PostgreSQL.
2. `apps/api/src/print/print.service.ts`: generación y merge síncrono dentro de la petición HTTP; el comentario sugiere evaluar una cola si los lotes superan ~30 entregas. El diagrama de Google Cloud plantea Cloud Tasks y un worker como opción aún no implementada.
3. `apps/api/src/templates/template-registry.ts` (`imss_cartas_entrega`): hoja 2 (`ZCC1`) se incluye siempre para IMSS; activar filtro `< 12 meses` cuando PiSA confirme la fecha de referencia (`F21`).
4. `apps/api/src/templates/template-registry.ts` (`bienestar_cartas_entrega`): hoja 3 (`Canje OPL`) se incluye siempre para Bienestar; activar filtro `< 12 meses` cuando PiSA confirme la fecha de referencia (`F21`).
5. `apps/api/src/templates/template-registry.ts`: teléfono y correo del representante en cartas Bienestar provienen de `REPRESENTATIVE_PHONE` / `REPRESENTATIVE_EMAIL` (o default) hasta incorporarlos al modelo `ShiftRepresentative` (`F26/F27`).

---

## 11. Scripts y pruebas automatizadas

Scripts en la raíz (`package.json`):
- `npm run dev`: compila `@pisa/shared` y levanta en paralelo API (`:3001`) y Web (`:5173`).
- `npm run dev:api` / `npm run dev:web`: ejecuta cada workspace por separado.
- `npm run build`: compila `shared`, `api` (`tsc`) y `web` (`tsc -b && vite build`).
- `npm test`: compila `shared` y ejecuta Vitest en `apps/api`.
- `npm run db:generate` / `npm run db:migrate` / `npm run db:seed`: comandos Prisma de `@pisa/api` para PostgreSQL. `db:migrate` ejecuta `prisma migrate deploy`, pero actualmente no existen migraciones versionadas; únicamente Compose local ejecuta `prisma db push` al arrancar.

Cobertura actual de pruebas (`apps/api/src/**/*.spec.ts`):
- `auth/auth.service.spec.ts`: validación de configuración y longitud mínima de `JWT_SECRET`.
- `db/default-seed.spec.ts`: validación de `SEED_DEFAULT_PASSWORD` y usuarios iniciales.
- `db/datastore.service.spec.ts`: selección de PostgreSQL en Cloud Run y compatibilidad con SQLite local.
- `sap/sap.mapper.spec.ts`: normalización de fechas, alias SAP, validación de planta Texcoco y clientes IMSS/Bienestar.
- `sap/sap.provider.spec.ts`: reintentos con `SAP_MAX_RETRIES`, timeouts y manejo de códigos HTTP `400/401/403/404/5xx`.
- `sap/sap.service.spec.ts`: configuración explícita del proveedor en Cloud Run y valor local predeterminado.
- `rules/rules.service.spec.ts`: resolución de documentos por cliente y catálogo disponible.
- `print/print.service.spec.ts`: generación individual/lote, obligatoriedad de remisión en Bienestar, orden estricto de consolidación y registro SHA-256 en `print_logs` sobre SQLite `:memory:`.
