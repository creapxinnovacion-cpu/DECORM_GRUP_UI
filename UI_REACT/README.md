# DICORMS Web — Sistema Maestro Unificado de Control Operativo y Compras
## GRUPO DECORM · Versión 4.3 (Producción)

Panel web de alto rendimiento desarrollado en **React 19, Vite, Tailwind CSS v4 y Recharts** para la gestión operativa, abastecimiento inteligente, control de compras, kardex e inventarios de **GRUPO DECORM**. Vinculado bidireccionalmente con Google Sheets mediante Google Apps Script (`dicorms_backend_unificado_v4_3.js`).

---

## 🏗️ Arquitectura del Sistema

```text
UI_REACT/
├── src/
│   ├── assets/               # Logotipos y recursos estáticos
│   ├── components/           # Componentes UI reutilizables
│   │   ├── Badge.jsx         # Pills y badges de estado
│   │   ├── Header.jsx        # Barra superior con breadcrumb y perfil
│   │   ├── Navbar.jsx        # Barra de navegación
│   │   ├── Sidebar.jsx       # Menú lateral con soporte RBAC por rol
│   │   ├── Modal.jsx         # Contenedor base de ventanas modales
│   │   ├── forecast/         # Tarjetas y gráficos del motor de pronóstico
│   │   └── v43/              # Modales de control de compras (SDD-013)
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
│   │   └── useIdempotentSubmit.js   # Prevención de doble clic y requestId único
│   ├── services/
│   │   └── api.js            # Cliente universal HTTPS/JSON con fallback y sub-APIs
│   └── views/                # Vistas de módulos principales
│       ├── DashboardView.jsx        # Tablero de control operativo y KPIs
│       ├── MovimientosView.jsx      # Entregas a taller y devoluciones
│       ├── InstaladoresView.jsx     # Despacho con Check a instaladores en obra
│       ├── PuertasView.jsx          # Agenda de puertas y cancelería
│       ├── CotizacionesView.jsx     # Generador formal de cotizaciones
│       ├── ComprasView.jsx          # Compras y regularización DTE
│       ├── CatalogoView.jsx         # Catálogo maestro y kardex por SKU
│       ├── ConciliacionView.jsx     # Cruce físico vs teórico y equivalencias
│       ├── PrestamosView.jsx        # Custodia de herramientas y equipos (EQU-*)
│       ├── BomValidadorView.jsx     # Módulo A: Validador de receta BOM
│       ├── PoliticaSkuView.jsx      # Módulo B: Políticas Cubeta A/B
│       ├── ControlErrorView.jsx     # Módulo C: Control semanal de error
│       ├── MetalesPreciosView.jsx   # Módulo D: Precios Didelco vs. Lemus
│       └── forecast/                # Centro de alertas y pronóstico EMA
```

---

## 💻 Módulos y Funcionalidades Principales

### 1. OPERAR (Taller y Producción)
* **Movimientos de Insumos (`MovimientosView`)**:
  * Salidas a talleres canónicos (*Santa Ana, Sonsonate, Taller Central, Bodega*).
  * Entregas directas vinculadas a modelos de la agenda de puertas.
  * Devoluciones y ajustes de inventario con generación de ID trazable.
* **Insumos para Instaladores (`InstaladoresView`)**:
  * Despacho por lotes (`LOT-YYMMDD-HHMM`) con verificación tipo checklist (*SI/NO*).
  * Descuento atómico automático en `MOVIMIENTOSInsumosOperativo` con rol `INSTALADOR`.
  * Filtro estricto anti-herramientas: impide registrar equipos `EQU-*` como insumos.
* **Agenda de Puertas en Producción (`PuertasView`)**:
  * Tablero de control de pedidos, clientes y avance de fabricación de puertas.

---

### 2. ABASTECER (Compras y Forecast)
* **Abastecimiento Inteligente & Forecast Engine (`ForecastModuleView`)**:
  * Implementa **SDD-010**: Modelo de Revisión Periódica ($R=6$ días, $L=7$ días, Stock de Seguridad $SS$ y demanda BOM).
  * Eliminación de sobrecompras por factor fijo inflado (1.9x).
  * Monitoreo en semáforo de riesgo: *Agotado (0d), Reorden Inminente, Preventiva y Normal*.
* **Módulo Maestro de Cotizaciones (`CotizacionesView`)**:
  * Solicitudes multi-proveedor con cálculo automático de IVA al pie (+13%) o desglosado.
  * Botón para agregar ítems fuera de catálogo con auto-registro.
  * Duplicación nativa de `Plantilla_Cotizacion` creando hojas dedicadas en Sheets (`COT-26-NNN`).
  * Integración directa con Cruce de 3 Vías: botón para emitir Orden de Compra formal (`OC-26-NNN`).
* **Compras & Facturación DTE (`ComprasView`)**:
  * Registro de compras, asignación a taller y vinculación a orden de compra.
  * Regularización y desglose de IVA Crédito Fiscal.
* **Catálogo Maestro & Kardex (`CatalogoView`)**:
  * 128+ SKUs organizados por familias (`HER`, `PIN`, `ABR`, `SEL`, `CON`, `EQU`, `MET`).
  * Generador de correlativos automáticos por prefijo.
  * Modal de Kardex con reconstrucción histórica de movimientos y stock inicial.

---

### 3. CONTROLAR (Auditoría y Conciliación)
* **Tablero de Control Operativo (`DashboardView`)**:
  * KPIs clave: Valor de Inventario, Unidades Consumidas, Gasto del Mes y Artículos Agotados.
  * Gráficos Recharts de consumo semanal por días y distribución por taller.
  * Top 10 Insumos Críticos calculados a partir de las salidas reales en bodega.
* **Conciliación de Inventario (`ConciliacionView`)**:
  * Cruce sistemático entre Conteo Físico manual vs. Saldo Teórico del Sistema.
  * Clasificación en tiempo real: `CUADRA (Dif = 0)`, `FALTANTE`, `SOBRANTE` y `SIN CONTEO`.
  * Matriz de equivalencias (`INS-001`... a SKU oficial) con factores de conversión.
  * Exportación de reportes generales y específicos en CSV compatible con Excel.
* **Control de Préstamos (`PrestamosView`)**:
  * Registro de salida de herramientas `EQU-*` a personal operativo con fecha compromiso y estado de devolución.

---

### 4. CONTROL DE COMPRAS (Novedades v4.3 · SDD-013)
* **Validador de Receta BOM (`BomValidadorView`)**:
  * Sustituye los checklists en papel o WhatsApp con el maestro de taller.
  * Desglose por barras de marco, hoja y porcentaje de merma.
  * **Sincronización Automática:** Al confirmar la aprobación de la receta, el backend actualiza en tiempo real la receta oficial en `BOM_Puertas` para alimentar el motor Forecast.
* **Políticas de Compra por Cubeta A/B (`PoliticaSkuView`)**:
  * **Cubeta A (`A_POR_PUERTA`):** Materiales caros ($\ge \$15.00$ o Clase A) con colchón de 0 días, comprados exactos contra puerta confirmada.
  * **Cubeta B (`B_MIN_MAX`):** Consumibles y tornillería con reposición por mínimos y máximos seguros.
* **Control Semanal de Error de Compras (`ControlErrorView`)**:
  * Auditoría matemática de cada cierre de semana:
    $$\text{Compra Ideal} = \max(0, \text{Consumido} + \text{Stock Mínimo} - \text{Stock Inicial})$$
    $$\text{Error Unidades} = \text{Comprado Real} - \text{Compra Ideal}$$
    $$\text{Costo Exceso} = \max(0, \text{Error}) \times \text{Costo Unitario}$$
  * Métricas gerenciales: `% Líneas Faltantes` (meta $< 5\%$), `% Sobrante > 30%` (meta $< 20\%$) y `Sesgo Neto`.
  * Botón interactivo **`[Copiar Resumen Gerencia]`** para enviar el informe semanal por WhatsApp o correo con 1 clic.
* **Comparativo de Precios de Metales (`MetalesPreciosView`)**:
  * Comparador de precios netos sin IVA entre Didelco y Lemus.
  * Detección automática del mejor proveedor y cálculo de ahorro unitario.
  * Botón helper **`[÷ 1.13]`** en el modal para descontar el IVA de cotizaciones de Lemus al instante.

---

## 🪝 Hooks Personalizados Disponibles (`src/hooks/`)

Para optimizar la experiencia de usuario y evitar redundancia:

### 1. `useCatalogo(options)`
Cache en memoria con tiempo de vida (TTL 5 min) para selectores y datalists de SKUs en ventanas modales. Evita solicitar los 500 registros del catálogo a Google Apps Script cada vez que el usuario abre un modal.
```javascript
import { useCatalogo } from '../hooks';

function MiModal() {
  const { catalogo, loading, findSku } = useCatalogo();
  const articulo = findSku('MET-001');
}
```

### 2. `useIdempotentSubmit(submitFn, options)`
Asegura la directiva de idempotencia de SDD-013 §5:
* Bloquea el botón contra dobles clics mientras la operación está en curso (`isSubmitting === true`).
* Genera e inyecta un `requestId` único (`crypto.randomUUID()`).
* Estandariza la captura de mensajes de error de Apps Script.
```javascript
import { useIdempotentSubmit } from '../hooks';
import { bomValidacionApi } from '../services/api';

function Formulario() {
  const { execute, isSubmitting, error } = useIdempotentSubmit(
    (data, reqId) => bomValidacionApi.create(data, reqId),
    { onSuccess: () => alert('Guardado con éxito!') }
  );
}
```

---

## 🔒 Matriz de Seguridad y Roles (RBAC)

La barra lateral (`Sidebar`) y las acciones de mutación adaptan su visibilidad según `user.role`:

| Módulo / Acción | `admin` | `compras` | `bodega` | `taller` | `lectura` |
| :--- | :---: | :---: | :---: | :---: | :---: |
| **Tablero & Catálogo** | Lectura/Escritura | Lectura/Escritura | Lectura | Lectura | Solo Lectura |
| **Movimientos & Instaladores** | Total | Total | Total | Entregas | Solo Lectura |
| **Cotizaciones & Ordenes Compra** | Total | Total | Consulta | - | Solo Lectura |
| **Validador Receta BOM** | Total | Total | Total | Validación/Aprobación | Solo Lectura |
| **Políticas SKU (Cubeta A/B)** | Total | Total | Consulta | - | Solo Lectura |
| **Control de Error Semanal** | Total | Total | Consulta | - | Solo Lectura |
| **Precios de Metales** | Total | Total | Consulta | - | Solo Lectura |

---

## 🚀 Puesta en Marcha

### Requisitos Previos
* Node.js v18+ y `npm` o `pnpm`.

### Instalación de dependencias:
```bash
cd UI_REACT
npm install
```

### Entorno de desarrollo:
```bash
npm run dev
```
La aplicación inicia en `http://localhost:5173`.

### Compilación para producción:
```bash
npm run build
```
Genera los binarios optimizados en `UI_REACT/dist/` listos para ser desplegados en cualquier servidor web o CDN.

---

## 🔗 Vinculación con Google Apps Script
El cliente API en `src/services/api.js` interactúa con el backend unificado (`dicorms_backend_unificado_v4_3.js`) desplegado como Web App:
* **Manejo CORS:** Envía peticiones `POST` en texto plano (`text/plain;charset=utf-8`) para evitar bloqueos por *preflight* OPTIONS del navegador.
* **Fallback Automático:** En caso de corte momentáneo de POST, conmuta de forma transparente a peticiones `GET` autenticadas con parámetros codificados.
