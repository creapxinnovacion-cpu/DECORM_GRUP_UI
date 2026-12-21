import { apiRequest, generateRequestId } from './api';

// SDD-019 v5.0.0.0 — Módulo 3: Bodega y Compras Ampliado (Cristian — Sonsonate y Santa Ana, SIN precios comerciales)
export const abastecimientoPedidosApi = {
  getTechnicalOrders: (params = {}) => apiRequest('supply.getTechnicalOrders', params),
  getMaterialRequirements: (order_id = '') =>
    apiRequest('supply.getMaterialRequirements', order_id ? { order_id } : {}),
  getConsolidatedMaterials: () => apiRequest('supply.getConsolidatedMaterials', {}),
  listExpenseProposals: (params = {}) => apiRequest('supply.listExpenseProposals', params),
  prepareExpenseProposal: (payload, requestId = generateRequestId()) =>
    apiRequest('supply.prepareExpenseProposal', { ...payload, requestId }, { requestId }),
  resolveExpenseProposal: ({ proposal_id, resolucion, comentario = '' }, requestId = generateRequestId()) =>
    apiRequest(
      'supply.resolveExpenseProposal',
      { proposal_id, resolucion, comentario, requestId },
      { requestId }
    ),
  exportSupplyPdf: (params = {}) => apiRequest('exports.supplyPdf', params),
};
