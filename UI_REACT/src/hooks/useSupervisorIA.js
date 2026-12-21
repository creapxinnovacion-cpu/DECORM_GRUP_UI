import { useState, useCallback } from 'react';
import { supervisionApi } from '../services/supervisionApi';

export function useSupervisorIA() {
  const [agenda, setAgenda] = useState([]);
  const [paramData, setParamData] = useState({ propuestas: [], parametros: [] });
  const [readme, setReadme] = useState(null);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [agRes, prRes] = await Promise.all([
        supervisionApi.getAgenda().catch(() => ({ items: [] })),
        supervisionApi.listParamProposals().catch(() => ({ propuestas: [], parametros: [] })),
      ]);
      setAgenda(agRes?.items || []);
      setParamData({
        propuestas: prRes?.propuestas || [],
        parametros: prRes?.parametros || [],
      });
    } finally {
      setLoading(false);
    }
  }, []);

  const classifyDoor = useCallback(async (doorId) => {
    setBusy(true);
    try {
      const res = await supervisionApi.classifyDifficulty(doorId);
      await loadAll();
      return res;
    } finally {
      setBusy(false);
    }
  }, [loadAll]);

  const fetchReadme = useCallback(async (doorId) => {
    setBusy(true);
    try {
      const res = await supervisionApi.getReadme(doorId);
      setReadme(res);
      return res;
    } finally {
      setBusy(false);
    }
  }, []);

  const proposeParam = useCallback(async (payload) => {
    setBusy(true);
    try {
      const res = await supervisionApi.proposeParameterAdjustment(payload);
      await loadAll();
      return res;
    } finally {
      setBusy(false);
    }
  }, [loadAll]);

  const resolveParam = useCallback(async (payload) => {
    setBusy(true);
    try {
      const res = await supervisionApi.resolveParameterProposal(payload);
      await loadAll();
      return res;
    } finally {
      setBusy(false);
    }
  }, [loadAll]);

  return {
    agenda,
    paramData,
    readme,
    setReadme,
    loading,
    busy,
    loadAll,
    classifyDoor,
    fetchReadme,
    proposeParam,
    resolveParam,
  };
}
