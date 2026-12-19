# DICORMS Web — Sistema Maestro Unificado de Control Operativo, Costeo y Compras
## GRUPO DECORM · Versión `4.8.1.0` (Desktop + Móvil-First `< 768px`)

Aplicación web unificada desarrollada en **React 19, Vite, Tailwind CSS v4, Recharts y jsPDF** para la operación diaria de talleres, bodega, instaladores, compras, costeo real por puerta y gobernanza con **Agente IA (Groq)** de **GRUPO DECORM**.

Se conecta en tiempo real a Google Sheets mediante el backend unificado en Google Apps Script (`dicorms_backend_unificado_v4_8_1.js`) y se despliega automáticamente en **Vercel** desde la rama `main`.

---

## 📱 Nivel de Adaptación Responsiva (Escritorio vs. Móvil)

La aplicación mantiene **100% intacta la experiencia completa de escritorio (`>= 768px`, breakpoint `md:`)** y ofrece una **experiencia móvil-first dedicada (`< 768px`)** pensada para uso rápido en taller, bodega y obra sin scroll horizontal:

| Módulo / Vista | Escritorio (`>= 768px`) | Móvil (`< 768px`) | Nivel de Adaptación Móvil |
| :--- | :--- | :--- | :---: |
| **Navegación Global** | Sidebar lateral fijo por grupos (`OPERAR`, `ABASTECER`, `CONTROLAR`, `CONTROL DE COMPRAS`) + Header completo | Header compacto con **Lupa de Stock**, Sync, badge de rol y botón **Más** (drawer) + **Barra inferior fija de 5 accesos** con `env(safe-area-inset-bottom)` | **100% Nativo Web** |
| **Lupa — Consulta Rápida de Stock** | Disponible en catálogo | Bottom-sheet táctil con foco automático, búsqueda instantánea y tarjetas con **Stock Actual**, unidad, estado (`OK`/`REORDEN`/`CRÍTICO`) y `Ref $` | **100% Móvil-First** |
| **1. Movimientos** (`MovimientosView`) | Tabla CRUD 12 columnas + modal completo | Selector táctil de tipo, stock visible al elegir SKU, stepper `− / +` (`inputMode="decimal"`), chips rápidos de taller, botón `min-h-[48px]` e historial en **tarjetas apiladas** | **100% Móvil-First** |
| **2. Puertas** (`PuertasView`) | Tablero Kanban Drag & Drop (6 columnas) + Cuadrícula + Sprints | Chips desplazables de Taller y Estado + **tarjetas apiladas** con código, estado editable, cliente, modelo, medidas, color, taller y entrega | **100% Móvil-First** |
| **3. Listas de Materiales** (`ListasMaterialesView`) | Vista dividida 12 cols (checklist izquierda + preview derecha) + Historial | **Switch de 2 pasos** (`1. Puertas` → `2. Lista y Envío`), chips por capa, tarjetas apiladas y **barra fija inferior** con **WhatsApp** (`navigator.share` / portapapeles) + **PDF / Excel / TSV** | **100% Móvil-First** |
| **4. Instaladores** (`InstaladoresView`) | Tabla multi-lote 8 columnas + despachos por cuadrilla | **Tarjetas táctiles** con toggle Check grande, SKU, cantidad, encargado y acciones rápidas | **100% Móvil-First** |
| **5. Alertas / Aprendizaje IA** (`AprendizajeIaView`) | Preguntas diarias + tabla editable de Receta Capa 3 | Tarjetas de preguntas 1-clic + **tarjetas apiladas** para Receta de Costeo Estándar (Capa 3) + badge combinado de pendientes/alertas | **100% Móvil-First** |
| **Vistas Densas Secundarias** (`Materiales / Puerta`, `Catálogo`, `Cotizaciones`, `Compras`, `Solicitudes`, `Conciliación`, `Políticas`, `Control Error`, `Validar BOM`, `Precios Metales`, `Reglas IA`) | Experiencia completa de tablas, modales expandibles y edición masiva | Accesibles desde botón **Más** en header con aviso discreto superior *"Vista recomendada para escritorio"* (sin bloquear lectura ni acciones) | **Lectura / Operación Secundaria** |

---

## 🏗️ Arquitectura del Proyecto (`UI_REACT/`)

```text
UI_REACT/
├── src/
│   ├── components/
│   │   ├── Header.jsx                    # Header adaptativo (Lupa Stock + Sync + Rol + botón Más en móvil)
│   │   ├── Sidebar.jsx                   # Sidebar desktop RBAC + barra inferior 5 accesos + drawer Más
│   │   ├── QuickStockSearchModal.jsx     # Buscador rápido de existencias (Lupa móvil)
│   │   ├── SearchableSkuSelect.jsx       # Selector avanzado de SKUs con DataGrid
│   │   ├── AgenteGuardianModal.jsx       # Interceptor IA Guardián (Groq)
│   │   ├── PuertaMedidasReportCard.jsx   # Informe de medidas entrada vs. fabricación (piso/tubo)
│   │   ├── AjustesMedidasPuertaModal.jsx # Parámetros configurables (6.5 / 7.0 / 11.5 cm)
│   │   ├── ImportarPreciosModal.jsx      # Importador de precios en lote / texto con alerta de inflación
│   │   ├── v43/                          # Modales de control de compras (SDD-013)
│   │   └── forecast/                     # Componentes visuales de pronóstico EMA
│   ├── hooks/
│   │   ├── useSmartPolling.js            # Sincronización liviana por versión de dominio (CacheService)
│   │   ├── useAgenteGuardian.js          # Validación preventiva en vivo con Groq + fallback
│   │   ├── useCatalogo.js                # Caché en memoria de catálogo
│   │   └── useIdempotentSubmit.js        # Prevención de doble envío + operation_id/requestId
│   ├── services/
│   │   └── api.js                        # Cliente unificado GAS (api, reqMetalApi, costeoApi, aprendizajeDiarioApi, preciosBatchApi, puertasAjustesApi, catalogoLifecycleApi)
│   ├── utils/
│   │   ├── materialesExport.js           # Generador unificado PDF (splitTextToSize), CSV UTF-8 BOM, TSV y WhatsApp
│   │   └── medidasPuerta.js              # Motor de cálculo dimensional de puertas (con/sin piso)
│   └── views/
│       ├── MovimientosView.jsx           # Salidas, devoluciones, ajustes, Regla G-07 e idempotencia SDD-017
│       ├── InstaladoresView.jsx          # Despachos multi-insumo por lote con Check y rebaja atómica
│       ├── PuertasView.jsx               # Agenda Kanban/Grid, sprints, check Tiene Piso y medidas
│       ├── ReqMetalesView.jsx            # Materiales y Costeo / Puerta (SDD-018: 3 capas + costeo real)
│       ├── ListasMaterialesView.jsx      # Consulta, filtro por capa y descarga Individual/Consolidado/Historial
│       ├── AprendizajeIaView.jsx         # Preguntas del Día (18:30) + Receta Costeo Estándar (Capa 3)
│       ├── DashboardView.jsx             # Tablero operativo y KPIs
│       ├── CatalogoView.jsx              # Catálogo maestro, Kardex y ciclo de vida SKU (SDD-015)
│       ├── ComprasView.jsx               # Registro de compras, anti-duplicado y regularización DTE
│       ├── CotizacionesView.jsx          # Cotizaciones multi-proveedor y emisión de OC
│       ├── SolicitudesView.jsx           # Solicitud semanal, empaquetado 6m y rondas 70/30 (SDD-014)
│       ├── ConciliacionView.jsx          # Conciliación física vs. teórica y equivalencias
│       ├── PrestamosView.jsx             # Préstamos de equipos y herramientas (EQU-*)
│       ├── PoliticaSkuView.jsx           # Políticas de compra Cubeta A/B
│       ├── ControlErrorView.jsx          # Auditoría semanal de error de compras
│       ├── BomValidadorView.jsx          # Validación de recetas BOM con maestro de taller
│       ├── MetalesPreciosView.jsx        # Comparador Didelco vs. Lemus + importación 3 niveles (v4.7.1)
│       ├── ReglasAprendidasView.jsx      # Reglas IA, Habilidades editables y Maestro Herrero IA
│       └── forecast/                     # Motor de pronóstico EMA-1.1 y centro de alertas
```

---

## 💻 Funcionalidades Clave por Evolución (`v4.5` → `v4.8.1`)

### 1. Operación de Taller, Bodega y Puertas (`OPERAR`)
- **Movimientos de Insumos (`MovimientosView` — SDD-017):** tipos canónicos (`Salida`, `Devolución`, `Ajuste (+)`, `Ajuste (-)`), protección anti-doble-clic con `operation_id` estable, ventana anti-duplicado de 60 s en `_TXN`, validación en tiempo real de **Regla G-07** (vínculo obligatorio a puerta en `MET-`, `HER-`, `VID-`, `LIV-`) e intercepción del Agente Guardián IA.
- **Agenda de Puertas (`PuertasView` — v4.6):** tablero Kanban Drag & Drop, cuadrícula, cierre de sprints de entregas, **check `Tiene Piso`** (descuento automático `6.5 cm` con piso / `7.0 cm` sin piso + `11.5 cm` tubo) con modal configurable (`Config_Medidas_Puerta`) y tarjeta de informe dimensional.
- **Materiales y Costeo / Puerta (`ReqMetalesView` — SDD-016 + SDD-018):**
  - Filtra estrictamente puertas en **`Por fabricar`**, **`En proceso`** y **`En armado`**.
  - Captura por **3 capas**: **Capa 1 (`Metales MET`)**, **Capa 2 (`Herrajes HER` y `Pintura Especial PIN`)** y **Capa 3 (`Consumibles Estándar AUTO`)** calculada automáticamente desde `Receta_Costeo_Puerta` (`ABR-001`, `ABR-002`, `ABR-003`, `SEL-008`, `PIN-*`).
  - **Invariante CA-01:** 100% planeación y costeo — **nunca** crea salidas en `MOVIMIENTOSInsumosOperativo` ni altera stock.
  - Tarjeta colapsable de **Costeo Real Estimado de la Puerta** con alertas ámbar para SKUs con costo `$0.00`.
- **Listas de Materiales (`ListasMaterialesView`):**
  - Vista dedicada exclusivamente a consultar puertas, seleccionar `1..N`, filtrar por capa (**`Todos`** | **`Metales (MET)`** | **`Herrajes (HER)`** | **`Pintura (PIN)`**) y exportar en **WhatsApp**, **TSV**, **Excel (.csv UTF-8 BOM)** y **PDF** con registro `PMT-26-NNN` en `Req_Pedidos`.
  - Generador **PDF sin recortes** (`splitTextToSize` multi-línea en `Material`, título dinámico por capa, puertas incluidas en cabecera y resumen por unidad al pie).
  - Pestaña **Historial de Listas (`Req_Pedidos`)** con re-descarga directa desde `snapshot_json`.
- **Insumos para Instaladores (`InstaladoresView`):** lotes por cuadrilla con Check de verificación y descuento atómico de inventario (`instaladores.createBatch`).

### 2. Abastecimiento, Precios y Compras (`ABASTECER` / `CONTROL DE COMPRAS`)
- **Abastecimiento & Forecast (`EMA-1.1`):** alertas rojo/ámbar, proyección a 30 días y aprendizaje de consumo.
- **Solicitudes Semanales (`SolicitudesView`):** empaquetado de barras a 6.0 m, priorización de `Req_Metales` confirmados sobre `BOM_Puertas` y rondas 70%/30%.
- **Importación de Precios en 3 Niveles (`MetalesPreciosView` + `ImportarPreciosModal` — v4.7.1):** semilla inicial, importación por lote/pegado con alerta automática de inflación (`>= 5%` en `Log_Agente_Eventos`) y extracción asistida desde texto de cotización.
- **Ciclo de Vida de SKU (`CatalogoView` — SDD-015):** auditoría de referencias en 18 hojas antes de eliminar, inactivar, descontinuar con sustituto o fusionar SKUs.

### 3. Control e Inteligencia Artificial (`CONTROLAR`)
- **Aprendizaje IA — Preguntas del Día (`AprendizajeIaView` — SDD-018):** cierre diario automático a las **18:30 (hora El Salvador)** y botón manual *"Ejecutar cierre de hoy"*. Detecta 4 señales (desviación de consumibles `>= 25%`, SKUs repetidos ausentes en BOM, precios `$0.00` y herrajes faltantes), genera máximo 5 preguntas/día con respuestas de 1 clic (`UPDATE_RECETA`, `ADD_REGLA`, `ADD_BOM_OBS`, `KEEP`, `DISMISS`) y pestaña editable de **Receta de Costeo Estándar (Capa 3)**.
- **Guardián, Reglas y Maestro Herrero IA (`ReglasAprendidasView`):** gestión de reglas `RGL-001..015` (incluyendo `RGL-015` de tubo 4×2 galvanizado en Santa Ana vs. negro en Sonsonate), repositorio editable de `Agente_Habilidades` (`SKL-001`) y consulta técnica estructurada al **Maestro Herrero IA**.

---

## 🔒 Matriz de Roles (RBAC)

| Módulo / Acción | `admin` | `compras` | `bodega` | `taller` | `lectura` |
| :--- | :---: | :---: | :---: | :---: | :---: |
| **Dashboard, Catálogo & Kardex** | Total | Lectura/Escritura | Lectura | Lectura | Solo Lectura |
| **Movimientos & Instaladores** | Total | Total | Total | Entregas | Solo Lectura |
| **Agenda de Puertas** | Total | Total | Lectura | Flujo Taller | Solo Lectura |
| **Materiales / Puerta & Costeo** | Total | Total | Consulta/Export | Captura/Confirm. | Solo Lectura |
| **Listas de Materiales (Descarga)** | Total + Registro | Total + Registro | Total + Registro | Descarga local | Descarga local |
| **Compras, Cotizaciones & Solicitudes** | Total | Total | Consulta/Recep. | — | Solo Lectura |
| **Aprendizaje IA & Reglas IA** | Total | Total | Consulta | Consulta | Solo Lectura |

---

## 🚀 Instalación, Build y Pruebas

```bash
cd UI_REACT
npm install
npm run dev      # Desarrollo local en http://localhost:5173
npm run build    # Compilación de producción en UI_REACT/dist/
```

Suite de validación integral desde la raíz del repositorio:
```bash
python scripts/unit_tests_decorm.py   # 27/27 pruebas unitarias (backend + frontend + móvil-first)
```

---

## 🔗 Conexión con Backend Google Apps Script (`v4.8.1.0`)
- Archivo de configuración: [`src/services/api.js`](src/services/api.js)
- Web App activa: `https://script.google.com/macros/s/AKfycbz3zXre-hAND34mQdYScaFIcYv6mQ59GWF0OGPUHOQPywPOQXvAipK-pyOghKvUxn2G/exec`
- Envío `POST` en `text/plain;charset=utf-8` sin *preflight* CORS, respaldo automático vía `GET` y sincronización inteligente por dominio con `getVersions` (`CacheService`).
