import React from 'react';
import {
  Ruler,
  Sliders,
  AlertTriangle,
  Copy,
  FilePlus2,
  CheckSquare,
  Square,
  ArrowRight,
} from 'lucide-react';
import { calcularInformeMedidasPuerta } from '../utils/medidasPuerta';

/**
 * Componente interactivo para el check "Tiene piso" y el Informe en tiempo real
 * de "Cómo entra la medida del vano → Descuentos aplicados → Cómo queda para fabricación".
 */
export function PuertaMedidasReportCard({
  medidas,
  tienePiso,
  onChangeTienePiso,
  ajustes,
  onOpenAjustes,
  onInjectIntoNotas,
  onCopySuccess,
}) {
  const informe = calcularInformeMedidasPuerta(medidas, tienePiso, ajustes);

  const handleCopy = async () => {
    if (!informe.valido) return;
    try {
      await navigator.clipboard.writeText(informe.informe_texto);
      if (onCopySuccess) onCopySuccess('✔ Informe de medidas copiado al portapapeles.');
    } catch {}
  };

  return (
    <div className="p-3.5 rounded-xl bg-slate-900/90 border border-slate-700/80 space-y-3">
      {/* Encabezado: Check de Piso + Botón de Ajustes */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <button
          type="button"
          onClick={() => onChangeTienePiso(!informe.tiene_piso)}
          className={`flex items-center gap-2.5 px-3 py-2 rounded-xl border text-left transition cursor-pointer ${
            informe.tiene_piso
              ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-200 hover:bg-emerald-500/20'
              : 'bg-amber-500/15 border-amber-500/40 text-amber-200 hover:bg-amber-500/20'
          }`}
        >
          {informe.tiene_piso ? (
            <CheckSquare className="w-4 h-4 text-emerald-400 shrink-0" />
          ) : (
            <Square className="w-4 h-4 text-amber-400 shrink-0" />
          )}
          <div>
            <div className="text-xs font-black leading-tight">
              {informe.tiene_piso ? 'Tiene piso instalado (SÍ)' : 'NO tiene piso instalado'}
            </div>
            <div className="text-[10px] opacity-85">
              {informe.tiene_piso
                ? `Descuenta -${informe.descuentos.alto_cm} cm en alto`
                : `Descuenta -${informe.descuentos.alto_cm} cm en alto (margen piso/cerámica)`}
            </div>
          </div>
        </button>

        <div className="flex flex-wrap items-center gap-1.5">
          {onOpenAjustes && (
            <button
              type="button"
              onClick={onOpenAjustes}
              className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-600 text-slate-200 text-[11px] font-bold flex items-center gap-1.5 cursor-pointer"
              title="Configurar parámetros de descuento (alto con/sin piso y ancho de tubo)"
            >
              <Sliders className="w-3.5 h-3.5 text-amber-400" />
              <span>Ajustar Parámetros</span>
            </button>
          )}
          {informe.valido && onInjectIntoNotas && (
            <button
              type="button"
              onClick={() => onInjectIntoNotas(informe)}
              className="px-2.5 py-1.5 rounded-lg bg-teal-500/15 hover:bg-teal-500/25 border border-teal-500/40 text-teal-300 text-[11px] font-bold flex items-center gap-1.5 cursor-pointer"
              title="Pegar este informe en Notas Técnicas"
            >
              <FilePlus2 className="w-3.5 h-3.5" />
              <span>Pasar a Notas</span>
            </button>
          )}
          {informe.valido && (
            <button
              type="button"
              onClick={handleCopy}
              className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-300 cursor-pointer"
              title="Copiar informe de medidas"
            >
              <Copy className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Informe visual: Cómo entra → Descuentos → Cómo queda */}
      {!informe.valido ? (
        <div className="text-[11px] text-slate-400 flex items-center gap-2 px-2 py-1.5 rounded-lg bg-slate-950/70 border border-slate-800">
          <Ruler className="w-3.5 h-3.5 text-slate-500 shrink-0" />
          <span>{informe.informe_texto}</span>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-11 gap-2 items-stretch">
          {/* ENTRADA (VANO) */}
          <div className="md:col-span-4 p-2.5 rounded-xl bg-slate-950/80 border border-slate-800">
            <div className="text-[10px] font-black uppercase tracking-wider text-slate-400">
              1. Entra (Vano)
            </div>
            <div className="mt-1 space-y-0.5 font-mono text-xs">
              <div className="flex justify-between">
                <span className="text-slate-400">Alto:</span>
                <span className="font-bold text-slate-100">
                  {informe.entrada.alto_cm} cm{' '}
                  <span className="text-[10px] text-slate-500">({informe.entrada.alto_m} m)</span>
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">Ancho:</span>
                <span className="font-bold text-slate-100">
                  {informe.entrada.ancho_cm} cm{' '}
                  <span className="text-[10px] text-slate-500">({informe.entrada.ancho_m} m)</span>
                </span>
              </div>
            </div>
          </div>

          {/* DESCUENTOS */}
          <div className="md:col-span-3 p-2.5 rounded-xl bg-amber-500/[0.07] border border-amber-500/30 flex flex-col justify-center">
            <div className="text-[10px] font-black uppercase tracking-wider text-amber-400 flex items-center justify-between">
              <span>2. Descuentos</span>
              <ArrowRight className="w-3 h-3 hidden md:inline" />
            </div>
            <div className="mt-1 space-y-0.5 font-mono text-[11px]">
              <div className="flex justify-between text-amber-200">
                <span>Alto ({informe.descuentos.motivo_alto}):</span>
                <strong>-{informe.descuentos.alto_cm} cm</strong>
              </div>
              <div className="flex justify-between text-amber-200">
                <span>Ancho (Tubo):</span>
                <strong>-{informe.descuentos.ancho_cm} cm</strong>
              </div>
            </div>
          </div>

          {/* SALIDA (CÓMO QUEDA) */}
          <div className="md:col-span-4 p-2.5 rounded-xl bg-emerald-500/10 border border-emerald-500/40">
            <div className="text-[10px] font-black uppercase tracking-wider text-emerald-400">
              3. Queda (Fabricación)
            </div>
            <div className="mt-1 space-y-0.5 font-mono text-xs">
              <div className="flex justify-between">
                <span className="text-emerald-200/80">Alto final:</span>
                <span className="font-black text-emerald-300">
                  {informe.salida.alto_cm} cm{' '}
                  <span className="text-[10px] text-emerald-400/80">({informe.salida.alto_m} m)</span>
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-emerald-200/80">Ancho final:</span>
                <span className="font-black text-emerald-300">
                  {informe.salida.ancho_cm} cm{' '}
                  <span className="text-[10px] text-emerald-400/80">({informe.salida.ancho_m} m)</span>
                </span>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Alertas técnicas (RGL-006, RGL-008, etc.) */}
      {informe.alertas && informe.alertas.length > 0 && (
        <div className="space-y-1">
          {informe.alertas.map((al, idx) => (
            <div
              key={idx}
              className="px-2.5 py-1.5 rounded-lg bg-amber-500/10 border border-amber-500/30 text-[11px] text-amber-200 flex items-start gap-1.5"
            >
              <AlertTriangle className="w-3.5 h-3.5 text-amber-400 shrink-0 mt-0.5" />
              <span>{al}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export default PuertaMedidasReportCard;
