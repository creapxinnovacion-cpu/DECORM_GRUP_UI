/**
 * Motor de Cálculo Dimensional de Puertas (Espejo exacto del backend v4.6)
 * Maneja check "Tiene Piso" y parámetros configurables de descuento:
 * - Alto CON piso: -6.5 cm (configurable)
 * - Alto SIN piso: -7.0 cm (configurable)
 * - Ancho (grosor tubo / marco): -11.5 cm (configurable)
 */

export const STORAGE_KEY_AJUSTES_MEDIDAS = 'dicorms_ajustes_medidas_puerta_v46';

export const DEFAULT_AJUSTES_MEDIDAS = {
  descuento_alto_con_piso_cm: 6.5,
  descuento_alto_sin_piso_cm: 7.0,
  descuento_ancho_tubo_cm: 11.5,
  holgura_extra_alto_cm: 0,
  holgura_extra_ancho_cm: 0,
  largo_barra_m: 6.0,
};

export function loadAjustesMedidasLocal() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_AJUSTES_MEDIDAS);
    if (!raw) return { ...DEFAULT_AJUSTES_MEDIDAS };
    const parsed = JSON.parse(raw);
    return { ...DEFAULT_AJUSTES_MEDIDAS, ...(parsed || {}) };
  } catch {
    return { ...DEFAULT_AJUSTES_MEDIDAS };
  }
}

export function saveAjustesMedidasLocal(params) {
  const merged = { ...DEFAULT_AJUSTES_MEDIDAS, ...(params || {}) };
  try {
    localStorage.setItem(STORAGE_KEY_AJUSTES_MEDIDAS, JSON.stringify(merged));
  } catch {}
  return merged;
}

export function parseTienePiso(val) {
  if (typeof val === 'boolean') return val;
  const s = String(val ?? '').trim().toUpperCase();
  if (!s) return true; // Por defecto asumimos con piso salvo que indique NO
  if (['NO', 'FALSE', '0', 'SIN PISO', 'NO TIENE'].includes(s)) return false;
  return ['SI', 'SÍ', 'TRUE', '1', 'CON PISO', 'TIENE'].includes(s);
}

/**
 * Extrae alto y ancho en cm desde texto libre ("2.15 x 1.50 m", "215 x 150 cm", "216 mt x 159 mt")
 * Aplica Regla RGL-006 para normalizar errores de captura mt vs cm.
 */
export function parseDimensionesPuertaCm(medidasStr) {
  const raw = String(medidasStr || '').trim();
  if (!raw) return null;

  const nums = raw.replace(/,/g, '.').match(/\d+(\.\d+)?/g);
  if (!nums || nums.length < 2) return null;

  const v1 = Number(nums[0]);
  const v2 = Number(nums[1]);
  if (!(v1 > 0) || !(v2 > 0)) return null;

  const lower = raw.toLowerCase();
  const mencionaCm = /\bcm\b/.test(lower);
  const mencionaM = /\b(m|mt|mts|metro|metros)\b/.test(lower);
  const alertas = [];

  let enCm = mencionaCm;
  if (!mencionaCm) {
    if (v1 > 10 || v2 > 10) {
      enCm = true;
      if (mencionaM) {
        alertas.push(
          `RGL-006: Se detectó unidad en metros con valores > 10 ("${raw}"); normalizado automáticamente a centímetros.`
        );
      }
    } else {
      enCm = false;
    }
  }

  const alto_cm = Math.round((enCm ? v1 : v1 * 100) * 100) / 100;
  const ancho_cm = Math.round((enCm ? v2 : v2 * 100) * 100) / 100;

  return {
    alto_cm,
    ancho_cm,
    unidad_detectada: enCm ? 'cm' : 'm',
    alertas,
  };
}

/**
 * Calcula cómo entra la medida del vano y cómo queda la hoja/fabricación
 * aplicando los parámetros configurables.
 */
export function calcularInformeMedidasPuerta(medidasRaw, tienePiso, ajustes = DEFAULT_AJUSTES_MEDIDAS) {
  const cfg = { ...DEFAULT_AJUSTES_MEDIDAS, ...(ajustes || {}) };
  const tienePisoBool = parseTienePiso(tienePiso);
  const parsed = parseDimensionesPuertaCm(medidasRaw);

  const descAltoBase = tienePisoBool
    ? Number(cfg.descuento_alto_con_piso_cm || 0)
    : Number(cfg.descuento_alto_sin_piso_cm || 0);
  const descAltoExtra = Number(cfg.holgura_extra_alto_cm || 0);
  const descAltoTotal = Math.round((descAltoBase + descAltoExtra) * 100) / 100;

  const descAnchoBase = Number(cfg.descuento_ancho_tubo_cm || 0);
  const descAnchoExtra = Number(cfg.holgura_extra_ancho_cm || 0);
  const descAnchoTotal = Math.round((descAnchoBase + descAnchoExtra) * 100) / 100;

  if (!parsed) {
    return {
      valido: false,
      tiene_piso: tienePisoBool,
      parametros: cfg,
      descuentos: {
        alto_cm: descAltoTotal,
        ancho_cm: descAnchoTotal,
        motivo_alto: tienePisoBool ? 'Con piso' : 'Sin piso',
        motivo_ancho: 'Grosor de tubo / marco',
      },
      informe_texto: 'Ingresa medidas válidas (ej: 2.15 x 1.50 m o 215 x 150 cm) para ver el informe de ajuste.',
      alertas: [],
    };
  }

  const altoFinalCm = Math.max(0, Math.round((parsed.alto_cm - descAltoTotal) * 100) / 100);
  const anchoFinalCm = Math.max(0, Math.round((parsed.ancho_cm - descAnchoTotal) * 100) / 100);

  const altoEntradaM = Math.round((parsed.alto_cm / 100) * 1000) / 1000;
  const anchoEntradaM = Math.round((parsed.ancho_cm / 100) * 1000) / 1000;
  const altoFinalM = Math.round((altoFinalCm / 100) * 1000) / 1000;
  const anchoFinalM = Math.round((anchoFinalCm / 100) * 1000) / 1000;

  const alertas = [...parsed.alertas];
  if (!tienePisoBool) {
    alertas.push(
      `RGL-008: Vano SIN piso instalado — se aplica descuento de -${descAltoTotal} cm en alto (confirma nivel de piso/cerámica).`
    );
  }
  if (altoFinalCm < 160 || anchoFinalCm < 50) {
    alertas.push(
      `Verifica las medidas: la hoja resultante (${altoFinalCm} × ${anchoFinalCm} cm) parece inusualmente pequeña.`
    );
  }

  const medidasFabricacion = `${altoFinalCm} x ${anchoFinalCm} cm (${altoFinalM} x ${anchoFinalM} m)`;
  const informeTexto = [
    `[INFORME MEDIDAS PUERTA]`,
    `• Entra (Vano): Alto ${parsed.alto_cm} cm (${altoEntradaM} m) × Ancho ${parsed.ancho_cm} cm (${anchoEntradaM} m)`,
    `• Piso instalado: ${tienePisoBool ? 'SÍ' : 'NO'} → Descuento Alto: -${descAltoTotal} cm`,
    `• Grosor tubo / marco → Descuento Ancho: -${descAnchoTotal} cm`,
    `• Queda (Fabricación): Alto ${altoFinalCm} cm (${altoFinalM} m) × Ancho ${anchoFinalCm} cm (${anchoFinalM} m)`,
  ].join('\n');

  return {
    valido: true,
    tiene_piso: tienePisoBool,
    parametros: cfg,
    entrada: {
      alto_cm: parsed.alto_cm,
      ancho_cm: parsed.ancho_cm,
      alto_m: altoEntradaM,
      ancho_m: anchoEntradaM,
    },
    descuentos: {
      alto_cm: descAltoTotal,
      ancho_cm: descAnchoTotal,
      motivo_alto: tienePisoBool ? 'Con piso' : 'Sin piso',
      motivo_ancho: 'Grosor de tubo / marco',
    },
    salida: {
      alto_cm: altoFinalCm,
      ancho_cm: anchoFinalCm,
      alto_m: altoFinalM,
      ancho_m: anchoFinalM,
      medidas_fabricacion: medidasFabricacion,
    },
    informe_texto: informeTexto,
    alertas,
  };
}
