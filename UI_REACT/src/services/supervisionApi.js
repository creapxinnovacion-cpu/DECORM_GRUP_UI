import { apiRequest, generateRequestId } from './api';

// SDD-019 v5.0.0.0 — Módulo 2: Supervisión IA (Enmanuel — Solo Lectura + Propuestas IA, SIN precios)
export const supervisionApi = {
  getAgenda: (params = {}) => apiRequest('supervision.getAgenda', params),
  classifyDifficulty: (door_id, requestId = generateRequestId()) =>
    apiRequest('supervision.classifyDifficulty', { door_id, requestId }, { requestId }),
  getReadme: (door_id) => apiRequest('supervision.getReadme', { door_id }),
  listParamProposals: () => apiRequest('supervision.listParamProposals', {}),
  proposeParameterAdjustment: ({ caracteristica, regla_propuesta, motivo = '' }, requestId = generateRequestId()) =>
    apiRequest(
      'supervision.proposeParameterAdjustment',
      { caracteristica, regla_propuesta, motivo, requestId },
      { requestId }
    ),
  resolveParameterProposal: ({ propuesta_ia_id, decision, comentario_admin = '' }, requestId = generateRequestId()) =>
    apiRequest(
      'admin.resolveParameterProposal',
      { propuesta_ia_id, decision, comentario_admin, requestId },
      { requestId }
    ),
  exportSupervisorPdf: (params = {}) => apiRequest('exports.supervisorPdf', params),
};
