import { useEffect, useRef, useState, useCallback } from 'react';

/**
 * Hook de polling inteligente basado en versiones por dominio (CacheService de GAS).
 * Mantiene sincronizados los tableros entre Santa Ana, Sonsonate, Taller Central y Bodega
 * sin saturar cuotas de Google Sheets ni abrir el libro en cada consulta.
 *
 * @param {Object} options
 * @param {string[]} options.domains - Dominios a vigilar, ej. ['inventario', 'puertas', 'bom']
 * @param {Function} options.fetchVersions - Async fn(domains) => Record<string, string|number>
 * @param {Function} options.onDomainChange - Callback(changedDomains, versions) cuando hay cambios
 * @param {number} [options.intervalMs=30000] - Frecuencia de consulta en milisegundos (def: 30s)
 * @param {boolean} [options.enabled=true] - Permite activar o pausar el hook según la vista
 */
export function useSmartPolling({
  domains = ['inventario'],
  fetchVersions,
  onDomainChange,
  intervalMs = 30000,
  enabled = true,
}) {
  const [versions, setVersions] = useState({});
  const [isSyncing, setIsSyncing] = useState(false);
  const [lastCheckedAt, setLastCheckedAt] = useState(null);

  const knownVersionsRef = useRef({});
  const isFirstRunRef = useRef(true);
  const inFlightRef = useRef(false);
  const onDomainChangeRef = useRef(onDomainChange);
  const fetchVersionsRef = useRef(fetchVersions);

  onDomainChangeRef.current = onDomainChange;
  fetchVersionsRef.current = fetchVersions;

  const domainsKey = domains.join(',');

  const checkNow = useCallback(async () => {
    if (!enabled || inFlightRef.current || typeof fetchVersionsRef.current !== 'function') {
      return;
    }
    if (typeof document !== 'undefined' && document.visibilityState !== 'visible') {
      return;
    }

    inFlightRef.current = true;
    setIsSyncing(true);

    try {
      const domainList = domainsKey.split(',').filter(Boolean);
      const nextVersions = await fetchVersionsRef.current(domainList);
      setLastCheckedAt(new Date());

      if (!nextVersions || typeof nextVersions !== 'object') {
        return;
      }

      const prev = knownVersionsRef.current;
      const changedDomains = [];

      for (const domain of domainList) {
        const nextVal = String(nextVersions[domain] ?? '');
        const prevVal = String(prev[domain] ?? '');
        if (nextVal && nextVal !== prevVal) {
          changedDomains.push(domain);
        }
      }

      knownVersionsRef.current = { ...prev, ...nextVersions };
      setVersions(knownVersionsRef.current);

      // En la primera carga solo guardamos la línea base; en checks posteriores notificamos cambios
      if (isFirstRunRef.current) {
        isFirstRunRef.current = false;
      } else if (changedDomains.length > 0 && typeof onDomainChangeRef.current === 'function') {
        onDomainChangeRef.current(changedDomains, knownVersionsRef.current);
      }
    } catch (err) {
      // Fallo silencioso de red para no interrumpir al usuario en taller/bodega
      console.warn('[useSmartPolling] Error al consultar versiones:', err);
    } finally {
      inFlightRef.current = false;
      setIsSyncing(false);
    }
  }, [domainsKey, enabled]);

  useEffect(() => {
    if (!enabled) return;

    checkNow();

    const timerId = window.setInterval(checkNow, intervalMs);

    const handleVisibilityOrFocus = () => {
      if (document.visibilityState === 'visible') {
        checkNow();
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityOrFocus);
    window.addEventListener('focus', handleVisibilityOrFocus);

    return () => {
      window.clearInterval(timerId);
      document.removeEventListener('visibilitychange', handleVisibilityOrFocus);
      window.removeEventListener('focus', handleVisibilityOrFocus);
    };
  }, [checkNow, intervalMs, enabled]);

  return {
    versions,
    isSyncing,
    lastCheckedAt,
    forceCheck: checkNow,
  };
}
