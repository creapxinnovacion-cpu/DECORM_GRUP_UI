import { apiRequest, generateRequestId } from './api';

// SDD-019 v5.0.0.0 — Módulo 1: Ventas PDF y Precios Aislados (Saira y Daniela)
export const ventasPdfApi = {
  listOrders: (params = {}) => apiRequest('sales.listOrders', params),
  uploadPdf: ({ fileName, base64 = '', texto_pdf = '', cliente = '', ubicacion = '', fecha_entrega = '', tipo_pedido = 'COMERCIAL' }, requestId = generateRequestId()) =>
    apiRequest(
      'sales.uploadPdf',
      {
        fileName,
        ...(base64 ? { base64 } : {}),
        ...(texto_pdf ? { texto_pdf } : {}),
        cliente,
        ubicacion,
        fecha_entrega,
        tipo_pedido,
        requestId,
      },
      { requestId }
    ),
  interpretPdf: ({ order_id, texto_pdf }, requestId = generateRequestId()) =>
    apiRequest('sales.interpretPdf', { order_id, texto_pdf, requestId }, { requestId }),
  getExtraction: (order_id = '') =>
    apiRequest('sales.getExtraction', order_id ? { order_id } : {}),
  correctExtraction: ({ door_id, campo, valor_corregido, extraction_id = '' }, requestId = generateRequestId()) =>
    apiRequest(
      'sales.correctExtraction',
      { door_id, campo, valor_corregido, extraction_id, requestId },
      { requestId }
    ),
  validateOrder: (order_id, requestId = generateRequestId()) =>
    apiRequest('sales.validateOrder', { order_id, requestId }, { requestId }),
  deleteOrder: (order_id, requestId = generateRequestId()) =>
    apiRequest('sales.deleteOrder', { order_id, requestId }, { requestId }),
  getDoorPrices: (order_id = '') =>
    apiRequest('sales.getDoorPrices', order_id ? { order_id } : {}),
  saveDoorPrice: ({ door_id, order_id, precio_venta, moneda = 'USD', notas_comerciales = '' }, requestId = generateRequestId()) =>
    apiRequest(
      'sales.saveDoorPrice',
      { door_id, order_id, precio_venta, moneda, notas_comerciales, requestId },
      { requestId }
    ),
  exportSalesPdf: (params = {}) => apiRequest('exports.salesPdf', params),
};
