import { useState, useEffect } from 'react';
import { api } from '../services/api';

// Cache en memoria a nivel de sesión para evitar peticiones repetitivas a Apps Script
let cachedCatalogo = null;
let lastFetchTime = 0;
const CACHE_TTL_MS = 5 * 60 * 1000; // 5 minutos de validez

/**
 * Hook para obtener y reutilizar el Catálogo Maestro en modales y selectores.
 * Evita llamadas redundantes a Google Apps Script que ralentizan la apertura de modales.
 */
export function useCatalogo(options = {}) {
  const { forceRefresh = false } = options;
  const [catalogo, setCatalogo] = useState(cachedCatalogo || []);
  const [loading, setLoading] = useState(!cachedCatalogo);
  const [error, setError] = useState(null);

  const fetchCatalogo = async (bypassCache = false) => {
    const now = Date.now();
    if (!bypassCache && cachedCatalogo && (now - lastFetchTime < CACHE_TTL_MS)) {
      setCatalogo(cachedCatalogo);
      setLoading(false);
      return cachedCatalogo;
    }

    setLoading(true);
    setError(null);
    try {
      const res = await api.getCatalogo({ pageSize: 500 });
      const rows = res?.rows || [];
      cachedCatalogo = rows;
      lastFetchTime = Date.now();
      setCatalogo(rows);
      return rows;
    } catch (err) {
      console.error('Error en useCatalogo:', err);
      setError(err.message || 'Error al cargar catálogo maestro');
      return [];
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchCatalogo(forceRefresh);
  }, [forceRefresh]);

  return {
    catalogo,
    loading,
    error,
    refresh: () => fetchCatalogo(true),
    // Helpers de búsqueda rápida
    findSku: (sku) => catalogo.find((c) => String(c.sku).toUpperCase() === String(sku).toUpperCase()),
  };
}
