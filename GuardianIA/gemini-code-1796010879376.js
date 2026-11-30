const DICORMS_AGENTE_CFG = {
  SHEET_REGLAS: 'Reglas_Aprendidas',
  SHEET_EVENTOS: 'Log_Agente_Eventos',
  CACHE_KEY_ACTIVAS: 'dicorms_reglas_activas_v1',
  CACHE_TTL_SEC: 300, // 5 minutos de caché en memoria rápida
  MODEL_DEEP: 'openai/gpt-oss-120b',
  GROQ_URL: 'https://api.groq.com/openai/v1/chat/completions'
};

/**
 * Obtiene o crea la hoja Reglas_Aprendidas con su fila de encabezados.
 */
function getOrCreateReglasSheet_() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sheet = ss.getSheetByName(DICORMS_AGENTE_CFG.SHEET_REGLAS);

  const headers = [
    'id_regla',
    'modulo',
    'tipo',
    'condicion_logica',
    'mensaje_alerta',
    'severidad',
    'estado',
    'origen',
    'actualizado_en'
  ];

  if (!sheet) {
    sheet = ss.insertSheet(DICORMS_AGENTE_CFG.SHEET_REGLAS);
    sheet.appendRow(headers);
    sheet.setFrozenRows(1);
  } else if (sheet.getLastRow() === 0) {
    sheet.appendRow(headers);
    sheet.setFrozenRows(1);
  }

  return sheet;
}

/**
 * Limpia la caché de reglas activas tras cualquier alta o cambio de estado.
 */
function invalidarCacheReglas_() {
  CacheService.getScriptCache().remove(DICORMS_AGENTE_CFG.CACHE_KEY_ACTIVAS);
}

/**
 * Lee todas las filas de Reglas_Aprendidas como arreglo de objetos.
 * @param {boolean} [soloActivas=false]
 * @param {boolean} [usarCache=true]
 */
function leerReglasAprendidas(soloActivas, usarCache) {
  const shouldCache = usarCache !== false;
  const cache = CacheService.getScriptCache();

  if (soloActivas && shouldCache) {
    const cachedJson = cache.get(DICORMS_AGENTE_CFG.CACHE_KEY_ACTIVAS);
    if (cachedJson) {
      try {
        return JSON.parse(cachedJson);
      } catch (e) {
        // Si el JSON en caché está corrupto, continuamos a leer la hoja
      }
    }
  }

  const sheet = getOrCreateReglasSheet_();
  const lastRow = sheet.getLastRow();
  const lastCol = sheet.getLastColumn();

  if (lastRow <= 1) {
    if (soloActivas && shouldCache) {
      cache.put(DICORMS_AGENTE_CFG.CACHE_KEY_ACTIVAS, JSON.stringify([]), DICORMS_AGENTE_CFG.CACHE_TTL_SEC);
    }
    return [];
  }

  const headers = sheet.getRange(1, 1, 1, lastCol).getValues()[0].map(function(h) {
    return String(h).trim();
  });
  const rows = sheet.getRange(2, 1, lastRow - 1, lastCol).getValues();

  const reglas = rows
    .filter(function(r) { return r.some(function(cell) { return String(cell).trim() !== ''; }); })
    .map(function(r) {
      const obj = {};
      headers.forEach(function(key, idx) {
        obj[key] = r[idx];
      });
      return obj;
    });

  const filtradas = soloActivas
    ? reglas.filter(function(item) { return String(item.estado || '').toUpperCase() === 'ACTIVA'; })
    : reglas;

  if (soloActivas && shouldCache) {
    cache.put(
      DICORMS_AGENTE_CFG.CACHE_KEY_ACTIVAS,
      JSON.stringify(filtradas),
      DICORMS_AGENTE_CFG.CACHE_TTL_SEC
    );
  }

  return filtradas;
}

/**
 * Genera el siguiente correlativo RGL-NNN leyendo los IDs existentes.
 */
function generarSiguienteIdRegla_(sheet) {
  const lastRow = sheet.getLastRow();
  let maxNum = 0;

  if (lastRow > 1) {
    const ids = sheet.getRange(2, 1, lastRow - 1, 1).getValues();
    ids.forEach(function(row) {
      const match = String(row[0] || '').trim().match(/^RGL-(\d+)$/i);
      if (match) {
        const num = parseInt(match[1], 10);
        if (num > maxNum) maxNum = num;
      }
    });
  }

  const nextNum = maxNum + 1;
  return 'RGL-' + String(nextNum).padStart(3, '0');
}

/**
 * Inserta una nueva regla en Reglas_Aprendidas e invalida la caché.
 * @param {Object} reglaInput
 * @return {Object} Regla creada con su id_regla
 */
function escribirReglaAprendida(reglaInput) {
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);

  try {
    const sheet = getOrCreateReglasSheet_();
    const idRegla = reglaInput.id_regla && String(reglaInput.id_regla).trim()
      ? String(reglaInput.id_regla).trim()
      : generarSiguienteIdRegla_(sheet);

    const ahoraIso = new Date().toISOString();
    const nuevaFila = [
      idRegla,
      String(reglaInput.modulo || 'GENERAL').toUpperCase(),
      String(reglaInput.tipo || 'VALIDACION').toUpperCase(),
      String(reglaInput.condicion_logica || '').trim(),
      String(reglaInput.mensaje_alerta || '').trim(),
      String(reglaInput.severidad || 'ADVERTENCIA').toUpperCase(),
      String(reglaInput.estado || 'PROPUESTA').toUpperCase(),
      String(reglaInput.origen || 'AUDITORIA_SEMANAL').trim(),
      ahoraIso
    ];

    sheet.appendRow(nuevaFila);
    invalidarCacheReglas_();

    if (typeof touchVersion === 'function') {
      touchVersion('reglas_agente');
    }

    return {
      id_regla: idRegla,
      modulo: nuevaFila[1],
      tipo: nuevaFila[2],
      condicion_logica: nuevaFila[3],
      mensaje_alerta: nuevaFila[4],
      severidad: nuevaFila[5],
      estado: nuevaFila[6],
      origen: nuevaFila[7],
      actualizado_en: ahoraIso
    };
  } finally {
    lock.releaseLock();
  }
}

/**
 * Actualiza el estado o severidad de una regla existente por id_regla.
 */
function actualizarEstadoRegla(idRegla, nuevoEstado, nuevaSeveridad) {
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);

  try {
    const sheet = getOrCreateReglasSheet_();
    const lastRow = sheet.getLastRow();
    if (lastRow <= 1) {
      throw new Error('No existen reglas registradas');
    }

    const data = sheet.getRange(2, 1, lastRow - 1, 9).getValues();
    for (let i = 0; i < data.length; i++) {
      if (String(data[i][0]).trim() === String(idRegla).trim()) {
        const rowNum = i + 2;
        if (nuevoEstado) {
          sheet.getRange(rowNum, 7).setValue(String(nuevoEstado).toUpperCase());
        }
        if (nuevaSeveridad) {
          sheet.getRange(rowNum, 6).setValue(String(nuevaSeveridad).toUpperCase());
        }
        sheet.getRange(rowNum, 9).setValue(new Date().toISOString());
        invalidarCacheReglas_();
        return { ok: true, id_regla: idRegla, estado: String(nuevoEstado).toUpperCase() };
      }
    }

    throw new Error('Regla no encontrada: ' + idRegla);
  } finally {
    lock.releaseLock();
  }
}

/**
 * Lee los eventos recientes de Log_Agente_Eventos para alimentar la auditoría semanal.
 * @param {number} [dias=7]
 */
function leerEventosRecientes_(dias) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = ss.getSheetByName(DICORMS_AGENTE_CFG.SHEET_EVENTOS);
  if (!sheet || sheet.getLastRow() <= 1) return [];

  const cutoffMs = Date.now() - (dias || 7) * 24 * 60 * 60 * 1000;
  const lastRow = sheet.getLastRow();
  const lastCol = sheet.getLastColumn();
  const headers = sheet.getRange(1, 1, 1, lastCol).getValues()[0].map(function(h) {
    return String(h).trim();
  });
  const rows = sheet.getRange(2, 1, lastRow - 1, lastCol).getValues();

  return rows
    .map(function(r) {
      const obj = {};
      headers.forEach(function(key, idx) { obj[key] = r[idx]; });
      return obj;
    })
    .filter(function(ev) {
      const t = new Date(ev.timestamp).getTime();
      return !isNaN(t) && t >= cutoffMs;
    })
    .slice(-150); // Limita volumen de tokens para no exceder contexto
}

/**
 * Invoca openai/gpt-oss-120b en Groq para razonamiento profundo de auditoría semanal.
 */
function invocarGroqAuditoriaDeep_(contextoSemanal) {
  const apiKey = PropertiesService.getScriptProperties().getProperty('GROQ_API_KEY');
  if (!apiKey) {
    throw new Error('Falta GROQ_API_KEY en Script Properties');
  }

  const systemPrompt = [
    'Eres un Arquitecto de Sistemas y Auditor Operativo Senior para DICORMS Web v4.3 (Grupo Decorm).',
    'Analiza el historial de eventos operativos, métricas de error y reglas existentes de la semana.',
    'Tu tarea es proponer:',
    '1) "reglas_nuevas": reglas de validación o control operativo concretas (nacen en estado "PROPUESTA").',
    '2) "mejoras_arquitectura": reestructuraciones, nuevas funciones o mejoras de flujo en React 19 / Google Apps Script / Google Sheets.',
    '3) "resumen_ejecutivo": diagnóstico breve de los principales cuellos de botella de la semana.',
    'Responde ESTRICTAMENTE con un objeto JSON válido con esta forma exacta:',
    '{',
    '  "resumen_ejecutivo": "...",',
    '  "reglas_nuevas": [',
    '    {',
    '      "modulo": "MOVIMIENTOS | INSTALADORES | COMPRAS | BOM | FORECAST | CONCILIACION",',
    '      "tipo": "VALIDACION | AJUSTE_FLUJO",',
    '      "condicion_logica": "...",',
    '      "mensaje_alerta": "...",',
    '      "severidad": "BLOQUEO | ADVERTENCIA",',
    '      "origen": "AUDITORIA_SEMANAL_120B"',
    '    }',
    '  ],',
    '  "mejoras_arquitectura": [',
    '    {',
    '      "titulo": "...",',
    '      "componente_afectado": "...",',
    '      "diagnostico": "...",',
    '      "propuesta_tecnica": "...",',
    '      "impacto": "ALTO | MEDIO | BAJO"',
    '    }',
    '  ]',
    '}'
  ].join('\n');

  const payload = {
    model: DICORMS_AGENTE_CFG.MODEL_DEEP,
    temperature: 0.2,
    response_format: { type: 'json_object' },
    messages: [
      { role: 'system', content: systemPrompt },
      { role: 'user', content: JSON.stringify(contextoSemanal) }
    ]
  };

  const res = UrlFetchApp.fetch(DICORMS_AGENTE_CFG.GROQ_URL, {
    method: 'post',
    contentType: 'application/json',
    headers: { Authorization: 'Bearer ' + apiKey },
    payload: JSON.stringify(payload),
    muteHttpExceptions: true
  });

  const code = res.getResponseCode();
  const rawText = res.getContentText();
  if (code !== 200) {
    throw new Error('Groq 120B error (' + code + '): ' + rawText);
  }

  const parsedApi = JSON.parse(rawText);
  const content = parsedApi && parsedApi.choices && parsedApi.choices[0] && parsedApi.choices[0].message
    ? parsedApi.choices[0].message.content
    : '';

  return JSON.parse(content);
}

/**
 * Ejecuta la auditoría semanal con openai/gpt-oss-120b, guarda las nuevas reglas
 * como PROPUESTA en Reglas_Aprendidas y retorna el informe completo.
 *
 * @param {Object} [metricasCierre] - Opcional: { pctFaltantes, pctSobrante30, sesgoNeto, notas }
 * @param {boolean} [persistirReglas=true]
 */
function ejecutarAuditoriaSemanalAgente(metricasCierre, persistirReglas) {
  const shouldSave = persistirReglas !== false;
  const eventos = leerEventosRecientes_(7);
  const reglasActuales = leerReglasAprendidas(false, true);

  const contextoSemanal = {
    fecha_auditoria: new Date().toISOString(),
    ventana_dias: 7,
    metricas_cierre: metricasCierre || {},
    total_eventos_registrados: eventos.length,
    eventos_recientes: eventos,
    reglas_existentes: reglasActuales.map(function(r) {
      return {
        id_regla: r.id_regla,
        modulo: r.modulo,
        condicion_logica: r.condicion_logica,
        estado: r.estado
      };
    })
  };

  const analisis = invocarGroqAuditoriaDeep_(contextoSemanal);
  const reglasGuardadas = [];

  if (shouldSave && Array.isArray(analisis.reglas_nuevas)) {
    analisis.reglas_nuevas.forEach(function(regla) {
      if (regla && regla.condicion_logica && regla.mensaje_alerta) {
        const creada = escribirReglaAprendida({
          modulo: regla.modulo || 'GENERAL',
          tipo: regla.tipo || 'VALIDACION',
          condicion_logica: regla.condicion_logica,
          mensaje_alerta: regla.mensaje_alerta,
          severidad: regla.severidad || 'ADVERTENCIA',
          estado: 'PROPUESTA',
          origen: regla.origen || 'AUDITORIA_SEMANAL_120B'
        });
        reglasGuardadas.push(creada);
      }
    });
  }

  return {
    ok: true,
    modelo: DICORMS_AGENTE_CFG.MODEL_DEEP,
    resumen_ejecutivo: analisis.resumen_ejecutivo || '',
    reglas_propuestas_guardadas: reglasGuardadas,
    mejoras_arquitectura: Array.isArray(analisis.mejoras_arquitectura) ? analisis.mejoras_arquitectura : []
  };
}

/**
 * Ejemplo de conexión desde doPost(e) para acciones del agente:
 * - action: 'auditoriaSemanalAgente'
 * - action: 'actualizarEstadoRegla'
 */
function handleAgentePostActions(body) {
  if (!body || !body.action) return null;

  if (body.action === 'auditoriaSemanalAgente') {
    return ejecutarAuditoriaSemanalAgente(body.metricasCierre || {}, body.persistirReglas !== false);
  }

  if (body.action === 'actualizarEstadoRegla') {
    return actualizarEstadoRegla(body.id_regla, body.estado, body.severidad);
  }

  return null;
}