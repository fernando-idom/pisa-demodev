# Guía operativa e infraestructura — PiSA Texcoco (V1)

Esta carpeta contiene la configuración mínima para operar el **Gestor de Impresión de Documentos** de **PiSA Texcoco** (IMSS e IMSS-Bienestar) sin dependencias innecesarias.

## 1. Ejecución en tu PC ahora (sin servidor ni Docker)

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
   - **SQLite local**: `./data/pisa.sqlite` (se crea y siembra automáticamente al iniciar).

---

## 2. Self-hosted en tu PC con Docker Desktop (o servidor Linux/Windows)

Usa exactamente la misma topología pensada para producción, pero contenida en **solo 3 contenedores** (sin instalar la pila completa de ~12 contenedores de Supabase):

| Servicio | Imagen / Base | Función |
| :--- | :--- | :--- |
| `postgres` | `postgres:16-alpine` | Base de datos persistente (`pgdata`: usuarios, direcciones alternas, representantes por turno y bitácora `print_logs`). |
| `api` | `apps/api/Dockerfile` (Node 24 + NestJS + Prisma + `pdfme`) | Lógica de reglas, integración SAP CPI, generación/consolidación de PDF y OpenAPI (`/api/docs`). |
| `web` | `apps/web/Dockerfile` (Nginx 1.27 Alpine) | Sirve la SPA compilada de React/Vite y proxea `/api/*` y `/health` hacia `api:3001`. |

### Pasos de arranque
1. Copia la plantilla de producción a `.env` en la raíz del proyecto:
   - Bash / macOS / Git Bash:
     ```bash
     cp infra/env/.env.production.example .env
     ```
   - PowerShell:
     ```powershell
     Copy-Item infra\env\.env.production.example .env
     ```
2. Edita `.env` y define como mínimo:
   - `POSTGRES_PASSWORD`, `JWT_SECRET` (mínimo 32 caracteres) y `SEED_DEFAULT_PASSWORD` (mínimo 12 caracteres).
   - `SEED_DEFAULT_PASSWORD` se usa solo para crear las cuentas iniciales cuando la base de datos está vacía; no reutilices una contraseña de otro sistema.
   - `CORS_ORIGIN` (ej. `http://localhost:8080` en tu PC, o `https://impresion-texcoco.pisa.local` en servidor).
   - `SAP_PROVIDER=cpi` y credenciales (`SAP_ENDPOINT_URL`, `SAP_AUTH_*`), o `SAP_PROVIDER=mock` si solo validarás flujo local en Docker Desktop.
3. Construye y levanta los 3 contenedores:
   ```bash
   docker compose up --build -d
   ```
4. Verifica el estado:
   - Web: `http://localhost:8080` (o el puerto configurado en `WEB_PORT`).
   - Health: `http://localhost:8080/health`
   - Swagger OpenAPI: `http://localhost:8080/api/docs`
   - Estado de servicios: `docker compose ps`

---

## 3. Limitaciones de montarlo en tu PC vs. servidor de PiSA

Aunque Docker Desktop en tu PC ejecuta exactamente los mismos 3 contenedores que en servidor, hay 4 diferencias operativas críticas antes de pasar a operación real en andenes:

1. **Disponibilidad continua (24/7)**:
   - *En tu PC*: si apagas, suspendes, cierras la tapa o reinicias por actualizaciones de Windows, los andenes de **PiSA Texcoco** dejan de generar e imprimir actas y relaciones de lotes.
   - *En servidor de PiSA*: corre en VM/servidor dedicado Linux o Windows Server encendido 24/7 con política `restart: unless-stopped`.
2. **Conectividad y permisos hacia SAP CPI**:
   - *En tu PC*: normalmente requiere VPN corporativa activa y reglas específicas para alcanzar `SAP_ENDPOINT_URL`; si cambia tu IP o se cae la VPN, fallan las consultas SAP.
   - *En servidor de PiSA*: cuenta con red interna directa, IP fija autorizada en SAP CPI / firewall corporativo y latencia estable.
3. **TLS / HTTPS interno y dominio corporativo**:
   - *En tu PC*: corre en HTTP plano sobre `localhost:8080` (o IP local temporal).
   - *En servidor de PiSA*: se coloca detrás de un reverse proxy interno (Nginx/Traefik/balanceador corporativo) con certificado TLS interno (ej. `https://impresion-texcoco.pisa.local`) y `CORS_ORIGIN` restringido a ese dominio.
4. **Respaldos programados de PostgreSQL**:
   - *En tu PC*: los respaldos son manuales y viven en el mismo disco del equipo.
   - *En servidor de PiSA*: programa la ejecución diaria de los scripts en `infra/scripts/` (retención por defecto: **14 días** en `infra/backups/`) y copia esa carpeta a almacenamiento externo/NAS:
     - **Linux (`cron`)**:
       ```bash
       # Ejecutar todos los dias a las 02:00 AM
       0 2 * * * cd /ruta/al/proyecto && RETENTION_DAYS=14 ./infra/scripts/backup-postgres.sh >> /var/log/pisa-backup.log 2>&1
       ```
     - **Windows Server (Programador de tareas)**:
       ```powershell
       powershell.exe -NoProfile -ExecutionPolicy Bypass -File "C:\ruta\al\proyecto\infra\scripts\backup-postgres.ps1" -RetentionDays 14
       ```

### Restaurar un respaldo (emergencia)
- Desde `.sql.gz` (Linux/Bash):
  ```bash
  gunzip -c infra/backups/pisa_print_AAAAMMDD_HHMMSS.sql.gz | docker compose exec -T postgres psql -U pisa -d pisa_print
  ```
- Desde `.zip` (PowerShell): descomprime el `.sql` y ejecútalo con `Get-Content archivo.sql -Raw | docker compose exec -T postgres psql -U pisa -d pisa_print`.
