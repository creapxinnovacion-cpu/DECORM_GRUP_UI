# SDD-013 — Módulos React de Control de Compras, Recetas BOM y Precios de Metales (DICORMS v4.3)

**Sistema:** DICORMS Web (`UI_REACT` — React 19, Vite, Tailwind CSS v4, Recharts)  
**Backend:** Google Apps Script (`dicorms_backend_unificado_v4.3.js`)  
**Persistencia:** Google Sheets `DECORM_GROUP_v4` (4 nuevas hojas: `Politica_SKU`, `Control_Error_Compras`, `Validacion_BOM_Maestro`, `Metales_Precios_Ref`)  
**Fecha:** 28 de noviembre de 2026  
**Autor:** Ingeniería CreaPx / Grupo Decorm  

---

## 1. Propósito y Alcance

Este documento especifica el diseño de interfaz, visualización de datos, botones de acción, formularios CRUD y contrato de API en **React 19** para digitalizar el control semanal de compras de Grupo Decorm y eliminar errores de sobrecompra (dinero inmovilizado) y desabastecimiento (paros de taller).

Cubre 4 módulos nuevos que se integran al panel web existente (`UI_REACT`) sin crear un libro separado de Kardex:

1. **Validador de Receta BOM (`Validacion_BOM_Maestro`)** — Reemplaza el checklist en papel/WhatsApp con el maestro de taller y sincroniza recetas aprobadas directo a `BOM_Puertas`.
2. **Políticas de Compra por Cubeta A/B (`Politica_SKU`)** — Clasifica los SKUs en `A_POR_PUERTA` (compra exacta, colchón 0) y `B_MIN_MAX` (consumibles baratos con mínimo/máximo).
3. **Control Semanal de Error (`Control_Error_Compras`)** — Mide semanalmente `Comprado Real` vs. `Compra Ideal`, expone KPIs de respaldo para gerencia y calcula el costo real del exceso.
4. **Comparativo de Precios de Metales (`Metales_Precios_Ref`)** — Compara Didelco vs. Lemus (precios netos sin IVA) y destaca proveedor más barato y ahorro unitario.

---

## 2. Arquitectura Frontend y Estructura de Archivos

Agregar dentro de `UI_REACT/src/`:

```text
src/
├── services/
│   └── api.js                         # Agregar métodos v4.3 (Sección 6)
├── pages/
│   ├── BomValidadorPage.jsx           # Módulo A: Recetas BOM con maestro
│   ├── PoliticaSkuPage.jsx            # Módulo B: Políticas Cubeta A/B
│   ├── ControlErrorPage.jsx           # Módulo C: Control semanal de error + KPIs
│   └── MetalesPreciosPage.jsx         # Módulo D: Comparativo Didelco vs. Lemus
└── components/
    └── v43/
        ├── BomValidacionModal.jsx     # Modal Crear / Editar línea BOM
        ├── BomAprobarModal.jsx        # Modal Confirmar aprobación + sync BOM_Puertas
        ├── PoliticaSkuModal.jsx       # Modal Upsert Política SKU
        ├── ControlErrorModal.jsx      # Modal Crear / Editar cierre semanal (cálculo vivo)
        └── MetalPrecioModal.jsx       # Modal Upsert precio Didelco/Lemus (+ calc. sin IVA)
```

### Rutas sugeridas en el menú lateral (`Sidebar`)

Agrupar bajo una nueva sección **"Control de Compras"** (visible para `admin`, `compras`, `bodega`, `taller` y `lectura`, aplicando visibilidad por rol):

| Ruta React | Etiqueta Menú | Roles con acceso |
| :--- | :--- | :--- |
| `/compras/politicas` | Políticas SKU (A/B) | `admin`, `compras`, `bodega`, `lectura` |
| `/compras/control-error` | Control de Error | `admin`, `compras`, `bodega`, `lectura` |
| `/taller/validar-bom` | Validar Receta BOM | `admin`, `compras`, `bodega`, `taller`, `lectura` |
| `/compras/metales-precios` | Precios Metales | `admin`, `compras`, `bodega`, `lectura` |

---

## 3. Contrato de API y Matriz RBAC (`dicorms_backend_unificado_v4.3.js`)

Todas las peticiones usan `POST` al endpoint Web App de Apps Script con cuerpo JSON:

```json
{
  "action": "<ruta>",
  "token": "<jwt_sesion>",
  "requestId": "<uuid_opcional_para_idempotencia>",
  "params": {}
}
```

### Matriz de Permisos RBAC en UI (ocultar/deshabilitar botones según `user.role`)

| Acción Backend | `admin` | `compras` | `bodega` | `taller` | `lectura` |
| :--- | :---: | :---: | :---: | :---: | :---: |
| `politica.list` / `politica.get` | Sí | Sí | Sí | No | Sí |
| `politica.upsert` / `politica.clear` | Sí | Sí | No | No | No |
| `controlError.list` / `controlError.summary` | Sí | Sí | Sí | No | Sí |
| `controlError.create` / `update` / `clear` | Sí | Sí | No | No | No |
| `bomValidacion.list` | Sí | Sí | Sí | Sí | Sí |
| `bomValidacion.create` / `update` / `aprobar` | Sí | Sí | Sí | Sí | No |
| `bomValidacion.clear` | Sí | Sí | No | No | No |
| `metalesPrecios.list` | Sí | Sí | Sí | No | Sí |
| `metalesPrecios.upsert` | Sí | Sí | No | No | No |

---

## 4. Especificación de Vistas, Visualización, Botones y Formularios CRUD

### Módulo A — Validador de Receta BOM (`BomValidadorPage.jsx`)

**Objetivo:** Permitir que el maestro de taller o compras valide cuántas barras de metal, láminas y herrajes lleva cada modelo de puerta (separando marco y hoja) y, al aprobar, actualice automáticamente `BOM_Puertas`.

#### 4.A.1 Visualización de Datos
- **4 Tarjetas KPI superiores:**
  1. `Pendientes de validar` (conteo `estado === 'PENDIENTE'`, badge ámbar)
  2. `Recetas aprobadas` (conteo `estado === 'APROBADO'`, badge verde)
  3. `Confianza ALTA` (% de líneas con `confianza === 'ALTA'`)
  4. `SKUs por crear` (conteo de líneas donde `sku` inicia con `NUEVO-`, alerta roja)
- **Barra de filtros:** Selector de `Modelo Puerta` (`TODOS`, `DALKOR`, `ESTANDAR`, etc.), selector `Estado` (`TODOS`, `PENDIENTE`, `APROBADO`) y búsqueda por texto.
- **Tabla principal** (`bomValidacion.list`):
  - Columnas: `ID`, `Modelo`, `Tipo`, `SKU`, `Material`, `Marco`, `Hoja`, `Total [Auto]`, `Merma %`, `Confianza` (pill), `Maestro`, `Estado` (pill), `Acciones`.

#### 4.A.2 Botones y Acciones CRUD
- **Header:**
  - `[+ Nueva Línea BOM]` → Abre `BomValidacionModal` en modo creación (`bomValidacion.create`).
  - `[↻ Actualizar]` → Refresca `bomValidacion.list`.
- **Por fila:**
  - `[✓ Aprobar]` (visible solo si `estado !== 'APROBADO'` y rol ≠ `lectura`) → Abre `BomAprobarModal` → llama `bomValidacion.aprobar`. Muestra toast diferenciando si `bom_sync.synced === true` (*"Aprobado y sincronizado a BOM_Puertas"*) o `false` (*"Aprobado; pendiente crear SKU en Catálogo"*).
  - `[Editar]` → Abre `BomValidacionModal` precargado (`bomValidacion.update` usando `validacion_id`).
  - `[Eliminar]` (solo `admin`/`compras`, confirmación modal) → llama `bomValidacion.clear` enviando `{ rowNumber: row._rowNumber }`.

#### 4.A.3 Formulario `BomValidacionModal.jsx` (Crear / Editar)

| Campo API (`params`) | Etiqueta UI | Tipo Input | Validación / Default |
| :--- | :--- | :--- | :--- |
| `modelo_puerta` | Modelo de Puerta | `select` / `datalist` (desde `AgendaDePuertas` + `ESTANDAR`) | Obligatorio, uppercase |
| `tipo_puerta` | Tipo de Puerta | `select` (`Principal`, `Secundaria`, `Baño`, `Portón`) | Obligatorio, default `Principal` |
| `sku` | SKU Material | `select` buscable (desde `catalogo.list` + `NUEVO-001`, `NUEVO-003`) | Obligatorio |
| `material` | Descripción Material | `text` (auto-llena al elegir SKU) | Obligatorio |
| `cant_marco` | Cant. Marco | `number` (`step="0.01"`, `min="0"`) | Default `0` |
| `cant_hoja` | Cant. Hoja | `number` (`step="0.01"`, `min="0"`) | Default `0` |
| *(solo lectura UI)* | **Total Base / Con Merma** | Badge calculado en vivo | `marco + hoja` y `(marco + hoja) * (1 + merma)` |
| `merma_pct` | Merma (%) | `number` (`step="0.01"`, `min="0"`, `max="0.5"`) | Default `0.05` (mostrar como `5%`) |
| `validado_por_maestro` | Nombre Maestro Taller | `text` | Opcional en borrador; obligatorio al aprobar |
| `notas` | Notas Técnicas | `textarea` (2 filas) | Opcional (ej. *calibre 1.55 mm / galv.*) |

**Payload `bomValidacion.aprobar` (desde `BomAprobarModal`):**
```json
{
  "validacion_id": "VBM-001",
  "cant_marco": 1,
  "cant_hoja": 0,
  "merma_pct": 0.05,
  "validado_por_maestro": "Maestro Carlos",
  "notas": "Confirmado tubo 4x2 galv 1.20mm"
}
```

---

### Módulo B — Políticas de Compra por Cubeta A/B (`PoliticaSkuPage.jsx`)

**Objetivo:** Administrar qué artículos se compran exactos contra puerta confirmada (`A_POR_PUERTA`) y cuáles por mínimo/máximo (`B_MIN_MAX`).

#### 4.B.1 Visualización de Datos
- **4 Tarjetas KPI superiores:**
  1. `Cubeta A (Por Puerta)` — Conteo de SKUs caros con colchón 0.
  2. `Cubeta B (Min-Max)` — Conteo de consumibles baratos protegidos.
  3. `Clase A (80% gasto)` — Conteo de `clase_abc === 'A'`.
  4. `Pendientes de SKU` — Conteo de `estado === 'PENDIENTE_SKU'`.
- **Pestañas rápidas (Tabs):** `[Todos]` · `[Cubeta A · Por Puerta]` · `[Cubeta B · Min-Max]` + filtro por `Proveedor Ref.` y búsqueda.
- **Tabla principal** (`politica.list`):
  - Columnas: `SKU`, `Descripción`, `Cubeta` (badge azul/morado), `Proveedor`, `ABC/XYZ`, `P. Unit Sin IVA`, `Colchón (d)`, `Múltiplo`, `Política Aplicada [Auto]`, `Estado`, `Acciones`.

#### 4.B.2 Botones y Acciones CRUD
- **Header:** `[+ Nueva Política SKU]` → abre `PoliticaSkuModal` (`politica.upsert`).
- **Por fila:**
  - `[Editar]` (roles `admin`/`compras`) → abre `PoliticaSkuModal` precargado (`politica.upsert`).
  - `[Eliminar]` (roles `admin`/`compras`, con confirmación) → llama `politica.clear` con `{ rowNumber: row._rowNumber }`.

#### 4.B.3 Formulario `PoliticaSkuModal.jsx` (Upsert por `sku`)

| Campo API (`params`) | Etiqueta UI | Tipo Input | Validación / Comportamiento |
| :--- | :--- | :--- | :--- |
| `sku` | SKU | `select` buscable (`catalogo.list`) o texto libre `NUEVO-*` | Obligatorio (bloqueado en edición) |
| `descripcion` | Descripción | `text` (auto-llena del catálogo) | Obligatorio |
| `precio_unit_sin_iva` | Precio Unit. Sin IVA ($) | `number` (`step="0.0001"`, `min="0"`) | Al cambiar: si `>= 15` sugiere `A_POR_PUERTA` y `dias_colchon = 0` |
| `cubeta` | Cubeta de Compra | `select` (`A_POR_PUERTA`, `B_MIN_MAX`) | Obligatorio |
| `proveedor_ref` | Proveedor Referencia | `select` (`Didelco`, `Lemus`, `Freund`, `TodoKolor`, `Didelco / Lemus`) | Obligatorio |
| `clase_abc` | Clase ABC | `select` (`A`, `B`, `C`) | Default `A` |
| `clase_xyz` | Clase XYZ | `select` (`X`, `Y`, `Z`, `?`) | Default `Y` |
| `dias_colchon` | Días de Colchón | `number` (`min="0"`, `max="15"`) | Default `0` para Cubeta A, `3` o `5` para Cubeta B |
| `multiplo_compra` | Múltiplo de Compra | `number` (`min="1"`) | Default `1` (ej. `200` discos, `50` corte) |
| `estado` | Estado | `select` (`ACTIVO`, `PENDIENTE_SKU`, `INACTIVO`) | Default `ACTIVO` |

---

### Módulo C — Control Semanal de Error de Compras (`ControlErrorPage.jsx`)

**Objetivo:** Registrar en 5 minutos cada viernes si faltó o sobró material, y generar respaldo numérico automático para gerencia.

#### 4.C.1 Visualización de Datos
- **4 Tarjetas KPI (desde `controlError.summary`):**
  1. `% Líneas con Faltante` — Verde si `< 5%`, Rojo si `>= 5%` (`Meta < 5%`).
  2. `% Sobrante > 30%` — Verde si `< 20%`, Ámbar/Rojo si `>= 20%` (`Meta < 20%`).
  3. `Sesgo Neto (unid.)` — Indica si sistemáticamente se compra de más (`+`) o de menos (`-`).
  4. `Costo del Exceso ($)` — Suma en USD sin IVA de unidades compradas por encima de la compra ideal.
- **Gráfico Recharts (`BarChart` agrupado):**
  - Eje X: `sku` (o `semana` al filtrar por SKU).
  - Barras: `Compra Ideal` (gris/azul) vs. `Comprado Real` (naranja si exceso, rojo si faltante, verde si OK).
- **Filtro superior:** Selector de `Semana` (`TODAS`, `2026-W48`, `2026-W49`, ...).
- **Tabla principal** (`controlError.list`):
  - Columnas: `Semana`, `SKU`, `Descripción`, `Stock Ini.`, `Sugerido`, `Comprado Real`, `Consumido`, `Compra Ideal [Auto]`, `Error Unid [Auto]`, `Error % [Auto]`, `Costo Exceso $`, `Estado [Auto]` (`OK` verde, `FALTANTE` rojo, `EXCESO` naranja), `Nota / Ajuste`, `Acciones`.

#### 4.C.2 Botones y Acciones CRUD
- **Header:**
  - `[+ Registrar Cierre Semanal]` → Abre `ControlErrorModal` (`controlError.create`).
  - `[Copiar Resumen Gerencia]` → Copia al portapapeles un texto formateado con las 4 métricas de `controlError.summary` listo para pegar en WhatsApp/correo al jefe.
- **Por fila:**
  - `[Editar]` → Abre `ControlErrorModal` precargado (`controlError.update` enviando `{ rowNumber, changes }`).
  - `[Eliminar]` (confirmación) → llama `controlError.clear` con `{ rowNumber }`.

#### 4.C.3 Formulario `ControlErrorModal.jsx` (Crear / Editar con cálculo reactivo)

| Campo API (`params`) | Etiqueta UI | Tipo Input | Validación / Default |
| :--- | :--- | :--- | :--- |
| `semana` | Semana ISO | `week` o `text` (`YYYY-Www`) | Obligatorio, default semana actual (ej. `2026-W48`) |
| `sku` | SKU | `select` buscable (`catalogo.list`) | Obligatorio; auto-llena `descripcion` y `costo_unit_sin_iva` |
| `descripcion` | Descripción | `text` | Auto-llenado editable |
| `stock_inicial` | Stock Inicial | `number` (`min="0"`) | Obligatorio |
| `compra_sugerida` | Compra Sugerida (Regla) | `number` (`min="0"`) | Obligatorio |
| `comprado_real` | Comprado Real | `number` (`min="0"`) | Obligatorio |
| `consumido_salidas` | Consumido (Salidas) | `number` (`min="0"`) | Obligatorio |
| `stock_min_objetivo` | Stock Mín. Objetivo | `number` (`min="0"`) | Default `0` para Cubeta A |
| `costo_unit_sin_iva` | Costo Unit. Sin IVA ($) | `number` (`step="0.0001"`) | Auto-llenado desde `Catalogo` / `Metales_Precios_Ref` |
| `ajuste_regla` | Ajuste de Regla / Motivo | `text` | Opcional (ej. *"Subir colchón de 2 a 3 días"*) |

**Panel de vista previa en vivo dentro del modal (solo lectura antes de guardar):**
- `Compra Ideal = max(0, consumido_salidas + stock_min_objetivo - stock_inicial)`
- `Error = comprado_real - Compra Ideal`
- `Costo Exceso = max(0, Error) * costo_unit_sin_iva`
- Pill dinámico: `FALTANTE` (`Error < 0`), `EXCESO` (`Error / Ideal > 30%`), `OK` (resto).

---

### Módulo D — Comparativo de Precios de Metales (`MetalesPreciosPage.jsx`)

**Objetivo:** Mantener actualizados los precios netos sin IVA de **Didelco** y **Lemus** para elegir siempre el proveedor más económico antes de cotizar.

#### 4.D.1 Visualización de Datos
- **Gráfico Recharts (`BarChart` horizontal o vertical):** Compara `didelco_sin_iva` vs. `lemus_sin_iva` para cada metal que tiene ambos precios.
- **Tabla principal** (`metalesPrecios.list`):
  - Columnas: `SKU`, `Material`, `Didelco Sin IVA $`, `Lemus Sin IVA $`, `Mejor Proveedor [Auto]` (pill verde), `Mejor Precio $ [Auto]`, `Ahorro $/u [Auto]`, `Últ. Fecha`, `Cód. Didelco`, `Cód. Lemus`, `Acciones`.

#### 4.D.2 Botones y Acciones CRUD
- **Header:** `[+ Agregar / Actualizar Metal]` → Abre `MetalPrecioModal` (`metalesPrecios.upsert`).
- **Por fila:** `[Editar Precios]` → Abre `MetalPrecioModal` precargado con los valores del SKU.

#### 4.D.3 Formulario `MetalPrecioModal.jsx` (Upsert por `sku`)

| Campo API (`params`) | Etiqueta UI | Tipo Input | Validación / Helper |
| :--- | :--- | :--- | :--- |
| `sku` | SKU Metal | `select` (`MET-*`, `NUEVO-*`) | Obligatorio |
| `material` | Material / Especificación | `text` | Obligatorio |
| `didelco_sin_iva` | Precio Didelco Sin IVA ($) | `number` (`step="0.0001"`) | Opcional (Didelco ya cotiza sin IVA) |
| `lemus_sin_iva` | Precio Lemus Sin IVA ($) | `number` (`step="0.0001"`) | **Botón helper `[÷ 1.13]`** al lado del input para convertir automáticamente cotizaciones de Lemus (que traen IVA incluido) |
| `cod_didelco` | Cód. Didelco | `text` | Opcional |
| `cod_lemus` | Cód. Lemus | `text` | Opcional |
| `ult_fecha` | Fecha Cotización | `date` | Default fecha de hoy |
| `nota` | Nota / Calibre | `text` | Opcional (ej. *Lote AV, Ch18, 1.55 mm legal*) |

---

## 5. Reglas Transversales de UX, Validación y Manejo de Errores

1. **Idempotencia en botones de guardado:** Todos los formularios (`create`, `upsert`, `aprobar`) deben deshabilitar el botón `Guardar` mientras `isSubmitting === true` y generar un `requestId = crypto.randomUUID()` por intento para evitar registros duplicados si el usuario hace doble clic.
2. **Feedback visual inmediato:** Mostrar spinner en botón, toast de éxito en verde y recarga automática (`refetch()`) de la tabla y tarjetas KPI tras cada mutación.
3. **Manejo de errores del backend:** Capturar `{ ok: false, error: { code, message } }`:
   - `AUTH` → Redirigir a pantalla de login PIN.
   - `FORBIDDEN` → Mostrar alerta *"Tu rol no tiene permiso para esta acción"*.
   - `VALIDATION` / `CONFLICT` → Mostrar `error.message` dentro del modal sin cerrar ni borrar los campos ingresados.
4. **Formato de moneda y números:** Mostrar precios unitarios con 2 a 4 decimales (`$21.53`) y totales con 2 decimales (`$624.37`). Nunca permitir enviar `NaN` en campos numéricos (convertir vacío a `0` o `''` según corresponda).

---

## 6. Métodos Listos para Pegar en `src/services/api.js`

Asumiendo que tu cliente `api.js` ya cuenta con una función interna `callApi(action, params, requestId)` que inyecta `token` y hace `fetch(..., { method: 'POST' })`:

```javascript
// ============================================================================
// MÓDULOS v4.3: POLÍTICA SKU, CONTROL ERROR, VALIDACIÓN BOM Y PRECIOS METALES
// ============================================================================

export const politicaApi = {
  list: (params = {}) => callApi('politica.list', params),
  get: (sku) => callApi('politica.get', { sku }),
  upsert: (payload, requestId = crypto.randomUUID()) =>
    callApi('politica.upsert', payload, requestId),
  clear: (rowNumber, requestId = crypto.randomUUID()) =>
    callApi('politica.clear', { rowNumber }, requestId),
};

export const controlErrorApi = {
  list: (params = {}) => callApi('controlError.list', params),
  summary: (semana = 'TODAS') => callApi('controlError.summary', { semana }),
  create: (payload, requestId = crypto.randomUUID()) =>
    callApi('controlError.create', payload, requestId),
  update: (rowNumber, changes, requestId = crypto.randomUUID()) =>
    callApi('controlError.update', { rowNumber, changes }, requestId),
  clear: (rowNumber, requestId = crypto.randomUUID()) =>
    callApi('controlError.clear', { rowNumber }, requestId),
};

export const bomValidacionApi = {
  list: (params = {}) => callApi('bomValidacion.list', params),
  create: (payload, requestId = crypto.randomUUID()) =>
    callApi('bomValidacion.create', payload, requestId),
  update: (validacion_id, changes, requestId = crypto.randomUUID()) =>
    callApi('bomValidacion.update', { validacion_id, changes }, requestId),
  aprobar: (payload, requestId = crypto.randomUUID()) =>
    callApi('bomValidacion.aprobar', payload, requestId),
  clear: (rowNumber, requestId = crypto.randomUUID()) =>
    callApi('bomValidacion.clear', { rowNumber }, requestId),
};

export const metalesPreciosApi = {
  list: (params = {}) => callApi('metalesPrecios.list', params),
  upsert: (payload, requestId = crypto.randomUUID()) =>
    callApi('metalesPrecios.upsert', payload, requestId),
};
```
