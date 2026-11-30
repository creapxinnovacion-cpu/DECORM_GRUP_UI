import { useState, useCallback } from 'react';
import { agenteApi } from '../services/api';

/**
 * Hook del Agente Guardián Operativo (SDD-014)
 * Intercepta movimientos y transacciones críticas antes de persistir en Sheets.
 */
export function useAgenteGuardian() {
  const [validating, setValidating] = useState(false);
  const [guardianState, setGuardianState] = useState({
    isOpen: false,
    status: 'OK', // 'OK' | 'ADVERTENCIA' | 'BLOQUEAR'
    titulo: '',
    explicacion: '',
    ajusteSugerido: null,
    nuevaReglaPropuesta: null,
    onAceptarAjuste: null,
    onContinuarExcepcion: null,
    onCancelar: null,
  });

  const cerrarGuardianModal = useCallback(() => {
    setGuardianState((prev) => ({
      ...prev,
      isOpen: false,
    }));
  }, []);

  /**
   * Valida una acción con el Agente Guardián
   * @param {Object} payload { modulo, movimiento, contexto }
   * @param {Object} callbacks { onAjustar, onContinuar, onCancelar }
   * @returns {Promise<{ ok: boolean, status: string, bypass: boolean }>}
   */
  const validarAccion = useCallback(
    async (payload, callbacks = {}) => {
      setValidating(true);
      try {
        const res = await agenteApi.validar(payload);
        const agente = res?.agente || res?.data?.agente || { status: 'OK' };

        if (agente.status === 'OK') {
          return { ok: true, status: 'OK', bypass: true };
        }

        // Si hay ADVERTENCIA o BLOQUEAR, activar el modal flotante
        return new Promise((resolve) => {
          setGuardianState({
            isOpen: true,
            status: agente.status,
            titulo: agente.titulo || (agente.status === 'BLOQUEAR' ? 'Intervención de Seguridad' : 'Advertencia Operativa'),
            explicacion: agente.explicacion || 'Se detectó una discrepancia con las políticas activas.',
            ajusteSugerido: agente.ajuste_sugerido || null,
            nuevaReglaPropuesta: agente.nueva_regla_propuesta || null,
            onAceptarAjuste: () => {
              cerrarGuardianModal();
              if (callbacks.onAjustar && agente.ajuste_sugerido) {
                callbacks.onAjustar(agente.ajuste_sugerido);
              }
              resolve({ ok: true, status: agente.status, ajusteAplicado: true, datosAjuste: agente.ajuste_sugerido });
            },
            onContinuarExcepcion: () => {
              cerrarGuardianModal();
              if (callbacks.onContinuar) {
                callbacks.onContinuar();
              }
              resolve({ ok: true, status: agente.status, excepcionForzada: true });
            },
            onCancelar: () => {
              cerrarGuardianModal();
              if (callbacks.onCancelar) {
                callbacks.onCancelar();
              }
              resolve({ ok: false, status: agente.status, cancelado: true });
            },
          });
        });
      } catch (err) {
        console.warn('Error al consultar Agente Guardián (fallback permisivo con log):', err);
        return { ok: true, status: 'FALLBACK_OK', bypass: true };
      } finally {
        setValidating(false);
      }
    },
    [cerrarGuardianModal]
  );

  return {
    validating,
    guardianState,
    validarAccion,
    cerrarGuardianModal,
  };
}

export default useAgenteGuardian;
