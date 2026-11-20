# Gestor de Impresión de Documentos — PiSA Texcoco (V1)

Primera versión acotada a **PiSA Texcoco** para entregas a **IMSS** e **IMSS-Bienestar** (sin diseñador visual de plantillas, sin RBAC complejo y sin etiquetas Zebra).

## Arquitectura V1

- **Backend modular (`apps/api`, NestJS + Prisma + `pdfme` + Swagger OpenAPI)**:
  - `auth`: inicio de sesión JWT y guardia de rutas para usuarios operativos limitados.
  - `sap`: proveedor desacoplado (`mock` para pruebas locales o `cpi` —alias `http`— para SAP CPI), con reintentos (`SAP_MAX_RETRIES`), caché TTL en memoria (`SAP_CACHE_TTL_MS`) y mapeo aislado en `apps/api/src/sap/sap.mapper.ts`.
  - `templates`: registro de formatos `pdfme` para IMSS e IMSS-Bienestar.
  - `rules`: validación estricta de planta (`PiSA Texcoco`), cliente (`IMSS` / `BIENESTAR`) y normalización de caducidades (`MM/AAAA` → `01/MM/AAAA`).
  - `maintenance`: catálogos operativos de **Direcciones alternas** y **Representantes por turno**.
  - `print`: generación de PDF en servidor con `@pdfme/generator` y consolidación en orden estricto por entrega con `@pdfme/manipulator`.
  - `audit`: bitácora append-only (`print_logs`) con hash SHA-256 por cada emisión.
  - `health`: verificación de estado (`/health`) con motor de base de datos y proveedor SAP activo.
  - `db`: persistencia única sobre **PostgreSQL** (Prisma) en Docker/servidor o **SQLite integrado de Node 24** en local.
  - **OpenAPI / Swagger**: documentación interactiva en **`/api/docs`**.
- **Frontend (`apps/web`, React + Vite + Tailwind CSS)**:
  - 2 vistas operativas: **Imprimir entrega** (1 o varias entregas, con vista de formatos individuales si hay 1 entrega) y **Tablas de mantenimiento** (Direcciones alternas + Representantes por turno).
- **Contratos compartidos (`packages/shared`)**: esquemas Zod y tipos TypeScript comunes entre API y Web.
- **Infraestructura (`infra/`)**:
  - `infra/env/.env.production.example`: plantilla de entorno para despliegue con Docker Compose.
  - `infra/scripts/backup-postgres.sh` y `infra/scripts/backup-postgres.ps1`: respaldo comprimido de PostgreSQL en `infra/backups/` con retención de 14 días.
  - [infra/README.md](infra/README.md): guía operativa detallada (PC local, Docker Desktop y paso a servidor de PiSA).

---

## Cómo ejecutarlo: PC local vs. Self-hosted en Docker / Servidor PiSA

### Opción A — En tu PC ahora (sin servidor ni Docker)
Ideal para desarrollo y pruebas rápidas usando **SQLite integrado de Node 24** (`file:./data/pisa.sqlite`) y datos simulados o endpoint JSON de SAP:

```bash
cp .env.example .env
# Define JWT_SECRET (minimo 32 caracteres) y SEED_DEFAULT_PASSWORD (minimo 12 caracteres).
npm install
npm run dev
```

- **Web**: http://localhost:5173
- **API Health**: http://localhost:3001/health
- **Swagger OpenAPI**: http://localhost:3001/api/docs
- **Usuarios iniciales**: `operador` y `texcoco`; la contraseña se define con `SEED_DEFAULT_PASSWORD` y solo se usa al crear cuentas en una base de datos vacía.
- **Entregas simuladas de prueba** (`SAP_PROVIDER=mock`): `0080412377`, `0080412380`, `0080412385` (IMSS), `0080412401`, `0080412405` (Bienestar) y `0080412499` (otra planta, para probar bloqueo).

### Opción B — Self-hosted en tu PC (Docker Desktop) o en servidor de PiSA
Levanta exactamente **3 contenedores** (`postgres` + `api` NestJS + `web` Nginx), sin instalar los ~12 contenedores de Supabase:

```bash
cp infra/env/.env.production.example .env
# Define POSTGRES_PASSWORD, JWT_SECRET, SEED_DEFAULT_PASSWORD, CORS_ORIGIN y credenciales SAP CPI
docker compose up --build -d
```

- **Web y proxy API**: `http://localhost:8080` (o `${WEB_PORT}`)
- **Health**: `http://localhost:8080/health`
- **Swagger OpenAPI**: `http://localhost:8080/api/docs`

> **Importante (tu PC vs. servidor de PiSA):** montar Docker Desktop en tu PC sirve para validar el entorno completo, pero en operación real de andenes un servidor/VM de PiSA aporta disponibilidad 24/7 (sin apagados ni suspensión), conectividad directa/IP autorizada hacia SAP CPI sin depender de VPN personal, HTTPS/TLS interno detrás de proxy corporativo y respaldos automáticos diarios con `infra/scripts/backup-postgres.sh` o `backup-postgres.ps1`. Consulta [infra/README.md](infra/README.md).

---

## Conectar el endpoint JSON real de SAP CPI
1. Configura en `.env`:
   - `SAP_PROVIDER=cpi` (también se acepta `http` como alias)
   - `SAP_ENDPOINT_URL=<url del endpoint CPI>`
   - `SAP_HTTP_METHOD=GET` (o `POST`) y `SAP_DELIVERY_PARAM=entrega`
   - Autenticación: `SAP_AUTH_TYPE=bearer|basic|apikey` y su credencial correspondiente.
   - Resiliencia/caché: `SAP_TIMEOUT_MS=10000`, `SAP_MAX_RETRIES=2`, `SAP_CACHE_TTL_MS=30000`.
2. Ajusta los nombres de propiedades del JSON real en un único archivo: `apps/api/src/sap/sap.mapper.ts`.

## Pruebas y compilación
```bash
npm test
npm run build
```
