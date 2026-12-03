# SDD-015 — Gestión del Ciclo de Vida de SKUs (Baja Lógica, Sustitución y Fusión Atómica)

| Campo | Valor |
|---|---|
| **Proyecto** | GRUPO DECORM — Sistema Maestro Unificado (DICORMS v4.5) |
| **Versión / Fecha** | 1.0 · 2026-11-30 |
| **Depende de** | SDD-011 (Motor Transaccional `_TXN` y Libro Único), SDD-012 (PMP Perpetuo), SDD-013 (`CatalogoView` / `useCatalogo`), SDD-014 (`Solicitudes_Det`, `BOM_Puertas`, `Politica_SKU`) |
| **Persistencia** | Libro único `DECORM_GROUP_v4` (`Catalogo` + 14 hojas dependientes) |
| **Backend / Frontend** | `dicorms_backend_unificado_v4.4.js` → `v4.5` · `UI_REACT` (`CatalogoView.jsx` + `useCatalogo.js`) |
| **Estado** | Propuesto para implementación — requiere confirmar decisiones `D-1` y `D-2` (§10) |

---

## 1. Propósito y Principio Rector

**Regla de control interno:** **un SKU con historial nunca se elimina; se da de baja lógicamente o se fusiona.**

En `DECORM_GROUP_v4`, el saldo de inventario, el PMP perpetuo (NIC 2) y la conciliación físico vs. sistema dependen de las filas en `Compras`, `MOVIMIENTOSInsumosOperativo`, `RecepcionesBodega` y conteos ligados al SKU. Borrar físicamente un SKU con movimientos deja registros huérfanos y rompe el cuadre contable y operativo.

Este SDD define el tratamiento formal de los 4 escenarios reales del catálogo de Grupo Decorm (135+ SKUs, incluyendo duplicados detectados como los anticorrosivos `PIN-031` vs. `PIN-015`/`PIN-022` y sustituciones de herrajes como `HER-007` → `HER-011`):

| Caso | Escenario real | Acción permitida | Rol mínimo |
|---|---|---|---|
| **A. Error sin historial** | SKU duplicado creado por error que nunca se usó (0 referencias en todo el libro) | **Eliminar** (limpiar fila de captura sin borrar/reordenar filas) | `compras` / `admin` |
| **B. Duplicado con historial** | Dos SKUs que representan el mismo artículo (ej. `PIN-031` y `PIN-015`) | **Fusionar (`merge`)** atómicamente origen → destino | **Solo `admin`** |
| **C. Sustituido por otro** | Herraje o insumo reemplazado por nueva marca/modelo (ej. `HER-007` → `HER-011`) | **Descontinuar con sucesor** (`DESCONTINUADO`) | `compras` / `admin` |
| **D. Obsoleto sin sustituto** | Producto que el taller dejó de usar definitivamente | **Inactivar** (`INACTIVO`) | `compras` / `admin` |

---

## 2. Cambios al Modelo de Datos (`Catalogo`)

### 2.1 Nuevas columnas de captura en `Catalogo`

| Columna en hoja `Catalogo` | Campo API (`SCHEMA.catalogo.inputs`) | Valores permitidos | Uso |
|---|---|---|---|
| `Activo` | `activo` | `SI` (default) / `NO` | Oculta el SKU de selectores de compra y del motor Forecast |
| `Estado Ciclo` | `estado_ciclo` | `ACTIVO` / `DESCONTINUADO` / `INACTIVO` / `ARCHIVADO` | Controla visibilidad y reglas de salida remanente |
| `Sustituido Por` | `sustituido_por` | SKU destino válido o vacío | Redirige alertas, sugiere reemplazo y enlaza en UI |
| `Motivo Baja` | `motivo_baja` | `DUPLICADO_FUSION` / `SUSTITUIDO` / `OBSOLETO` / `ERROR_CAPTURA` / texto | Trazabilidad de control interno |
| `Fecha Baja` | `fecha_baja` | `YYYY-MM-DD` | Fecha efectiva de baja o fusión |
| `Baja Por` | `baja_por` | `username` de sesión | Auditoría (respaldada en `_LOG`) |

### 2.2 Prioridad de estado en fórmulas y Forecast (Ajuste a SDD-010 y SDD-014)

- En la columna calculada `ESTADO` de `Catalogo`, **`INACTIVO` / `DESCONTINUADO` / `ARCHIVADO` tiene prioridad estricta sobre `COMPRAR` y `AGOTADO`**.
- `COMPRA SUGERIDA` devuelve **`0`** siempre que `Activo = "NO"`.
- En `dicorms_backend_unificado` → `fcIsForecastable_(cat, cfg)`: retornar `false` si `String(cat.activo || 'SI').toUpperCase() === 'NO'`. Nunca genera alertas rojas ni líneas en `solicitud.generar` ni en `cotizaciones.fromAlerts`.

---

## 3. Mapa de Integridad Referencial (14 Hojas Dependientes)

Antes de eliminar, inactivar o fusionar un SKU, el backend inspecciona automáticamente su referencia en el libro real `DECORM_GROUP_v4`:

| Grupo | Hojas inspeccionadas en `DECORM_GROUP_v4` | Columna clave | Comportamiento en `merge` |
|---|---|---|---|
| **Transaccionales** | `Compras`, `MOVIMIENTOSInsumosOperativo`, `InsumosInstaladores`, `RecepcionesBodega`, `PrestamosEquipos` | `SKU` / `Código SKU` / `SKU Equipo` | Reasigna `origen → destino` |
| **Abastecimiento** | `Cotizaciones_Detalle`, `Solicitudes_Det` | `SKU` / `sku` | Reasigna si está cerrada; **bloquea** si está abierta (`BORRADOR`/`ENVIADA`) |
| **Recetas y Políticas** | `BOM_Puertas`, `Validacion_BOM_Maestro`, `Politica_SKU` | `sku` / `SKU` | Reasigna y consolida sin duplicar `(modelo, sku)` |
| **Precios y Mapeo** | `Precios_Proveedor`, `Metales_Precios_Ref`, `Equivalencias` | `SKU Interno` / `SKU` / `SKU Catálogo` | Reasigna evitando duplicados por `(sku, proveedor)` |
| **Forecast y Error** | `Forecast_Config`, `Consumption_Observations`, `Consumption_Learning`, `Control_Error_Compras` | `sku` / `SKU` | Reasigna observaciones y recalcula aprendizaje |

---

## 4. Flujos de Negocio por Caso

### Caso A — Eliminar SKU sin historial (`catalogo.delete`)
1. El frontend consulta `catalogo.checkRefs { sku }`.
2. Si `total_refs === 0` **y** `stock_actual === 0` **y** el SKU no inicia con `GEN-`: habilita el botón **Eliminar**.
3. Al confirmar, limpia únicamente las columnas de entrada de la fila en `Catalogo` (sin `deleteRow()`, preservando fórmulas e índices) y registra `DELETE` en `_LOG`.
4. Si `total_refs > 0`: el backend rechaza con `409 HAS_HISTORY` y la UI reemplaza el botón por **"Dar de baja"** mostrando el detalle: *"No se puede eliminar: tiene 12 movimientos y 3 compras"*.

### Caso B — Fusión atómica de duplicados (`catalogo.merge`)
Operación exclusiva de **`admin`**, ejecutada en **dos pasos obligatorios** bajo `LockService` e idempotencia `_TXN` (`operation_id`):

1. **Paso 1 — Vista previa (`catalogo.mergePreview { origen, destino }`):**
   - Valida que `origen !== destino`, que ambos existan, que ninguno sea `GEN-*` y que `destino` esté `ACTIVO`.
   - Advierte si `origen` y `destino` tienen distinta `unidad` o familias incompatibles (ej. `EQU-*` con `ABR-*`).
   - Devuelve el conteo exacto de filas a reasignar por hoja, el **PMP actual vs. PMP estimado post-fusión** y una alerta crítica si ambos SKUs tienen `ultimo_conteo` registrado en la misma fecha (evita doble conteo).
2. **Paso 2 — Ejecución atómica (`catalogo.merge { origen, destino, motivo, nuevo_conteo_confirmado, requestId }`):**
   - Bloquea con `LockService.getScriptLock()` y verifica idempotencia en `_TXN`.
   - Reasigna `origen → destino` en todas las hojas dependientes (§3).
   - Agrega `origen` al campo `sku_anterior` (alias) de `destino` (separado por coma) para que el buscador de la UI y futuros importadores DTE sigan reconociendo el código viejo.
   - Si ambos tenían `stock_inicial`, los suma en `destino`; si había conflicto de conteos físicos, aplica `nuevo_conteo_confirmado` (o limpia `ultimo_conteo` exigiendo conteo físico único).
   - Marca `origen` con `activo = 'NO'`, `estado_ciclo = 'ARCHIVADO'`, `sustituido_por = destino`, `motivo_baja = 'DUPLICADO_FUSION'`, `fecha_baja = hoy`, `baja_por = user.username`.
   - Recalcula PMP de `destino` con las compras consolidadas y guarda snapshot completo `antes / después` en `_LOG`.

### Caso C — Descontinuar con sucesor (`catalogo.descontinuar`)
1. Valida que `sucesor` exista, esté `ACTIVO` y no cree un ciclo (`A → B → A`).
2. Marca el SKU viejo: `activo = 'NO'`, `estado_ciclo = 'DESCONTINUADO'`, `sustituido_por = sucesor`, `motivo_baja`, `fecha_baja`, `baja_por`.
3. **Existencia remanente:** si `stock_actual > 0`, **no bloquea salidas**; el taller puede seguir retirando las unidades restantes hasta llegar a `0`, con banner informativo en `MovimientosView` (*"Sustituido por HER-011 · Quedan 8 u., consumir primero"*).
4. **Migración opcional:** si el usuario marca `migrar_bom = true` o `migrar_politica = true`, migra las líneas activas al sucesor respetando `R-04` de SDD-014 (un SKU no puede quedar simultáneamente en método BOM y CONSUMO).
5. **Transición automática a `ARCHIVADO`:** cuando `stock_actual === 0` y no existen recepciones ni documentos pendientes, el cierre semanal (o el último movimiento que lo deja en 0) cambia `estado_ciclo` a `ARCHIVADO`.

### Caso D — Inactivar sin sustituto (`catalogo.inactivar`)
- Mismo flujo que el Caso C sin `sustituido_por`.
- Si `stock_actual > 0`, ofrece dos caminos explícitos en el modal:
  1. **Consumir hasta agotar:** queda `INACTIVO` visible solo para salidas hasta llegar a `0`.
  2. **Dar de baja física por obsolescencia/merma:** genera atómicamente un movimiento `Ajuste (-)` por el saldo actual en `MOVIMIENTOSInsumosOperativo` con motivo `OBSOLESCENCIA` (requiere `admin`), deja `stock_actual = 0` y pasa directo a `ARCHIVADO`.

---

## 5. Bloqueos de Seguridad (Pre-Check Obligatorio)

| Código | Condición detectada | Acción del sistema |
|---|---|---|
| **B-01** | `SKU` inicia con `GEN-*` | **Bloqueo total:** los contenedores genéricos no se eliminan, inactivan ni fusionan. |
| **B-02** | Tiene solicitud (`Solicitudes_Det`), cotización (`Cotizaciones_Detalle`) u orden (`OrdenesCompra`) en estado abierto | **Bloqueo:** lista los documentos abiertos (`SOL-*`, `COT-*`, `OC-*`) para cerrarlos o reasignarlos primero. |
| **B-03** | Es un equipo `EQU-*` con préstamo activo sin devolver (`PrestamosEquipos`) | **Bloqueo:** exige registrar devolución antes de dar de baja. |
| **B-04** | Está activo en `BOM_Puertas` o `Validacion_BOM_Maestro` | **Exige decisión:** proporcionar `sustituido_por` para migrar la receta o confirmar eliminación de la línea BOM. |
| **B-05** | `stock_actual !== 0` al inactivar/descontinuar | **Advertencia con elección:** permitir salidas hasta 0, o emitir `Ajuste (-)` por obsolescencia (con autorización `admin`). |
| **B-06** | En `merge`: unidades distintas o ambos tienen `ultimo_conteo` en fechas recientes | **Bloqueo en preview:** exige confirmación explícita del conteo físico resultante. |

---

## 6. Contrato de API (`dicorms_backend_unificado_v4.5.js`)

| Acción (`action`) | `admin` | `compras` | `bodega` | `taller` | `lectura` | Descripción |
|---|:-:|:-:|:-:|:-:|:-:|---|
| `catalogo.checkRefs` | ✔ | ✔ | ✔ | — | ✔ | Cuenta referencias en las 14 hojas + bloqueos `B-01…B-05` |
| `catalogo.delete` | ✔ | ✔ | — | — | — | Limpia fila solo si `total_refs === 0` y `stock === 0` |
| `catalogo.inactivar` | ✔ | ✔ | — | — | — | Baja lógica sin sucesor (+ `Ajuste (-)` opcional solo `admin`) |
| `catalogo.descontinuar` | ✔ | ✔ | — | — | — | Baja lógica con `sustituido_por` + migración opcional BOM/Política |
| `catalogo.reactivar` | ✔ | — | — | — | — | Revierte `INACTIVO`/`ARCHIVADO` a `ACTIVO` (no aplica a fusionados) |
| `catalogo.mergePreview` | ✔ | — | — | — | — | Simula fusión, cuenta filas afectadas y estima impacto PMP |
| `catalogo.merge` | ✔ | — | — | — | — | Ejecuta fusión atómica bajo `LockService` + `_TXN` + `_LOG` |

---

## 7. Diseño de Interfaz en React (`UI_REACT`)

### 7.1 Cambios en `CatalogoView.jsx` y `useCatalogo.js`
- **Hook `useCatalogo({ includeInactive = false, allowLegacyStockOut = false })`:**
  - Por defecto (`includeInactive: false`) oculta `INACTIVO`, `DESCONTINUADO` y `ARCHIVADO` en selectores de **Compras, Cotizaciones, Solicitudes y BOM**.
  - En **`MovimientosView`** (salidas) usa `allowLegacyStockOut: true` para incluir `DESCONTINUADO`/`INACTIVO` que aún tengan `stock_actual > 0`, mostrando etiqueta ámbar *"Consumir saldo restante"*.
- **Barra superior de `CatalogoView`:** agregar toggle **`[Mostrar inactivos y archivados]`** (apagado por defecto).
- **Por fila en `CatalogoView`:**
  - Menú de 3 puntos (`⋮`) junto a Editar y Kardex: `Dar de baja / Sustituir`, `Fusionar con otro SKU` (solo `admin`), `Eliminar` (solo si `total_refs === 0`) o `Reactivar` (si inactivo, solo `admin`).
  - Chip de estado `DESCONTINUADO` / `INACTIVO` / `ARCHIVADO` y, si existe `sustituido_por`, badge clicable **`→ HER-011`** que filtra o abre la ficha del sucesor.

### 7.2 Modales nuevos (`src/components/v45/`)
1. **`SkuBajaModal.jsx`:** al abrir ejecuta `catalogo.checkRefs`, muestra bloqueos (`B-01…B-05`), permite elegir *Inactivar* o *Sustituir por SKU*, checkboxes *Migrar BOM* / *Migrar Política*, y opción de *Ajuste (-) por obsolescencia* si hay stock.
2. **`SkuMergeModal.jsx` (solo `admin`):** flujo en 2 pasos (1. Seleccionar destino y revisar tabla de impacto + advertencia de PMP y conteo desde `catalogo.mergePreview`; 2. Confirmar escribiendo el SKU destino + `useIdempotentSubmit` → `catalogo.merge`).

---

## 8. Reflejo Contable (Referencia NIC 2 / PMP)

- **Fusión (`merge`) o Sustitución con consumo remanente:** **no genera asiento contable**. Es una reclasificación auxiliar dentro de la misma cuenta de inventarios; el PMP del SKU destino se recalcula con el historial consolidado.
- **Baja física por obsolescencia/daño (`Ajuste (-)` con autorización):** si se dan de baja 10 unidades con PMP de \$1.50 (\$15.00 totales):

| Código | Cuenta Contable | Debe (\$) | Haber (\$) |
|---|---|---:|---:|
| `[Código]` | Pérdida por mermas / obsolescencia de inventario | 15.00 | — |
| `[Código]` | Inventarios – Insumos | — | 15.00 |
| **Concepto:** | *Baja física de SKU inactivo sin sustituto (10 u. × PMP \$1.50); movimiento `Ajuste (-)` registrado en Kardex y autorizado en `_LOG`.* | **15.00** | **15.00** |

---

## 9. Plan de Implementación por Fases

1. **Fase 1 (Base y visibilidad):** agregar columnas de ciclo de vida a `Catalogo`, actualizar fórmula `ESTADO`/`COMPRA SUGERIDA` y `fcIsForecastable_()`, y agregar el toggle `"Mostrar inactivos"` en `CatalogoView` + filtro en `useCatalogo`.
2. **Fase 2 (Baja controlada y sustitución):** implementar `catalogo.checkRefs`, `catalogo.delete`, `catalogo.inactivar`, `catalogo.descontinuar` y `SkuBajaModal.jsx`.
3. **Fase 3 (Fusión atómica):** implementar `catalogo.mergePreview`, `catalogo.merge` (con `LockService`, `_TXN`, alias `sku_anterior` y recálculo PMP) y `SkuMergeModal.jsx` para limpiar los duplicados actuales del catálogo (`PIN-031`, etc.).

---

## 10. Decisiones por Confirmar

| ID | Decisión | Propuesta recomendada |
|---|---|---|
| **D-1** | ¿Quién puede ejecutar `catalogo.merge`? | **Solo `admin`** (modifica historial de 14 hojas y recalcula PMP). |
| **D-2** | ¿Un SKU `DESCONTINUADO` o `INACTIVO` con stock $> 0$ puede seguir saliendo a taller? | **Sí, hasta agotar existencia**, mostrando aviso del sucesor en `MovimientosView`, y bloqueando cualquier compra nueva. |
