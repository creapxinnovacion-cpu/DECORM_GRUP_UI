import { useState, useCallback } from 'react';
import { abastecimientoPedidosApi } from '../services/abastecimientoPedidosApi';

export function useAbastecimientoPedidos() {
  const [orders, setOrders] = useState([]);
  const [consolidated, setConsolidated] = useState([]);
  const [proposals, setProposals] = useState([]);
  const [resolutions, setResolutions] = useState([]);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [ordRes, consRes, propRes] = await Promise.all([
        abastecimientoPedidosApi.getTechnicalOrders().catch(() => ({ items: [] })),
        abastecimientoPedidosApi.getConsolidatedMaterials().catch(() => ({ items: [] })),
        abastecimientoPedidosApi.listExpenseProposals().catch(() => ({ propuestas: [], resoluciones: [] })),
      ]);
      setOrders(ordRes?.items || []);
      setConsolidated(consRes?.items || []);
      setProposals(propRes?.propuestas || []);
      setResolutions(propRes?.resoluciones || []);
    } finally {
      setLoading(false);
    }
  }, []);

  const prepareProposal = useCallback(async (payload) => {
    setBusy(true);
    try {
      const res = await abastecimientoPedidosApi.prepareExpenseProposal(payload);
      await loadAll();
      return res;
    } finally {
      setBusy(false);
    }
  }, [loadAll]);

  const resolveProposal = useCallback(async (payload) => {
    setBusy(true);
    try {
      const res = await abastecimientoPedidosApi.resolveExpenseProposal(payload);
      await loadAll();
      return res;
    } finally {
      setBusy(false);
    }
  }, [loadAll]);

  return {
    orders,
    consolidated,
    proposals,
    resolutions,
    loading,
    busy,
    loadAll,
    prepareProposal,
    resolveProposal,
  };
}
