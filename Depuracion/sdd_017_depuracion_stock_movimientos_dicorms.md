# SDD-017 — Depuración de Integridad de Stock, Kardex, Idempotencia y Saneamiento de Libro Maestro (`DICORMS v4.7.2.0`)

**Proyecto:** DICORMS — Grupo Decorm (El Salvador)  
**Versión objetivo:** `4.7.2.0` (sobre `Code.gs v4.7.1.0` + `DECORM_GROUP_v4.xlsx`)  
**Fecha:** 2026-12-06  
**Autor:** Arquitectura Técnica / Auditoría Operativa  
**Destinatario de ejecución:** Agente de desarrollo (Antigravity)  
**Prioridad:** Crítica (`P0`) — Integridad de inventario y saldos en tiempo real

## 1. Resumen Ejecutivo y Diagnóstico Raíz

Al registrar una salida de **513 unidades** de `ABR-001` (*Disco de lija seco 127 mm Pferd grano 80*) el `2026-12-06`, el inventario en `Catalogo` siguió mostrando **538 unidades**. La auditoría cruzada entre `DECORM_GROUP_v4.xlsx` y `Code.gs (v4.7.1.0)` identificó **6 defectos estructurales** que explican el incidente y afectan potencialmente a los 135 SKUs activos:

| ID | Severidad | Componente | Síntoma observado | Causa raíz verificada |
| :--- | :--- | :--- | :--- | :--- |
| **BUG-01** | `P0` Crítico | `Code.gs` + `Catalogo` | Las salidas nuevas no descuentan stock (`ABR-001` quedó en `538`). | `createMovimiento_` guarda `Tipo = "Salida (Taller)"` y `handleInstaladoresBatch_` guarda `"Salida (Instalador)"`, pero `Catalogo!M`, `Catalogo!Q` y `ForecastService` (`fcNet_`, `fcVerifiedStock_`, `fcBuildContext_`) filtran por igualdad exacta `"Salida"`. Además, `handleCatalogoKardex_` trata `"Entrada (Compra)"` como salida. |
| **BUG-02** | `P0` Crítico | `executeInventoryTx_` (`_TXN`) | La salida de `513` se insertó **3 veces** (filas `121–123`, total `1,539`). | Si el frontend no envía `operation_id`, `executeInventoryTx_` genera uno aleatorio distinto por reintento y solo valida idempotencia por `opId`, ignorando `payload_hash` repetido en segundos (`12:06:59`, `12:07:02`, `12:07:07`). |
| **BUG-03** | `P0` Crítico | `SCHEMA.movimientos` + `ensureCapacity_` | 47 filas tienen el mismo ID `MOV-0107`, 31 filas vacías (`124–154`) marcan `ERROR CANT` y se pierden `ref_tipo`/`ref_id`/`lote_id`/`uid`. | `id` está declarado en `computed` en vez de `inputs`, `createMovimiento_` nunca invoca `nextCorrelative_('MOV', 'MOV', 4)`, y `SCHEMA.movimientos.inputs` omite `ref_tipo`, `ref_id`, `lote_id`, `origen`, `uid`, `updated_at`. Al expandir filas, `ensureCapacity_` arrastra valores estáticos (`MOV-0107`, `MIGRACION`). |
| **BUG-04** | `P1` Alto | `Compras` (Excel) + `createCompra_` | Stock inflado en 4 SKUs (`ABR-001 +200`, `ABR-005 +20`, `ABR-004 +10`, `SEL-002 +5`). | La compra a Freund del `2026-11-19` (cotización `41102736`) está duplicada en filas `55–58` (con IVA) y `62–65` (neto). Además, `createCompra_` escribe una segunda fila `"Entrada (Compra)"` en `MOVIMIENTOSInsumosOperativo`. |
| **BUG-05** | `P1` Alto | `handleComprasRegularizarDte_` | Riesgo de destruir fórmulas financieras en `Compras`. | Usa índices numéricos hardcodeados erróneos (`rData[4]` lee `Unidad`, `rData[5]` lee `Cant. pedida`, y escribe `Tipo DTE`, `N.º DTE` y `Observaciones` sobre columnas `9, 10, 11` que contienen fórmulas de `Total pagado`, `Costo neto` e `IVA`). |
| **BUG-06** | `P2` Medio | `Catalogo!Q` y `Catalogo!R` | `Mov. post-conteo` omite ajustes; 22 SKUs muestran desfase entre conteo físico y stock sistema. | `Catalogo!Q` no incluye `Ajuste (+)`/`Ajuste (-)` ni `Salida*`. `Catalogo!R` (`STOCK ACTUAL`) apunta fijo a `N4` (`Stock teórico`) sin política explícita frente al conteo físico. |

## 2. Alcance y Reglas No Negociables

1. **Preservación de arquitectura y compatibilidad:** Todas las fórmulas deben funcionar idénticamente en **Google Sheets** y **Microsoft Excel** (solo funciones estándar: `SUMIFS`, `IF`, `AND`, `OR`, `INDEX/MATCH`; prohibido `XLOOKUP`, `FILTER`, `UNIQUE`, `LAMBDA`).
2. **Cero pérdida de historial:** Nunca usar `deleteRow()` sobre `Catalogo` ni borrar registros históricos legítimos. La limpieza en `MOVIMIENTOSInsumosOperativo` y `Compras` debe ejecutarse con respaldo previo y registro en `_LOG`.
3. **Fuente Única de Verdad (SSOT) para entradas y salidas:**
   - **Entradas por compra:** Se contabilizan exclusivamente desde la hoja `Compras` (`Catalogo!K`). Las filas informativas `"Entrada (Compra)"` en `MOVIMIENTOSInsumosOperativo` **nunca** deben sumarse en `Catalogo!L` ni restarse en `handleCatalogoKardex_`.
   - **Salidas, devoluciones y ajustes:** Se contabilizan exclusivamente desde `MOVIMIENTOSInsumosOperativo` (`Catalogo!L` y `Catalogo!M`).

## 3. Especificación de Cambios en Backend (`Code.gs` → `v4.7.2.0`)

### 3.1. Normalización de Tipos de Movimiento y Helpers Puros (Corrige `BUG-01`)

Agregar en la **Sección 1.1** de `Code.gs` los clasificadores canónicos de movimiento para que todo el backend hable un único contrato:

```javascript
const TIPOS_MOVIMIENTO_CANONICOS = ['Salida', 'Devolución', 'Ajuste (+)', 'Ajuste (-)'];

function normalizarTipoMovimiento_(tipo) {
  const raw = String(tipo || '').trim();
  if (!raw) return 'Salida';
  const low = raw.toLowerCase();
  if (low === 'salida' || low.indexOf('salida') === 0) return 'Salida';
  if (low === 'devolucion' || low === 'devolución') return 'Devolución';
  if (low === 'ajuste (+)' || low === 'ajuste+') return 'Ajuste (+)';
  if (low === 'ajuste (-)' || low === 'ajuste-') return 'Ajuste (-)';
  if (low.indexOf('entrada') === 0) return 'Entrada (Compra)';
  throw appError_('VALIDATION', 'Tipo de movimiento inválido: "' + raw + '". Valores permitidos: ' + TIPOS_MOVIMIENTO_CANONICOS.join(', '));
}

function isTipoSalida_(tipo) {
  const low = String(tipo || '').trim().toLowerCase();
  return low.indexOf('salida') === 0 || low === 'ajuste (-)';
}

function isTipoDevolucionOAjustePos_(tipo) {
  const low = String(tipo || '').trim().toLowerCase();
  return low === 'devolución' || low === 'devolucion' || low === 'ajuste (+)';
}

function isTipoEntradaCompra_(tipo) {
  return String(tipo || '').trim().toLowerCase().indexOf('entrada') === 0;
}
```

**Puntos obligatorios a actualizar en `Code.gs`:**

1. **`createMovimiento_`:**
   - Reemplazar la conversión a `'Salida (Taller)'` por `const tipoCanonico = normalizarTipoMovimiento_(payload.tipo || 'Salida');`.
   - Conservar el contexto operativo en `ref_tipo` (`'TALLER'`, `'PUERTA'`, `'INSTALADOR'`, `'OBSOLESCENCIA'`) y `taller_destino`, **no** concatenándolo en `Tipo`.
   - En la validación `G-07` (`MET|HER|VID`), evaluar `if (tipoCanonico === 'Salida' && esMaterialPuerta && !puertaRef && !payload.omitir_puerta_admin)`.
2. **`handleEntregarAPuerta_` y `handleInstaladoresBatch_`:**
   - Cambiar `tipo: 'Salida (Taller)'` y `tipo: 'Salida (Instalador)'` por `tipo: 'Salida'`, manteniendo `ref_tipo: 'PUERTA'` y `ref_tipo: 'INSTALADOR'` respectivamente.
3. **`handleCatalogoKardex_`:**
   - Filtrar/omitir movimientos donde `isTipoEntradaCompra_(m.tipo)` sea `true` (ya provienen de la hoja `Compras`), para evitar doble conteo y el error actual donde se pintaban en la columna `salida`.
   - Usar `isTipoDevolucionOAjustePos_(m.tipo)` para determinar `entrada` vs `salida`.
4. **`ForecastService` (`fcNet_`, `fcVerifiedStock_`, `fcBuildContext_`):**
   - `fcNet_`: usar `if (String(m.tipo || '').toLowerCase().indexOf('salida') === 0) net += m.cantidad; else if (m.tipo === 'Devolución') net -= m.cantidad;`.
   - `fcVerifiedStock_`: usar `if (isTipoSalida_(m.tipo)) s -= m.cantidad; else if (isTipoDevolucionOAjustePos_(m.tipo)) s += m.cantidad;`.
   - `fcBuildContext_`: reemplazar `m.tipo === 'Salida'` y `m.tipo !== 'Salida'` por `String(m.tipo || '').toLowerCase().indexOf('salida') === 0`.

### 3.2. Idempotencia Robusta por `operation_id` + Ventana `payload_hash` (Corrige `BUG-02`)

Modificar `executeInventoryTx_` en la **Sección 5** de `Code.gs`:

1. **Mantener validación por `operation_id` exacto** (si coincide `opId` y `payloadHash`, retornar respuesta cacheada; si difiere `payloadHash`, lanzar `409 CONFLICT`).
2. **Agregar guardia anti-doble-clic por `payload_hash`:** si el cliente no envió `operation_id` (o generó uno nuevo en un reintento rápido), revisar las últimas filas de `_TXN` buscando coincidencia exacta de `(modulo, payload_hash, usuario)` cuya marca `created_at` esté dentro de los últimos **60 segundos** (`IDEMPOTENCY_HASH_WINDOW_MS = 60000`).
3. Si existe coincidencia dentro de la ventana de 60 segundos:
   - **No** ejecutar `txConfig.action`.
   - Retornar la respuesta JSON ya guardada en `_TXN` agregando `{ idempotent: true, dedup_reason: 'PAYLOAD_HASH_WINDOW_60S' }`.
4. **En Frontend React (si aplica en el mismo repo):**
   - Generar un `operation_id` único al abrir el modal/formulario (no al hacer clic) y regenerarlo solo tras éxito o cambio de datos.
   - Bloquear el botón de envío (`disabled={submitting}`) hasta recibir respuesta del servidor.

### 3.3. Esquema Completo y Correlativo Atómico en `MOVIMIENTOSInsumosOperativo` (Corrige `BUG-03`)

1. **Actualizar `SCHEMA.movimientos` en `Code.gs`:**

```javascript
  movimientos: {
    sheet: 'MOVIMIENTOSInsumosOperativo',
    headerRow: 1,
    firstRow: 2,
    pk: 'id',
    slotCols: ['Fecha', 'SKU'],
    inputs: {
      id: 'ID',
      fecha: 'Fecha',
      tipo: 'Tipo',
      sku: 'SKU',
      cantidad: 'Cantidad',
      taller_destino: 'Taller / destino',
      entregado_a: 'Entregado a (persona)',
      ref_tipo: 'ref_tipo',
      ref_id: 'ref_id',
      lote_id: 'lote_id',
      origen: 'origen',
      observaciones: 'Observaciones',
      uid: 'uid',
      updated_at: 'updated_at',
    },
    computed: {
      descripcion: 'Descripción',
      unidad: 'Unidad',
      costo_estimado: 'Costo estimado $',
      clave_mes: 'Clave mes',
      validacion: 'Validación',
    },
    types: {
      fecha: 'date',
      cantidad: 'number',
    },
  },
```

2. **Asignación automática de correlativo `MOV-NNNN`:**
   - En `createMovimiento_` (y en cualquier llamada interna a `createRow_('movimientos', ...)` desde `createCompra_`, `handleInstaladoresBatch_` y `handleRecepcionesCreate_`):
     - Si `!payload.id`, asignar `payload.id = nextCorrelative_('MOV', 'MOV', 4).formatted`.
     - Si `!payload.origen`, asignar `payload.origen = 'APP_WEB'`.
     - Si `!payload.uid`, asignar `payload.uid = 'MOV-' + Utilities.getUuid().substring(0, 8)`.
     - Asignar `payload.updated_at = Utilities.formatDate(new Date(), SCRIPT_CONFIG.TIMEZONE, 'yyyy-MM-dd HH:mm:ss')`.
3. **Blindaje de `ensureCapacity_`:**
   - Al copiar `templateRow` hacia `addRows`, asegurarse de limpiar **todas** las columnas de `def.inputs` (al estar `id`, `origen`, `uid`, `updated_at` ahora en `inputs`, ya no se arrastrará jamás `MOV-0107` ni `MIGRACION` a filas vacías).

### 3.4. Corrección de `handleComprasRegularizarDte_` (Corrige `BUG-05`)

Reemplazar los índices hardcodeados (`rData[4]`, `rData[5]`, columnas `9, 10, 11`) por lectura/escritura basada en `SCHEMA.compras`:

```javascript
function handleComprasRegularizarDte_(params, user, requestId) {
  const rowNum = Number(params && (params.row_number || params.rowNumber));
  if (!rowNum || rowNum < SCHEMA.compras.firstRow) {
    throw appError_('VALIDATION', 'Debe especificar row_number válido para regularizar DTE.');
  }
  const compra = getCompraByRow_({ rowNumber: rowNum });
  const nuevoTipo = params.tipo_dte || 'CCF';
  const nuevoDte = params.n_dte || '';

  const changes = {
    tipo_dte: nuevoTipo,
    n_dte: nuevoDte,
  };
  if (params.observaciones !== undefined) {
    changes.observaciones = params.observaciones;
  }

  const upd = updateRowByIndex_('compras', rowNum, changes, user, requestId);
  const tax = calculateDteTaxBreakdown_(compra.precio_unit_pagado, nuevoTipo, compra.proveedor);
  updatePmpPerpetuo_(compra.sku, Number(compra.cant_recibida || 0), tax.afecta_pmp_unit);

  logAudit_(user, 'REGULARIZAR_DTE', 'compras', 'Row_' + rowNum, compra, {
    sku: compra.sku,
    nuevo_tipo_dte: nuevoTipo,
    nuevo_dte: nuevoDte,
    pmp_recalculado_con: tax.afecta_pmp_unit,
  });

  return { ok: true, row_number: rowNum, sku: compra.sku, nuevo_tipo_dte: nuevoTipo, row: upd.row };
}
```

### 3.5. Política de `createCompra_` y Prevención de Duplicados en `Compras` (Corrige `BUG-04`)

1. En `createCompra_`: antes de insertar, verificar si ya existe una fila en `Compras` con la misma combinación `(fecha, proveedor, sku, cant_recibida)` y mismo `n_dte` (cuando `n_dte` no esté vacío) o registrada en los últimos 60 segundos; si existe, rechazar con `409 DUPLICATE_PURCHASE` salvo `forzar_duplicado: true`.
2. Evaluar si `createCompra_` sigue registrando espejo `"Entrada (Compra)"` en `MOVIMIENTOSInsumosOperativo`: si se conserva por trazabilidad de auditoría, asignar siempre `id = nextCorrelative_('MOV', 'MOV', 4).formatted`, `ref_tipo = 'COMPRA'` y mantener la regla estricta de que `Catalogo!L` y `handleCatalogoKardex_` **excluyen** `"Entrada (Compra)"`.

## 4. Especificación de Saneamiento de `DECORM_GROUP_v4.xlsx` (y Google Sheet Activo)

El agente debe ejecutar esta depuración en el archivo `DECORM_GROUP_v4.xlsx` (y proveer una función ejecutable única `repararIntegridadStockV472()` en `Code.gs` para aplicar los mismos cambios en el Google Sheet en producción).

### 4.1. Hoja `MOVIMIENTOSInsumosOperativo`

1. **Eliminar duplicados del incidente `ABR-001`:**
   - Borrar el contenido de las filas **122** y **123** (`Salida (Taller)`, `ABR-001`, `513` c/u).
2. **Limpiar filas fantasma:**
   - Limpiar las **31 filas vacías** `124–154` que tienen `ID = "MOV-0107"` y `origen = "MIGRACION"` (y que generan `ERROR CANT` en columna `Q`).
3. **Normalizar `Tipo` en fila `121`:**
   - Cambiar `C121` de `"Salida (Taller)"` a `"Salida"`.
   - Rellenar `L121` (`ref_tipo`) = `"TALLER"`, `M121` (`ref_id`) = `"Sonsonate"`, `O121` (`origen`) = `"APP_WEB"`.
4. **Renumerar correlativos duplicados:**
   - La fila `108` conserva `MOV-0107`.
   - Renumerar secuencialmente desde la fila `109` hasta la `121`: `MOV-0108` … `MOV-0120`.
   - Actualizar en la hoja `_SEQ` la clave `MOV` con `UltimoValor = 120` (o el último correlativo válido tras la limpieza).

### 4.2. Hoja `Compras` (Eliminación de Compra Duplicada Freund `2026-11-19`)

Verificar y confirmar con Cristian antes de borrar definitivamente, o aplicar limpieza directa del bloque duplicado de cotización `41102736`:

| SKU | Fila bloque 1 (Cotización `41102736`, precio con IVA) | Fila bloque 2 (Registro neto / DTE) | Cantidad duplicada | Acción recomendada |
| :--- | :--- | :--- | ---: | :--- |
| `SEL-002` | Fila `55` (`$27.50`, sin DTE) | Fila `62` (`$24.33`, DTE `DF76AE03...`) | `5` | Eliminar fila `55` (conservar fila `62` que ya tiene N.º DTE). |
| `ABR-001` | Fila `56` (`$0.70`, sin DTE) | Fila `63` (`$0.61`, sin DTE) | `200` | Eliminar fila `56` (conservar fila `63` a precio neto; completar N.º DTE). |
| `ABR-005` | Fila `57` (`$0.80`, sin DTE) | Fila `64` (`$0.70`, sin DTE) | `20` | Eliminar fila `57` (conservar fila `64`). |
| `ABR-004` | Fila `58` (`$0.80`, sin DTE) | Fila `65` (`$0.70`, sin DTE) | `10` | Eliminar fila `58` (conservar fila `65`). |

> **Nota crítica sobre `ABR-001`:**
> - **Sin borrar fila 56 de `Compras`:** `150` inicial + `600` compras − `212` salidas previas − `513` salida del 06/12 = **`25` discos**.
> - **Borrando la compra duplicada de `200` (fila 56):** `150` inicial + `400` compras − `212` salidas previas = `338` disponibles antes del 06/12. Si el objetivo de la salida del 06/12 era ajustar el sistema al conteo real (`50` o `25` discos), ajustar la cantidad en `G121` de `513` a `313` (para dejar `25`) o `288` (para dejar `50`). **El agente debe reportar ambos saldos y pedir confirmación de `G121` si elimina la fila 56.**

### 4.3. Fórmulas Blindadas en `Catalogo` (Filas `4` a `1050`)

Aplicar las siguientes fórmulas en todo el rango activo de `Catalogo` (manteniendo compatibilidad 100% Excel + Google Sheets):

1. **Columna `M` (`Salidas [Auto]`):** usar comodín `"Salida*"` para soportar tanto `"Salida"` canónico como cualquier legado `"Salida (Taller)"` / `"Salida (Instalador)"`:
   ```excel
   =IF($A4="",0,SUMIFS(MOVIMIENTOSInsumosOperativo!$G$2:$G$5046,MOVIMIENTOSInsumosOperativo!$D$2:$D$5046,$A4,MOVIMIENTOSInsumosOperativo!$C$2:$C$5046,"Salida*")+SUMIFS(MOVIMIENTOSInsumosOperativo!$G$2:$G$5046,MOVIMIENTOSInsumosOperativo!$D$2:$D$5046,$A4,MOVIMIENTOSInsumosOperativo!$C$2:$C$5046,"Ajuste (-)"))
   ```
2. **Columna `Q` (`Mov. post-conteo [Auto]`):** incluir `"Salida*"`, `"Ajuste (+)"` y `"Ajuste (-)"`:
   ```excel
   =IF(OR($A4="",P4=""),0,SUMIFS(Compras!$G$2:$G$5050,Compras!$C$2:$C$5050,$A4,Compras!$A$2:$A$5050,">"&P4)+SUMIFS(MOVIMIENTOSInsumosOperativo!$G$2:$G$5046,MOVIMIENTOSInsumosOperativo!$D$2:$D$5046,$A4,MOVIMIENTOSInsumosOperativo!$C$2:$C$5046,"Devolución",MOVIMIENTOSInsumosOperativo!$B$2:$B$5046,">"&P4)+SUMIFS(MOVIMIENTOSInsumosOperativo!$G$2:$G$5046,MOVIMIENTOSInsumosOperativo!$D$2:$D$5046,$A4,MOVIMIENTOSInsumosOperativo!$C$2:$C$5046,"Ajuste (+)",MOVIMIENTOSInsumosOperativo!$B$2:$B$5046,">"&P4)-SUMIFS(MOVIMIENTOSInsumosOperativo!$G$2:$G$5046,MOVIMIENTOSInsumosOperativo!$D$2:$D$5046,$A4,MOVIMIENTOSInsumosOperativo!$C$2:$C$5046,"Salida*",MOVIMIENTOSInsumosOperativo!$B$2:$B$5046,">"&P4)-SUMIFS(MOVIMIENTOSInsumosOperativo!$G$2:$G$5046,MOVIMIENTOSInsumosOperativo!$D$2:$D$5046,$A4,MOVIMIENTOSInsumosOperativo!$C$2:$C$5046,"Ajuste (-)",MOVIMIENTOSInsumosOperativo!$B$2:$B$5046,">"&P4))
   ```
3. **Columna `R` (`STOCK ACTUAL [Auto]`):**
   - Mantener `=IF($A4="",0,N4)` **solo si** el flujo operativo oficial exige regularizar diferencias con movimientos `Ajuste (+)` / `Ajuste (-)`.
   - Si se desea que el conteo físico gobierne el stock automáticamente (alineado con `fcVerifiedStock_` en `ForecastService`), actualizar a:
     ```excel
     =IF($A4="",0,IF(AND(O4<>"",P4<>""),O4+Q4,N4))
     ```

## 5. Plan de Ejecución para el Agente Antigravity

Ejecutar estrictamente en este orden:

1. **Paso 1 — Respaldo:** Crear copia de seguridad de `Code.gs` (`Code.gs.bak`) y `DECORM_GROUP_v4.xlsx` (`DECORM_GROUP_v4_backup_20261206.xlsx`).
2. **Paso 2 — Parche de `Code.gs` (`v4.7.2.0`):**
   - Actualizar `SCRIPT_CONFIG.VERSION = '4.7.2.0'`.
   - Implementar helpers `normalizarTipoMovimiento_`, `isTipoSalida_`, `isTipoDevolucionOAjustePos_`, `isTipoEntradaCompra_`.
   - Corregir `SCHEMA.movimientos`, `createMovimiento_`, `handleEntregarAPuerta_`, `handleInstaladoresBatch_`, `handleCatalogoKardex_`, `fcNet_`, `fcVerifiedStock_`, `fcBuildContext_`, `executeInventoryTx_`, `handleComprasRegularizarDte_` y `createCompra_`.
   - Agregar la función administrativa única `repararIntegridadStockV472()` ejecutable desde el editor de Apps Script para sanear el Google Sheet en vivo.
3. **Paso 3 — Saneamiento de `DECORM_GROUP_v4.xlsx`:**
   - Aplicar limpieza en `MOVIMIENTOSInsumosOperativo`, `_SEQ`, `Compras` (con confirmación de `G121`) y actualización de fórmulas en `Catalogo!M4:M1050` y `Catalogo!Q4:Q1050`.
   - Recalcular todas las fórmulas con LibreOffice / Google Sheets y verificar **0 errores** (`#REF!`, `#N/A`, `#VALUE!`, `#NAME?`, `#DIV/0!`).
4. **Paso 4 — Verificación y Pruebas de Regresión:** Ejecutar la matriz de pruebas de la Sección 6 antes de desplegar la nueva versión de Web App.

## 6. Criterios de Aceptación y Matriz de Pruebas

| Caso | Escenario de prueba | Resultado esperado |
| :--- | :--- | :--- |
| **TC-01** | Crear salida de `10` unidades de un SKU activo desde `movimientos.create` enviando `tipo: "Salida"` o `"Salida (Taller)"`. | Se guarda `Tipo = "Salida"`, ID secuencial único `MOV-NNNN` (`_SEQ.MOV` incrementa +1), `ref_tipo`/`uid`/`updated_at` poblados y `Catalogo!R` descuenta exactamente `10`. |
| **TC-02** | Enviar el mismo payload de `movimientos.create` **3 veces en < 10 s** sin `operation_id`. | Solo se inserta **1 fila** en `MOVIMIENTOSInsumosOperativo` y `_TXN`; los intentos 2 y 3 devuelven `idempotent: true` sin descontar stock adicional. |
| **TC-03** | Consultar `catalogo.kardex` para `ABR-001` y `PIN-032`. | Las compras aparecen una sola vez (desde `Compras`) en columna `entrada`; ninguna fila `"Entrada (Compra)"` se resta como `salida`; el `saldo_corrido` final coincide con `Stock teórico`. |
| **TC-04** | Ejecutar `forecast.get` y `forecast.learning.run` tras registrar una salida nueva. | `fcNet_` y `fcVerifiedStock_` contabilizan la salida nueva correctamente. |
| **TC-05** | Ejecutar `compras.regularizarDte` sobre una fila de `Compras`. | Solo se actualizan `Tipo de DTE`, `N.º DTE / Factura` y `Observaciones`; las fórmulas en `Total pagado $`, `Costo neto $` e `IVA crédito fiscal $` permanecen intactas. |
| **TC-06** | Auditoría completa del libro `DECORM_GROUP_v4.xlsx`. | `0` IDs duplicados en `MOVIMIENTOSInsumosOperativo`, `0` filas con `ERROR CANT`, `0` errores de fórmula en las 43 hojas, y `ABR-001` cuadrado tras la limpieza. |
