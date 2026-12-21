/**
 * ============================================================================
 * SUITE DE PRUEBAS UNITARIAS — CAJA BLANCA & CAJA NEGRA (SDD-019 v5.0.0.0)
 * Ejecuta en vivo el código real de dicorms_backend_unificado_v5_0_0_0.js
 * en Node.js VM con simulador en memoria de Google Apps Script.
 * ============================================================================
 */
import fs from 'fs';
import path from 'path';
import vm from 'vm';
import crypto from 'crypto';
import assert from 'assert';

const ROOT = process.cwd();
const BACKEND_PATH = path.join(ROOT, 'dicorms_backend_unificado_v5_0_0_2.js');
const BACKEND_CODE = fs.readFileSync(BACKEND_PATH, 'utf8');

// ============================================================================
// SIMULADOR EN MEMORIA DE GOOGLE APPS SCRIPT (Sheets, Drive, Properties, Cache)
// ============================================================================
function createMockSheet(name) {
  const grid = []; // 0-indexed rows of arrays

  function ensureSize(r, c) {
    while (grid.length < r) grid.push([]);
    for (let i = 0; i < grid.length; i++) {
      while (grid[i].length < c) grid[i].push('');
    }
  }

  return {
    _name: name,
    _grid: grid,
    getName: () => name,
    getLastRow: () => grid.length,
    getLastColumn: () => grid.reduce((m, r) => Math.max(m, r.length), 0),
    getMaxRows: () => Math.max(grid.length, 100),
    setFrozenRows: () => {},
    appendRow: (row) => {
      grid.push([...row]);
    },
    getDataRange: () => {
      const lr = Math.max(1, grid.length);
      const lc = Math.max(1, grid.reduce((m, r) => Math.max(m, r.length), 0));
      return {
        getValues: () => {
          ensureSize(lr, lc);
          return grid.slice(0, lr).map((r) => r.slice(0, lc));
        },
      };
    },
    getRange: (row, col, numRows = 1, numCols = 1) => ({
      setValues: (vals) => {
        ensureSize(row - 1 + numRows, col - 1 + numCols);
        for (let r = 0; r < numRows; r++) {
          for (let c = 0; c < numCols; c++) {
            grid[row - 1 + r][col - 1 + c] = vals[r][c];
          }
        }
      },
      setValue: (val) => {
        ensureSize(row, col);
        grid[row - 1][col - 1] = val;
      },
      getValues: () => {
        ensureSize(row - 1 + numRows, col - 1 + numCols);
        const out = [];
        for (let r = 0; r < numRows; r++) {
          const line = [];
          for (let c = 0; c < numCols; c++) {
            line.push(grid[row - 1 + r][col - 1 + c]);
          }
          out.push(line);
        }
        return out;
      },
      getValue: () => {
        ensureSize(row, col);
        return grid[row - 1][col - 1];
      },
      setFontWeight: () => {},
      clearContent: () => {
        ensureSize(row - 1 + numRows, col - 1 + numCols);
        for (let r = 0; r < numRows; r++) {
          for (let c = 0; c < numCols; c++) {
            grid[row - 1 + r][col - 1 + c] = '';
          }
        }
      },
    }),
  };
}

function createMockSpreadsheet(id) {
  const sheets = new Map();
  return {
    _id: id,
    _sheets: sheets,
    getSheetByName: (name) => sheets.get(name) || null,
    insertSheet: (name) => {
      const sh = createMockSheet(name);
      sheets.set(name, sh);
      return sh;
    },
  };
}

function buildGasSandbox() {
  const mainSS = createMockSpreadsheet('MAIN_DECORM_GROUP_V4');
  const preciosSS = createMockSpreadsheet('PRIVATE_VENTAS_PRECIOS_ID');

  // Sembrar hojas base mínimas existentes (Catalogo, MOVIMIENTOSInsumosOperativo, Config_Medidas_Puerta)
  const shCat = mainSS.insertSheet('Catalogo');
  shCat.appendRow(['', '', '']);
  shCat.appendRow(['', '', '']);
  shCat.appendRow([
    'SKU', 'Descripción', 'Categoría', 'Unidad', 'Origen', 'Proveedor preferido',
    'SKU anterior / cód. prov.', 'Stock inicial', 'Stock mínimo', 'Último conteo físico',
    'Fecha conteo', 'Activo', 'Estado Ciclo', 'Sustituido Por', 'Motivo Baja', 'Fecha Baja',
    'Baja Por', 'unidad_compra', 'm_por_barra', 'STOCK ACTUAL', 'Costo unit. valoración $',
  ]);
  // RGL-015: Tubo 4x2 galvanizado (MET-001) y negro/mocheta (MET-003) estrictamente separados
  shCat.appendRow([
    'MET-001', 'Tubo 4x2 galvanizado marco puerta', 'Metal y estructura', 'barra', 'Compra',
    'Didelco', '140618005', 10, 4, 10, '2026-12-01', 'SI', 'ACTIVO', '', '', '', '', 'barra', 6, 8, 23.25,
  ]);
  shCat.appendRow([
    'MET-003', 'Tubo 4x2 negro mocheta', 'Metal y estructura', 'barra', 'Compra',
    'Didelco', '140618099', 5, 2, 5, '2026-12-01', 'SI', 'ACTIVO', '', '', '', '', 'barra', 6, 3, 18.5,
  ]);

  const shMov = mainSS.insertSheet('MOVIMIENTOSInsumosOperativo');
  shMov.appendRow(['ID', 'Fecha', 'Tipo', 'SKU', 'Descripción', 'Unidad', 'Cantidad', 'Taller / destino', 'Entregado a (persona)', 'Observaciones']);

  const shSeq = mainSS.insertSheet('_SEQ');
  shSeq.appendRow(['key', 'last_number', 'updated_at']);

  const shTxn = mainSS.insertSheet('_TXN');
  shTxn.appendRow(['operation_id', 'modulo', 'payload_hash', 'estado', 'usuario', 'respuesta_json', 'created_at']);

  const shLog = mainSS.insertSheet('_LOG');
  shLog.appendRow(['timestamp', 'usuario', 'accion', 'entidad', 'clave', 'antes_json', 'despues_json']);

  const props = new Map([
    ['VENTAS_PRECIOS_SHEET_ID', 'PRIVATE_VENTAS_PRECIOS_ID'],
    ['VENTAS_PDF_FOLDER_ID', 'PRIVATE_DRIVE_FOLDER_ID'],
    ['GROQ_API_KEY', 'MOCK_GROQ_KEY_FOR_UNIT_TESTS'],
    ['ENFORCE_AUTH', 'false'],
  ]);

  const cache = new Map();
  const driveFiles = [];
  const sleepCalls = [];
  let groqMockHandler = () => ({
    ok: true,
    data: {
      cliente: 'Cliente Prueba',
      ubicacion: 'San Diego, La Libertad',
      fecha_entrega: '2026-12-28',
      puertas: [
        {
          tipo: 'Principal',
          modelo: 'IMPERIUM',
          alto: '215',
          ancho: '120',
          unidad: 'cm',
          piso: 'SI',
          chambrana: 'En L (pared 7 cm)',
          ventanal: 'Abatible',
          observaciones: 'Zona costera expuesta al salitre',
          pagina_fuente: 1,
          confianza: 'ALTA',
        },
        {
          tipo: 'Doble hoja',
          modelo: 'Personalizada',
          alto: '', // Faltante -> debe marcarse PENDIENTE DE CONFIRMACIÓN
          ancho: '180',
          unidad: 'cm',
          piso: 'NO',
          chambrana: 'Frontal',
          forjados: 'Colochos decorativos',
          doble_hoja: 'SI',
          refuerzos: 'Platina central',
          pagina_fuente: 2,
          confianza: 'MEDIA',
        },
      ],
    },
  });

  const sandbox = {
    console,
    Date,
    Math,
    JSON,
    Object,
    Array,
    String,
    Number,
    Boolean,
    RegExp,
    Error,
    isNaN,
    parseFloat,
    parseInt,
    Logger: { log: () => {} },
    SpreadsheetApp: {
      getActiveSpreadsheet: () => mainSS,
      openById: (id) => {
        if (id === 'PRIVATE_VENTAS_PRECIOS_ID') return preciosSS;
        throw new Error('Spreadsheet ID no encontrado: ' + id);
      },
      flush: () => {},
      CopyPasteType: { PASTE_NORMAL: 'PASTE_NORMAL' },
    },
    DriveApp: {
      getFolderById: (folderId) => {
        if (folderId !== 'PRIVATE_DRIVE_FOLDER_ID') throw new Error('Folder no encontrado');
        return {
          createFile: (blob) => {
            const id = 'DRV-FILE-' + (driveFiles.length + 1);
            driveFiles.push({ id, name: blob.name, size: blob.bytes.length });
            return { getId: () => id };
          },
        };
      },
    },
    PropertiesService: {
      getScriptProperties: () => ({
        getProperty: (k) => (props.has(k) ? props.get(k) : null),
        setProperty: (k, v) => props.set(k, String(v)),
        deleteProperty: (k) => props.delete(k),
      }),
    },
    CacheService: {
      getScriptCache: () => ({
        get: (k) => (cache.has(k) ? cache.get(k) : null),
        put: (k, v) => cache.set(k, String(v)),
        remove: (k) => cache.delete(k),
      }),
    },
    LockService: {
      getScriptLock: () => ({
        waitLock: () => true,
        releaseLock: () => {},
      }),
    },
    Utilities: {
      DigestAlgorithm: { SHA_256: 'sha256' },
      Charset: { UTF_8: 'utf8' },
      computeDigest: (_alg, str) => {
        const buf = crypto.createHash('sha256').update(String(str), 'utf8').digest();
        return Array.from(buf).map((b) => (b > 127 ? b - 256 : b));
      },
      base64Decode: (b64) => Buffer.from(String(b64), 'base64'),
      base64Encode: (bytes) => Buffer.from(Array.isArray(bytes) ? bytes.map((b) => (b < 0 ? b + 256 : b)) : String(bytes)).toString('base64'),
      newBlob: (bytes, mime, name) => ({ bytes, mime, name }),
      sleep: (ms) => { sleepCalls.push(Number(ms)); },
      getUuid: () => crypto.randomUUID(),
      formatDate: (d, _tz, fmt) => {
        const dt = d instanceof Date ? d : new Date(d);
        const y = dt.getFullYear();
        const m = String(dt.getMonth() + 1).padStart(2, '0');
        const day = String(dt.getDate()).padStart(2, '0');
        if (fmt === 'yyyy-MM-dd') return `${y}-${m}-${day}`;
        return dt.toISOString();
      },
    },
    ContentService: {
      MimeType: { JSON: 'application/json' },
      createTextOutput: (txt) => ({
        _txt: txt,
        setMimeType() { return this; },
        getContent: () => txt,
      }),
    },
    UrlFetchApp: {
      fetch: () => ({
        getResponseCode: () => 200,
        getContentText: () => JSON.stringify({ choices: [{ message: { content: JSON.stringify(groqMockHandler().data) } }] }),
      }),
    },
  };

  vm.createContext(sandbox);
  vm.runInContext(
    BACKEND_CODE + '\n;this.__SCRIPT_CONFIG = SCRIPT_CONFIG; this.__ROLE_PERMISSIONS = ROLE_PERMISSIONS;',
    sandbox,
    { filename: 'dicorms_backend_unificado_v5_0_0_2.js' }
  );
  sandbox.SCRIPT_CONFIG = sandbox.__SCRIPT_CONFIG;
  sandbox.ROLE_PERMISSIONS = sandbox.__ROLE_PERMISSIONS;

  // Override callGroqJson_ inside VM for deterministic white-box / black-box tests
  sandbox.callGroqJson_ = (...args) => groqMockHandler(...args);

  return {
    ctx: sandbox,
    mainSS,
    preciosSS,
    props,
    driveFiles,
    sleepCalls,
    setGroqMock: (fn) => { groqMockHandler = fn; },
  };
}

// ============================================================================
// RUNNER DE PRUEBAS (CAJA BLANCA + CAJA NEGRA)
// ============================================================================
const results = [];
let passed = 0;
let failed = 0;

function runTest(group, name, fn) {
  try {
    const detail = fn();
    passed++;
    results.push({ group, name, status: 'PASS', detail });
    console.log(`✅ [${group}] PASS: ${name}`);
  } catch (err) {
    failed++;
    results.push({ group, name, status: 'FAIL', error: err.message });
    console.error(`❌ [${group}] FAIL: ${name} -> ${err.message}`);
  }
}

function assertThrowsCode(fn, expectedCode) {
  let threw = false;
  try {
    fn();
  } catch (err) {
    threw = true;
    const code = err?.code || '';
    const msg = String(err?.message || '');
    assert(
      code === expectedCode || msg.includes(expectedCode),
      `Se esperaba error '${expectedCode}', se obtuvo code='${code}' msg='${msg}'`
    );
  }
  assert(threw, `Se esperaba excepción '${expectedCode}' pero la función no lanzó error.`);
}

console.log('================ SUITE CAJA BLANCA & CAJA NEGRA (SDD-019 v5.0.0.0) ================');

// ----------------------------------------------------------------------------
// PRUEBAS DE CAJA BLANCA (White-Box: ramas internas, estados, invariantes)
// ----------------------------------------------------------------------------
runTest('CAJA BLANCA', 'CB-01 setupSDD019() crea 14 hojas, siembra 7 parámetros y es idempotente', () => {
  const env = buildGasSandbox();
  assert.strictEqual(env.ctx.SCRIPT_CONFIG.VERSION, '5.0.0.2');
  const r1 = env.ctx.setupSDD019();
  assert.strictEqual(r1.ok, true);
  assert.strictEqual(r1.total_sdd019_sheets, 14);
  assert.strictEqual(r1.created_sheets.length, 14);
  const paramsRows = env.ctx.readSheetRowsV5_('Supervisor_Parametros_IA');
  assert.strictEqual(paramsRows.length, 7);

  // 2da ejecución idempotente: no crea ni duplica filas
  const r2 = env.ctx.setupSDD019();
  assert.strictEqual(r2.created_sheets.length, 0);
  assert.strictEqual(env.ctx.readSheetRowsV5_('Supervisor_Parametros_IA').length, 7);
  return '14 hojas + 7 parámetros IA sembrados de forma idempotente.';
});

runTest('CAJA BLANCA', 'CB-02 assertVentasPreciosAccess_() aísla precios por rol y lista blanca', () => {
  const env = buildGasSandbox();
  assert.strictEqual(env.ctx.assertVentasPreciosAccess_({ username: 'saira', role: 'ventas' }), true);
  assert.strictEqual(env.ctx.assertVentasPreciosAccess_({ username: 'daniela', role: 'ventas' }), true);
  assertThrowsCode(() => env.ctx.assertVentasPreciosAccess_({ username: 'enmanuel', role: 'supervisor' }), 'FORBIDDEN');
  assertThrowsCode(() => env.ctx.assertVentasPreciosAccess_({ username: 'cristian', role: 'bodega' }), 'FORBIDDEN');
  assertThrowsCode(() => env.ctx.assertVentasPreciosAccess_({ username: 'cristian', role: 'compras' }), 'FORBIDDEN');
  assertThrowsCode(() => env.ctx.assertVentasPreciosAccess_({ username: 'operario', role: 'taller' }), 'FORBIDDEN');

  // Con PRECIOS_ALLOWED_USERS restringido, un admin fuera de lista también se bloquea
  env.props.set('PRECIOS_ALLOWED_USERS', 'saira,daniela');
  assertThrowsCode(() => env.ctx.assertVentasPreciosAccess_({ username: 'cristian', role: 'admin' }), 'FORBIDDEN');
  return 'Todas las ramas de aislamiento de precios validadas.';
});

runTest('CAJA BLANCA', 'CB-03 handleSalesUploadPdf_() detecta duplicado SHA-256, idempotencia y valida config Drive', () => {
  const env = buildGasSandbox();
  env.ctx.setupSDD019();
  const saira = { username: 'saira', role: 'ventas' };
  const pdfB64 = Buffer.from('%PDF-1.4 Orden Cliente 1').toString('base64');

  const up1 = env.ctx.handleSalesUploadPdf_({ fileName: 'orden1.pdf', base64: pdfB64, cliente: 'Ana' }, saira, 'REQ-100');
  assert.strictEqual(up1.ok, true);
  assert.strictEqual(up1.duplicado_detectado, false);

  // Mismo requestId -> idempotente (no crea 2do archivo en Drive)
  const upIdem = env.ctx.handleSalesUploadPdf_({ fileName: 'orden1.pdf', base64: pdfB64, cliente: 'Ana' }, saira, 'REQ-100');
  assert.strictEqual(upIdem.order_id, up1.order_id);
  assert.strictEqual(env.driveFiles.length, 1);

  // Distinto requestId pero mismo contenido PDF -> advierte duplicado SHA-256
  const upDup = env.ctx.handleSalesUploadPdf_({ fileName: 'orden1_copia.pdf', base64: pdfB64, cliente: 'Ana' }, saira, 'REQ-101');
  assert.strictEqual(upDup.duplicado_detectado, true);
  assert.strictEqual(upDup.duplicado_de_order_id, up1.order_id);

  // Sin VENTAS_PDF_FOLDER_ID -> Drive es OPCIONAL: registra en Sheets con LOCAL-* y saved_in_drive=false
  env.props.delete('VENTAS_PDF_FOLDER_ID');
  const upLocal = env.ctx.handleSalesUploadPdf_({ fileName: 'sin_drive.pdf', texto_pdf: 'Orden directa sin Drive' }, saira, 'REQ-102');
  assert.strictEqual(upLocal.ok, true);
  assert.strictEqual(upLocal.saved_in_drive, false);
  assert(String(upLocal.document_id).startsWith('LOCAL-'), 'document_id debe iniciar con LOCAL- cuando Drive no está configurado');
  return 'SHA-256 duplicado, idempotencia _TXN y modo Drive opcional (LOCAL-*) verificados.';
});

runTest('CAJA BLANCA', 'CB-04 handleSalesInterpretPdf_() aplica anti-alucinación y separa múltiples puertas', () => {
  const env = buildGasSandbox();
  env.ctx.setupSDD019();
  const saira = { username: 'saira', role: 'ventas' };
  const up = env.ctx.handleSalesUploadPdf_({ fileName: 'multi.pdf', base64: Buffer.from('PDF').toString('base64') }, saira, 'REQ-200');
  const interp = env.ctx.handleSalesInterpretPdf_({ order_id: up.order_id, texto_pdf: 'Texto orden 2 puertas' }, saira, 'REQ-201');

  assert.strictEqual(interp.puertas_detectadas, 2);
  const ext = env.ctx.handleSalesGetExtraction_({ order_id: up.order_id });
  assert.strictEqual(ext.puertas.length, 2);
  // Puerta 2 venía con alto='' -> regla anti-alucinación debe marcar PENDIENTE DE CONFIRMACIÓN
  assert.strictEqual(ext.puertas[1].alto, 'PENDIENTE DE CONFIRMACIÓN');
  return 'Separación multipuerta + regla anti-alucinación verificadas.';
});

runTest('CAJA BLANCA', 'CB-05 handleSalesCorrectExtraction_() actualiza campo y guarda auditoría en Ventas_Correcciones', () => {
  const env = buildGasSandbox();
  env.ctx.setupSDD019();
  const daniela = { username: 'daniela', role: 'ventas' };
  const up = env.ctx.handleSalesUploadPdf_({ fileName: 'corr.pdf', base64: Buffer.from('PDF2').toString('base64') }, daniela, 'REQ-300');
  env.ctx.handleSalesInterpretPdf_({ order_id: up.order_id, texto_pdf: 'Orden de puerta cliente prueba para correccion' }, daniela, 'REQ-301');
  const door2 = env.ctx.handleSalesGetExtraction_({ order_id: up.order_id }).puertas[1];

  const corr = env.ctx.handleSalesCorrectExtraction_({ door_id: door2.door_id, campo: 'alto', valor_corregido: '210' }, daniela);
  assert.strictEqual(corr.ok, true);
  const updatedDoor2 = env.ctx.handleSalesGetExtraction_({ order_id: up.order_id }).puertas[1];
  assert.strictEqual(String(updatedDoor2.alto), '210');

  const corrs = env.ctx.readSheetRowsV5_('Ventas_Correcciones');
  assert.strictEqual(corrs.length, 1);
  assert.strictEqual(corrs[0].valor_original_ia, 'PENDIENTE DE CONFIRMACIÓN');
  assert.strictEqual(corrs[0].valor_corregido, '210');
  return 'Corrección humana y trazabilidad antes/después verificadas.';
});

runTest('CAJA BLANCA', 'CB-06 Clasificación de dificultad Nivel 1/2/3 + pesos dinámicos desde Supervisor_Parametros_IA', () => {
  const env = buildGasSandbox();
  env.ctx.setupSDD019();
  const saira = { username: 'saira', role: 'ventas' };
  const enmanuel = { username: 'enmanuel', role: 'supervisor' };

  // Mock 3 puertas: Sencilla (Nivel 1), Intermedia (Nivel 2), Compleja (Nivel 3)
  env.setGroqMock(() => ({
    ok: true,
    data: {
      cliente: 'Test Niveles',
      ubicacion: 'Santa Ana',
      fecha_entrega: '2026-12-30',
      puertas: [
        { modelo: 'STD', alto: '200', ancho: '90', unidad: 'cm', piso: 'SI', chambrana: 'Ninguna' },
        { modelo: 'MED', alto: '205', ancho: '100', unidad: 'cm', piso: 'SI', chambrana: 'Frontal' },
        { modelo: 'MAX', alto: '220', ancho: '150', unidad: 'cm', piso: 'NO', chambrana: 'En L (pared 7 cm)', ventanal: 'Abatible', forjados: 'SI' },
      ],
    },
  }));

  const up = env.ctx.handleSalesUploadPdf_({ fileName: 'niv.pdf', base64: Buffer.from('N').toString('base64') }, saira, 'REQ-400');
  env.ctx.handleSalesInterpretPdf_({ order_id: up.order_id, texto_pdf: 'Orden de 3 puertas para clasificacion de dificultad' }, saira, 'REQ-401');
  const puertas = env.ctx.handleSalesGetExtraction_({ order_id: up.order_id }).puertas;

  const c1 = env.ctx.handleSupervisionClassifyDifficulty_({ door_id: puertas[0].door_id }, enmanuel);
  const c2 = env.ctx.handleSupervisionClassifyDifficulty_({ door_id: puertas[1].door_id }, enmanuel);
  const c3 = env.ctx.handleSupervisionClassifyDifficulty_({ door_id: puertas[2].door_id }, enmanuel);

  assert.strictEqual(c1.nivel, 1);
  assert.strictEqual(c1.etiqueta, 'Sencilla');
  assert.strictEqual(c2.nivel, 2);
  assert.strictEqual(c2.etiqueta, 'Intermedia');
  assert.strictEqual(c3.nivel, 3);
  assert.strictEqual(c3.etiqueta, 'Compleja');
  return `Niveles exactos: L1=${c1.puntuacion}pts, L2=${c2.puntuacion}pts, L3=${c3.puntuacion}pts.`;
});

runTest('CAJA BLANCA', 'CB-07 handleSupervisionGetReadme_() calcula descuentos Piso/Tubo y alerta RGL-009 salitre', () => {
  const env = buildGasSandbox();
  env.ctx.setupSDD019();
  const saira = { username: 'saira', role: 'ventas' };
  const enmanuel = { username: 'enmanuel', role: 'supervisor' };

  const up = env.ctx.handleSalesUploadPdf_({ fileName: 'costa.pdf', base64: Buffer.from('C').toString('base64') }, saira, 'REQ-500');
  env.ctx.handleSalesInterpretPdf_({ order_id: up.order_id, texto_pdf: 'Puerta San Diego' }, saira, 'REQ-501');
  const door1 = env.ctx.handleSalesGetExtraction_({ order_id: up.order_id }).puertas[0];

  const rdm = env.ctx.handleSupervisionGetReadme_({ door_id: door1.door_id }, enmanuel);
  assert.strictEqual(rdm.ok, true);
  assert(rdm.contenido_md.includes('-6.5 cm alto | -11.5 cm ancho'), 'Debe separar descuento alto 6.5 cm (con piso) y ancho 11.5 cm');
  assert(rdm.advertencias.some((a) => a.includes('RGL-009')), 'Debe incluir alerta RGL-009 por zona costera/salitre');
  return 'README con descuentos exactos (-6.5 / -11.5 cm) y alerta RGL-009 verificado.';
});

runTest('CAJA BLANCA', 'CB-08 Máquina de estados de propuestas de gasto: OBSERVACIONES->REENVIADA, cambio invalida AVALADA, RECHAZADA bloqueada', () => {
  const env = buildGasSandbox();
  env.ctx.setupSDD019();
  const cristian = { username: 'cristian', role: 'compras' };

  // 1. Crear propuesta para Sonsonate
  const p1 = env.ctx.handleSupplyPrepareExpenseProposal_({
    sede: 'Sonsonate', sku: 'MET-003', descripcion: 'Tubo 4x2 negro', cantidad: 4, unidad: 'barra', monto_individual: 74, proveedor: 'Didelco',
  }, cristian);
  assert.strictEqual(p1.estado, 'PRESENTADA');

  // 2. Resolver con OBSERVACIONES
  const obs = env.ctx.handleAdminResolveExpenseProposal_({ proposal_id: p1.proposal_id, resolucion: 'OBSERVACIONES', comentario: 'Adjuntar cotización' }, cristian);
  assert.strictEqual(obs.resolucion, 'OBSERVACIONES');

  // 3. Reenviar con corrección -> pasa a REENVIADA y version=2 sin duplicar fila
  const resub = env.ctx.handleSupplyPrepareExpenseProposal_({
    proposal_id: p1.proposal_id, sede: 'Sonsonate', sku: 'MET-003', descripcion: 'Tubo 4x2 negro', cantidad: 4, unidad: 'barra', monto_individual: 74, proveedor: 'Didelco', cotizacion_ref: 'COT-01',
  }, cristian);
  assert.strictEqual(resub.estado, 'REENVIADA');
  assert.strictEqual(resub.version, 2);
  assert.strictEqual(env.ctx.readSheetRowsV5_('Gastos_Propuestas').length, 1);

  // 4. Avalar propuesta
  const aval = env.ctx.handleAdminResolveExpenseProposal_({ proposal_id: p1.proposal_id, resolucion: 'AVALADA' }, cristian);
  assert.strictEqual(aval.resolucion, 'AVALADA');

  // 5. Cambio de monto sobre AVALADA -> invalida aval y pasa a REENVIADA
  const inv = env.ctx.handleSupplyPrepareExpenseProposal_({
    proposal_id: p1.proposal_id, sede: 'Sonsonate', sku: 'MET-003', descripcion: 'Tubo 4x2 negro', cantidad: 4, unidad: 'barra', monto_individual: 90, proveedor: 'Didelco',
  }, cristian);
  assert.strictEqual(inv.aval_invalidado, true);
  assert.strictEqual(inv.estado, 'REENVIADA');

  // 6. Rechazar propuesta -> bloquea reenvío y nueva resolución
  env.ctx.handleAdminResolveExpenseProposal_({ proposal_id: p1.proposal_id, resolucion: 'RECHAZADA' }, cristian);
  assertThrowsCode(() => env.ctx.handleSupplyPrepareExpenseProposal_({
    proposal_id: p1.proposal_id, sede: 'Sonsonate', sku: 'MET-003', descripcion: 'Tubo 4x2 negro', cantidad: 4, monto_individual: 90,
  }, cristian), 'STATE_ERROR');
  assertThrowsCode(() => env.ctx.handleAdminResolveExpenseProposal_({ proposal_id: p1.proposal_id, resolucion: 'AVALADA' }, cristian), 'STATE_ERROR');

  return 'Todas las transiciones de máquina de estados de gastos verificadas.';
});

runTest('CAJA BLANCA', 'CB-09 Invariante CA-01 (0 movimientos) + separación RGL-015 (MET-001 vs MET-003)', () => {
  const env = buildGasSandbox();
  env.ctx.setupSDD019();
  const shMov = env.mainSS.getSheetByName('MOVIMIENTOSInsumosOperativo');
  const movRowsBefore = shMov.getLastRow();

  env.ctx.appendObjectV5_('Bodega_Requerimientos', {
    req_bodega_id: 'BR-1', order_id: 'ORD-1', door_id: 'PTE-1', sku: 'MET-001', material: 'Tubo 4x2 galvanizado', cantidad: 12, unidad: 'barra', receta_aplicada: 'BOM', creado_en: new Date().toISOString(),
  });
  env.ctx.appendObjectV5_('Bodega_Requerimientos', {
    req_bodega_id: 'BR-2', order_id: 'ORD-1', door_id: 'PTE-2', sku: 'MET-003', material: 'Tubo 4x2 negro mocheta', cantidad: 5, unidad: 'barra', receta_aplicada: 'BOM', creado_en: new Date().toISOString(),
  });

  const cons = env.ctx.handleSupplyGetConsolidated_();
  assert.strictEqual(cons.afecta_inventario, false);
  assert.strictEqual(cons.items.length, 2, 'MET-001 y MET-003 jamás deben fusionarse');
  const galv = cons.items.find((x) => x.sku === 'MET-001');
  const negro = cons.items.find((x) => x.sku === 'MET-003');
  assert.strictEqual(galv.faltante, 4); // 12 req - 8 stock = 4
  assert.strictEqual(negro.faltante, 2); // 5 req - 3 stock = 2
  assert.strictEqual(shMov.getLastRow(), movRowsBefore, 'CA-01 VIOLADO: se alteró MOVIMIENTOSInsumosOperativo');
  return 'CA-01 (0 salidas) y RGL-015 (MET-001 faltante 4, MET-003 faltante 2) intactos.';
});

runTest('CAJA BLANCA', 'CB-10 handleAdminResolveParamProposal_() restringido estrictamente a admin', () => {
  const env = buildGasSandbox();
  env.ctx.setupSDD019();
  const enmanuel = { username: 'enmanuel', role: 'supervisor' };
  const admin = { username: 'admin_decorm', role: 'admin' };

  const prop = env.ctx.handleSupervisionProposeParam_({
    caracteristica: 'peso_chambrana_doble_o_l', regla_propuesta: 'Subir a 4', motivo: 'Mayor tiempo de soldadura',
  }, enmanuel);
  assertThrowsCode(() => env.ctx.handleAdminResolveParamProposal_({ propuesta_ia_id: prop.propuesta_ia_id, decision: 'APROBADA' }, enmanuel), 'FORBIDDEN');
  const res = env.ctx.handleAdminResolveParamProposal_({ propuesta_ia_id: prop.propuesta_ia_id, decision: 'APROBADA', comentario_admin: 'Aprobado' }, admin);
  assert.strictEqual(res.estado, 'APROBADA');
  return 'Gobernanza exclusiva de admin sobre parámetros IA verificada.';
});

runTest('CAJA BLANCA', 'CB-11 Chunking multi-página v5.0.0.2, multi-cliente, max_tokens 4096 y pausa 300ms / retry 429', () => {
  const env = buildGasSandbox();
  env.ctx.setupSDD019();
  assert.strictEqual(env.ctx.SCRIPT_CONFIG.VERSION, '5.0.0.2', 'VERSION debe ser 5.0.0.2');
  assert(BACKEND_CODE.includes('max_tokens: 4096'), 'callGroqJson_ debe incluir max_tokens: 4096');

  const multiPageText = [
    '--- PÁGINA 1 ---\nCLIENTE SAIRA\nCliente: María López\nModelo: IMPERIUM 210x100 cm Santa Ana',
    '--- PÁGINA 2 ---\nCLIENTE SAIRA\nCliente: María López\nModelo: LYNUX 205x95 cm Santa Ana',
    '--- PÁGINA 3 ---\nCLIENTE DANIELA\nCliente: Carlos Pérez\nModelo: DAIKOR 215x110 cm Sonsonate',
    '--- PÁGINA 4 ---\nCLIENTE DANIELA\nCliente: Carlos Pérez\nModelo: NYRIX 200x90 cm Sonsonate',
    '--- PÁGINA 5 ---\nCLIENTE SAIRA\nCliente: María López\nModelo: ITZEL 210x100 cm Santa Ana',
  ].join('\n\n');

  const chunks = env.ctx.splitPdfTextIntoChunksV5_(multiPageText, 2800);
  assert.strictEqual(chunks.length, 3, '5 páginas pequeñas deben agruparse en 3 lotes (2+2+1)');

  const saira = { username: 'saira', role: 'ventas' };
  const up = env.ctx.handleSalesUploadPdf_({ fileName: 'AGENDA_23P.pdf', texto_pdf: multiPageText }, saira);

  let callNum = 0;
  let simulated429 = false;
  env.setGroqMock(() => {
    callNum++;
    if (callNum === 2 && !simulated429) {
      simulated429 = true;
      return { ok: false, error: 'GROQ_HTTP_ERROR_429', message: 'Rate limit exceeded' };
    }
    if (callNum === 1) {
      return {
        ok: true,
        data: {
          puertas: [
            { cliente: 'María López', responsable: 'SAIRA', taller: 'Santa Ana', modelo: 'IMPERIUM', alto: '210', ancho: '100', unidad: 'cm' },
          ],
        },
      };
    }
    if (callNum === 3) {
      return {
        ok: true,
        data: {
          puertas: [
            { cliente: 'Carlos Pérez', responsable: 'DANIELA', taller: 'Sonsonate', modelo: 'DAIKOR', alto: '215', ancho: '110', unidad: 'cm' },
          ],
        },
      };
    }
    return {
      ok: true,
      data: {
        puertas: [
          { cliente: 'María López', responsable: 'SAIRA', taller: 'Santa Ana', modelo: 'ITZEL', alto: '210', ancho: '100', unidad: 'cm' },
        ],
      },
    };
  });

  const interp = env.ctx.handleSalesInterpretPdf_({ order_id: up.order_id, texto_pdf: multiPageText }, saira);
  assert.strictEqual(interp.lotes_procesados, 3);
  assert.strictEqual(interp.puertas_detectadas, 3);
  assert.strictEqual(interp.errores_lotes.length, 0, 'Retry 429 debe recuperar el lote 2 sin error');

  // Pausas esperadas: 300ms antes de lote 2, 1500ms por retry 429 en lote 2, 300ms antes de lote 3
  assert.deepStrictEqual(env.sleepCalls, [300, 1500, 300], 'Secuencia de pausas anti-429 incorrecta: ' + JSON.stringify(env.sleepCalls));

  const ordenesRes = env.ctx.handleSalesListOrders_({});
  const ordenes = ordenesRes.rows || ordenesRes.items || ordenesRes.ordenes || [];
  const ord = ordenes.find((o) => o.order_id === up.order_id);
  assert(ord, 'La orden debe aparecer en sales.listOrders');
  assert.strictEqual(ord.cliente, 'MULTI-CLIENTE (2 clientes)');
  assert.strictEqual(Number(ord.num_puertas), 3);

  const ext = env.ctx.handleSalesGetExtraction_({ order_id: up.order_id });
  assert(ext.especificaciones[0].observaciones.includes('Resp: SAIRA'), 'Debe preservar responsable en observaciones');
  return 'v5.0.0.2: 3 lotes, retry 429 (300/1500/300ms), MULTI-CLIENTE (2 clientes) y max_tokens 4096 validados.';
});

runTest('CAJA BLANCA', 'CB-12 sales.deleteOrder() anula orden/puertas sin tocar stock + fallback automático Groq model_not_found', () => {
  const env = buildGasSandbox();
  env.ctx.setupSDD019();
  const saira = { username: 'saira', role: 'ventas' };
  const shMov = env.mainSS.getSheetByName('MOVIMIENTOSInsumosOperativo');
  const movBefore = shMov.getLastRow();

  const txt = 'Orden de prueba completa para eliminacion segura 215x100 cm';
  const up = env.ctx.handleSalesUploadPdf_({ fileName: 'borrar.pdf', texto_pdf: txt }, saira);
  env.ctx.handleSalesInterpretPdf_({ order_id: up.order_id, texto_pdf: txt }, saira);

  const beforeList = env.ctx.handleSalesListOrders_({}).items;
  assert.strictEqual(beforeList.length, 1);

  const del = env.ctx.handleSalesDeleteOrder_({ order_id: up.order_id }, saira);
  assert.strictEqual(del.ok, true);
  assert.strictEqual(del.estado, 'ANULADA');
  assert(del.puertas_anuladas >= 1);

  const afterList = env.ctx.handleSalesListOrders_({}).items;
  assert.strictEqual(afterList.length, 0, 'Orden ANULADA no debe aparecer en listado activo');
  assert.strictEqual(shMov.getLastRow(), movBefore, 'CA-01: deleteOrder no debe tocar inventario');

  // Re-subir el mismo PDF tras anular no debe marcarlo como duplicado
  const up2 = env.ctx.handleSalesUploadPdf_({ fileName: 'borrar.pdf', texto_pdf: txt }, saira);
  assert.strictEqual(up2.duplicado_detectado, false);

  // Verificar fallback automático de modelo Groq en código fuente
  assert(BACKEND_CODE.includes('discoverGroqChatModel_') && BACKEND_CODE.includes('dicorms_groq_working_model'), 'Debe incluir cascada y autodescubrimiento de modelos Groq');
  return 'sales.deleteOrder (soft-delete auditado + CA-01) y cascada Groq verificados.';
});

// ----------------------------------------------------------------------------
// PRUEBAS DE CAJA NEGRA (Black-Box: contratos de API por perfil y bordes)
// ----------------------------------------------------------------------------
function callApiAs(env, user, action, params = {}, requestId = null) {
  const allowed = env.ctx.ROLE_PERMISSIONS[user.role] || [];
  if (allowed.indexOf('*') === -1 && allowed.indexOf(action) === -1) {
    const err = new Error('FORBIDDEN: rol ' + user.role + ' sin permiso para ' + action);
    err.code = 'FORBIDDEN';
    throw err;
  }
  const routes = env.ctx.getRoutes_();
  const handler = routes[action];
  if (!handler) {
    const err = new Error('ACTION_NOT_FOUND: ' + action);
    err.code = 'ACTION_NOT_FOUND';
    throw err;
  }
  return handler(params, user, requestId);
}

runTest('CAJA NEGRA', 'CN-01 Perfil Saira (ventas): E2E completo con precios aislados y bloqueo en acciones admin', () => {
  const env = buildGasSandbox();
  env.ctx.setupSDD019();
  const saira = { username: 'saira', role: 'ventas' };

  const up = callApiAs(env, saira, 'sales.uploadPdf', { fileName: 'saira.pdf', base64: Buffer.from('SAIRA-PDF').toString('base64') }, 'BB-01');
  callApiAs(env, saira, 'sales.interpretPdf', { order_id: up.order_id, texto_pdf: 'Orden Saira puertas principales 215x120 cm' }, 'BB-02');
  const ext = callApiAs(env, saira, 'sales.getExtraction', { order_id: up.order_id });
  const doorId = ext.puertas[0].door_id;

  callApiAs(env, saira, 'sales.saveDoorPrice', { door_id: doorId, order_id: up.order_id, precio_venta: 485.5 }, 'BB-03');
  const precios = callApiAs(env, saira, 'sales.getDoorPrices', { order_id: up.order_id });
  assert.strictEqual(precios.items.length, 1);
  assert.strictEqual(precios.items[0].precio_venta, 485.5);

  const val = callApiAs(env, saira, 'sales.validateOrder', { order_id: up.order_id }, 'BB-04');
  assert.strictEqual(val.estado, 'VALIDADA');

  const exp = callApiAs(env, saira, 'exports.salesPdf', { order_id: up.order_id });
  assert.strictEqual(exp.incluye_precios, true);

  // Ventas NO puede resolver propuestas IA ni gastos
  assertThrowsCode(() => callApiAs(env, saira, 'admin.resolveParameterProposal', { propuesta_ia_id: 'PIA-26-0001', decision: 'APROBADA' }), 'FORBIDDEN');
  assertThrowsCode(() => callApiAs(env, saira, 'admin.resolveExpenseProposal', { proposal_id: 'GAS-26-0001', resolucion: 'AVALADA' }), 'FORBIDDEN');
  return 'Flujo E2E Saira + restricciones RBAC validados.';
});

runTest('CAJA NEGRA', 'CN-02 Perfil Enmanuel (supervisor): agenda sin precios, dificultad, README y bloqueo total de edición/precios', () => {
  const env = buildGasSandbox();
  env.ctx.setupSDD019();
  const saira = { username: 'saira', role: 'ventas' };
  const enmanuel = { username: 'enmanuel', role: 'supervisor' };

  const up = callApiAs(env, saira, 'sales.uploadPdf', { fileName: 'sup.pdf', base64: Buffer.from('SUP').toString('base64') }, 'BB-10');
  callApiAs(env, saira, 'sales.interpretPdf', { order_id: up.order_id, texto_pdf: 'Orden Supervisión puertas 215x120 cm' }, 'BB-11');
  const doorId = callApiAs(env, saira, 'sales.getExtraction', { order_id: up.order_id }).puertas[0].door_id;
  callApiAs(env, saira, 'sales.saveDoorPrice', { door_id: doorId, order_id: up.order_id, precio_venta: 600 }, 'BB-12');
  callApiAs(env, saira, 'sales.validateOrder', { order_id: up.order_id }, 'BB-13');

  const agenda = callApiAs(env, enmanuel, 'supervision.getAgenda', {});
  assert.strictEqual(agenda.total, 2);
  assert(!JSON.stringify(agenda).includes('precio_venta'), 'FUGA: agenda de supervisión no debe incluir precios');

  const exp = callApiAs(env, enmanuel, 'exports.supervisorPdf', {});
  assert.strictEqual(exp.incluye_precios, false);
  assert(!JSON.stringify(exp).includes('600'), 'FUGA: PDF supervisor no debe contener precios');

  // Enmanuel bloqueado en precios, edición de ventas y activación IA
  assertThrowsCode(() => callApiAs(env, enmanuel, 'sales.getDoorPrices', {}), 'FORBIDDEN');
  assertThrowsCode(() => callApiAs(env, enmanuel, 'sales.correctExtraction', { door_id: doorId, campo: 'alto', valor_corregido: '200' }), 'FORBIDDEN');
  assertThrowsCode(() => callApiAs(env, enmanuel, 'admin.resolveParameterProposal', { propuesta_ia_id: 'PIA-1', decision: 'APROBADA' }), 'FORBIDDEN');
  return 'Flujo E2E Enmanuel + cero exposición de precios validados.';
});

runTest('CAJA NEGRA', 'CN-03 Perfil Cristian (compras/bodega): pedidos técnicos sin precios + prepara y resuelve gastos Sonsonate/Santa Ana', () => {
  const env = buildGasSandbox();
  env.ctx.setupSDD019();
  const cristian = { username: 'cristian', role: 'bodega' };

  const tech = callApiAs(env, cristian, 'supply.getTechnicalOrders', {});
  assert.strictEqual(tech.ok, true);

  const g1 = callApiAs(env, cristian, 'supply.prepareExpenseProposal', {
    sede: 'Santa Ana', sku: 'MET-001', descripcion: 'Tubo 4x2 galv', cantidad: 6, unidad: 'barra', monto_individual: 139.5, proveedor: 'Didelco',
  });
  const r1 = callApiAs(env, cristian, 'supply.resolveExpenseProposal', {
    proposal_id: g1.proposal_id, resolucion: 'AVALADA', comentario: 'Aprobado para Santa Ana',
  });
  assert.strictEqual(r1.resolucion, 'AVALADA');

  const exp = callApiAs(env, cristian, 'exports.supplyPdf', {});
  assert.strictEqual(exp.incluye_precios, false);

  // Cristian (bodega/compras) bloqueado en precios comerciales y activación de parámetros IA
  assertThrowsCode(() => callApiAs(env, cristian, 'sales.getDoorPrices', {}), 'FORBIDDEN');
  assertThrowsCode(() => callApiAs(env, cristian, 'exports.salesPdf', {}), 'FORBIDDEN');
  assertThrowsCode(() => callApiAs(env, cristian, 'admin.resolveParameterProposal', { propuesta_ia_id: 'PIA-1', decision: 'APROBADA' }), 'FORBIDDEN');
  return 'Flujo E2E Cristian (resolución gastos + aislamiento precios) validado.';
});

runTest('CAJA NEGRA', 'CN-04 Entradas inválidas y valores límite (VALIDATION / NOT_FOUND)', () => {
  const env = buildGasSandbox();
  env.ctx.setupSDD019();
  const saira = { username: 'saira', role: 'ventas' };
  const cristian = { username: 'cristian', role: 'compras' };

  assertThrowsCode(() => callApiAs(env, saira, 'sales.uploadPdf', { fileName: 'vacio.pdf', base64: '' }), 'VALIDATION');
  assertThrowsCode(() => callApiAs(env, saira, 'sales.interpretPdf', { order_id: 'ORD-NO-EXISTE', texto_pdf: 'abc' }), 'NOT_FOUND');
  assertThrowsCode(() => callApiAs(env, saira, 'sales.saveDoorPrice', { door_id: 'PTE-1', order_id: 'ORD-1', precio_venta: -10 }), 'VALIDATION');
  assertThrowsCode(() => callApiAs(env, cristian, 'supply.prepareExpenseProposal', { sede: 'Taller Inventado', descripcion: 'X', cantidad: 1, monto_individual: 10 }), 'VALIDATION');
  assertThrowsCode(() => callApiAs(env, cristian, 'supply.resolveExpenseProposal', { proposal_id: 'GAS-1', resolucion: 'OTRA' }), 'VALIDATION');
  return 'Todos los rechazos de entrada inválida y borde verificados.';
});

runTest('CAJA NEGRA', 'CN-05 Integración Frontend UI_REACT v5.0.0.0 (servicios, hooks, 3 módulos y navegación RBAC)', () => {
  const requiredFiles = [
    'UI_REACT/src/services/ventasPdfApi.js',
    'UI_REACT/src/services/supervisionApi.js',
    'UI_REACT/src/services/abastecimientoPedidosApi.js',
    'UI_REACT/src/hooks/useInterpretadorPDF.js',
    'UI_REACT/src/hooks/useSupervisorIA.js',
    'UI_REACT/src/hooks/useAbastecimientoPedidos.js',
    'UI_REACT/src/views/ventas-pdf/VentasPdfView.jsx',
    'UI_REACT/src/views/ventas-pdf/InterpretarOrdenView.jsx',
    'UI_REACT/src/views/ventas-pdf/ValidarPedidoView.jsx',
    'UI_REACT/src/views/supervision/SupervisorAgendaView.jsx',
    'UI_REACT/src/views/supervision/DificultadPuertasView.jsx',
    'UI_REACT/src/views/supervision/ReadmeFabricacionView.jsx',
    'UI_REACT/src/views/supervision/PropuestasParametrosView.jsx',
    'UI_REACT/src/views/bodega-compras/BodegaComprasV5View.jsx',
    'UI_REACT/src/views/bodega-compras/BandejaPedidosNuevosView.jsx',
    'UI_REACT/src/views/bodega-compras/MaterialesConsolidadosView.jsx',
    'UI_REACT/src/views/bodega-compras/PropuestasCompraView.jsx',
  ];
  requiredFiles.forEach((rel) => {
    assert(fs.existsSync(path.join(ROOT, rel)), `Falta archivo frontend SDD-019: ${rel}`);
  });

  const sb = fs.readFileSync(path.join(ROOT, 'UI_REACT/src/components/Sidebar.jsx'), 'utf8');
  assert(sb.includes("'ventas-pdf'") && sb.includes("'supervision-ia'") && sb.includes("'bodega-propuestas'"), 'Faltan rutas v5.0 en Sidebar.jsx');

  const app = fs.readFileSync(path.join(ROOT, 'UI_REACT/src/App.jsx'), 'utf8');
  assert(app.includes('VentasPdfView') && app.includes('SupervisorAgendaView') && app.includes('BodegaComprasV5View'), 'Falta montaje v5.0 en App.jsx');
  return `${requiredFiles.length} archivos frontend + navegación RBAC verificados.`;
});

console.log('==================================================================================');
console.log(`RESUMEN SDD-019: ${passed}/${passed + failed} PASS (Caja Blanca: 12, Caja Negra: 5)`);

fs.writeFileSync(
  path.join(ROOT, 'scripts/test_results_sdd019.json'),
  JSON.stringify({ total: passed + failed, passed, failed, results }, null, 2),
  'utf8'
);

if (failed > 0) process.exit(1);
