# Gestor de Impresión de Documentos — PiSA Texcoco (V1)

Primera versión acotada a **PiSA Texcoco** para entregas a **IMSS** e **IMSS-Bienestar** (sin diseñador visual de plantillas, sin RBAC complejo y sin etiquetas Zebra).

## Arquitectura V1

- **Backend modular (`apps/api`, NestJS + Prisma + `pdfme` + Swagger OpenAPI)**:
  - `auth`: inicio de sesión JWT y guardia de rutas para usuarios operativos limitados.
  - `sap`: proveedor desacoplado (`mock` para pruebas locales o `cpi` —alias `http`— para SAP CPI), con reintentos (`SAP_MAX_RETRIES`), caché TTL en memoria (`SAP_CACHE_TTL_MS`), captura de remisión (`PUT /api/v1/deliveries/:deliveryNumber/remission`) y mapeo aislado en `apps/api/src/sap/sap.mapper.ts`.
  - `templates`: registro de formatos `pdfme` de 3 hojas por cliente — **Cartas IMSS** (`ZCV1 · ZCC1 · ZCV6`) y **Cartas Bienestar** (`ZCV7 · Vicios ODL · Canje OPL`).
  - `rules`: validación estricta de planta (`PiSA Texcoco`), cliente (`IMSS` / `BIENESTAR`), normalización de caducidades (`MM/AAAA` → `01/MM/AAAA`) y exigencia de orden de remisión para Bienestar antes de imprimir.
  - `maintenance`: catálogos operativos de **Direcciones alternas** y **Representantes por turno**.
  - `print`: generación de PDF en servidor con `@pdfme/generator` y consolidación en orden estricto por entrega con `@pdfme/manipulator`.
  - `audit`: bitácora append-only (`print_logs`) con hash SHA-256 por cada emisión.
  - `health`: información de estado (`/health`) con motor de base de datos y proveedor SAP seleccionado; no comprueba su conectividad.
  - `db`: persistencia sobre **PostgreSQL** (Prisma) o **SQLite integrado de Node 24** para desarrollo local (`users`, `alternate_addresses`, `shift_representatives`, `print_logs`, `delivery_remissions`).
  - **OpenAPI / Swagger**: documentación interactiva en **`/api/docs`**.
- **Frontend (`apps/web`, React + Vite + Tailwind CSS)**:
  - 2 vistas operativas: **Imprimir entrega** (1 o varias entregas, con vista de formatos individuales si hay 1 entrega) y **Tablas de mantenimiento** (Direcciones alternas + Representantes por turno).
- **Contratos compartidos (`packages/shared`)**: esquemas Zod y tipos TypeScript comunes entre API y Web.
- **Infraestructura (`infra/`)**:
  - `infra/env/.env.production.example`: plantilla histórica para **pruebas locales** con Docker Compose, no para Google Cloud.
  - `infra/scripts/backup-postgres.sh` y `infra/scripts/backup-postgres.ps1`: respaldo del PostgreSQL de Docker local; no respaldan Cloud SQL.
  - [infra/README.md](infra/README.md): arquitectura objetivo de Google Cloud, requisitos pendientes y ejecución local.

---

## Arquitectura objetivo en Google Cloud

El destino es Google Cloud, siguiendo el [diagrama de arquitectura](docs/arquitectura-pisa-google-cloud.drawio). DEV, QA y producción tendrán proyectos y recursos aislados; `northamerica-south1` (México) es una región candidata, pendiente de aprobación.

- La red corporativa accederá mediante **Cloud VPN / Interconnect** a un **Application Load Balancer interno HTTPS**, que dirigirá `/api/*`, `/health` y `/health/*` a la API y el resto a la Web en **Cloud Run**.
- La API utilizará **Cloud SQL for PostgreSQL con IP privada** y consultará SAP BTP Cloud Integration; Cloud NAT con IP fija se usará solo si CPI público la requiere. La impresión de PDFs seguirá realizándose desde el navegador en planta.
- **Secret Manager, IAM, Artifact Registry, Cloud Logging y Cloud Monitoring** forman parte del objetivo; producción contempla Cloud SQL regional de alta disponibilidad y recuperación PITR.
- El diagrama también propone Cloud Storage y, opcionalmente, Cloud Tasks; su integración no está implementada. Zebra/GS1, diseñador visual, roles detallados y OAuth para SAP son objetivos pendientes.

Los contenedores están adaptados al puerto de Cloud Run, pero **el repositorio aún no aprovisiona ni verifica los recursos, la red o el despliegue**. Consulta los requisitos y bloqueos en [infra/README.md](infra/README.md).

---

## Ejecución y pruebas locales

### Opción A — Node y SQLite
Ideal para desarrollo y pruebas rápidas usando **Node 24**, SQLite integrado y datos simulados o endpoint JSON de SAP. Ejecuta los comandos desde la raíz del repositorio. Copia la plantilla solo si todavía no tienes un `.env`; no sobrescribas una configuración existente:

```bash
if [ ! -e .env ]; then cp .env.example .env; fi
# Define JWT_SECRET (minimo 32 caracteres) y SEED_DEFAULT_PASSWORD (minimo 12 caracteres).
npm install
npm run dev
```

- **Web**: http://localhost:5173
- **API Health**: http://localhost:3001/health
- **Swagger OpenAPI**: http://localhost:3001/api/docs
- **SQLite local**: `apps/api/data/pisa.sqlite` con `npm run dev`; las rutas relativas de `DATABASE_URL` se resuelven desde el directorio de trabajo de la API.
- **Usuarios iniciales**: `operador` y `texcoco`; la contraseña se define con `SEED_DEFAULT_PASSWORD` y solo se usa al crear cuentas en una base de datos vacía.
- **Entregas simuladas de prueba** (`SAP_PROVIDER=mock`): `293286004`, `0080412377`, `0080412380`, `0080412385` (IMSS), `293284063`, `0080412401`, `0080412405` (Bienestar) y `0080412499` (otra planta, para probar bloqueo).

### Opción B — Docker Compose local
Para probar la aplicación con PostgreSQL local, levanta tres contenedores (`postgres` + `api` + `web`). Esta topología **no representa el despliegue de Google Cloud**. Si ya existe `.env`, conserva su contenido y adapta los valores necesarios en vez de sobrescribirlo:

```bash
if [ ! -e .env ]; then cp infra/env/.env.production.example .env; fi
# Define POSTGRES_PASSWORD, JWT_SECRET y SEED_DEFAULT_PASSWORD.
docker compose up --build -d
```

- **Web y proxy API**: `http://localhost:8080` (o `${WEB_PORT}`)
- **Health**: `http://localhost:8080/health`
- **Swagger OpenAPI**: `http://localhost:8080/api/docs`

> **Antes de producción:** valida con PiSA los datos iniciales de usuarios, turnos y direcciones, los datos impresos en las cartas y las reglas pendientes de canje. Los registros de ejemplo no constituyen una aprobación operativa.

---

## Conectar el endpoint JSON real de SAP CPI
1. En local configura en `.env`; en Google Cloud, configura las variables del servicio y suministra los secretos mediante Secret Manager:
   - `SAP_PROVIDER=cpi` (también se acepta `http` como alias)
   - `SAP_ENDPOINT_URL=<url del endpoint CPI>`
   - `SAP_HTTP_METHOD=GET` (o `POST`) y `SAP_DELIVERY_PARAM=entrega`
   - Autenticación: `SAP_AUTH_TYPE=bearer|basic|apikey` y su credencial correspondiente.
   - Resiliencia/caché: `SAP_TIMEOUT_MS=10000`, `SAP_MAX_RETRIES=2`, `SAP_CACHE_TTL_MS=30000`.
2. Ajusta los nombres de propiedades del JSON real en un único archivo: `apps/api/src/sap/sap.mapper.ts`.

## Documentación del repositorio
- [docs/TECHNICAL.md](docs/TECHNICAL.md): referencia técnica del código (arquitectura, endpoints REST, integración SAP, reglas, plantillas PDF, esquema de BD, variables de entorno y pruebas).
- [infra/README.md](infra/README.md): arquitectura objetivo de Google Cloud, preparación del despliegue y pruebas locales.
- [DESIGN.md](DESIGN.md): sistema de diseño y tokens de interfaz.
- Diagramas de arquitectura en `docs/*.drawio` y mockups de pantallas/documentos en [docs/mockups-svg/](docs/mockups-svg/).

## Pruebas y compilación
```bash
npm test
npm run build
```
