import { useState, useCallback } from 'react';

/**
 * Hook para envíos de formularios seguros e idempotentes (SDD-013 §5).
 * - Bloquea dobles clics accidentales mientras `isSubmitting === true`.
 * - Inyecta automáticamente un `requestId` único (UUID v4) para trazabilidad en Google Sheets.
 * - Estandariza la captura de errores del backend ({ ok: false, error: { message } }).
 */
export function useIdempotentSubmit(submitFn, options = {}) {
  const { onSuccess, onError } = options;
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState(null);

  const execute = useCallback(
    async (payload) => {
      if (isSubmitting) return;

      setIsSubmitting(true);
      setError(null);

      // Generar requestId seguro para idempotencia
      const requestId = typeof crypto !== 'undefined' && crypto.randomUUID
        ? crypto.randomUUID()
        : 'req_' + Date.now() + '_' + Math.random().toString(36).substring(2, 9);

      try {
        const result = await submitFn(payload, requestId);
        setIsSubmitting(false);
        if (onSuccess) onSuccess(result);
        return result;
      } catch (err) {
        setIsSubmitting(false);
        const errMsg = err?.message || 'Error en la operación del servidor';
        setError(errMsg);
        if (onError) onError(err);
        throw err;
      }
    },
    [submitFn, isSubmitting, onSuccess, onError]
  );

  const reset = useCallback(() => {
    setError(null);
    setIsSubmitting(false);
  }, []);

  return {
    execute,
    isSubmitting,
    error,
    setError,
    reset,
  };
}
