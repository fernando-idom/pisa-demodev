# Sistema de Diseño — Gestor de Impresión PiSA Texcoco

- **Modo**: **Operate** (aplicación operativa de andén/almacén con escáner de códigos de barras e impresora). La escaneabilidad, la velocidad de captura y la prevención de errores están por encima de la ornamentación.
- **Alcance V1**: Exclusivo para **PiSA Texcoco** y clientes **IMSS** / **IMSS-Bienestar**. Pantallas: `Login`, `Imprimir entrega` y `Tablas de mantenimiento` (`Direcciones alternas` + `Representantes por turno`).

## Paleta de Tokens (`apps/web/src/index.css`)
- **Marca y acciones**: `--pisa-azul` / `--primary` (`#00559D`), `--primary-hover` (`#004078`), `--pisa-celeste` (`#2EAFFF`), `--pisa-hielo` (`#E0F5FC`), `--ring` (`#0077CC`).
- **Superficies y texto**: `--sidebar` (`#003B70`), `--sidebar-active` (`#00559D`), `--sidebar-muted` (`#BFE3FA`), `--background` (`#F4F6FA`), `--card` (`#FFFFFF`), `--card-header` (`#F8FAFD`), `--secondary` (`#E6F2FA`), `--accent` (`#E0F5FC`), `--foreground` (`#0F1B2D`), `--muted-foreground` (`#55617A`).
- **Bordes**: `--border` (`#DAE1EC`, divisores) y `--input-border` (`#7A869A`, bordes de controles interactivos >= 3:1 WCAG AA).
- **Estados semánticos**: `--success` (`#1C7A4C`), `--warning` (`#F28C00` / `--warning-text` `#8A4700`), `--destructive` (`#C8261B`), más variantes `*-subtle`, `*-border` y `*-text`.

## Tipografía
- **UI**: `Atkinson Hyperlegible Next` (pesos 400, 500, 600, 700), base `14px`.
- **Datos técnicos**: `Atkinson Hyperlegible Mono` (pesos 400, 600, 700, `tabular-nums`) para entregas, claves, lotes, folios, sellos y huellas SHA-256 (evita confusión `0/O` y `1/l/I`).
- **Escala**: `h1` `28px/700`, `h2` `20px/700`, `h3` `17px/700`, `body` `14px/400`, `sm` `13px/400`.

## Reglas de Componentes
- **Hexágono PiSA (`StatusHex` / `StatusBadge`)**: único elemento expresivo para estados (`success`, `primary`, `warning`, `destructive`, `inactive`), siempre acompañado de texto.
- **Botones (`Button`)**: alturas estandarizadas `sm` (`36px`), `default` (`40px`), `lg` (`44px`, mínimo táctil recomendado), `xl` (`52px`, captura principal de escáner). Un único botón sólido primario por vista.
- **Diálogos y confirmaciones**: `<dialog>` nativo (`showModal()`, `closedby="closerequest"`); errores de validación/API siempre dentro del diálogo; borrados y cambios de apoderado legal requieren confirmación explícita.
