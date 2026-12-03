# SDD-016 — Requerimiento de Metales por Puerta (Individual y Consolidado para N Puertas)

| Campo | Valor |
| :--- | :--- |
| **Proyecto** | GRUPO DECORM — DICORMS (React 19 + Vite + Tailwind v4 + TanStack Query + Google Apps Script + Google Sheets) |
| **Versión / Fecha** | v4.5.0 · 2026-12-02 |
| **Libro destino** | `DECORM_GROUP_v4` (mismo libro maestro; no crear archivo separado) |
| **Depende de** | `AgendaDePuertas`, `Catalogo`, `BOM_Puertas`, `_SEQ`, `_LOG`, `_TXN`, SDD-014 (`Solicitudes_Cab`) |
| **Numeración** | Renumerado de `SDD-015` a **`SDD-016`** para evitar colisión con `SDD-015` (Ciclo de Vida de SKU: Baja y Fusión) |
| **Objetivo** | Registrar el requerimiento técnico de metales por puerta (tubos, varillas, láminas, ángulos, platinas) y consolidar pedidos para **1, 3 o N puertas** con exportación limpia a Excel, PDF, WhatsApp y puente hacia Compras. |

## 1. Decisión arquitectónica: ¿crear hoja nueva o reusar una existente?

**Sí debes crear 2 hojas nuevas dentro de `DECORM_GROUP_v4`: `Req_Metales` y `Req_Pedidos`.**

- **Por qué no agregar columnas a `AgendaDePuertas`:** `AgendaDePuertas` tiene granularidad **1 fila = 1 puerta**. Una puerta requiere entre 4 y 12 líneas de metal distintas (`Tubo 4×2`, `Tubo 2×1`, `Tubo 3/4`, `Lámina`, `Varilla 5/8`, etc.), lo cual exige una relación **1:N** (`puerta_id` → `AgendaDePuertas[SKU Puerta]`).
- **Por qué no usar `Solicitudes_Det` directamente:** `Req_Metales` captura el **requerimiento técnico bruto por puerta** definido por taller/maestro (sin restar inventario). `Solicitudes_Cab` / `Solicitudes_Det` (SDD-014) representa la **compra neta semanal** (restando stock conciliado y tránsito). En fase 2, `solicitud.generar` podrá leer líneas confirmadas de `Req_Metales` como fuente prioritaria.
- **Por qué no crear otro Google Sheet:** partir los datos en otro libro rompe las validaciones contra `Catalogo` y `AgendaDePuertas`, duplica autenticación y complica la trazabilidad en `_LOG`.

## 2. Mejoras aplicadas sobre las 3 propuestas originales

1. **Soporte para 1, 3 o N puertas (sin tope artificial de 3):** se elimina el bloqueo rígido `máximo 3 puertas` de la regla `R-02`. El backend consolida cualquier cantidad `N >= 1` de puertas seleccionadas (con filtros por taller, estado y selección rápida "Todas las programadas"). En pantalla, cuando `N <= 4` se muestra una columna por puerta; cuando `N > 4` se compacta automáticamente a una columna `Desglose por puerta` con tooltip/expandible para mantener lectura limpia.
2. **Subtotales por unidad (corrección del total mezclado):** en el prototipo original `Total: 5` sumaba `1 barra + 2 barras + 2 láminas`. Ahora el consolidado y la vista individual nunca suman unidades heterogéneas: muestran **Total de líneas** y **resumen por unidad** (ej. `3 barra 6 m · 2 lámina`).
3. **Edición en línea y confirmación en 1 clic:** además de agregar y anular (`×`), el maestro puede editar cantidad/nota o alternar `Confirmada` directamente desde la tabla sin borrar y volver a crear la línea.
4. **Botón "Cargar desde receta BOM":** si la puerta tiene modelo en `BOM_Puertas` con metales (`MET-*`), precarga las líneas sugeridas como `confirmada = NO` multiplicadas por `Unidades` de la puerta para que el maestro solo ajuste y confirme.
5. **Alineación 1:1 con DICORMS v4.4:** nombres de llave real (`SKU Puerta`), talleres canónicos (`Sonsonate`, `Santa Ana`, `Taller Central`), idempotencia con `request_id` (`_TXN`), bloqueos `LockService` y registro en `_LOG`.

## 3. Modelo de datos (encabezados listos para pegar en transpuesto)

### 3.1 Hoja nueva: `Req_Metales`

| # | Campo exacto | Tipo | Regla / Ejemplo |
| :---: | :--- | :--- | :--- |
| 1 | `req_id` | Texto | `RQM-26-0001` (consecutivo en `_SEQ`, clave `RQM`) |
| 2 | `puerta_id` | Texto | Obligatorio; coincide con `AgendaDePuertas[SKU Puerta]` (ej. `DEC-10-12`) |
| 3 | `sku` | Texto | SKU de `Catalogo` (`MET-*`) o `NUEVO` si es material libre |
| 4 | `material` | Texto | Nombre visible (ej. `Tubo 4x2 Galv.`) |
| 5 | `cantidad` | Número > 0 | Admite decimales (`0.5`, `1.5`, `2`) |
| 6 | `unidad` | Texto | `barra 6 m`, `lámina`, `metro`, `unidad` (desde `Catalogo`) |
| 7 | `uso` | Lista | `Marco`, `Hoja`, `Refuerzo`, `Cerco-forro`, `Otro` |
| 8 | `confirmada` | Lista | `SI` / `NO` (`NO` = estimado o pendiente de maestro) |
| 9 | `nota` | Texto | Libre (ej. `corte a 1.99 m, 3 lados`) |
| 10 | `estado` | Lista | `Activa` / `Anulada` |
| 11 | `creado_por` | Texto | Usuario autenticado |
| 12 | `creado_en` | ISO Timestamp | Generado en servidor |
| 13 | `modificado_por` | Texto | Último editor |
| 14 | `modificado_en` | ISO Timestamp | Última actualización |
| 15 | `uid` | Texto | `requestId` para idempotencia |

Lista vertical para copiar y pegar en transpuesto en `Req_Metales!A1`:

```text
req_id
puerta_id
sku
material
cantidad
unidad
uso
confirmada
nota
estado
creado_por
creado_en
modificado_por
modificado_en
uid
```

### 3.2 Hoja nueva: `Req_Pedidos`

| # | Campo exacto | Tipo | Regla / Ejemplo |
| :---: | :--- | :--- | :--- |
| 1 | `pedido_id` | Texto | `PMT-26-001` (consecutivo en `_SEQ`, clave `PMT`) |
| 2 | `fecha` | ISO Timestamp | Fecha/hora de exportación |
| 3 | `tipo` | Lista | `INDIVIDUAL` / `CONSOLIDADO` |
| 4 | `puertas_json` | JSON Array | `["DEC-10-12","ITZEL-1","LOBO-1"]` |
| 5 | `cant_puertas` | Entero | Número de puertas incluidas (`1..N`) |
| 6 | `total_lineas` | Entero | Total de filas consolidadas |
| 7 | `resumen_unidades` | Texto | Ej. `11 barra 6 m | 4 lámina` |
| 8 | `lineas_sin_confirmar` | Entero | Conteo de líneas con `confirmada = NO` |
| 9 | `formato` | Texto | `XLSX`, `PDF`, `WHATSAPP`, `TSV` |
| 10 | `generado_por` | Texto | Usuario que generó el pedido |
| 11 | `snapshot_json` | JSON | Copia exacta de las líneas exportadas para reimpresión fiel |
| 12 | `uid` | Texto | `requestId` para idempotencia |

Lista vertical para copiar y pegar en transpuesto en `Req_Pedidos!A1`:

```text
pedido_id
fecha
tipo
puertas_json
cant_puertas
total_lineas
resumen_unidades
lineas_sin_confirmar
formato
generado_por
snapshot_json
uid
```

### 3.3 Columnas opcionales en `Catalogo`

Agregar al final de `Catalogo` (sin mover columnas existentes): `unidad_compra` (ej. `barra 6 m`, `lámina`) y `m_por_barra` (`6.00` para tubos, varillas, ángulos y platinas). Si están vacías, el sistema usa `Unidad` del catálogo y muestra un aviso no bloqueante.

## 4. Reglas de negocio y matriz RBAC

| ID | Regla |
| :--- | :--- |
| **R-01** | Toda línea en `Req_Metales` pertenece a una sola puerta (`puerta_id`). El consolidado nunca inserta líneas nuevas en `Req_Metales`; se calcula al vuelo sobre líneas `Activa`. |
| **R-02** | El consolidado admite **de 1 a N puertas** (`puertas.length >= 1`). En la UI se permite elegir libremente 1, 3 o todas las puertas de un taller/semana. |
| **R-03** | La consolidación agrupa por llave compuesta `sku + "|" + unidad` (o `material.toUpperCase() + "|" + unidad` cuando `sku === "NUEVO"`). Nunca se suman cantidades con unidades distintas. |
| **R-04** | Para cada fila consolidada: `total` = suma de todas las líneas activas; `confirmado` = suma solo donde `confirmada === "SI"`; `pendiente = total - confirmado`. Si `pendiente > 0`, la fila se marca en ámbar (`Falta X`). |
| **R-05** | Las líneas con `estado = Anulada` quedan excluidas de vistas, totales y exportaciones, pero permanecen en hoja para auditoría. |
| **R-06** | Puertas en estado `Entregada` o `Cancelada` en `AgendaDePuertas` bloquean altas/ediciones excepto para rol `admin`. |
| **R-07** | Si una línea de `Req_Metales` tiene `modificado_en` mayor a la última fecha en `Req_Pedidos` donde participó esa puerta, la UI muestra la etiqueta `"Modificado después de exportar"`. |
| **R-08** | Al usar `"Cargar desde BOM"`, las líneas se insertan con `confirmada = NO` y `nota = "Propuesto desde BOM"`. Nunca reemplazan líneas existentes sin confirmación del usuario. |
| **R-09** | `Req_Metales` no descuenta stock ni genera compra directa; el envío formal a proveedor sigue el flujo de `Solicitudes_Cab` (SDD-014) o `Cotizaciones_Cabecera`. |
| **R-10** | Toda escritura (`upsert`, `confirmar`, `anular`, `cargarBom`, `exportar`) requiere `LockService`, verificación de `uid` en `_TXN` y registro en `_LOG`. |

| Acción API | `admin` | `compras` | `bodega` | `taller` | `lectura` |
| :--- | :---: | :---: | :---: | :---: | :---: |
| `reqmetal.list` | Sí | Sí | Sí | Sí | Sí |
| `reqmetal.upsert` | Sí | Sí | No | Sí | No |
| `reqmetal.confirmar` | Sí | Sí* | No | Sí | No |
| `reqmetal.cargarBom` | Sí | Sí | No | Sí | No |
| `reqmetal.anular` | Sí | Sí | No | No | No |
| `reqmetal.consolidar` | Sí | Sí | Sí | Sí | Sí |
| `reqmetal.exportar` | Sí | Sí | Sí | No | No |
| `reqmetal.pedidos.list` | Sí | Sí | Sí | No | Sí |

*\*Si se requiere separación estricta, restringir `reqmetal.confirmar` solo a `taller` y `admin`.*

## 5. Backend Google Apps Script (funciones listas para integrar)

Agregar estas funciones en un módulo `16_ReqMetales.gs` (o al final de `dicorms_backend_unificado_v4.4.js`) y conectar el `switch` de `routeAction_`.

```javascript
/**
 * ============================================================================
 * MÓDULO SDD-016: REQUERIMIENTO DE METALES POR PUERTA (N PUERTAS)
 * ============================================================================
 */

const SH_REQ_METALES = 'Req_Metales';
const SH_REQ_PEDIDOS = 'Req_Pedidos';

const REQ_METALES_HEADERS = [
  'req_id', 'puerta_id', 'sku', 'material', 'cantidad', 'unidad',
  'uso', 'confirmada', 'nota', 'estado', 'creado_por', 'creado_en',
  'modificado_por', 'modificado_en', 'uid'
];

const REQ_PEDIDOS_HEADERS = [
  'pedido_id', 'fecha', 'tipo', 'puertas_json', 'cant_puertas',
  'total_lineas', 'resumen_unidades', 'lineas_sin_confirmar',
  'formato', 'generado_por', 'snapshot_json', 'uid'
];

/**
 * Inicializa idempotentemente Req_Metales y Req_Pedidos (llamar desde setupV4).
 */
function setupReqMetales_() {
  const ss = getSpreadsheet_();
  ensureSheetWithHeaders_(ss, SH_REQ_METALES, REQ_METALES_HEADERS);
  ensureSheetWithHeaders_(ss, SH_REQ_PEDIDOS, REQ_PEDIDOS_HEADERS);
}

function ensureSheetWithHeaders_(ss, name, headers) {
  let sh = ss.getSheetByName(name);
  if (!sh) {
    sh = ss.insertSheet(name);
    sh.getRange(1, 1, 1, headers.length).setValues([headers]).setFontWeight('bold');
    sh.setFrozenRows(1);
  }
  return sh;
}

/**
 * Router: agregar dentro del switch (action) principal del backend.
 *
 * case 'reqmetal.list':          return reqMetalList_(params);
 * case 'reqmetal.upsert':        return reqMetalUpsert_(params, user);
 * case 'reqmetal.confirmar':     return reqMetalConfirmar_(params, user);
 * case 'reqmetal.anular':        return reqMetalAnular_(params, user);
 * case 'reqmetal.cargarBom':     return reqMetalCargarDesdeBom_(params, user);
 * case 'reqmetal.consolidar':    return reqMetalConsolidar_(params);
 * case 'reqmetal.exportar':      return reqMetalExportar_(params, user);
 * case 'reqmetal.pedidos.list':  return reqMetalPedidosList_(params);
 */

function reqMetalList_(params) {
  const rows = readSheetAsObjects_(SH_REQ_METALES);
  const puertaId = String(params.puerta_id || '').trim();
  const incluirAnuladas = Boolean(params.incluir_anuladas);

  const filtradas = rows.filter(r => {
    if (!incluirAnuladas && String(r.estado).toUpperCase() === 'ANULADA') return false;
    if (puertaId && String(r.puerta_id).trim() !== puertaId) return false;
    return true;
  });

  // Indicador de modificación posterior a la última exportación (R-07)
  const pedidos = readSheetAsObjects_(SH_REQ_PEDIDOS);
  const ultimaExportPorPuerta = {};
  pedidos.forEach(p => {
    let lista = [];
    try { lista = JSON.parse(p.puertas_json || '[]'); } catch (_) {}
    lista.forEach(pid => {
      if (!ultimaExportPorPuerta[pid] || p.fecha > ultimaExportPorPuerta[pid]) {
        ultimaExportPorPuerta[pid] = p.fecha;
      }
    });
  });

  return {
    ok: true,
    items: filtradas,
    ultima_exportacion_por_puerta: ultimaExportPorPuerta
  };
}

function reqMetalUpsert_(params, user) {
  requireRole_(user, ['admin', 'compras', 'taller']);
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    const reqUid = String(params.requestId || params.uid || '').trim();
    if (reqUid && isTxnProcessed_(reqUid)) {
      return { ok: true, idempotent: true, message: 'Operación ya aplicada.' };
    }

    const puertaId = String(params.puerta_id || '').trim();
    const linea = params.linea || {};
    const cantidad = Number(linea.cantidad);
    if (!puertaId) throw new Error('puerta_id es obligatorio.');
    if (!(cantidad > 0)) throw new Error('La cantidad debe ser mayor a 0.');

    // Validar existencia y estado de la puerta (R-06)
    const puerta = findRowByKey_('AgendaDePuertas', 'SKU Puerta', puertaId);
    if (!puerta) throw new Error('No existe la puerta: ' + puertaId);
    const estPuerta = String(puerta.Estado || '').trim().toUpperCase();
    if ((estPuerta === 'ENTREGADA' || estPuerta === 'CANCELADA') && user.rol !== 'admin') {
      throw new Error('Puerta en estado ' + puerta.Estado + ': solo admin puede editar metales.');
    }

    const sku = String(linea.sku || 'NUEVO').trim().toUpperCase();
    const material = String(linea.material || '').trim();
    const unidad = String(linea.unidad || 'barra 6 m').trim();
    const uso = String(linea.uso || 'Marco').trim();
    const confirmada = linea.confirmada === true || String(linea.confirmada).toUpperCase() === 'SI' ? 'SI' : 'NO';
    const nota = String(linea.nota || '').trim();
    if (!material) throw new Error('El nombre del material es obligatorio.');

    const nowIso = new Date().toISOString();
    const sh = getSheetOrThrow_(SH_REQ_METALES);
    const rows = readSheetAsObjects_(SH_REQ_METALES);

    let reqId = String(linea.req_id || '').trim();
    let existente = reqId ? rows.find(r => r.req_id === reqId) : null;

    if (existente) {
      const rowIndex = existente._row;
      const updated = [
        existente.req_id, puertaId, sku, material, cantidad, unidad,
        uso, confirmada, nota, 'Activa',
        existente.creado_por, existente.creado_en,
        user.username, nowIso, reqUid || existente.uid
      ];
      sh.getRange(rowIndex, 1, 1, REQ_METALES_HEADERS.length).setValues([updated]);
      logAudit_(user, 'UPDATE', SH_REQ_METALES, reqId, existente, updated);
    } else {
      reqId = nextSeq_('RQM', 'RQM-26-', 4);
      const nueva = [
        reqId, puertaId, sku, material, cantidad, unidad,
        uso, confirmada, nota, 'Activa',
        user.username, nowIso, user.username, nowIso, reqUid
      ];
      sh.appendRow(nueva);
      logAudit_(user, 'CREATE', SH_REQ_METALES, reqId, null, nueva);
    }

    if (reqUid) markTxnProcessed_(reqUid, 'reqmetal.upsert');
    touchVersion_('reqmetales');
    return { ok: true, req_id: reqId };
  } finally {
    lock.releaseLock();
  }
}

function reqMetalConfirmar_(params, user) {
  requireRole_(user, ['admin', 'compras', 'taller']);
  const reqId = String(params.req_id || '').trim();
  const confirmada = params.confirmada === true || String(params.confirmada).toUpperCase() === 'SI' ? 'SI' : 'NO';
  const sh = getSheetOrThrow_(SH_REQ_METALES);
  const rows = readSheetAsObjects_(SH_REQ_METALES);
  const row = rows.find(r => r.req_id === reqId);
  if (!row) throw new Error('Línea no encontrada: ' + reqId);

  const nowIso = new Date().toISOString();
  sh.getRange(row._row, 8).setValue(confirmada); // confirmada
  sh.getRange(row._row, 13, 1, 2).setValues([[user.username, nowIso]]);
  logAudit_(user, 'CONFIRM', SH_REQ_METALES, reqId, { confirmada: row.confirmada }, { confirmada });
  touchVersion_('reqmetales');
  return { ok: true, req_id: reqId, confirmada };
}

function reqMetalAnular_(params, user) {
  requireRole_(user, ['admin', 'compras']);
  const reqId = String(params.req_id || '').trim();
  const sh = getSheetOrThrow_(SH_REQ_METALES);
  const rows = readSheetAsObjects_(SH_REQ_METALES);
  const row = rows.find(r => r.req_id === reqId);
  if (!row) throw new Error('Línea no encontrada: ' + reqId);

  const nowIso = new Date().toISOString();
  sh.getRange(row._row, 10).setValue('Anulada'); // estado
  sh.getRange(row._row, 13, 1, 2).setValues([[user.username, nowIso]]);
  logAudit_(user, 'ANULAR', SH_REQ_METALES, reqId, { estado: row.estado }, { estado: 'Anulada' });
  touchVersion_('reqmetales');
  return { ok: true, req_id: reqId };
}

function reqMetalCargarDesdeBom_(params, user) {
  requireRole_(user, ['admin', 'compras', 'taller']);
  const puertaId = String(params.puerta_id || '').trim();
  const puerta = findRowByKey_('AgendaDePuertas', 'SKU Puerta', puertaId);
  if (!puerta) throw new Error('Puerta no encontrada: ' + puertaId);

  const modelo = String(puerta.Modelo || '').trim().toUpperCase();
  const unidadesPuerta = Math.max(1, Number(puerta.Unidades) || 1);
  const bomRows = readSheetAsObjects_('BOM_Puertas').filter(b =>
    String(b.modelo || '').trim().toUpperCase() === modelo &&
    String(b.activo || 'SI').toUpperCase() !== 'NO' &&
    String(b.sku || '').toUpperCase().startsWith('MET-')
  );
  if (!bomRows.length) {
    return { ok: true, insertadas: 0, message: 'No hay receta BOM de metales para el modelo ' + modelo };
  }

  const catalogo = indexBy_(readSheetAsObjects_('Catalogo'), 'SKU');
  const sh = getSheetOrThrow_(SH_REQ_METALES);
  const nowIso = new Date().toISOString();
  const nuevas = [];

  bomRows.forEach(b => {
    const sku = String(b.sku).trim().toUpperCase();
    const cat = catalogo[sku] || {};
    const cant = Number(b.cantidad_por_puerta || 0) * unidadesPuerta;
    if (!(cant > 0)) return;
    const reqId = nextSeq_('RQM', 'RQM-26-', 4);
    nuevas.push([
      reqId, puertaId, sku,
      cat['Descripción'] || cat.material || sku,
      Math.round(cant * 100) / 100,
      cat.unidad_compra || b['unidad [Auto]'] || cat.Unidad || 'barra 6 m',
      'Marco', 'NO', 'Propuesto desde BOM (' + modelo + ')', 'Activa',
      user.username, nowIso, user.username, nowIso,
      String(params.requestId || '') + ':' + sku
    ]);
  });

  if (nuevas.length) {
    sh.getRange(sh.getLastRow() + 1, 1, nuevas.length, REQ_METALES_HEADERS.length).setValues(nuevas);
    touchVersion_('reqmetales');
  }
  return { ok: true, insertadas: nuevas.length };
}

/**
 * Consolida 1 a N puertas agrupando por SKU + Unidad sin mezclar unidades (R-02, R-03, R-04).
 */
function reqMetalConsolidar_(params) {
  const puertas = (params.puertas || []).map(p => String(p).trim()).filter(Boolean);
  if (!puertas.length) throw new Error('Seleccione al menos 1 puerta para consolidar.');

  const setPuertas = new Set(puertas);
  const lineas = readSheetAsObjects_(SH_REQ_METALES).filter(r =>
    String(r.estado).toUpperCase() !== 'ANULADA' && setPuertas.has(String(r.puerta_id).trim())
  );

  const mapa = {};
  const totalesPorUnidad = {};

  lineas.forEach(l => {
    const sku = String(l.sku || 'NUEVO').trim().toUpperCase();
    const material = String(l.material || '').trim();
    const unidad = String(l.unidad || 'unidad').trim();
    const key = (sku !== 'NUEVO' ? sku : material.toUpperCase()) + '|' + unidad.toLowerCase();
    const cant = Number(l.cantidad) || 0;
    const isConf = String(l.confirmada).toUpperCase() === 'SI';

    if (!mapa[key]) {
      mapa[key] = {
        key, sku, material, unidad,
        por_puerta: {},
        total: 0,
        confirmado: 0,
        pendiente: 0
      };
    }
    mapa[key].por_puerta[l.puerta_id] = (mapa[key].por_puerta[l.puerta_id] || 0) + cant;
    mapa[key].total += cant;
    if (isConf) mapa[key].confirmado += cant;
    mapa[key].pendiente = Math.max(0, mapa[key].total - mapa[key].confirmado);

    totalesPorUnidad[unidad] = (totalesPorUnidad[unidad] || 0) + cant;
  });

  const filas = Object.values(mapa).sort((a, b) => a.material.localeCompare(b.material));
  const lineasSinConfirmar = filas.filter(f => f.pendiente > 0).length;

  return {
    ok: true,
    puertas,
    cant_puertas: puertas.length,
    filas,
    totales_por_unidad: totalesPorUnidad,
    lineas_sin_confirmar: lineasSinConfirmar
  };
}

function reqMetalExportar_(params, user) {
  requireRole_(user, ['admin', 'compras', 'bodega']);
  const tipo = String(params.tipo || 'CONSOLIDADO').toUpperCase();
  const formato = String(params.formato || 'XLSX').toUpperCase();
  const consolidado = reqMetalConsolidar_({ puertas: params.puertas });

  const resumenUnidades = Object.entries(consolidado.totales_por_unidad)
    .map(([u, v]) => `${v} ${u}`)
    .join(' | ');

  const pedidoId = nextSeq_('PMT', 'PMT-26-', 3);
  const nowIso = new Date().toISOString();
  const sh = getSheetOrThrow_(SH_REQ_PEDIDOS);
  sh.appendRow([
    pedidoId, nowIso, tipo,
    JSON.stringify(consolidado.puertas),
    consolidado.cant_puertas,
    consolidado.filas.length,
    resumenUnidades,
    consolidado.lineas_sin_confirmar,
    formato, user.username,
    JSON.stringify(consolidado),
    String(params.requestId || '')
  ]);

  logAudit_(user, 'EXPORT', SH_REQ_PEDIDOS, pedidoId, null, { tipo, formato, puertas: consolidado.puertas });
  return { ok: true, pedido_id: pedidoId, fecha: nowIso, data: consolidado };
}

function reqMetalPedidosList_() {
  const rows = readSheetAsObjects_(SH_REQ_PEDIDOS);
  return { ok: true, items: rows.reverse() };
}
```

## 6. Arquitectura y vista del formulario en React (`UI_REACT`)

### 6.1 Métodos en `src/services/api.js`

```javascript
export const reqMetalApi = {
  list: (puerta_id = '') =>
    callApi('reqmetal.list', puerta_id ? { puerta_id } : {}),
  upsert: (puerta_id, linea, requestId = crypto.randomUUID()) =>
    callApi('reqmetal.upsert', { puerta_id, linea, requestId }, requestId),
  confirmar: (req_id, confirmada) =>
    callApi('reqmetal.confirmar', { req_id, confirmada }),
  anular: (req_id) =>
    callApi('reqmetal.anular', { req_id }),
  cargarBom: (puerta_id, requestId = crypto.randomUUID()) =>
    callApi('reqmetal.cargarBom', { puerta_id, requestId }, requestId),
  consolidar: (puertas) =>
    callApi('reqmetal.consolidar', { puertas }),
  exportar: (tipo, puertas, formato, requestId = crypto.randomUUID()) =>
    callApi('reqmetal.exportar', { tipo, puertas, formato, requestId }, requestId),
  pedidosList: () =>
    callApi('reqmetal.pedidos.list', {}),
};
```

### 6.2 Estructura visual y flujo de pantalla (`ReqMetalesView.jsx`)

La vista se divide en 3 bloques limpios (responsive en escritorio y móvil de taller):

1. **Panel izquierdo — Selector de Puertas (1 a N puertas):**
   - Filtros rápidos arriba: buscador por SKU/cliente, selector de taller (`Todos`, `Sonsonate`, `Santa Ana`, `Taller Central`) y botón `"Seleccionar visibles"` / `"Limpiar"`.
   - Tarjeta por cada puerta en estado `Programado` o `Por fabricar` con casilla de selección para el consolidado, cliente, taller, conteo de líneas registradas e indicador verde/ámbar si faltan confirmaciones.
   - Al hacer clic sobre la tarjeta, se abre esa puerta en el editor derecho; al marcar el checkbox, se agrega o quita del consolidado (`Consolidado (N)`).
2. **Panel derecho superior — Ficha activa y Formulario de Captura/Edición:**
   - Cabecera con `SKU Puerta · Cliente`, taller, fecha entrega, medidas, color, estado de confirmación y botón `"Cargar desde BOM"`.
   - Formulario horizontal compacto:
     - `Material` (selector del `Catalogo` filtrado a metales + opción `"Otro material (NUEVO)"`)
     - `Cantidad` (numérico `step="0.5"`, `min="0.5"`)
     - `Unidad` (autocompletada y editable solo si es `NUEVO`)
     - `Dónde se usa` (`Marco`, `Hoja`, `Refuerzo`, `Cerco-forro`, `Otro`)
     - `Nota (opcional)` + casilla `Cantidad confirmada` + botón `Agregar` (o `Guardar cambios` cuando se edita una fila).
3. **Panel derecho inferior — Hoja para el Pedido (`Individual` vs. `Consolidado (N)`):**
   - **Pestaña Individual:** tabla de líneas de la puerta activa con toggle rápido de confirmación (`Confirmado` / `Por confirmar`), botón editar (`✎`) y anular (`×`), más barra de subtotales agrupados por unidad.
   - **Pestaña Consolidado (N):** matriz automática con las `N` puertas marcadas (columnas individuales si `N <= 4`, o columna compacta `Desglose` si `N > 4`), columnas `Total`, `Confirmado` (badge `Falta X` si hay pendientes) y `Unidad`.
   - **Barra de salida:** botones `Descargar Excel (.xlsx)`, `Imprimir / PDF`, `Copiar WhatsApp` y `Copiar TSV (Excel)`, registrando el snapshot en `Req_Pedidos`.

### 6.3 Componente base `src/views/ReqMetalesView.jsx`

```jsx
import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { reqMetalApi, agendaApi, catalogoApi } from '../services/api';

const USOS = ['Marco', 'Hoja', 'Refuerzo', 'Cerco-forro', 'Otro'];

export default function ReqMetalesView({ user }) {
  const qc = useQueryClient();
  const [filtroTaller, setFiltroTaller] = useState('TODOS');
  const [busqueda, setBusqueda] = useState('');
  const [puertaActivaId, setPuertaActivaId] = useState('');
  const [seleccionadas, setSeleccionadas] = useState([]);
  const [tabSalida, setTabSalida] = useState('INDIVIDUAL'); // 'INDIVIDUAL' | 'CONSOLIDADO'
  const [avisoCopia, setAvisoCopia] = useState('');

  // Estado del formulario (alta y edición)
  const [form, setForm] = useState({
    req_id: '',
    sku: '',
    material: '',
    cantidad: '1',
    unidad: 'barra 6 m',
    uso: 'Marco',
    nota: '',
    confirmada: true,
  });

  const { data: puertasData } = useQuery({
    queryKey: ['agenda-puertas'],
    queryFn: () => agendaApi.list(),
  });

  const { data: catalogoData } = useQuery({
    queryKey: ['catalogo-metales'],
    queryFn: () => catalogoApi.list(),
  });

  const { data: reqData } = useQuery({
    queryKey: ['req-metales'],
    queryFn: () => reqMetalApi.list(),
  });

  const puertas = useMemo(() => {
    const raw = puertasData?.items || [];
    return raw.filter((p) => {
      const est = String(p.Estado || '').toUpperCase();
      if (est === 'ENTREGADA' || est === 'CANCELADA') return false;
      if (filtroTaller !== 'TODOS' && p.Taller !== filtroTaller) return false;
      if (busqueda.trim()) {
        const q = busqueda.toLowerCase();
        return (
          String(p['SKU Puerta'] || '').toLowerCase().includes(q) ||
          String(p.Cliente || '').toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [puertasData, filtroTaller, busqueda]);

  const metalesCatalogo = useMemo(() => {
    const items = catalogoData?.items || [];
    return items.filter(
      (i) =>
        String(i.SKU || '').toUpperCase().startsWith('MET-') ||
        String(i['Categoría'] || '').toLowerCase().includes('metal')
    );
  }, [catalogoData]);

  const todasLineas = reqData?.items || [];

  const puertaActiva = useMemo(
    () => puertas.find((p) => p['SKU Puerta'] === puertaActivaId) || puertas[0] || null,
    [puertas, puertaActivaId]
  );

  const lineasPuertaActiva = useMemo(() => {
    if (!puertaActiva) return [];
    return todasLineas.filter((l) => l.puerta_id === puertaActiva['SKU Puerta']);
  }, [todasLineas, puertaActiva]);

  // Consolidado reactivo en cliente (espejo exacto de reqMetalConsolidar_)
  const consolidado = useMemo(() => {
    const setIds = new Set(seleccionadas);
    const filasMapa = {};
    const totalesUnidad = {};

    todasLineas
      .filter((l) => setIds.has(l.puerta_id))
      .forEach((l) => {
        const key = `${l.sku !== 'NUEVO' ? l.sku : l.material.toUpperCase()}|${l.unidad.toLowerCase()}`;
        const cant = Number(l.cantidad) || 0;
        const conf = String(l.confirmada).toUpperCase() === 'SI';

        if (!filasMapa[key]) {
          filasMapa[key] = {
            key,
            sku: l.sku,
            material: l.material,
            unidad: l.unidad,
            porPuerta: {},
            total: 0,
            confirmado: 0,
          };
        }
        filasMapa[key].porPuerta[l.puerta_id] = (filasMapa[key].porPuerta[l.puerta_id] || 0) + cant;
        filasMapa[key].total += cant;
        if (conf) filasMapa[key].confirmado += cant;
        totalesUnidad[l.unidad] = (totalesUnidad[l.unidad] || 0) + cant;
      });

    return {
      filas: Object.values(filasMapa).sort((a, b) => a.material.localeCompare(b.material)),
      totalesUnidad,
    };
  }, [todasLineas, seleccionadas]);

  const subtotalesIndividual = useMemo(() => {
    return lineasPuertaActiva.reduce((acc, l) => {
      acc[l.unidad] = (acc[l.unidad] || 0) + (Number(l.cantidad) || 0);
      return acc;
    }, {});
  }, [lineasPuertaActiva]);

  // Mutaciones
  const upsertMut = useMutation({
    mutationFn: ({ puertaId, linea }) => reqMetalApi.upsert(puertaId, linea),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['req-metales'] });
      setForm((f) => ({ ...f, req_id: '', cantidad: '1', nota: '' }));
    },
  });

  const confirmarMut = useMutation({
    mutationFn: ({ reqId, confirmada }) => reqMetalApi.confirmar(reqId, confirmada),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['req-metales'] }),
  });

  const anularMut = useMutation({
    mutationFn: (reqId) => reqMetalApi.anular(reqId),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['req-metales'] }),
  });

  const bomMut = useMutation({
    mutationFn: (puertaId) => reqMetalApi.cargarBom(puertaId),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['req-metales'] }),
  });

  const handleSelectMaterial = (sku) => {
    if (sku === 'NUEVO') {
      setForm((f) => ({ ...f, sku: 'NUEVO', material: '', unidad: 'barra 6 m' }));
      return;
    }
    const item = metalesCatalogo.find((m) => m.SKU === sku);
    if (!item) return;
    setForm((f) => ({
      ...f,
      sku: item.SKU,
      material: item['Descripción'] || item.SKU,
      unidad: item.unidad_compra || item.Unidad || 'barra 6 m',
    }));
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!puertaActiva) return;
    upsertMut.mutate({
      puertaId: puertaActiva['SKU Puerta'],
      linea: {
        req_id: form.req_id || undefined,
        sku: form.sku || 'NUEVO',
        material: form.material,
        cantidad: Number(form.cantidad),
        unidad: form.unidad,
        uso: form.uso,
        nota: form.nota,
        confirmada: form.confirmada,
      },
    });
  };

  const togglePuerta = (id) => {
    setSeleccionadas((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const copiarWhatsApp = async () => {
    let texto = '';
    if (tabSalida === 'INDIVIDUAL' && puertaActiva) {
      texto = `*REQUERIMIENTO DE METALES — ${puertaActiva['SKU Puerta']} (${puertaActiva.Cliente})*\n`;
      texto += lineasPuertaActiva
        .map((l) => `- ${l.material}: ${l.cantidad} ${l.unidad} [${l.uso}]${l.confirmada === 'NO' ? ' (Por confirmar)' : ''}`)
        .join('\n');
    } else {
      texto = `*CONSOLIDADO DE METALES (${seleccionadas.length} puertas: ${seleccionadas.join(', ')})*\n`;
      texto += consolidado.filas
        .map((f) => {
          const pend = f.total - f.confirmado;
          return `- ${f.material}: ${f.total} ${f.unidad}${pend > 0 ? ` (confirmado ${f.confirmado}, falta ${pend})` : ''}`;
        })
        .join('\n');
    }
    await navigator.clipboard.writeText(texto);
    setAvisoCopia('Copiado para WhatsApp');
    setTimeout(() => setAvisoCopia(''), 2500);
  };

  const copiarTSV = async () => {
    let filasTsv = [];
    if (tabSalida === 'INDIVIDUAL') {
      filasTsv = [
        ['Material', 'Cantidad', 'Unidad', 'Uso', 'Confirmada', 'Nota'].join('\t'),
        ...lineasPuertaActiva.map((l) =>
          [l.material, l.cantidad, l.unidad, l.uso, l.confirmada, l.nota].join('\t')
        ),
      ];
    } else {
      filasTsv = [
        ['Material', ...seleccionadas, 'Total', 'Confirmado', 'Unidad'].join('\t'),
        ...consolidado.filas.map((f) =>
          [f.material, ...seleccionadas.map((id) => f.porPuerta[id] || 0), f.total, f.confirmado, f.unidad].join('\t')
        ),
      ];
    }
    await navigator.clipboard.writeText(filasTsv.join('\n'));
    setAvisoCopia('Copiado para pegar en Excel (TSV)');
    setTimeout(() => setAvisoCopia(''), 2500);
  };

  const hayPendientesIndividual = lineasPuertaActiva.some((l) => l.confirmada !== 'SI');
  const puedeEditar = ['admin', 'compras', 'taller'].includes(user?.rol);

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 p-4">
      {/* COLUMNA IZQUIERDA: SELECTOR DE N PUERTAS */}
      <aside className="lg:col-span-4 bg-white border rounded-xl p-4 space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="font-semibold text-slate-800">Puertas ({puertas.length})</h2>
          <div className="flex gap-2 text-xs">
            <button
              type="button"
              onClick={() => setSeleccionadas(puertas.map((p) => p['SKU Puerta']))}
              className="text-teal-700 hover:underline"
            >
              Marcar todas
            </button>
            <button
              type="button"
              onClick={() => setSeleccionadas([])}
              className="text-slate-500 hover:underline"
            >
              Limpiar
            </button>
          </div>
        </div>

        <div className="flex gap-2">
          <input
            type="text"
            value={busqueda}
            onChange={(e) => setBusqueda(e.target.value)}
            placeholder="Buscar SKU o cliente..."
            className="w-full border rounded-lg px-3 py-1.5 text-sm"
          />
          <select
            value={filtroTaller}
            onChange={(e) => setFiltroTaller(e.target.value)}
            className="border rounded-lg px-2 py-1.5 text-sm"
          >
            <option value="TODOS">Todos</option>
            <option value="Sonsonate">Sonsonate</option>
            <option value="Santa Ana">Santa Ana</option>
            <option value="Taller Central">Taller Central</option>
          </select>
        </div>

        <div className="space-y-2 max-h-[65vh] overflow-y-auto pr-1">
          {puertas.map((p) => {
            const id = p['SKU Puerta'];
            const count = todasLineas.filter((l) => l.puerta_id === id).length;
            const activa = puertaActiva?.['SKU Puerta'] === id;
            return (
              <div
                key={id}
                onClick={() => setPuertaActivaId(id)}
                className={`p-3 rounded-lg border cursor-pointer flex items-start gap-3 ${
                  activa ? 'border-amber-500 bg-amber-50/40' : 'border-slate-200 hover:bg-slate-50'
                }`}
              >
                <input
                  type="checkbox"
                  checked={seleccionadas.includes(id)}
                  onChange={() => togglePuerta(id)}
                  onClick={(e) => e.stopPropagation()}
                  className="mt-1 accent-amber-600"
                />
                <div className="text-sm">
                  <div className="font-semibold text-slate-900">{id}</div>
                  <div className="text-slate-600">{p.Cliente}</div>
                  <div className="text-xs text-slate-500">
                    {count} líneas · {p.Taller || 'Sin taller'} · {p.Unidades || 1} u.
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </aside>

      {/* COLUMNA DERECHA: FORMULARIO + HOJA DE PEDIDO */}
      <section className="lg:col-span-8 space-y-4">
        {puertaActiva && (
          <div className="bg-white border rounded-xl p-4 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h1 className="text-lg font-bold text-slate-900">
                  {puertaActiva['SKU Puerta']} · {puertaActiva.Cliente}
                </h1>
                <p className="text-xs text-slate-600">
                  Taller: <b>{puertaActiva.Taller}</b> · Entrega: <b>{puertaActiva['Día Entrega']}</b> · Medidas:{' '}
                  <b>{puertaActiva.Medidas}</b> · Color: <b>{puertaActiva.Color}</b>
                </p>
              </div>
              <div className="flex items-center gap-2">
                <span
                  className={`px-3 py-1 rounded-full text-xs font-medium border ${
                    hayPendientesIndividual
                      ? 'bg-amber-50 text-amber-800 border-amber-300'
                      : 'bg-emerald-50 text-emerald-800 border-emerald-300'
                  }`}
                >
                  {hayPendientesIndividual ? 'Hay cantidades por confirmar' : 'Todo confirmado'}
                </span>
                {puedeEditar && (
                  <button
                    type="button"
                    onClick={() => bomMut.mutate(puertaActiva['SKU Puerta'])}
                    className="px-3 py-1 text-xs rounded-lg border border-teal-600 text-teal-700 hover:bg-teal-50"
                  >
                    Cargar desde BOM
                  </button>
                )}
              </div>
            </div>

            {/* FORMULARIO DE CAPTURA / EDICIÓN */}
            {puedeEditar && (
              <form onSubmit={handleSubmit} className="bg-slate-50 border rounded-lg p-3 space-y-3">
                <div className="text-xs font-semibold uppercase tracking-wide text-amber-700">
                  {form.req_id ? `Editando línea ${form.req_id}` : 'Agregar material a esta puerta'}
                </div>

                <div className="grid grid-cols-1 md:grid-cols-12 gap-2">
                  <div className="md:col-span-4">
                    <label className="text-xs text-slate-600">Material</label>
                    <select
                      value={form.sku}
                      onChange={(e) => handleSelectMaterial(e.target.value)}
                      required
                      className="w-full border rounded-lg px-2 py-1.5 text-sm bg-white"
                    >
                      <option value="">Seleccionar metal...</option>
                      {metalesCatalogo.map((m) => (
                        <option key={m.SKU} value={m.SKU}>
                          {m['Descripción']} ({m.SKU})
                        </option>
                      ))}
                      <option value="NUEVO">+ Otro material (no está en catálogo)</option>
                    </select>
                  </div>

                  {form.sku === 'NUEVO' && (
                    <div className="md:col-span-3">
                      <label className="text-xs text-slate-600">Nombre material nuevo</label>
                      <input
                        type="text"
                        value={form.material}
                        onChange={(e) => setForm({ ...form, material: e.target.value })}
                        required
                        placeholder="Ej. Varilla 5/8"
                        className="w-full border rounded-lg px-2 py-1.5 text-sm bg-white"
                      />
                    </div>
                  )}

                  <div className="md:col-span-2">
                    <label className="text-xs text-slate-600">Cantidad</label>
                    <input
                      type="number"
                      step="0.5"
                      min="0.5"
                      value={form.cantidad}
                      onChange={(e) => setForm({ ...form, cantidad: e.target.value })}
                      required
                      className="w-full border rounded-lg px-2 py-1.5 text-sm bg-white"
                    />
                  </div>

                  <div className="md:col-span-2">
                    <label className="text-xs text-slate-600">Unidad</label>
                    <input
                      type="text"
                      value={form.unidad}
                      readOnly={form.sku !== 'NUEVO'}
                      onChange={(e) => setForm({ ...form, unidad: e.target.value })}
                      className="w-full border rounded-lg px-2 py-1.5 text-sm bg-slate-100"
                    />
                  </div>

                  <div className="md:col-span-3">
                    <label className="text-xs text-slate-600">Dónde se usa</label>
                    <select
                      value={form.uso}
                      onChange={(e) => setForm({ ...form, uso: e.target.value })}
                      className="w-full border rounded-lg px-2 py-1.5 text-sm bg-white"
                    >
                      {USOS.map((u) => (
                        <option key={u} value={u}>{u}</option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-3">
                  <input
                    type="text"
                    value={form.nota}
                    onChange={(e) => setForm({ ...form, nota: e.target.value })}
                    placeholder="Nota opcional (ej. corte a 1.99 m, 3 lados)"
                    className="flex-1 min-w-[200px] border rounded-lg px-3 py-1.5 text-sm bg-white"
                  />
                  <label className="flex items-center gap-2 text-sm text-slate-700">
                    <input
                      type="checkbox"
                      checked={form.confirmada}
                      onChange={(e) => setForm({ ...form, confirmada: e.target.checked })}
                      className="accent-amber-600"
                    />
                    Cantidad confirmada
                  </label>
                  <button
                    type="submit"
                    disabled={upsertMut.isPending}
                    className="px-4 py-1.5 rounded-lg bg-slate-900 text-white text-sm font-medium hover:bg-slate-800 disabled:opacity-50"
                  >
                    {form.req_id ? 'Guardar' : 'Agregar'}
                  </button>
                </div>
              </form>
            )}
          </div>
        )}

        {/* HOJA PARA EL PEDIDO (INDIVIDUAL / CONSOLIDADO N PUERTAS) */}
        <div className="bg-white border rounded-xl p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setTabSalida('INDIVIDUAL')}
                className={`px-3 py-1.5 rounded-lg text-sm font-medium border ${
                  tabSalida === 'INDIVIDUAL' ? 'border-amber-500 bg-amber-50 text-amber-900' : 'border-slate-200'
                }`}
              >
                Individual
              </button>
              <button
                type="button"
                onClick={() => setTabSalida('CONSOLIDADO')}
                className={`px-3 py-1.5 rounded-lg text-sm font-medium border ${
                  tabSalida === 'CONSOLIDADO' ? 'border-amber-500 bg-amber-50 text-amber-900' : 'border-slate-200'
                }`}
              >
                Consolidado ({seleccionadas.length})
              </button>
            </div>

            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={copiarWhatsApp} className="px-3 py-1.5 rounded-lg border text-xs font-medium">
                Copiar WhatsApp
              </button>
              <button type="button" onClick={copiarTSV} className="px-3 py-1.5 rounded-lg border text-xs font-medium">
                Copiar Excel (TSV)
              </button>
              <button
                type="button"
                onClick={() =>
                  reqMetalApi.exportar(
                    tabSalida,
                    tabSalida === 'INDIVIDUAL' && puertaActiva ? [puertaActiva['SKU Puerta']] : seleccionadas,
                    'XLSX'
                  )
                }
                className="px-3 py-1.5 rounded-lg bg-teal-700 text-white text-xs font-medium"
              >
                Registrar y Exportar
              </button>
            </div>
          </div>

          {avisoCopia && <div className="text-xs text-teal-700 font-medium">{avisoCopia}</div>}

          {tabSalida === 'INDIVIDUAL' ? (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="border-b text-xs text-slate-500 uppercase">
                  <tr>
                    <th className="py-2 text-left">Material</th>
                    <th className="py-2 text-right">Cant.</th>
                    <th className="py-2 text-left pl-3">Unidad</th>
                    <th className="py-2 text-left">Uso</th>
                    <th className="py-2 text-center">Estado</th>
                    <th className="py-2 text-left">Nota</th>
                    <th className="py-2 text-right">Acciones</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {lineasPuertaActiva.map((l) => (
                    <tr key={l.req_id}>
                      <td className="py-2 font-medium">{l.material}</td>
                      <td className="py-2 text-right">{l.cantidad}</td>
                      <td className="py-2 pl-3 text-slate-600">{l.unidad}</td>
                      <td className="py-2">{l.uso}</td>
                      <td className="py-2 text-center">
                        <button
                          type="button"
                          onClick={() => confirmarMut.mutate({ reqId: l.req_id, confirmada: l.confirmada !== 'SI' })}
                          className={`px-2 py-0.5 rounded-full text-xs border ${
                            l.confirmada === 'SI'
                              ? 'bg-emerald-50 text-emerald-700 border-emerald-300'
                              : 'bg-amber-50 text-amber-800 border-amber-300'
                          }`}
                        >
                          {l.confirmada === 'SI' ? 'Confirmado' : 'Por confirmar'}
                        </button>
                      </td>
                      <td className="py-2 text-slate-600">{l.nota}</td>
                      <td className="py-2 text-right space-x-2">
                        <button
                          type="button"
                          onClick={() =>
                            setForm({
                              req_id: l.req_id,
                              sku: l.sku,
                              material: l.material,
                              cantidad: String(l.cantidad),
                              unidad: l.unidad,
                              uso: l.uso,
                              nota: l.nota || '',
                              confirmada: l.confirmada === 'SI',
                            })
                          }
                          className="text-xs text-slate-600 hover:text-slate-900"
                        >
                          Editar
                        </button>
                        <button
                          type="button"
                          onClick={() => anularMut.mutate(l.req_id)}
                          className="text-xs text-red-600 hover:text-red-800"
                        >
                          ×
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <div className="pt-3 text-xs text-slate-700 font-medium">
                Subtotales por unidad:{' '}
                {Object.entries(subtotalesIndividual)
                  .map(([u, v]) => `${v} ${u}`)
                  .join(' · ') || 'Sin líneas'}
              </div>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="border-b text-xs text-slate-500 uppercase">
                  <tr>
                    <th className="py-2 text-left">Material</th>
                    {seleccionadas.length <= 4 ? (
                      seleccionadas.map((id) => (
                        <th key={id} className="py-2 text-right">{id}</th>
                      ))
                    ) : (
                      <th className="py-2 text-left">Desglose ({seleccionadas.length} puertas)</th>
                    )}
                    <th className="py-2 text-right">Total</th>
                    <th className="py-2 text-right">Confirmado</th>
                    <th className="py-2 text-left pl-3">Unidad</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {consolidado.filas.map((f) => {
                    const falta = f.total - f.confirmado;
                    return (
                      <tr key={f.key}>
                        <td className="py-2 font-medium">{f.material}</td>
                        {seleccionadas.length <= 4 ? (
                          seleccionadas.map((id) => (
                            <td key={id} className="py-2 text-right text-slate-600">
                              {f.porPuerta[id] || 0}
                            </td>
                          ))
                        ) : (
                          <td className="py-2 text-xs text-slate-600">
                            {Object.entries(f.porPuerta)
                              .map(([pid, c]) => `${pid}: ${c}`)
                              .join(', ')}
                          </td>
                        )}
                        <td className="py-2 text-right font-bold">{f.total}</td>
                        <td className="py-2 text-right">
                          {f.confirmado}
                          {falta > 0 && (
                            <span className="ml-1 text-xs text-amber-700 font-medium">(falta {falta})</span>
                          )}
                        </td>
                        <td className="py-2 pl-3 text-slate-600">{f.unidad}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              <div className="pt-3 text-xs text-slate-700 font-medium">
                Resumen consolidado:{' '}
                {Object.entries(consolidado.totalesUnidad)
                  .map(([u, v]) => `${v} ${u}`)
                  .join(' · ') || 'Marca al menos 1 puerta'}
              </div>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
```

## 7. Pruebas de aceptación (QA)

| # | Escenario | Resultado esperado |
| :---: | :--- | :--- |
| 1 | Crear 3 líneas en `DEC-10-12` (1 barra Tubo 4×2, 2 barras Tubo 2×1, 2 láminas) | Subtotales muestran `3 barra 6 m · 2 lámina` (sin sumar `5`) |
| 2 | Consolidar 2 puertas con `Tubo 4×2` (1 + 2 barras) | Fila `Tubo 4×2`: columnas `1` y `2`, `Total = 3`, `Unidad = barra 6 m` |
| 3 | Consolidar **5 puertas** (más de 3) | Se acepta sin bloqueo y cambia automáticamente a columna compacta `Desglose (5 puertas)` |
| 4 | Consolidar material con 1 línea sin confirmar y 1 confirmada | `Total = 3`, `Confirmado = 2`, etiqueta ámbar `(falta 1)` |
| 5 | Repetir `reqmetal.upsert` con el mismo `requestId` | Idempotente: inserta 1 sola fila en `Req_Metales` |
| 6 | Alternar confirmación desde el botón de la tabla | Actualiza columna `confirmada` y auditoría sin recrear la fila |
| 7 | Anular una línea y recalcular consolidado | La fila pasa a `Anulada` y deja de sumar |
| 8 | Pulsar `"Cargar desde BOM"` en puerta con `Unidades = 2` | Inserta los `MET-*` del modelo multiplicados por 2 con `confirmada = NO` |
| 9 | Intentar agregar línea a puerta `Entregada` con rol `taller` | Rechazado por regla `R-06` |
| 10 | Exportar consolidado y luego editar una línea | `Req_Pedidos` conserva `snapshot_json` original y la puerta avisa cambio posterior |
| 11 | Copiar para Excel (TSV) y pegar en Sheets/Excel | Cada dato cae en su columna exacta |
| 12 | Rol `lectura` intenta `reqmetal.upsert` | Error `FORBIDDEN` |

## 8. Plan de implementación recomendado

1. **Fase 1 (Base + CRUD):** ejecutar `setupReqMetales_()` en Apps Script (o pegar los encabezados de la sección 3 en transpuesto), agregar `16_ReqMetales.gs` y publicar nueva versión del Web App.
2. **Fase 2 (UI React):** agregar `reqMetalApi` en `src/services/api.js`, montar `ReqMetalesView.jsx` en el menú de **Operar / Producción** y añadir acceso directo `"Material metálico"` desde el modal de cada puerta.
3. **Fase 3 (Puente con SDD-014):** hacer que `solicitud.generar` tome las líneas `confirmada = SI` de `Req_Metales` para puertas `Programado` / `Por fabricar` antes de aplicar el fallback de `BOM_Puertas`.
