export const solicitudApi = {
  generar: (payload, requestId = crypto.randomUUID()) =>
    callApi('solicitud.generar', payload, requestId), // { semana_iso, sede, ronda: 1 | 2 }
  list: (params = {}) => callApi('solicitud.list', params),
  get: (sol_id) => callApi('solicitud.get', { sol_id }),
  aprobar: (sol_id, requestId = crypto.randomUUID()) =>
    callApi('solicitud.aprobar', { sol_id }, requestId),
  enviar: (sol_id, requestId = crypto.randomUUID()) =>
    callApi('solicitud.enviar', { sol_id }, requestId),
  registrarRecepcion: (sol_id, lineas, requestId = crypto.randomUUID()) =>
    callApi('recepcion.registrarSolicitud', { sol_id, lineas }, requestId),
};

export const aprendizajeApi = {
  cerrarSemana: (semana_iso, requestId = crypto.randomUUID()) =>
    callApi('control.cerrarSemana', { semana_iso }, requestId),
  tolerancias: (sku = '') => callApi('tolerancia.get', sku ? { sku } : {}),
  bloqueos: (sku = '') => callApi('calidad.bloqueos', sku ? { sku } : {}),
  bomObservaciones: (params = {}) => callApi('bom.observaciones.list', params),
};