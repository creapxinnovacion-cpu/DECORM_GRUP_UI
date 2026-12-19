# SDD-019 — DICORMS Web v5.0.0.0

## Especificación de Diseño de Software: Módulos Ventas PDF · Supervisión IA · Bodega y Compras (Ampliación)

| Campo | Valor | 
| ----- | ----- | 
| **Documento** | `SDD-019` (derivado de *Especificación Funcional y Técnica V1.2*) | 
| **Sistema** | DICORMS Web — GRUPO DECORM | 
| **Versión base actual** | `4.8.1.0` (`dicorms_backend_unificado_v4_8_1.js`) | 
| **Versión objetivo** | **`5.0.0.0`** (`dicorms_backend_unificado_v5_0_0_0.js`) | 
| **Rama Git asignada** | **`feat/v5.0.0.0-ventas-supervision-bodega`** (creada desde `main`) | 
| **Backend** | Google Apps Script unificado (ampliado de forma aditiva) | 
| **Persistencia operativa** | Libro Google Sheets actual (`DECORM_GROUP_v4.xlsx`) | 
| **Persistencia de precios** | Libro Google Sheets **independiente y restringido** (`Ventas_Precios`) | 
| **Almacenamiento PDFs** | Google Drive (privado, referenciado por `document_id`) | 
| **Motor IA** | Groq existente (`callGroqJson_` vía `PropertiesService`) | 
| **Fecha de emisión** | 2026-12-19 | 
| **Estado** | Listo para implementación en rama nueva | 

## 1. Estándar de Versionamiento y Estrategia de Ramas (Git)

### 1.1 Corrección de versión objetivo (`5.0.0.1` → `5.0.0.0`)

El documento fuente V1.2 referenciaba `5.0.0.1`. De acuerdo con el **estándar de versionamiento de aplicaciones de 4 segmentos (`MAJOR.MINOR.PATCH.BUILD`)**:

* **`MAJOR` (`5`):** Cambio mayor con 3 módulos nuevos (**Ventas PDF**, **Supervisión IA**, **Bodega/Compras ampliado**), 2 roles nuevos (`ventas`, `supervisor`), nuevo libro privado de precios y nuevas pestañas de datos.

* **`MINOR` (`0`):** Primera entrega funcional de la serie 5.x.

* **`PATCH` (`0`):** Sin correcciones posteriores al lanzamiento.

* **`BUILD` (`0`):** Build inicial de liberación (`5.0.0.0`).

> **Regla:** El lanzamiento inicial se etiqueta estrictamente como **`5.0.0.0`** (`v5.0.0.0`). Las versiones `5.0.0.1`, `5.0.0.2`, etc., se reservan únicamente para *hotfixes* o ajustes posteriores a la liberación de `5.0.0.0`.

| Componente | Antes | Nuevo (v5.0.0.0) | 
| ----- | ----- | ----- | 
| Archivo backend GAS | `dicorms_backend_unificado_v4_8_1.js` | `dicorms_backend_unificado_v5_0_0_0.js` | 
| `SCRIPT_CONFIG.VERSION` | `'4.8.1.0'` | `'5.0.0.0'` | 
| `README.md` / Frontend | `4.8.1.0` | `5.0.0.0` (solo al liberar a `main`) | 
| Tag Git de liberación | `v4.8.1.0` | `v5.0.0.0` | 

### 1.2 Rama nueva y flujo de despliegue en Vercel

La rama `main` permanece intacta en producción (despliegue automático en Vercel) hasta completar la fase de aceptación y no regresión.

**Nombre de rama asignado:** `feat/v5.0.0.0-ventas-supervision-bodega`

```
# 1. Partir desde main actualizado
git checkout main
git pull origin main

# 2. Crear la rama de implementación v5.0.0.0
git checkout -b feat/v5.0.0.0-ventas-supervision-bodega

# 3. Subir la rama para habilitar Vercel Preview Deployments aislados
git push -u origin feat/v5.0.0.0-ventas-supervision-bodega

# 4. (Opcional por submódulo, si se divide en PRs pequeños)
# feat/v5.0.0.0-fase1-sheets-drive
# feat/v5.0.0.0-fase2-ventas-pdf
# feat/v5.0.0.0-fase3-supervision-ia
# feat/v5.0.0.0-fase4-bodega-propuestas

```

**Reglas de despliegue:**

1. Respaldar el libro `DECORM_GROUP_v4.xlsx` y la versión publicada de Apps Script antes de aplicar cambios.

2. Probar `feat/v5.0.0.0-ventas-supervision-bodega` en entorno de pruebas (Vercel Preview + implementación de prueba de Apps Script).

3. Validar `27/27` pruebas unitarias existentes + nuevas pruebas de aceptación v5.0.0.0.

4. Mergear a `main` mediante Pull Request solo con aprobación explícita y crear tag `v5.0.0.0`.

5. Mantener recuperable la implementación GAS anterior (`v4.8.1.0`).

## 2. Objetivo, Alcance y Fuera de Alcance

### 2.1 Objetivo

Ampliar DICORMS Web `v4.8.1.0` con **tres módulos aditivos** conectados al mismo libro de Google Sheets y al backend unificado de Google Apps Script:

| Módulo | Responsable(s) | Propósito | 
| ----- | ----- | ----- | 
| **1. Ventas PDF** | Saira y Daniela | Subir, interpretar, corregir y validar órdenes PDF por cliente y puerta; consultar e ingresar precios de venta manuales. | 
| **2. Supervisión IA** | Enmanuel | Consultar especificaciones validadas, revisar README técnico, clasificar/ordenar por dificultad y proponer ajustes a parámetros IA. | 
| **3. Bodega y Compras (Ampliación)** | Cristian | Conservar íntegramente el sistema actual; consultar especificaciones y materiales consolidados; preparar, presentar y **resolver** propuestas individuales de compra/gasto (abastecimiento Sonsonate y Santa Ana). | 

### 2.2 Componentes existentes que se conservan sin cambios

* Frontend: React 19, Vite, Tailwind CSS v4, Recharts, jsPDF (desktop `>= 768px` y móvil-first `< 768px`).

* Backend: Google Apps Script unificado (`POST text/plain;charset=utf-8`, respaldo `GET`, Smart Polling por `CacheService` / `getVersions`).

* IA: Proxy Groq existente (`callGroqJson_` con `GROQ_API_KEY` en `PropertiesService`).

* Despliegue: Vercel desde `main`.

### 2.3 Fuera de alcance (v5.0.0.0)

* Migrar módulos actuales a una base de datos externa.

* Reemplazar Google Apps Script o el libro `DECORM_GROUP_v4.xlsx`.

* Reescribir o alterar el comportamiento de los módulos operativos actuales de Cristian.

* Permitir que la IA autorice gastos, genere salidas de inventario o active reglas/parámetros por cuenta propia.

* Control fraccional de Thinner (`CON-002`) y Wiper (`CON-003`) (permanece diferido).

## 3. Preservación del Sistema Actual (`v4.8.1.0`) e Invariantes

Todos los módulos documentados en `README.md` y construidos hasta SDD-018 permanecen **100% intactos**:

| Grupo | Módulos conservados | 
| ----- | ----- | 
| **OPERAR** | `MovimientosView` (Regla G-07, idempotencia SDD-017, ventana 60 s `_TXN`), `PuertasView` (Kanban, sprints, check `Tiene Piso`, `Config_Medidas_Puerta` 6.5 / 7.0 / 11.5 cm), `ReqMetalesView` (3 capas SDD-018, `Receta_Costeo_Puerta`), `ListasMaterialesView` (exportación PDF/CSV/TSV/WhatsApp, `Req_Pedidos` `PMT-26-NNN`), `InstaladoresView` (rebaja atómica `createBatch`). | 
| **ABASTECER / COMPRAS** | `CatalogoView` (Kardex, ciclo de vida SKU SDD-015), `ComprasView` (anti-duplicado, DTE), `CotizacionesView` (multi-proveedor, OC), `SolicitudesView` (empaquetado 6 m, rondas 70/30, SDD-014), `ConciliacionView`, `PoliticaSkuView` (Cubeta A/B), `ControlErrorView`, `MetalesPreciosView` (importación 3 niveles v4.7.1), Forecast `EMA-1.1`. | 
| **CONTROLAR** | `AprendizajeIaView` (cierre diario 18:30, `Agente_Preguntas_Aprendizaje`), `ReglasAprendidasView` (`RGL-001..015`, `Agente_Habilidades` `SKL-001`, Maestro Herrero IA), `BomValidadorView`. | 

### 3.1 Invariantes no negociables

1. **Cero salidas automáticas:** Ningún cálculo, extracción PDF o estimación de materiales de v5.0.0.0 escribe en `MOVIMIENTOSInsumosOperativo` ni altera `Catalogo!I:S`.

2. **Catálogo y Kardex únicos:** No duplicar SKUs, `Catalogo`, `MOVIMIENTOSInsumosOperativo` ni `Receta_Costeo_Puerta`.

3. **Aislamiento real de precios:** Una pestaña oculta o protegida dentro del libro operativo **no protege** los precios frente a editores del libro (Cristian). Los precios de venta viven **exclusivamente** en un segundo archivo de Google Sheets restringido a Saira, Daniela y administrador autorizado.

4. **Respeto a `RGL-015` (Tubo 4×2):** Mantener separados los SKUs de tubo 4×2 para mocheta / negro (`MET-003`) y tubo 4×2 galvanizado para marco de puerta (`MET-001` / Didelco `140618005`). Nunca fusionarlos.

5. **No regresión de pruebas:** La suite `python scripts/unit_tests_decorm.py` (`27/27`) debe seguir pasando al 100% y ampliarse con casos v5.0.0.0.

6. **Gobernanza humana:** Ningún ajuste de parámetros IA entra en vigor sin resolución explícita de `admin`. Las propuestas individuales de compra/gasto requieren resolución explícita de **Cristian** (abastecimiento Sonsonate y Santa Ana) o `admin`.

## 4. Arquitectura Técnica (`v5.0.0.0`)

### 4.1 Capas del sistema

| Capa | Componente | Responsabilidad | 
| ----- | ----- | ----- | 
| **Frontend** | React 19 + Vite + Tailwind v4 | Vistas separadas para `ventas-pdf/`, `supervision/` y `bodega-compras/` (desktop + móvil-first `< 768px`). | 
| **Servicios** | `src/services/api.js` | Transporte actual `POST text/plain;charset=utf-8` + respaldo `GET` + Smart Polling por versión de dominio. | 
| **Backend** | `dicorms_backend_unificado_v5_0_0_0.js` | Autenticación/RBAC servidor-side, carga PDF a Drive, validación, cálculos, persistencia exclusiva en Sheets y auditoría. | 
| **IA** | Groq (`callGroqJson_`) | Extracción asistida desde texto/OCR de PDF, detección de características, justificación de dificultad y propuestas de parámetros. **Sin acceso innecesario a precios.** | 
| **Datos operativos** | `DECORM_GROUP_v4.xlsx` | 14 nuevas pestañas aditivas enlazadas mediante IDs únicos. | 
| **Precios privados** | Libro Google Sheets separado (`Ventas_Precios`) | Acceso restringido a Saira, Daniela y admin autorizado. ID almacenado en `PropertiesService` (`VENTAS_PRECIOS_SHEET_ID`). | 
| **Archivos PDF** | Google Drive (carpeta privada) | Almacenamiento de PDFs originales referenciados por `document_id`. No se incrustan binarios en celdas. | 

> **Nota técnica de implementación (lectura PDF en GAS):** `callGroqJson_` consume texto estructurado (`messages`), no PDFs binarios. En `sales.interpretPdf`, el backend deberá extraer el texto del PDF guardado en Drive (p. ej., conversión temporal vía Drive API / OCR a Google Doc que se elimina tras leer, o texto extraído en cliente con fallback OCR en Drive) antes de enviarlo a Groq para estructurar JSON por cliente y puerta.

### 4.2 Estructura de frontend propuesta (`UI_REACT/src/`)

```
src/
├── views/
│   ├── ventas-pdf/
│   │   ├── VentasPdfView.jsx              # Bandeja, carga de PDF y resumen comercial
│   │   ├── InterpretarOrdenView.jsx       # Visor de extracción IA + corrección humana + precios manuales
│   │   └── ValidarPedidoView.jsx          # Validación final y liberación a Supervisión/Bodega
│   ├── supervision/
│   │   ├── SupervisorAgendaView.jsx       # Agenda filtrable/ordenable + exportación PDF
│   │   ├── DificultadPuertasView.jsx      # Clasificación Nivel 1/2/3 con razones IA
│   │   ├── ReadmeFabricacionView.jsx      # Ficha técnica README por puerta
│   │   └── PropuestasParametrosView.jsx   # Botón "Proponer ajuste de parámetros IA" + historial
│   └── bodega-compras/
│       ├── BandejaPedidosNuevosView.jsx   # Órdenes validadas por Ventas (sin precios)
│       ├── MaterialesConsolidadosView.jsx # Consolidado por puerta/cliente/agenda vs. Kardex
│       └── PropuestasCompraView.jsx       # Propuestas individuales de gasto y seguimiento de resolución
├── hooks/
│   ├── useInterpretadorPDF.js
│   ├── useSupervisorIA.js
│   └── useAbastecimientoPedidos.js
└── services/
    ├── ventasPdfApi.js
    ├── supervisionApi.js
    └── abastecimientoPedidosApi.js

```

## 5. Modelo de Datos (Google Sheets + Drive)

### 5.1 Identificadores únicos y trazabilidad

* `order_id`: identifica un pedido comercial.

* `door_id`: identifica una puerta dentro del pedido.

* `document_id`: ID del archivo PDF original en Google Drive.

* `extraction_id`: identifica una ejecución de interpretación IA.

* `proposal_id`: identifica una propuesta individual de compra/gasto.

* `approval_id`: identifica la resolución administrativa.

### 5.2 Pestañas nuevas en el libro operativo (`DECORM_GROUP_v4.xlsx`)

| Pestaña | Contenido principal | 
| ----- | ----- | 
| `Ventas_Ordenes` | Cabecera del pedido (`order_id`), cliente, responsable, fecha entrega, estado, `document_id`, hash SHA-256 anti-duplicado de PDF. | 
| `Ventas_Puertas` | Una fila por puerta (`door_id`), vinculada a `order_id` y cliente. | 
| `Ventas_Especificaciones` | Medidas originales, unidad, piso, apertura, lado de chapa, vidrio, color, chambrana, mocheta, accesorios y notas. | 
| `Ventas_Extracciones` | `extraction_id`, `document_id`, página fuente, campo, valor detectado IA, confianza y estado de revisión. | 
| `Ventas_Correcciones` | Trazabilidad de edición humana: valor original IA, valor corregido, usuario, fecha y estado. | 
| `Supervisor_Clasificacion` | `door_id`, nivel (`1`/`2`/`3`), etiqueta (`Sencilla`/`Intermedia`/`Compleja`), puntuación, justificación y versión de parámetros. | 
| `Supervisor_Propuestas_IA` | Propuestas de Enmanuel para ajustar ponderaciones o reglas IA (estado: `PROPUESTA`/`APROBADA`/`RECHAZADA`). | 
| `Supervisor_Parametros_IA` | Parámetros activos de clasificación y versiones aprobadas por `admin`. | 
| `Puertas_README` | Fichas técnicas README generadas por `door_id` y versión. | 
| `Bodega_Requerimientos` | Necesidad estimada de material por `door_id`, SKU vinculado a `Catalogo` y receta aplicada. | 
| `Bodega_Consolidados` | Material total consolidado por pedido, cliente y periodo (comparado vs. stock actual). | 
| `Gastos_Propuestas` | `proposal_id`, fecha, referencia pedido/cliente, SKU/servicio, cantidad, unidad, monto individual, proveedor, cotización/evidencia, justificación, prioridad, usuario (`Cristian`), estado. | 
| `Gastos_Resoluciones` | `approval_id`, `proposal_id`, resolución (`AVALADA` / `RECHAZADA` / `OBSERVACIONES`), comentario, administrador y fecha. | 
| `Auditoria_Nuevos_Modulos` | Bitácora de subidas, interpretaciones, correcciones, validaciones, exportaciones, propuestas, resoluciones y cambios de parámetros. | 

### 5.3 Archivo separado y restringido (`Ventas_Precios`)

* **Ubicación:** Segundo archivo de Google Sheets independiente de `DECORM_GROUP_v4.xlsx`.

* **Acceso Google Drive:** Exclusivamente Saira, Daniela y administrador autorizado (sin compartir con Cristian ni Enmanuel).

* **Conexión GAS:** `SpreadsheetApp.openById(PropertiesService.getScriptProperties().getProperty('VENTAS_PRECIOS_SHEET_ID'))`.

* **Contenido:** `door_id`, `order_id`, precio manual de venta, moneda, notas comerciales, usuario, `updated_at`.

* **Regla estricta:** Ningún endpoint general ni respuesta de `supervision.*`, `supply.*` o `exports.supervisorPdf`/`exports.supplyPdf` puede consultar o devolver datos de este archivo.

### 5.4 Nuevos dominios en Smart Polling (`getDomainForEntity_`)

Agregar dominios aditivos en `CacheService`:

* `ventas` → `Ventas_Ordenes`, `Ventas_Puertas`, `Ventas_Especificaciones`, `Ventas_Extracciones`, `Ventas_Correcciones`.

* `supervision` → `Supervisor_Clasificacion`, `Supervisor_Propuestas_IA`, `Supervisor_Parametros_IA`, `Puertas_README`.

* `gastos` → `Bodega_Requerimientos`, `Bodega_Consolidados`, `Gastos_Propuestas`, `Gastos_Resoluciones`.

## 6. Usuarios, Roles (RBAC) y Matriz de Permisos

Se extienden `ROLE_PERMISSIONS` y `_USERS` agregando los perfiles **`ventas`** (Saira, Daniela) y **`supervisor`** (Enmanuel), manteniendo sin cambios los permisos vigentes de `admin`, `compras`, `bodega`, `taller` y `lectura`.

| Acción | Saira (`ventas`) | Daniela (`ventas`) | Enmanuel (`supervisor`) | Cristian (`bodega`/`compras` + dev) | `admin` | 
| ----- | ----- | ----- | ----- | ----- | ----- | 
| Subir PDF | Sí | Sí | No | No | Sí | 
| Corregir extracción | Sí | Sí | No | No | Sí | 
| Validar pedido | Sí | Sí | No | No | Sí | 
| Ver especificaciones | Sí | Sí | Sí | Sí | Sí | 
| Ver precios de venta | Sí | Sí | **No** | **No** | Según permiso | 
| Ingresar precios manuales | Sí | Sí | **No** | **No** | Según permiso | 
| Ver dificultad / README | Consulta | Consulta | Sí | Sí | Sí | 
| Proponer parámetros IA | No | No | Sí | No | Sí | 
| Activar parámetros IA | No | No | No | No | **Sí** | 
| Ver materiales consolidados | Consulta | Consulta | Consulta | Sí | Sí | 
| Preparar propuesta de gasto | No | No | No | Sí | Sí | 
| Resolver propuesta de gasto | No | No | No | **Sí** | **Sí** | 
| Desarrollo del sistema | No | No | No | Sí | Según gobierno | 

**Notas de seguridad:**

* El rol **nunca** se acepta desde el cliente React; siempre se obtiene del token firmado verificado en Apps Script (`verifyTokenAndAuthorize_`).

* El acceso técnico de Cristian al código fuente no otorga acceso al archivo restringido `Ventas_Precios` ni a los PDFs originales con importes comerciales. Por su rol operativo abasteciendo **Sonsonate y Santa Ana**, sí está habilitado para **resolver** propuestas individuales de compra/gasto (siempre con trazabilidad en `Gastos_Resoluciones` y `Auditoria_Nuevos_Modulos`).

* Los secretos (`GROQ_API_KEY`, `VENTAS_PRECIOS_SHEET_ID`, `VENTAS_PDF_FOLDER_ID`) viven únicamente en `PropertiesService`.

## 7. Diseño Funcional por Módulo

### 7.1 Módulo 1 — Ventas: interpretación de PDF (`sales.*`)

**Flujo:**

1. Saira o Daniela carga una orden PDF → Apps Script guarda el original en Drive privado y registra `document_id` (validando hash para advertir duplicados).

2. Se extraen todas las páginas (texto, tablas, notas e imágenes vía OCR) y Groq propone datos separados por cliente, pedido y puerta.

3. La interfaz presenta los campos para revisión humana con trazabilidad en `Ventas_Correcciones`.

4. **Regla anti-alucinación:** Si medida, tubo, bisagra, chambrana o descuento no aparece o es ilegible/contradictorio, se marca **`PENDIENTE DE CONFIRMACIÓN`**. La IA nunca inventa especificaciones.

5. Saira o Daniela valida la orden → se habilita para Supervisión y Bodega/Compras.

**Campos obligatorios a extraer:**

* **Cliente:** nombre, ubicación, fecha de entrega, responsable comercial, referencia del PDF.

* **Pedido:** `order_id`, número de puertas, tipo de pedido, estado, notas generales.

* **Puerta:** `door_id`, tipo, modelo, alto, ancho, unidad, lado de chapa, sentido de apertura.

* **Acabados:** piso, vidrio, color, tipo de pintura y acabado.

* **Diseño:** chambrana (`ninguna` / `frontal` / `doble` / `en L`), mocheta, colochos, forjados, doble hoja, ventanal, refuerzos.

* **Accesorios:** cerradura cromada/digital, manillón, haladera, bisagras y cantidades.

* **Observaciones:** descuadres, condiciones especiales, notas de instalación y referencias fotográficas.

### 7.2 Módulo 2 — Supervisión inteligente (`supervision.*`)

* **Acceso:** Solo lectura sobre pedidos validados (sin editar especificaciones ni ver precios). Permite ordenar por fecha de entrega, cliente, responsable y dificultad, y exportar agenda individual, por cliente o general en PDF **sin precios**.

* **Clasificación de dificultad (recomendación IA, no orden automática):**

  * **Nivel 1 — Sencilla:** diseño estándar, medidas habituales y pocas particularidades.

  * **Nivel 2 — Intermedia:** mocheta, chambrana frontal, medidas especiales o acabado con trabajo adicional.

  * **Nivel 3 — Compleja:** chambrana doble o en L, forjados, colochos, doble hoja, ventanales abatibles, refuerzos o múltiples condiciones especiales.

  * Cada clasificación expone las razones que elevaron o redujeron el nivel.

* **Mejora continua gobernada:** Botón *"Proponer ajuste de parámetros IA"* → registra en `Supervisor_Propuestas_IA`. Solo `admin` puede aprobar y publicar una nueva versión en `Supervisor_Parametros_IA`.

### 7.3 README técnico por puerta y reglas dimensionales

Cada puerta validada genera una ficha en `Puertas_README` (guía técnica, no sustituye la revisión del maestro de taller):

* Cliente, `order_id`, `door_id`, modelo y fecha de entrega.

* Alto y ancho originales con unidad y procedencia.

* **Separación obligatoria de alto y ancho:** condición de piso (`sí` / `no` / `pendiente`), descuento de alto, descuento de ancho, motivo/regla y medida final resultante.

* **Reutilización directa de v4.8.1.0:** se conservan `Tiene Piso` y los parámetros de `Config_Medidas_Puerta` (`6.5 cm` con piso, `7.0 cm` sin piso y `11.5 cm` para tubo). No se amplían al ancho por inferencia sin regla aprobada. Notas particulares (p. ej., descuento de cerámica) se marcan como excepciones por validar.

* Chambrana/mocheta y dimensiones, accesorios, pintura, vidrio, refuerzos, observaciones y advertencias.

**Casos de referencia obligatorios en pruebas del interpretador:**

1. Puerta con chambrana en L y pared de 7 cm (detectar tipo, espesor, ventanal abatible y revisión dimensional).

2. Puertas con chambrana frontal y cubierta exterior en lámina.

3. Puertas personalizadas con ventanal separado (distinguir ancho total, hoja y ventanal).

4. Puerta de doble hoja y elementos decorativos (accesorios por hoja y refuerzos).

5. Puerta expuesta al salitre (advertencia de galvanizado/anticorrosivo conforme a `RGL-009`).

### 7.4 Módulo 3 — Bodega y Compras: ampliaciones para Cristian (`supply.*`)

Funciones **100% aditivas** sobre los módulos actuales:

* Bandeja de órdenes validadas por Ventas (sin precios).

* Consulta de README, dificultad, cerraduras/herrajes, metales y láminas por puerta/cliente.

* Consolidado de materiales por puerta, cliente y agenda general, comparado contra `Catalogo` y stock actual (`MOVIMIENTOSInsumosOperativo`).

* Detección de faltantes y exportación de informes técnicos **sin precios**.

* **Referencias técnicas separadas (vincular a SKUs existentes sin duplicar):**

  * `Tubo 4×2` para mocheta / negro (`MET-003`) — **nunca fusionar** con el galvanizado (`RGL-015`).

  * `Tubo 4×2` galvanizado para marco de puerta (`MET-001` / Didelco `140618005`).

  * `Tubo 3×1`, `Tubo 1 pulgada`, `Varilla 3/8`, `Lámina 2×1`, `Lámina 4×9 pies`.

  * `Bisagra 5/8×4` (puertas grandes) y `Bisagra 3/4×5` (bisagra pequeña).

* **Cálculo de materiales:** Exclusivamente mediante recetas y despieces aprobados (`BOM_Puertas` / `Receta_Costeo_Puerta`). Groq no inventa metros, cortes ni desperdicios.

### 7.5 Flujo de propuestas individuales de compra y gasto

Cristian **prepara, presenta y puede resolver** cada propuesta de manera individual —por ser el responsable de abastecer **Sonsonate y Santa Ana**—, al igual que `admin` (aprobar un proyecto/consolidado no aprueba automáticamente sus renglones). Toda resolución queda auditada en `Gastos_Resoluciones`.

**Máquina de estados:**
`BORRADOR` → `PRESENTADA` → `EN REVISIÓN` → (`AVALADA` | `RECHAZADA` | `OBSERVACIONES` → `REENVIADA` → `EN REVISIÓN`)

**Datos obligatorios:** `proposal_id`, fecha, pedido/cliente/necesidad operativa, SKU/material/servicio, cantidad, unidad, monto individual, proveedor, cotización/evidencia, justificación, prioridad, usuario (`Cristian`), resolución, comentario, fecha e historial. Un cambio de monto, proveedor, material o alcance invalida el aval y exige nueva revisión.

## 8. Contrato de API en Apps Script (`v5.0.0.0`)

Todas las rutas de escritura exigen `requestId`/`operation_id` para idempotencia, validan transiciones de estado en servidor y registran evento en `Auditoria_Nuevos_Modulos`.

| Acción | Perfil permitido | Responsabilidad | 
| ----- | ----- | ----- | 
| `sales.uploadPdf` | `ventas`, `admin` | Guardar PDF en Drive privado y registrar `document_id` (alerta de duplicado por hash). | 
| `sales.interpretPdf` | `ventas`, `admin` | Extraer contenido por página e invocar Groq para estructurar cliente/pedido/puerta. | 
| `sales.getExtraction` | `ventas`, `admin` | Consultar extracción IA y página fuente. | 
| `sales.correctExtraction` | `ventas`, `admin` | Guardar correcciones humanas con trazabilidad en `Ventas_Correcciones`. | 
| `sales.validateOrder` | `ventas`, `admin` | Validar orden y habilitarla en Supervisión y Bodega/Compras. | 
| `sales.getDoorPrices` / `sales.saveDoorPrice` | `ventas`, `admin` | Leer/guardar precios en el archivo restringido `Ventas_Precios`. | 
| `supervision.getAgenda` | `supervisor`, `admin` | Consultar agenda técnica validada (sin precios). | 
| `supervision.classifyDifficulty` | `supervisor`, `admin` | Calcular nivel `1`/`2`/`3` mediante reglas + Groq con justificación. | 
| `supervision.getReadme` | `supervisor`, `compras`, `bodega`, `admin` | Generar/consultar README técnico por `door_id`. | 
| `supervision.proposeParameterAdjustment` | `supervisor`, `admin` | Crear propuesta en `Supervisor_Propuestas_IA`. | 
| `admin.resolveParameterProposal` | `admin` | Aprobar/rechazar y publicar nueva versión en `Supervisor_Parametros_IA`. | 
| `supply.getTechnicalOrders` | `compras`, `bodega`, `admin` | Consultar especificaciones validadas para Cristian (sin precios). | 
| `supply.getMaterialRequirements` | `compras`, `bodega`, `admin` | Calcular materiales por puerta/cliente desde recetas aprobadas. | 
| `supply.getConsolidatedMaterials` | `compras`, `bodega`, `admin` | Consolidar por SKU/periodo y comparar contra stock actual. | 
| `supply.prepareExpenseProposal` | `compras`, `bodega`, `admin` | Crear/reenviar propuesta individual en `Gastos_Propuestas`. | 
| `admin.resolveExpenseProposal` *(o alias `supply.resolveExpenseProposal`)* | `compras`, `bodega` (Cristian), `admin` | Registrar `AVALADA`, `RECHAZADA` u `OBSERVACIONES` en `Gastos_Resoluciones` (abastecimiento Sonsonate y Santa Ana). | 
| `exports.salesPdf` | `ventas`, `admin` | Generar PDF comercial (con precios) individual, por cliente, Saira/Daniela o general. | 
| `exports.supervisorPdf` | `supervisor`, `admin` | Generar PDF técnico/README/agenda por dificultad **sin precios**. | 
| `exports.supplyPdf` | `compras`, `bodega`, `admin` | Generar PDF de materiales, consolidado, faltantes o propuesta **sin precios**. | 

## 9. Criterios de Aceptación y No Regresión

* **Ventas:** Saira y Daniela pueden subir PDFs, corregir campos, validar y gestionar precios manuales; PDF con varios clientes/puertas se separa correctamente; campos dudosos se marcan `PENDIENTE DE CONFIRMACIÓN`; PDF duplicado genera advertencia.

* **Supervisión:** Enmanuel visualiza especificaciones, dificultad y README; no puede editar pedidos validados, activar parámetros IA ni acceder a precios en UI/API/PDF.

* **Bodega/Compras:** Cristian conserva todas las funciones de `v4.8.1.0`; consulta pedidos técnicos y consolidados; los dos tubos `4×2` permanecen separados (`RGL-015`); cero salidas automáticas de inventario; puede crear **y resolver** propuestas de gasto para Sonsonate y Santa Ana.

* **Autorización:** **Cristian** (abastecimiento Sonsonate y Santa Ana) y `admin` resuelven propuestas de gasto individualmente; solo `admin` activa parámetros IA; `OBSERVACIONES` permite reenvío; `RECHAZADA` no puede ejecutarse; cambios de monto/proveedor/alcance exigen nueva revisión.

* **No regresión (`27/27`):** `python scripts/unit_tests_decorm.py` en verde cubriendo SDD-017, costeo 3 capas SDD-018, `ListasMaterialesView`, instaladores atómicos, compras/forecast/conciliación, Agente Guardián y móvil-first.

## 10. Plan de Implementación por Fases

| Fase | Entrega en rama `feat/v5.0.0.0-ventas-supervision-bodega` | Criterio de salida | 
| ----- | ----- | ----- | 
| **1. Preparación** | Crear 14 pestañas nuevas, encabezados, IDs, libro separado `Ventas_Precios`, carpeta privada Drive y `PropertiesService` (`VENTAS_PRECIOS_SHEET_ID`, `VENTAS_PDF_FOLDER_ID`). | Estructura creada sin alterar hojas existentes. | 
| **2. Ventas PDF** | Endpoints `sales.*`, vistas `ventas-pdf/`, lectura OCR/Groq y precios en archivo aislado. | Pruebas con PDFs reales y aislamiento verificado de precios. | 
| **3. Supervisión** | Endpoints `supervision.*`, `admin.resolveParameterProposal`, clasificación 1/2/3, README y vistas `supervision/`. | Enmanuel solo consulta y propone; no edita ni activa. | 
| **4. Bodega** | Endpoints `supply.*`, vistas `bodega-compras/`, consolidado contra `Catalogo` sin tocar stock. | SKUs vinculados (sin duplicar `4×2`); 0 salidas automáticas. | 
| **5. Propuestas** | Flujo individual `Gastos_Propuestas` / `Gastos_Resoluciones` con 3 resoluciones. | Cristian (Sonsonate/Santa Ana) y `admin` resuelven individualmente con auditoría. | 
| **6. Exportaciones** | `exports.salesPdf`, `exports.supervisorPdf`, `exports.supplyPdf` con filtrado por perfil. | Pruebas automáticas de exclusión de precios en PDF. | 
| **7. Liberación** | Suite `27/27` + pruebas v5.0.0.0, respaldo, merge PR a `main`, tag `v5.0.0.0`. | Aceptación firmada y versión `v4.8.1.0` recuperable. | 
