import { useState, useEffect, useMemo, useCallback } from 'react';
import { api, filterCatalogoByLifecycle, isSkuActivo, getSkuEstadoCiclo } from '../services/api';

// Cache en memoria a nivel de sesión para evitar peticiones repetitivas a Apps Script
let cachedCatalogo = null;
let lastFetchTime = 0;
const CACHE_TTL_MS = 5 * 60 * 1000; // 5 minutos de validez

/**
 * Invalida la caché global de catálogo (llamar tras baja, fusión, reactivación o creación).
 */
export function invalidateCatalogoCache() {
  cachedCatalogo = null;
  lastFetchTime = 0;
}

/**
 * Hook para obtener y reutilizar el Catálogo Maestro en modales y selectores (SDD-013 & SDD-015).
 *
 * Opciones SDD-015:
 *  - includeInactive (default false): oculta INACTIVO, DESCONTINUADO y ARCHIVADO en selectores de compras/cotizaciones/BOM.
 *  - allowLegacyStockOut (default false): en salidas de taller (MovimientosView) incluye DESCONTINUADO/INACTIVO con stock > 0.
 *  - forceRefresh (default false): fuerza lectura fresca desde Google Apps Script.
 */
export function useCatalogo(options = {}) {
  const {
    forceRefresh = false,
    includeInactive = false,
    allowLegacyStockOut = false,
  } = options;

  const [rawCatalogo, setRawCatalogo] = useState(cachedCatalogo || []);
  const [loading, setLoading] = useState(!cachedCatalogo);
  const [error, setError] = useState(null);

  const fetchCatalogo = useCallback(async (bypassCache = false) => {
    const now = Date.now();
    if (!bypassCache && cachedCatalogo && now - lastFetchTime < CACHE_TTL_MS) {
      setRawCatalogo(cachedCatalogo);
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
      setRawCatalogo(rows);
      return rows;
    } catch (err) {
      console.error('Error en useCatalogo:', err);
      setError(err.message || 'Error al cargar catálogo maestro');
      return [];
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchCatalogo(forceRefresh);
  }, [forceRefresh, fetchCatalogo]);

  const catalogo = useMemo(
    () =>
      filterCatalogoByLifecycle(rawCatalogo, {
        includeInactive,
        allowLegacyStockOut,
      }),
    [rawCatalogo, includeInactive, allowLegacyStockOut]
  );

  const findSku = useCallback(
    (sku) =>
      rawCatalogo.find(
        (c) => String(c.sku || '').toUpperCase() === String(sku || '').toUpperCase()
      ),
    [rawCatalogo]
  );

  return {
    catalogo,
    allCatalogo: rawCatalogo,
    loading,
    error,
    refresh: () => fetchCatalogo(true),
    findSku,
    isSkuActivo,
    getSkuEstadoCiclo,
  };
}
