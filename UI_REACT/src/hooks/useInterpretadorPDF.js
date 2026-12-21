import { useState, useCallback } from 'react';
import { ventasPdfApi } from '../services/ventasPdfApi';

export function useInterpretadorPDF() {
  const [orders, setOrders] = useState([]);
  const [extraction, setExtraction] = useState({ extracciones: [], puertas: [], especificaciones: [] });
  const [prices, setPrices] = useState([]);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);

  const loadOrders = useCallback(async (estado = 'TODOS') => {
    setLoading(true);
    try {
      const res = await ventasPdfApi.listOrders({ estado });
      setOrders(res?.items || []);
    } finally {
      setLoading(false);
    }
  }, []);

  const loadOrderDetail = useCallback(async (orderId) => {
    if (!orderId) return;
    setLoading(true);
    try {
      const [extRes, prRes] = await Promise.all([
        ventasPdfApi.getExtraction(orderId).catch(() => ({ extracciones: [], puertas: [], especificaciones: [] })),
        ventasPdfApi.getDoorPrices(orderId).catch(() => ({ items: [] })),
      ]);
      setExtraction({
        extracciones: extRes?.extracciones || [],
        puertas: extRes?.puertas || [],
        especificaciones: extRes?.especificaciones || [],
      });
      setPrices(prRes?.items || []);
    } finally {
      setLoading(false);
    }
  }, []);

  const uploadPdf = useCallback(async (payload) => {
    setBusy(true);
    try {
      const res = await ventasPdfApi.uploadPdf(payload);
      await loadOrders();
      return res;
    } finally {
      setBusy(false);
    }
  }, [loadOrders]);

  const interpretPdf = useCallback(async (orderId, textoPdf) => {
    setBusy(true);
    try {
      const res = await ventasPdfApi.interpretPdf({ order_id: orderId, texto_pdf: textoPdf });
      await Promise.all([loadOrders(), loadOrderDetail(orderId)]);
      return res;
    } finally {
      setBusy(false);
    }
  }, [loadOrders, loadOrderDetail]);

  const correctField = useCallback(async (payload, orderId) => {
    setBusy(true);
    try {
      const res = await ventasPdfApi.correctExtraction(payload);
      if (orderId) await loadOrderDetail(orderId);
      return res;
    } finally {
      setBusy(false);
    }
  }, [loadOrderDetail]);

  const savePrice = useCallback(async (payload) => {
    setBusy(true);
    try {
      const res = await ventasPdfApi.saveDoorPrice(payload);
      if (payload.order_id) await loadOrderDetail(payload.order_id);
      return res;
    } finally {
      setBusy(false);
    }
  }, [loadOrderDetail]);

  const validateOrder = useCallback(async (orderId) => {
    setBusy(true);
    try {
      const res = await ventasPdfApi.validateOrder(orderId);
      await Promise.all([loadOrders(), loadOrderDetail(orderId)]);
      return res;
    } finally {
      setBusy(false);
    }
  }, [loadOrders, loadOrderDetail]);

  const deleteOrder = useCallback(async (orderId) => {
    setBusy(true);
    try {
      const res = await ventasPdfApi.deleteOrder(orderId);
      setExtraction({ extracciones: [], puertas: [], especificaciones: [] });
      setPrices([]);
      await loadOrders();
      return res;
    } finally {
      setBusy(false);
    }
  }, [loadOrders]);

  return {
    orders,
    extraction,
    prices,
    loading,
    busy,
    loadOrders,
    loadOrderDetail,
    uploadPdf,
    interpretPdf,
    correctField,
    savePrice,
    validateOrder,
    deleteOrder,
  };
}
