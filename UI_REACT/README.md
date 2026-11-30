# DICORMS Web — Sistema Maestro Unificado de Control Operativo y Compras
## GRUPO DECORM · Versión 4.5.0.0 (Clean Code Architecture)

Panel web de alto rendimiento desarrollado en **React 19, Vite, Tailwind CSS v4 y Recharts** para la gestión operativa, abastecimiento inteligente, control de compras, agenda de producción de puertas, kardex de inventarios y auditoría con **Agente Guardián IA (Groq)** de **GRUPO DECORM**. Vinculado bidireccionalmente con Google Sheets mediante Google Apps Script (`dicorms_backend_unificado_v4_5.js`).

---

## 🏗️ Arquitectura del Sistema

```text
UI_REACT/
├── src/
│   ├── assets/               # Logotipos y recursos estáticos
│   ├── components/           # Componentes UI reutilizables
│   │   ├── Badge.jsx                 # Pills y badges de estado
│   │   ├── Header.jsx                # Barra superior con breadcrumb y perfil
│   │   ├── Navbar.jsx                # Barra de navegación
│   │   ├── Sidebar.jsx               # Menú lateral con soporte RBAC por rol
│   │   ├── Modal.jsx                 # Contenedor base de ventanas modales
│   │   ├── AgenteGuardianModal.jsx   # Modal interceptor de IA Guardián (Groq)
│   │   ├── forecast/                 # Tarjetas y gráficos del motor de pronóstico
│   │   └── v43/                      # Modales de control de compras (SDD-013)
│   │       ├── BomValidacionModal.jsx   # Crear/Editar línea de receta BOM
│   │       ├── BomAprobarModal.jsx      # Aprobación y sync oficial a BOM_Puertas
│   │       ├── PoliticaSkuModal.jsx     # Configuración de Cubeta A/B y colchón
│   │       ├── ControlErrorModal.jsx    # Cierre semanal y auditoría matemática
│   │       └── MetalPrecioModal.jsx     # Cotización Didelco vs Lemus ([÷ 1.13])
│   ├── config/
│   │   └── constants.js      # Constantes de talleres, estados y roles
│   ├── context/
│   │   └── AuthContext.jsx   # Autenticación JWT, roles y permisos RBAC
│   ├── hooks/                # Hooks personalizados reutilizables
│   │   ├── useCatalogo.js           # Cache en memoria del catálogo para modales
│   │   ├── useIdempotentSubmit.js   # Prevención de doble clic y requestId único
│   │   ├── useSmartPolling.js       # Sincronización multi-taller vía CacheService (GAS)
│   │   └── useAgenteGuardian.js     # Interceptor de transacciones y gobernanza IA
│   ├── services/
│   │   └── api.js            # Cliente universal HTTPS/JSON con fallback y sub-APIs
│   └── views/                # Vistas de módulos principales
│       ├── DashboardView.jsx        # Tablero de control operativo y KPIs
│       ├── MovimientosView.jsx      # Entregas a taller con intercepción de Guardián IA
│       ├── InstaladoresView.jsx     # Despacho con Check a instaladores en obra
│       ├── PuertasView.jsx          # Agenda Kanban/Grid de puertas, sprints y vidrios/platinas
│       ├── CotizacionesView.jsx     # Generador formal de cotizaciones
│       ├── ComprasView.jsx          # Compras y regularización DTE
│       ├── CatalogoView.jsx         # Catálogo maestro y kardex por SKU
│       ├── ConciliacionView.jsx     # Cruce físico vs teórico y equivalencias
│       ├── PrestamosView.jsx        # Custodia de herramientas y equipos (EQU-*)
│       ├── BomValidadorView.jsx     # Módulo A: Validador de receta BOM
│       ├── PoliticaSkuView.jsx      # Módulo B: Políticas Cubeta A/B
│       ├── ControlErrorView.jsx     # Módulo C: Control semanal de error
│       ├── MetalesPreciosView.jsx   # Módulo D: Precios Didelco vs. Lemus
│       ├── SolicitudesView.jsx      # Solicitud Semanal, empaquetado a 6m y rondas 70/30 (v4.4)
│       ├── ReglasAprendidasView.jsx # SDD-014: Auditoría Groq, gobernanza y reglas aprendidas
│       └── forecast/                # Centro de alertas y pronóstico EMA
```

---

## 💻 Módulos y Funcionalidades Principales

### 1. OPERAR (Taller y Producción)
* **Movimientos de Insumos (`MovimientosView`)**:
  * Salidas a talleres canónicos (*Santa Ana, Sonsonate, Taller Central, Bodega*).
  * **Intercepción Guardián IA**: Valida en tiempo real la **Regla G-07** (exigencia de SKU de puerta para insumos nobles `MET-`, `HER-`, `VID-`, `LIV-`).
  * Devoluciones y ajustes de inventario con generación de ID trazable y concurrencia optimista.
* **Insumos para Instaladores (`InstaladoresView`)**:
  * Despacho por lotes (`LOT-YYMMDD-HHMM`) con verificación tipo checklist (*SI/NO*).
  * Descuento atómico automático en `MOVIMIENTOSInsumosOperativo` con rol `INSTALADOR` y trazabilidad `mov_uid`.
  * Filtro estricto anti-herramientas: impide registrar equipos `EQU-*` como insumos.
* **Agenda de Puertas en Producción (`PuertasView`)**:
  * **Modo Drag & Drop Kanban y Cuadrícula (Grid)**.
  * **Sprints de Entregas (Estilo Trello)**: Botón *Completar Entregas* para archivar pedidos entregados del tablero y reiniciar la columna en 0, manteniéndolas 100% consultables en la cuadrícula.
  * **Especificaciones Completas de Taller**: Campos rápidos y filtros para **Vidrios** (Nevado, Oscuro, 5mm, Espejo, etc.) y **Platinas** (1", 1 1/2", 2", decorativa, etc.).
  * **Smart Polling en Vivo**: Sincronización automática entre Santa Ana, Sonsonate y Taller Central sin recargar la página.

---

### 2. ABASTECER Y COMPRAS (v4.3, v4.4 & v4.5)
* **Solicitudes Semanales y Empaquetado a 6m (`SolicitudesView`)**:
  * Empaquetado de tubos y perfiles metálicos en múltiplos enteros de barras de 6 metros.
  * Estrategia de rondas **70% preventiva (Miércoles) / 30% ajuste (Viernes)**.
* **Validador de Receta BOM (`BomValidadorView`)**:
  * Sustituye los checklists en papel con el maestro de taller.
  * Sincronización oficial con `BOM_Puertas` y captura de variaciones de taller en `BOM_Observaciones`.
* **Políticas de Compra por Cubeta A/B (`PoliticaSkuView`)**:
  * **Cubeta A (`A_POR_PUERTA`):** Insumos críticos comprados exactos contra puerta confirmada.
  * **Cubeta B (`B_MIN_MAX`):** Consumibles y tornillería con reposición por mínimos y máximos seguros.
* **Control Semanal de Error de Compras (`ControlErrorView`)**:
  * Auditoría matemática: Compra Ideal vs. Comprado Real, Costo de Exceso y Sesgo Neto.
  * Botón interactivo **`[Copiar Resumen Gerencia]`** para WhatsApp y correo.
* **Precios de Metales (`MetalesPreciosView`)**:
  * Comparador Didelco vs. Lemus sin IVA con selector del mejor proveedor y botón helper **`[÷ 1.13]`**.
* **Módulo Maestro de Cotizaciones (`CotizacionesView`)**:
  * Solicitudes multi-proveedor, duplicación de plantilla `COT-26-NNN` y emisión de Órdenes de Compra formal (`OC-26-NNN`).

---

### 3. AUDITORÍA, REGLAS Y AGENTE GUARDIÁN IA (SDD-014)
* **Gobernanza Humana y Reglas Aprendidas (`ReglasAprendidasView`)**:
  * Visualización y control de estado de reglas operativas: `ACTIVA`, `PROPUESTA`, `INACTIVA`.
  * Historial de eventos en vivo registrado en la hoja `Log_Agente_Eventos`.
  * **Auditoría Semanal con Groq**: Botón para analizar los últimos 40 eventos operativos y generar sugerencias normativas y arquitectónicas basadas en el modelo `openai/gpt-oss-120b`.
  * **Zero-Leak Proxy**: La API Key de Groq reside exclusivamente en `ScriptProperties` de Google Apps Script; el cliente frontend nunca expone credenciales.

---

## 🪝 Hooks Personalizados Disponibles (`src/hooks/`)

1. **`useSmartPolling({ domains, onDomainChange, intervalMs })`**:
   Consulta marcas de tiempo livianas en `CacheService` de Apps Script. Solo descarga datos pesados cuando detecta cambios reales en inventario, compras o agenda de puertas.
2. **`useAgenteGuardian({ modulo, onBlocked, onWarning })`**:
   Intercepta mutaciones de inventario y compras, evaluando reglas activas en local y mediante el endpoint de validación del backend.
3. **`useCatalogo(options)`**:
   Cache en memoria (TTL 5 min) para selectores y datalists de SKUs en ventanas modales.
4. **`useIdempotentSubmit(submitFn, options)`**:
   Previene dobles clics accidentales, inyecta `requestId` único y estandariza los mensajes de error.

---

## 🔒 Matriz de Seguridad y Roles (RBAC)

| Módulo / Acción | `admin` | `compras` | `bodega` | `taller` | `lectura` |
| :--- | :---: | :---: | :---: | :---: | :---: |
| **Tablero & Catálogo** | Lectura/Escritura | Lectura/Escritura | Lectura | Lectura | Solo Lectura |
| **Movimientos & Instaladores** | Total | Total | Total | Entregas | Solo Lectura |
| **Agenda de Puertas** | Total | Total | Total | Flujo Taller | Solo Lectura |
| **Cotizaciones & Ordenes Compra** | Total | Total | Consulta | - | Solo Lectura |
| **Solicitudes & Empaquetado 6m** | Total | Total | Consulta | - | Solo Lectura |
| **Reglas Aprendidas & Auditoría IA** | Total | Consulta | Consulta | - | Solo Lectura |

---

## 🚀 Puesta en Marcha

### Requisitos Previos
* Node.js v18+ y `npm`.

### Instalación y Desarrollo
```bash
cd UI_REACT
npm install
npm run dev
```
La aplicación inicia en `http://localhost:5173`.

### Compilación para Producción
```bash
npm run build
```
Genera los binarios optimizados en `UI_REACT/dist/` listos para ser desplegados en Vercel, Netlify o cualquier servidor web.

---

## 🔗 Vinculación con Google Apps Script
El cliente API en `src/services/api.js` interactúa con el backend maestro (`dicorms_backend_unificado_v4_5.js`) desplegado como Web App:
* **Manejo CORS:** Envía peticiones `POST` en texto plano (`text/plain;charset=utf-8`) para evitar bloqueos por *preflight* OPTIONS del navegador.
* **Fallback Automático:** En caso de corte momentáneo de POST, conmuta de forma transparente a peticiones `GET` autenticadas con parámetros codificados.
* **Versionado de Cache:** `touchVersion` actualiza timestamps en `CacheService` tras cada escritura exitosa.
