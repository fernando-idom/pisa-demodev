# Guía operativa e infraestructura — PiSA Texcoco (V1)

El destino del **Gestor de Impresión de Documentos** es Google Cloud, conforme al [diagrama de arquitectura](../docs/arquitectura-pisa-google-cloud.drawio). Los recursos de nube y la conectividad descritos aquí son objetivos: **todavía no están aprovisionados ni validados por este repositorio**.

## 1. Arquitectura objetivo en Google Cloud

| Componente | Diseño previsto |
| :--- | :--- |
| Entornos | Proyectos DEV, QA y PRD separados, con red, bases de datos y secretos propios. `northamerica-south1` (México) es candidata, sujeta a aprobación y disponibilidad. |
| Entrada | Red corporativa conectada por Cloud VPN / Interconnect a un Application Load Balancer interno con HTTPS y serverless NEGs. El balanceador envía `/api/*`, `/health` y `/health/*` a la API; el resto a la Web. |
| Aplicación | Servicios Cloud Run separados para Web y API, con ingreso interno. La Web sirve React/Vite con Nginx; la API ejecuta NestJS y genera los PDF de forma síncrona. |
| Datos | Cloud SQL for PostgreSQL 16 con IP privada por entorno. En PRD se prevén alta disponibilidad regional, respaldos y recuperación PITR sujetos a la política aprobada. |
| SAP | La API consulta SAP BTP Cloud Integration; CPI orquesta las consultas de lectura a EWM y ECC. Si CPI es público y exige una IP fija, se prevén Direct VPC egress con `all-traffic` y Cloud NAT; si es privado, se requiere una ruta privada acordada. |
| Seguridad | Secret Manager para credenciales y JWT; cuentas de servicio e IAM con permisos mínimos. La autorización JWT actual de la aplicación es independiente de IAM. |
| Entrega y observabilidad | Artifact Registry y promoción de imágenes por digest; Azure DevOps aparece en el diagrama como referencia externa para CI/CD, aún por adaptar. Cloud Logging y Cloud Monitoring son objetivos de operación. |

Los PDF se entregan al navegador y se imprimen en planta; Google Cloud no controla directamente las impresoras. Cloud Storage para recursos de plantillas y Cloud Tasks con un worker para lotes son propuestas **no integradas**. Zebra/GS1, diseñador visual, roles detallados, OAuth para SAP y los endpoints `/health/live` y `/health/ready` también están pendientes.

### Antes de desplegar

1. Acordar proyectos, región, facturación, cuotas, DNS y certificados internos; configurar y probar las rutas de red corporativa, la VPC, Cloud SQL y SAP con los responsables de PiSA.
2. Configurar el balanceador y el ingreso interno de ambos servicios. IAM y el ingreso de red son controles distintos: el JWT propio de la aplicación no es un token de invocación IAM de Cloud Run. Definir y aprobar cómo invocará el balanceador a los servicios sin habilitar entrada pública; no asumir que la red privada sustituye la autorización de la aplicación.
3. Las imágenes se construyen con `package-lock.json`. La imagen de API escucha en `PORT` y **ya no ejecuta `prisma db push` al arrancar**. La imagen Web predeterminada usa `PORT` y depende del balanceador para enrutar la API; el destino `local` conserva el proxy de Compose. Las migraciones versionadas viven en `apps/api/prisma/migrations/` y se aplican con `prisma migrate deploy` (o con el destino `migrate` de `apps/api/Dockerfile` como trabajo independiente antes del despliegue), siempre con respaldo y plan de reversa.
4. Configurar en Cloud Run `DATABASE_URL` para Cloud SQL y `SAP_PROVIDER` explícito (`mock`, `cpi` o `http`); la API rechaza una base no PostgreSQL o un proveedor ausente/desconocido cuando `K_SERVICE` está definido. Usar `mock` solo en ambientes autorizados de prueba. La API aún no valida al arrancar las credenciales de CPI: definir y probar el contrato y la autenticación real antes de QA/PRD.
5. Inyectar `DATABASE_URL`, `JWT_SECRET`, `SEED_DEFAULT_PASSWORD` cuando corresponda y credenciales SAP desde Secret Manager; conceder a la identidad del servicio acceso mínimo a los secretos necesarios. Configurar `CORS_ORIGIN` y el resto de parámetros por entorno. Las versiones de secretos expuestas como variables se resuelven al iniciar la instancia; planificar su rotación.
6. El arranque actual inserta usuarios, representantes y direcciones de ejemplo cuando sus tablas están vacías, y puede repetirse en varias instancias. Antes de PRD, definir y probar una inicialización controlada y concurrente, y validar o sustituir esos datos con PiSA. No utilizar los valores de ejemplo como datos operativos.
7. Limitar escalado y conexiones de Prisma según la capacidad de Cloud SQL; probar latencia, lotes y límites de tiempo de generación de PDF. La caché SAP es local a cada instancia. `/health` informa la configuración, pero no verifica la conectividad con la base ni SAP.
8. Definir RPO/RTO, retención y pruebas de restauración de Cloud SQL; la alta disponibilidad regional no cubre por sí sola un desastre regional. Configurar alertas, revisar datos sensibles en logs y ensayar la contingencia ante fallas de red, nube o SAP. El middleware HTTP actual registra la URL solicitada, que puede incluir números de entrega; acordar su protección y retención antes de producción.
9. Auditar dependencias y atender los hallazgos antes de liberar. Promover imágenes aprobadas DEV → QA → PRD por digest, después de pruebas funcionales con SAP QA, revisión de PDF, impresión física y aprobación de Calidad.

Referencias oficiales: [contrato de contenedores de Cloud Run](https://cloud.google.com/run/docs/container-contract), [ingreso de Cloud Run](https://cloud.google.com/run/docs/securing/ingress), [balanceador interno con Cloud Run](https://cloud.google.com/load-balancing/docs/l7-internal/setting-up-l7-internal-serverless) y [secretos en Cloud Run](https://cloud.google.com/run/docs/configuring/services/secrets).

---

## 2. Ejecución en tu PC (sin servidor ni Docker)

Ideal para desarrollo, pruebas de impresión y validación de plantillas directamente en tu equipo:

1. Asegúrate de tener **Node.js 24** (usa `node:sqlite` integrado, no requiere instalar PostgreSQL ni servicios externos).
2. Copia `.env.example` a `.env` si aún no existe y define `JWT_SECRET` (mínimo 32 caracteres) y `SEED_DEFAULT_PASSWORD` (mínimo 12 caracteres). La contraseña solo se usa para crear las cuentas iniciales cuando la base de datos está vacía. Ajusta también `SAP_PROVIDER`:
   - `SAP_PROVIDER=mock` para usar entregas simuladas de PiSA Texcoco (`0080412377`, `0080412380`, etc.).
   - `SAP_PROVIDER=cpi` (o `http`) + `SAP_ENDPOINT_URL` si quieres probar contra un endpoint JSON real de SAP desde tu PC.
3. Instala dependencias y arranca:
   ```bash
   npm install
   npm run dev
   ```
4. Accesos locales:
   - **Web (Vite)**: http://localhost:5173
   - **API / Health**: http://localhost:3001/health
   - **Swagger OpenAPI**: http://localhost:3001/api/docs
   - **SQLite local**: `apps/api/data/pisa.sqlite` al usar `npm run dev` desde la raíz (se crea y siembra automáticamente al iniciar). Una ruta relativa de `DATABASE_URL` se resuelve desde el directorio de trabajo de la API.

---

## 3. Pruebas locales con Docker Compose

Esta topología de tres contenedores permite probar PostgreSQL en tu equipo. No es el despliegue previsto para Google Cloud.

| Servicio | Imagen / Base | Función |
| :--- | :--- | :--- |
| `postgres` | `postgres:16-alpine` | Base de datos persistente (`pgdata`: usuarios, direcciones alternas, representantes por turno y bitácora `print_logs`). |
| `api` | `apps/api/Dockerfile` (Node 24 + NestJS + Prisma + `pdfme`) | Lógica de reglas, integración SAP CPI, generación/consolidación de PDF y OpenAPI (`/api/docs`). |
| `web` | `apps/web/Dockerfile` (Nginx 1.27 Alpine) | Sirve la SPA compilada de React/Vite y proxea `/api/*` y `/health` hacia `api:3001`. |

### Pasos de arranque
1. Si aún no existe `.env`, copia la plantilla local a la raíz del proyecto. El archivo conserva el nombre histórico `.env.production.example`, pero no configura Google Cloud. Si ya existe `.env`, conserva su contenido y adapta los valores sin sobrescribirlo:
   - Bash / macOS / Git Bash:
     ```bash
     if [ ! -e .env ]; then cp infra/env/.env.production.example .env; fi
     ```
   - PowerShell:
     ```powershell
     if (-not (Test-Path .env)) { Copy-Item infra\env\.env.production.example .env }
     ```
2. Edita `.env` y define como mínimo:
   - `POSTGRES_PASSWORD`, `JWT_SECRET` (mínimo 32 caracteres) y `SEED_DEFAULT_PASSWORD` (mínimo 12 caracteres). Para `POSTGRES_PASSWORD`, utiliza una contraseña aleatoria fuerte con caracteres alfanuméricos: Compose la inserta directamente en una URL de PostgreSQL.
   - `SEED_DEFAULT_PASSWORD` se usa solo para crear las cuentas iniciales cuando la base de datos está vacía; no reutilices una contraseña de otro sistema.
   - `CORS_ORIGIN` (por ejemplo, `http://localhost:8080` en tu PC).
   - `SAP_PROVIDER=mock` para pruebas locales, o `SAP_PROVIDER=cpi` y credenciales (`SAP_ENDPOINT_URL`, `SAP_AUTH_*`) para probar una integración autorizada.
   - Revisa `EMISSION_PLACE`, `REPRESENTATIVE_PHONE` y `REPRESENTATIVE_EMAIL` si los datos predeterminados de las cartas no corresponden a la operación.
3. Construye y levanta los 3 contenedores:
   ```bash
   docker compose up --build -d
   ```
4. Verifica el estado:
   - Web: `http://localhost:8080` (o el puerto configurado en `WEB_PORT`).
   - Health: `http://localhost:8080/health`
   - Swagger OpenAPI: `http://localhost:8080/api/docs`
   - Estado de servicios: `docker compose ps`

En Compose, el servicio temporal `migrate` (destino `migrate` de `apps/api/Dockerfile`) ejecuta `prisma migrate deploy` contra PostgreSQL antes de iniciar la API. En Google Cloud, ejecuta ese paso como Cloud Run Job o etapa de CI/CD independiente del arranque del servicio.

Las cuentas, representantes y direcciones iniciales son datos de ejemplo. Antes de emitir documentos reales, PiSA debe revisar y sustituir los datos aplicables, confirmar los contactos y validar las reglas pendientes de canje descritas en [la documentación técnica](../docs/TECHNICAL.md).

---

## 4. Respaldos del PostgreSQL local de Compose

Los scripts `infra/scripts/backup-postgres.sh` y `infra/scripts/backup-postgres.ps1` respaldan exclusivamente el servicio `postgres` de Docker Compose en `infra/backups/`, con retención predeterminada de 14 días. **No respaldan ni restauran Cloud SQL**. Para Google Cloud se requiere configurar y probar los respaldos administrados y PITR por separado.

### Restaurar un respaldo local
Los respaldos incluyen sentencias `--clean --if-exists`: restaurar puede eliminar y reemplazar objetos existentes. Verifica primero el archivo, el destino y las credenciales; prueba el procedimiento en una base aislada. Sustituye `pisa` y `pisa_print` si configuraste otros valores.

- Desde `.sql.gz` (Linux/Bash):
  ```bash
  gunzip -c infra/backups/pisa_print_AAAAMMDD_HHMMSS.sql.gz | docker compose exec -T postgres psql -v ON_ERROR_STOP=1 -U pisa -d pisa_print
  ```
- Desde `.zip` (PowerShell): descomprime el `.sql` y ejecútalo con `Get-Content archivo.sql -Raw | docker compose exec -T postgres psql -v ON_ERROR_STOP=1 -U pisa -d pisa_print`.
