// Dentro de doGet(e):
/*
Nota práctica: Como ejecutarAuditoriaSemanalArquitectura usa openai/gpt-oss-120b y analiza hasta 150 eventos, es ideal dispararla desde un Trigger programado (por ejemplo, viernes a las 4:30 p.m.) o mediante un botón explícito de "Ejecutar Auditoría Semanal IA" en tu panel administrativo, manteniendo openai/gpt-oss-20b para las validaciones rápidas de cada movimiento*/
/**
 * ============================================================================
 * DICORMS Web v4.3 - Motor de Reglas Aprendidas y Auditoría Semanal (Groq)
 * Modelos:
 *   - Guardián en tiempo real: openai/gpt-oss-20b
 *   - Auditoría semanal de reglas y arquitectura: openai/gpt-oss-120b
 * ============================================================================
 */

const AGENTE_CONFIG = {
  HOJA_REGLAS: 'Reglas_Aprendidas',
  HOJA_EVENTOS: 'Log_Agente_Eventos',
  HOJA_CIERRES: 'Cierre_Error_Semanal', // Ajustar al nombre exacto si difiere en tu libro
  CACHE_KEY_ACTIVAS: 'dicorms_reglas_activas_v1',
  CACHE_TTL_SEG: 300, // 5 minutos de caché en memoria rápida
  GROQ_ENDPOINT: 'https://api.groq.com/openai/v1/chat/completions',
  MODEL_FAST: 'openai/gpt-oss-20b',
  MODEL_DEEP: 'openai/gpt-oss-120b'
};

/**
 * Obtiene o crea una hoja asegurando sus encabezados.
 */
function getOrCreateSheet_(ss, sheetName, headers) {
  let sheet = ss.getSheetByName(sheetName);
  if (!sheet) {
    sheet = ss.insertSheet(sheetName);
    if (headers && headers.length > 0) {
      sheet.appendRow(headers);
      sheet.setFrozenRows(1);
    }
  } else if (headers && headers.length > 0 && sheet.getLastRow() === 0) {
    sheet.appendRow(headers);
    sheet.setFrozenRows(1);
  }
  return sheet;
}

/**
 * Lee las reglas ACTIVAS usando CacheService primero.
 * Si no están en caché, lee Reglas_Aprendidas una sola vez y las cachea.
 * @param {boolean} [forceRefresh=false]
 * @return {Array<Object>}
 */
function getReglasActivasDesdeCache(forceRefresh) {
  const cache = CacheService.getScriptCache();

  if (!forceRefresh) {
    const cachedJson = cache.get(AGENTE_CONFIG.CACHE_KEY_ACTIVAS);
    if (cachedJson) {
      try {
        return JSON.parse(cachedJson);
      } catch (e) {
        // Si el JSON en caché está corrupto, continuamos a leer desde la hoja
      }
    }
  }

  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = getOrCreateSheet_(ss, AGENTE_CONFIG.HOJA_REGLAS, [
    'id_regla', 'modulo', 'tipo', 'condicion_logica',
    'mensaje_alerta', 'severidad', 'estado', 'origen', 'actualizado_en'
  ]);

  const lastRow = sheet.getLastRow();
  if (lastRow < 2) {
    cache.put(AGENTE_CONFIG.CACHE_KEY_ACTIVAS, JSON.stringify([]), AGENTE_CONFIG.CACHE_TTL_SEG);
    return [];
  }

  const values = sheet.getRange(2, 1, lastRow - 1, 9).getValues();
  const activas = [];

  for (let i = 0; i < values.length; i++) {
    const row = values[i];
    const estado = String(row[6] || '').trim().toUpperCase();
    if (estado === 'ACTIVA') {
      activas.push({
        id_regla: String(row[0] || ''),
        modulo: String(row[1] || ''),
        tipo: String(row[2] || ''),
        condicion_logica: String(row[3] || ''),
        mensaje_alerta: String(row[4] || ''),
        severidad: String(row[5] || 'ADVERTENCIA'),
        estado: estado,
        origen: String(row[7] || ''),
        actualizado_en: row[8] ? String(row[8]) : ''
      });
    }
  }

  cache.put(AGENTE_CONFIG.CACHE_KEY_ACTIVAS, JSON.stringify(activas), AGENTE_CONFIG.CACHE_TTL_SEG);
  return activas;
}

/**
 * Invalida y refresca el caché de reglas activas tras cualquier escritura.
 */
function invalidarCacheReglas_() {
  const cache = CacheService.getScriptCache();
  cache.remove(AGENTE_CONFIG.CACHE_KEY_ACTIVAS);
  if (typeof touchVersion === 'function') {
    touchVersion('reglas');
  }
}

/**
 * Genera un ID correlativo tipo RGL-001, RGL-002...
 */
function generarSiguienteIdRegla_(sheet) {
  const lastRow = sheet.getLastRow();
  if (lastRow < 2) return 'RGL-001';

  const ids = sheet.getRange(2, 1, lastRow - 1, 1).getValues();
  let maxNum = 0;

  for (let i = 0; i < ids.length; i++) {
    const match = String(ids[i][0] || '').match(/RGL-(\d+)/i);
    if (match) {
      const n = parseInt(match[1], 10);
      if (n > maxNum) maxNum = n;
    }
  }
  return 'RGL-' + String(maxNum + 1).padStart(3, '0');
}

/**
 * Inserta una nueva regla en Reglas_Aprendidas o actualiza una existente por id_regla.
 * @param {Object} reglaData
 * @return {Object} Regla guardada con su id_regla
 */
function guardarReglaAprendida(reglaData) {
  if (!reglaData || typeof reglaData !== 'object') {
    throw new Error('Datos de regla inválidos');
  }

  const lock = LockService.getScriptLock();
  lock.waitLock(10000);

  try {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const sheet = getOrCreateSheet_(ss, AGENTE_CONFIG.HOJA_REGLAS, [
      'id_regla', 'modulo', 'tipo', 'condicion_logica',
      'mensaje_alerta', 'severidad', 'estado', 'origen', 'actualizado_en'
    ]);

    const nowIso = new Date().toISOString();
    const modulo = String(reglaData.modulo || 'GENERAL').trim().toUpperCase();
    const tipo = String(reglaData.tipo || 'VALIDACION').trim().toUpperCase();
    const condicion = String(reglaData.condicion_logica || '').trim();
    const mensaje = String(reglaData.mensaje_alerta || '').trim();
    const severidad = String(reglaData.severidad || 'ADVERTENCIA').trim().toUpperCase();
    const estado = String(reglaData.estado || 'PROPUESTA').trim().toUpperCase();
    const origen = String(reglaData.origen || 'AGENTE_IA').trim();

    if (!condicion || !mensaje) {
      throw new Error('condicion_logica y mensaje_alerta son obligatorios');
    }

    const targetId = String(reglaData.id_regla || '').trim();
    const lastRow = sheet.getLastRow();

    if (targetId && lastRow >= 2) {
      const ids = sheet.getRange(2, 1, lastRow - 1, 1).getValues();
      for (let i = 0; i < ids.length; i++) {
        if (String(ids[i][0]).trim() === targetId) {
          const rowIndex = i + 2;
          sheet.getRange(rowIndex, 2, 1, 8).setValues([[
            modulo, tipo, condicion, mensaje, severidad, estado, origen, nowIso
          ]]);
          invalidarCacheReglas_();
          return {
            id_regla: targetId,
            modulo: modulo,
            tipo: tipo,
            condicion_logica: condicion,
            mensaje_alerta: mensaje,
            severidad: severidad,
            estado: estado,
            origen: origen,
            actualizado_en: nowIso
          };
        }
      }
    }

    const newId = targetId || generarSiguienteIdRegla_(sheet);
    const fila = [newId, modulo, tipo, condicion, mensaje, severidad, estado, origen, nowIso];
    sheet.appendRow(fila);

    invalidarCacheReglas_();

    return {
      id_regla: newId,
      modulo: modulo,
      tipo: tipo,
      condicion_logica: condicion,
      mensaje_alerta: mensaje,
      severidad: severidad,
      estado: estado,
      origen: origen,
      actualizado_en: nowIso
    };
  } finally {
    lock.releaseLock();
  }
}

/**
 * Cambia el estado de una regla existente (ej. aprobar PROPUESTA -> ACTIVA o DESCARTADA).
 */
function actualizarEstadoRegla(idRegla, nuevoEstado) {
  const estadoValido = String(nuevoEstado || '').trim().toUpperCase();
  if (['ACTIVA', 'PROPUESTA', 'DESCARTADA'].indexOf(estadoValido) === -1) {
    throw new Error('Estado de regla no permitido: ' + nuevoEstado);
  }

  const lock = LockService.getScriptLock();
  lock.waitLock(10000);

  try {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const sheet = ss.getSheetByName(AGENTE_CONFIG.HOJA_REGLAS);
    if (!sheet || sheet.getLastRow() < 2) {
      throw new Error('No se encontró la regla ' + idRegla);
    }

    const lastRow = sheet.getLastRow();
    const ids = sheet.getRange(2, 1, lastRow - 1, 1).getValues();
    const nowIso = new Date().toISOString();

    for (let i = 0; i < ids.length; i++) {
      if (String(ids[i][0]).trim() === String(idRegla).trim()) {
        const rowIndex = i + 2;
        sheet.getRange(rowIndex, 7).setValue(estadoValido);
        sheet.getRange(rowIndex, 9).setValue(nowIso);
        invalidarCacheReglas_();
        return { id_regla: idRegla, estado: estadoValido, actualizado_en: nowIso };
      }
    }

    throw new Error('Regla no encontrada: ' + idRegla);
  } finally {
    lock.releaseLock();
  }
}

/**
 * Registra un evento de bloqueo, advertencia o excepción en Log_Agente_Eventos.
 */
function registrarEventoAgente_(modulo, status, detalleObj) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = getOrCreateSheet_(ss, AGENTE_CONFIG.HOJA_EVENTOS, [
    'timestamp', 'modulo', 'status', 'payload_json', 'respuesta_json'
  ]);
  sheet.appendRow([
    new Date().toISOString(),
    String(modulo || 'GENERAL'),
    String(status || 'INFO'),
    JSON.stringify(detalleObj.movimiento || detalleObj || {}),
    JSON.stringify(detalleObj.agente || detalleObj || {})
  ]);
}

/**
 * Lee los eventos recientes de Log_Agente_Eventos para la auditoría semanal.
 */
function obtenerEventosRecientes_(limiteFilas) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = ss.getSheetByName(AGENTE_CONFIG.HOJA_EVENTOS);
  if (!sheet || sheet.getLastRow() < 2) return [];

  const totalRows = sheet.getLastRow() - 1;
  const maxFetch = Math.min(totalRows, limiteFilas || 150);
  const startRow = sheet.getLastRow() - maxFetch + 1;

  const rows = sheet.getRange(startRow, 1, maxFetch, 5).getValues();
  return rows.map(function (r) {
    return {
      timestamp: r[0] ? String(r[0]) : '',
      modulo: String(r[1] || ''),
      status: String(r[2] || ''),
      payload: String(r[3] || '').slice(0, 600),
      respuesta: String(r[4] || '').slice(0, 600)
    };
  });
}

/**
 * Llamada genérica a Groq API.
 * @param {string} systemPrompt
 * @param {Object} userPayload
 * @param {'fast'|'deep'} mode
 * @return {Object} JSON parseado
 */
function llamarGroqJson_(systemPrompt, userPayload, mode) {
  const apiKey = PropertiesService.getScriptProperties().getProperty('GROQ_API_KEY');
  if (!apiKey) {
    throw new Error('Configure GROQ_API_KEY en Propiedades de secuencia de comandos');
  }

  const model = mode === 'deep' ? AGENTE_CONFIG.MODEL_DEEP : AGENTE_CONFIG.MODEL_FAST;

  const body = {
    model: model,
    temperature: mode === 'deep' ? 0.2 : 0.1,
    response_format: { type: 'json_object' },
    messages: [
      { role: 'system', content: systemPrompt },
      { role: 'user', content: JSON.stringify(userPayload) }
    ]
  };

  const resp = UrlFetchApp.fetch(AGENTE_CONFIG.GROQ_ENDPOINT, {
    method: 'post',
    contentType: 'application/json',
    headers: {
      Authorization: 'Bearer ' + apiKey
    },
    payload: JSON.stringify(body),
    muteHttpExceptions: true
  });

  const code = resp.getResponseCode();
  const text = resp.getContentText();

  if (code < 200 || code >= 300) {
    throw new Error('Groq HTTP ' + code + ': ' + text);
  }

  const parsedEnvelope = JSON.parse(text);
  const content = parsedEnvelope &&
    parsedEnvelope.choices &&
    parsedEnvelope.choices[0] &&
    parsedEnvelope.choices[0].message &&
    parsedEnvelope.choices[0].message.content;

  if (!content) {
    throw new Error('Respuesta vacía de Groq');
  }

  return JSON.parse(content);
}

/**
 * AUDITORÍA SEMANAL CON OPENAI/GPT-OSS-120B
 * Analiza eventos de la semana + reglas actuales y guarda propuestas de nuevas
 * reglas y mejoras de arquitectura en Reglas_Aprendidas (estado: 'PROPUESTA').
 *
 * Puede ejecutarse desde un Trigger Semanal (ej. viernes 4:30 PM) o desde el frontend.
 * @param {Object} [contextoExtra] Métricas opcionales enviadas desde ControlErrorView
 * @return {Object} Resumen de propuestas creadas
 */
function ejecutarAuditoriaSemanalArquitectura(contextoExtra) {
  const reglasActuales = getReglasActivasDesdeCache(true);
  const eventosSemana = obtenerEventosRecientes_(150);

  const systemPrompt = [
    'Eres un Arquitecto de Sistemas y Auditor de Operaciones para DICORMS Web v4.3 (Grupo Decorm, El Salvador).',
    'Stack actual: React 19 + Vite + Tailwind CSS v4 + Recharts en frontend, Google Apps Script + Google Sheets como backend.',
    'Módulos clave: MovimientosView, InstaladoresView, PuertasView, CotizacionesView, ComprasView, CatalogoView, ConciliacionView, PrestamosView, BomValidadorView, PoliticaSkuView, ControlErrorView, MetalesPreciosView, ForecastModuleView.',
    'Analiza los eventos operativos recientes, las reglas activas y el contexto semanal.',
    'Identifica patrones de error repetitivos, cuellos de botella, riesgos de inventario/compras y oportunidades de refactorización.',
    'Responde ESTRICTAMENTE en JSON válido con este esquema exacto:',
    '{',
    '  "resumen_diagnostico": "Diagnóstico conciso de la semana",',
    '  "reglas_nuevas": [',
    '    {',
    '      "modulo": "MOVIMIENTOS | INSTALADORES | COMPRAS | BOM | CATALOGO | CONCILIACION",',
    '      "tipo": "VALIDACION | AJUSTE_FLUJO",',
    '      "condicion_logica": "Expresión o condición clara",',
    '      "mensaje_alerta": "Mensaje claro para el operador cuando se dispare",',
    '      "severidad": "BLOQUEO | ADVERTENCIA",',
    '      "origen": "AUDITORIA_SEMANAL_120B"',
    '    }',
    '  ],',
    '  "mejoras_arquitectura": [',
    '    {',
    '      "modulo": "Nombre del módulo o componente (ej. BomValidadorView, api.js, CacheService)",',
    '      "titulo_propuesta": "Título breve de la mejora",',
    '      "detalle_tecnico": "Cómo reestructurar, dividir función/componente o mejorar el flujo y por qué"',
    '    }',
    '  ]',
    '}'
  ].join('\n');

  const payload = {
    fecha_auditoria: new Date().toISOString(),
    reglas_activas_count: reglasActuales.length,
    reglas_activas: reglasActuales,
    eventos_recientes_count: eventosSemana.length,
    eventos_recientes: eventosSemana,
    metricas_semanales: contextoExtra || {}
  };

  const resultado = llamarGroqJson_(systemPrompt, payload, 'deep');

  const reglasGuardadas = [];
  if (Array.isArray(resultado.reglas_nuevas)) {
    for (let i = 0; i < resultado.reglas_nuevas.length; i++) {
      const r = resultado.reglas_nuevas[i];
      const guardada = guardarReglaAprendida({
        modulo: r.modulo || 'GENERAL',
        tipo: r.tipo || 'VALIDACION',
        condicion_logica: r.condicion_logica,
        mensaje_alerta: r.mensaje_alerta,
        severidad: r.severidad || 'ADVERTENCIA',
        estado: 'PROPUESTA', // Siempre nace como PROPUESTA para aprobación humana
        origen: r.origen || 'AUDITORIA_SEMANAL_120B'
      });
      reglasGuardadas.push(guardada);
    }
  }

  const propuestasArquitectura = [];
  if (Array.isArray(resultado.mejoras_arquitectura)) {
    for (let j = 0; j < resultado.mejoras_arquitectura.length; j++) {
      const m = resultado.mejoras_arquitectura[j];
      const reglaArch = guardarReglaAprendida({
        modulo: m.modulo || 'ARQUITECTURA',
        tipo: 'PROPUESTA_ARCH',
        condicion_logica: m.titulo_propuesta || 'Mejora estructural sugerida',
        mensaje_alerta: m.detalle_tecnico || '',
        severidad: 'INFO',
        estado: 'PROPUESTA',
        origen: 'AUDITORIA_SEMANAL_120B'
      });
      propuestasArquitectura.push(reglaArch);
    }
  }

  registrarEventoAgente_('AUDITORIA_SEMANAL', 'COMPLETADA', {
    movimiento: { eventosAnalizados: eventosSemana.length },
    agente: {
      resumen_diagnostico: resultado.resumen_diagnostico || '',
      reglasPropuestas: reglasGuardadas.length,
      arquitecturaPropuestas: propuestasArquitectura.length
    }
  });

  return {
    ok: true,
    resumen_diagnostico: resultado.resumen_diagnostico || '',
    reglas_propuestas: reglasGuardadas,
    mejoras_arquitectura: propuestasArquitectura
  };
}