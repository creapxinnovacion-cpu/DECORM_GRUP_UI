import React, { useState, useMemo } from 'react';
import {
  Sparkles,
  Edit2,
  Save,
  DollarSign,
  Lock,
  CheckCircle2,
  AlertTriangle,
  ChevronDown,
  ChevronUp,
  Search,
  ShieldCheck,
  FileText,
  X,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';

const CAMPOS_CORRECCION = [
  { key: 'cliente', label: 'Cliente' },
  { key: 'modelo', label: 'Modelo' },
  { key: 'tipo', label: 'Tipo / Posición' },
  { key: 'alto', label: 'Alto' },
  { key: 'ancho', label: 'Ancho' },
  { key: 'piso', label: 'Piso (SI/NO/PENDIENTE)' },
  { key: 'vidrio', label: 'Vidrio' },
  { key: 'color', label: 'Color' },
  { key: 'chambrana', label: 'Chambrana' },
  { key: 'mocheta', label: 'Mocheta' },
  { key: 'cerradura', label: 'Cerradura' },
  { key: 'haladera', label: 'Haladera' },
  { key: 'bisagras', label: 'Bisagras' },
  { key: 'sentido_apertura', label: 'Apertura' },
  { key: 'lado_chapa', label: 'Lado Chapa' },
  { key: 'observaciones', label: 'Observaciones' },
];

function isPendienteValue(val) {
  const s = String(val || '').trim().toUpperCase();
  return !s || s.includes('PENDIENTE');
}

export function InterpretarOrdenView({
  order,
  extraction,
  prices,
  busy,
  openManualOcr = false,
  onInterpret,
  onCorrect,
  onSavePrice,
  onValidate,
}) {
  const { user } = useAuth();
  const puedeVerPrecios = ['ventas', 'admin'].includes(String(user?.role || '').toLowerCase());

  const [search, setSearch] = useState('');
  const [filterEstado, setFilterEstado] = useState('TODAS'); // 'TODAS' | 'PENDIENTES' | 'EN_REVISION' | 'VALIDADA'
  const [expandedDoors, setExpandedDoors] = useState({});
  const [editFieldState, setEditFieldState] = useState(null); // { door_id, campo, valor }
  const [priceInputs, setPriceInputs] = useState({});
  const [showManualAccordion, setShowManualAccordion] = useState(Boolean(openManualOcr));
  const [textoManual, setTextoManual] = useState('');

  const puertas = extraction?.puertas || [];
  const extracciones = extraction?.extracciones || [];

  const specsByDoor = useMemo(() => {
    const map = {};
    (extraction?.especificaciones || []).forEach((s) => {
      map[s.door_id] = s;
    });
    return map;
  }, [extraction]);

  const priceByDoor = useMemo(() => {
    const map = {};
    (prices || []).forEach((p) => {
      map[p.door_id] = p;
    });
    return map;
  }, [prices]);

  const confianzaByIdx = useMemo(() => {
    const map = {};
    extracciones.forEach((ex, i) => {
      map[i] = {
        confianza: ex.confianza || 'MEDIA',
        pagina_fuente: ex.pagina_fuente || i + 1,
      };
    });
    return map;
  }, [extracciones]);

  const enrichedPuertas = useMemo(() => {
    return puertas.map((pt, idx) => {
      const sp = specsByDoor[pt.door_id] || {};
      const merged = { ...sp, ...pt };
      const hayPendientes =
        isPendienteValue(pt.alto) ||
        isPendienteValue(pt.ancho) ||
        isPendienteValue(pt.modelo) ||
        isPendienteValue(sp.chambrana) ||
        isPendienteValue(sp.piso);
      const extMeta = confianzaByIdx[idx] || { confianza: 'MEDIA', pagina_fuente: idx + 1 };
      return {
        pt,
        sp,
        merged,
        hayPendientes,
        confianza: extMeta.confianza,
        pagina_fuente: extMeta.pagina_fuente,
      };
    });
  }, [puertas, specsByDoor, confianzaByIdx]);

  const clientesUnicos = useMemo(() => {
    const set = new Set();
    enrichedPuertas.forEach(({ pt }) => {
      const c = String(pt.cliente || order?.cliente || '').trim().toUpperCase();
      if (c && !c.includes('PENDIENTE')) set.add(c);
    });
    return Math.max(set.size, order?.cliente && !String(order.cliente).toUpperCase().includes('PENDIENTE') ? 1 : 0);
  }, [enrichedPuertas, order]);

  const filteredPuertas = useMemo(() => {
    const q = search.trim().toLowerCase();
    return enrichedPuertas.filter(({ pt, sp, hayPendientes }) => {
      const est = String(pt.estado || 'EN_REVISION').toUpperCase();
      if (filterEstado === 'PENDIENTES' && !hayPendientes) return false;
      if (filterEstado === 'EN_REVISION' && est !== 'EN_REVISION') return false;
      if (filterEstado === 'VALIDADA' && est !== 'VALIDADA') return false;
      if (q) {
        const blob = [
          pt.door_id,
          pt.cliente,
          pt.modelo,
          pt.tipo,
          sp.color,
          sp.vidrio,
          order?.ubicacion,
        ]
          .join(' ')
          .toLowerCase();
        if (!blob.includes(q)) return false;
      }
      return true;
    });
  }, [enrichedPuertas, search, filterEstado, order]);

  const toggleExpand = (doorId) => {
    setExpandedDoors((prev) => ({ ...prev, [doorId]: !prev[doorId] }));
  };

  if (!order) {
    return (
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-10 text-center text-xs text-slate-400">
        Sube un PDF arriba o selecciona una orden de la bandeja para ver sus puertas extraídas.
      </div>
    );
  }

  const yaValidada = String(order.estado || '').toUpperCase() === 'VALIDADA';

  return (
    <div className="space-y-4">
      {/* Controles superiores sobre las tarjetas */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 shadow-lg space-y-3">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-mono font-black text-xs px-2.5 py-1 rounded-lg bg-amber-500/15 text-amber-400 border border-amber-500/30">
              {order.order_id}
            </span>
            <span className="text-xs font-bold text-slate-200 px-2.5 py-1 rounded-lg bg-slate-950 border border-slate-800">
              {puertas.length} {puertas.length === 1 ? 'puerta' : 'puertas'} · {clientesUnicos}{' '}
              {clientesUnicos === 1 ? 'cliente' : 'clientes'}
            </span>
            <span
              className={`text-[10px] font-black uppercase px-2.5 py-1 rounded-full border ${
                yaValidada
                  ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40'
                  : 'bg-sky-500/15 text-sky-300 border-sky-500/40'
              }`}
            >
              {order.estado || 'CARGADA'}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {!yaValidada && onValidate && (
              <button
                type="button"
                disabled={busy || puertas.length === 0}
                onClick={() => onValidate(order.order_id)}
                className="px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-black flex items-center gap-1.5 shadow-lg shadow-emerald-500/20 cursor-pointer disabled:opacity-40"
              >
                <ShieldCheck className="w-4 h-4" />
                <span>Validar Pedido</span>
              </button>
            )}
          </div>
        </div>

        <div className="flex flex-col sm:flex-row gap-2.5 items-stretch sm:items-center justify-between">
          <div className="relative flex-1 max-w-md">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar por cliente, modelo, código PTE-26-..."
              className="w-full bg-slate-950 border border-slate-700 rounded-xl pl-9 pr-3 py-2 text-xs text-slate-100 placeholder-slate-500 focus:outline-none focus:border-amber-500"
            />
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {[
              { id: 'TODAS', label: `Todas (${puertas.length})` },
              {
                id: 'PENDIENTES',
                label: `Con pendientes (${enrichedPuertas.filter((x) => x.hayPendientes).length})`,
              },
              { id: 'EN_REVISION', label: 'En revisión' },
              { id: 'VALIDADA', label: 'Validadas' },
            ].map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setFilterEstado(f.id)}
                className={`px-2.5 py-1.5 rounded-xl text-[11px] font-bold border transition cursor-pointer ${
                  filterEstado === f.id
                    ? 'bg-amber-500 text-slate-950 border-amber-400'
                    : 'bg-slate-950 text-slate-300 border-slate-800 hover:border-slate-700'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Grid de Tarjetas de Puertas Extraídas (3 cols desktop, 1 col móvil — idéntico a PuertasView.jsx) */}
      {filteredPuertas.length === 0 ? (
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-10 text-center space-y-2">
          <FileText className="w-8 h-8 text-slate-600 mx-auto" />
          <div className="text-xs font-bold text-slate-300">
            {puertas.length === 0
              ? `Aún no hay puertas interpretadas para ${order.order_id}.`
              : 'Ninguna puerta coincide con el filtro actual.'}
          </div>
          {puertas.length === 0 && (
            <p className="text-[11px] text-slate-500">
              Si tu PDF era una imagen escaneada sin texto seleccionable, abre el acordeón{' '}
              <strong className="text-amber-300">Pegar texto manual / OCR</strong> abajo.
            </p>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 items-start">
          {filteredPuertas.map(({ pt, sp, merged, hayPendientes, confianza, pagina_fuente }) => {
            const isExpanded = Boolean(expandedDoors[pt.door_id]);
            const est = String(pt.estado || 'EN_REVISION').toUpperCase();
            const isVal = est === 'VALIDADA';
            const topBarCls = isVal
              ? 'bg-emerald-500'
              : hayPendientes
              ? 'bg-amber-500'
              : 'bg-sky-500';

            const medidasPend = isPendienteValue(pt.alto) || isPendienteValue(pt.ancho);
            const medidasTxt = medidasPend
              ? 'PENDIENTE DE CONFIRMACIÓN'
              : `${pt.alto} × ${pt.ancho} ${pt.unidad || 'cm'}`;

            const pr = priceByDoor[pt.door_id];
            const precioDraft = priceInputs[pt.door_id] ?? (pr ? String(pr.precio_venta) : '');

            return (
              <div
                key={pt.door_id}
                className="group relative bg-slate-900 border border-slate-800 hover:border-slate-700 rounded-2xl overflow-hidden shadow-lg flex flex-col justify-between transition-all"
              >
                {/* Franja superior de estado (estilo PuertasView) */}
                <div className={`h-1 w-full ${topBarCls}`} />

                <div className="p-4 space-y-2.5">
                  {/* Cabecera: Badge amarillo door_id + estado/confianza + dificultad si existe */}
                  <div className="flex items-center justify-between gap-1.5 flex-wrap">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="font-mono font-black text-xs text-amber-400 bg-amber-500/10 border border-amber-500/25 px-2 py-0.5 rounded-md">
                        {pt.door_id}
                      </span>
                      {pt.nivel_dificultad && (
                        <span className="text-[9px] font-black px-1.5 py-0.5 rounded bg-violet-500/15 text-violet-300 border border-violet-500/30">
                          Nivel {pt.nivel_dificultad}
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-1">
                      <span
                        className={`text-[10px] font-black uppercase px-2 py-0.5 rounded-full border ${
                          isVal
                            ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35'
                            : hayPendientes
                            ? 'bg-amber-500/15 text-amber-300 border-amber-500/35'
                            : 'bg-sky-500/15 text-sky-300 border-sky-500/35'
                        }`}
                      >
                        {isVal ? 'VALIDADA' : hayPendientes ? 'PENDIENTE' : est}
                      </span>
                      <span
                        className="text-[9px] font-mono px-1.5 py-0.5 rounded bg-slate-950 border border-slate-800 text-slate-400"
                        title="Confianza de extracción IA"
                      >
                        {confianza}
                      </span>
                    </div>
                  </div>

                  {/* Título en negrita: Nombre del cliente */}
                  <div>
                    <h3
                      className="text-sm font-black text-slate-100 truncate"
                      title={pt.cliente || order.cliente}
                    >
                      {pt.cliente || order.cliente || 'Cliente por confirmar'}
                    </h3>

                    {/* Subtítulo: MODELO + pill tipo/posición + pill azul Vidrio */}
                    <div className="flex items-center gap-1.5 mt-1 flex-wrap">
                      <span className="text-xs font-bold text-slate-200 uppercase">
                        {pt.modelo || 'Modelo pendiente'}
                      </span>
                      <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-800 text-slate-300 font-mono">
                        {pt.tipo || 'Principal'}
                      </span>
                      <span className="text-[10px] px-1.5 py-0.5 rounded bg-sky-500/10 text-sky-300 border border-sky-500/25 font-semibold">
                        Vidrio: {sp.vidrio || 'Por confirmar'}
                      </span>
                    </div>
                  </div>

                  {/* Cuadrícula 2×2 idéntica a PuertasView */}
                  <div className="grid grid-cols-2 gap-1.5 text-[11px] pt-0.5">
                    <div className="p-2 bg-slate-950/75 rounded-lg border border-slate-800/80">
                      <span className="text-[9px] text-slate-500 block uppercase font-bold">
                        Medidas
                      </span>
                      <span
                        className={`font-semibold truncate block ${
                          medidasPend ? 'text-amber-300' : 'text-slate-100 font-mono'
                        }`}
                        title={medidasTxt}
                      >
                        {medidasTxt}
                      </span>
                    </div>

                    <div className="p-2 bg-slate-950/75 rounded-lg border border-slate-800/80">
                      <span className="text-[9px] text-slate-500 block uppercase font-bold">
                        Taller / Ubicación
                      </span>
                      <span
                        className="font-semibold text-sky-400 truncate block"
                        title={order.ubicacion || 'Por confirmar'}
                      >
                        {order.ubicacion || 'Por confirmar'}
                      </span>
                    </div>

                    <div className="p-2 bg-slate-950/75 rounded-lg border border-slate-800/80">
                      <span className="text-[9px] text-slate-500 block uppercase font-bold">
                        Color
                      </span>
                      <span
                        className="font-semibold text-slate-200 truncate block"
                        title={sp.color || 'Por confirmar'}
                      >
                        {sp.color || 'Por confirmar'}
                      </span>
                    </div>

                    <div className="p-2 bg-slate-950/75 rounded-lg border border-slate-800/80">
                      <span className="text-[9px] text-slate-500 block uppercase font-bold">
                        Entrega
                      </span>
                      <span className="font-semibold text-amber-300 font-mono truncate block">
                        {order.fecha_entrega || 'Por confirmar'}
                      </span>
                    </div>
                  </div>

                  {/* Precio manual discreto (EXCLUSIVO rol ventas / admin autorizado) */}
                  {puedeVerPrecios && (
                    <div className="pt-2 border-t border-slate-800/80 flex items-center justify-between gap-2">
                      <span className="text-[10px] font-bold text-emerald-300 flex items-center gap-1">
                        <Lock className="w-3 h-3 shrink-0" />
                        <span>Precio</span>
                      </span>
                      <div className="flex items-center gap-1.5">
                        <div className="relative">
                          <DollarSign className="w-3 h-3 text-emerald-400 absolute left-2 top-1/2 -translate-y-1/2" />
                          <input
                            type="number"
                            inputMode="decimal"
                            step="0.01"
                            min="0"
                            value={precioDraft}
                            onChange={(e) =>
                              setPriceInputs((prev) => ({
                                ...prev,
                                [pt.door_id]: e.target.value,
                              }))
                            }
                            placeholder="0.00"
                            className="w-24 bg-slate-950 border border-emerald-500/35 rounded-lg pl-6 pr-2 py-1 text-[11px] font-mono font-bold text-emerald-300 focus:outline-none focus:border-emerald-400"
                          />
                        </div>
                        <button
                          type="button"
                          disabled={busy || precioDraft === ''}
                          onClick={() =>
                            onSavePrice({
                              door_id: pt.door_id,
                              order_id: order.order_id,
                              precio_venta: Number(precioDraft),
                            })
                          }
                          className="px-2 py-1 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-500/40 text-emerald-300 text-[10px] font-black cursor-pointer disabled:opacity-40"
                          title="Guardar precio privado en Ventas_Precios"
                        >
                          <Save className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Acordeón Detalles + Corrección rápida (sales.correctExtraction) */}
                  {isExpanded && (
                    <div className="mt-2 p-3 bg-slate-950 rounded-xl border border-slate-800/90 space-y-2.5 text-[11px]">
                      <div className="grid grid-cols-2 gap-x-2 gap-y-1.5 text-[10px]">
                        <div>
                          <span className="text-slate-500 block">Piso:</span>
                          <span className={`font-bold ${isPendienteValue(sp.piso) ? 'text-amber-300' : 'text-slate-200'}`}>
                            {sp.piso || 'PENDIENTE'}
                          </span>
                        </div>
                        <div>
                          <span className="text-slate-500 block">Chambrana:</span>
                          <span className={`font-bold ${isPendienteValue(sp.chambrana) ? 'text-amber-300' : 'text-slate-200'}`}>
                            {sp.chambrana || 'PENDIENTE'}
                          </span>
                        </div>
                        <div>
                          <span className="text-slate-500 block">Mocheta:</span>
                          <span className="font-semibold text-slate-200">{sp.mocheta || 'No'}</span>
                        </div>
                        <div>
                          <span className="text-slate-500 block">Cerradura:</span>
                          <span className="font-semibold text-slate-200">{sp.cerradura || 'Por confirmar'}</span>
                        </div>
                        <div>
                          <span className="text-slate-500 block">Haladera:</span>
                          <span className="font-semibold text-slate-200">{sp.haladera || 'Por confirmar'}</span>
                        </div>
                        <div>
                          <span className="text-slate-500 block">Bisagras:</span>
                          <span className="font-semibold text-slate-200">
                            {sp.bisagras || 'Estándar'}
                            {sp.cantidad_bisagras ? ` (×${sp.cantidad_bisagras})` : ''}
                          </span>
                        </div>
                        <div>
                          <span className="text-slate-500 block">Apertura / Chapa:</span>
                          <span className="font-semibold text-slate-200">
                            {pt.sentido_apertura || '—'} / {pt.lado_chapa || '—'}
                          </span>
                        </div>
                        <div>
                          <span className="text-slate-500 block">Extras:</span>
                          <span className="font-semibold text-slate-200">
                            {[sp.ventanal && `Ventanal: ${sp.ventanal}`, sp.doble_hoja && 'Doble hoja', sp.forjados && 'Forjados']
                              .filter(Boolean)
                              .join(', ') || 'Estándar'}
                          </span>
                        </div>
                      </div>

                      {sp.observaciones && (
                        <div className="p-2 rounded-lg bg-slate-900 border border-slate-800 text-[10px] text-slate-300">
                          <span className="text-slate-500 font-bold uppercase block">Observaciones:</span>
                          {sp.observaciones}
                        </div>
                      )}

                      {/* Corrección rápida de cualquier campo vía sales.correctExtraction */}
                      <div className="pt-2 border-t border-slate-800 space-y-1.5">
                        <div className="text-[10px] font-black uppercase text-amber-400">
                          Corrección rápida (Ventas_Correcciones)
                        </div>
                        <div className="flex items-center gap-1.5">
                          <select
                            value={
                              editFieldState?.door_id === pt.door_id
                                ? editFieldState.campo
                                : 'alto'
                            }
                            onChange={(e) => {
                              const k = e.target.value;
                              setEditFieldState({
                                door_id: pt.door_id,
                                campo: k,
                                valor: String(merged[k] || ''),
                              });
                            }}
                            className="bg-slate-900 border border-slate-700 rounded-lg px-2 py-1 text-[10px] text-slate-200"
                          >
                            {CAMPOS_CORRECCION.map((c) => (
                              <option key={c.key} value={c.key}>
                                {c.label}
                              </option>
                            ))}
                          </select>
                          <input
                            type="text"
                            value={
                              editFieldState?.door_id === pt.door_id
                                ? editFieldState.valor
                                : String(merged.alto || '')
                            }
                            onFocus={() => {
                              if (editFieldState?.door_id !== pt.door_id) {
                                setEditFieldState({
                                  door_id: pt.door_id,
                                  campo: 'alto',
                                  valor: String(merged.alto || ''),
                                });
                              }
                            }}
                            onChange={(e) =>
                              setEditFieldState((prev) => ({
                                door_id: pt.door_id,
                                campo: prev?.door_id === pt.door_id ? prev.campo : 'alto',
                                valor: e.target.value,
                              }))
                            }
                            placeholder="Nuevo valor..."
                            className="flex-1 min-w-0 bg-slate-900 border border-slate-700 focus:border-amber-500 rounded-lg px-2 py-1 text-[11px] text-slate-100"
                          />
                          <button
                            type="button"
                            disabled={busy || editFieldState?.door_id !== pt.door_id}
                            onClick={async () => {
                              if (!editFieldState || editFieldState.door_id !== pt.door_id) return;
                              await onCorrect(
                                {
                                  door_id: pt.door_id,
                                  campo: editFieldState.campo,
                                  valor_corregido: editFieldState.valor,
                                },
                                order.order_id
                              );
                              setEditFieldState(null);
                            }}
                            className="p-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 cursor-pointer disabled:opacity-40"
                            title="Guardar corrección"
                          >
                            <Save className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    </div>
                  )}
                </div>

                {/* Barra inferior de la tarjeta (idéntica a PuertasView) */}
                <div className="px-4 py-2.5 bg-slate-950/60 border-t border-slate-800/80 flex items-center justify-between gap-2 text-[11px]">
                  <button
                    type="button"
                    onClick={() => toggleExpand(pt.door_id)}
                    className="flex items-center gap-1 text-slate-300 hover:text-amber-400 font-bold cursor-pointer"
                  >
                    {isExpanded ? (
                      <ChevronUp className="w-3.5 h-3.5" />
                    ) : (
                      <ChevronDown className="w-3.5 h-3.5" />
                    )}
                    <span>Detalles</span>
                  </button>

                  <div className="flex items-center gap-2">
                    <span className="text-[10px] font-mono text-slate-400">
                      1 u. · Pág. {pagina_fuente}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setExpandedDoors((prev) => ({ ...prev, [pt.door_id]: true }));
                        setEditFieldState({
                          door_id: pt.door_id,
                          campo: 'alto',
                          valor: String(merged.alto || ''),
                        });
                      }}
                      className="p-1.5 rounded-lg bg-amber-500/10 hover:bg-amber-500/20 text-amber-400 border border-amber-500/25 cursor-pointer"
                      title="Editar / corregir puerta"
                    >
                      <Edit2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Acordeón opcional de respaldo: "Pegar texto manual / OCR" (oculto por defecto) */}
      <div className="bg-slate-900/70 border border-slate-800 rounded-2xl overflow-hidden">
        <button
          type="button"
          onClick={() => setShowManualAccordion((v) => !v)}
          className="w-full px-4 py-3 flex items-center justify-between gap-2 text-xs font-bold text-slate-400 hover:text-slate-200 cursor-pointer"
        >
          <span className="flex items-center gap-2">
            <Sparkles className="w-3.5 h-3.5 text-amber-400" />
            <span>Pegar texto manual / OCR (respaldo opcional para PDFs escaneados)</span>
          </span>
          {showManualAccordion ? (
            <ChevronUp className="w-4 h-4" />
          ) : (
            <ChevronDown className="w-4 h-4" />
          )}
        </button>

        {showManualAccordion && (
          <div className="px-4 pb-4 pt-1 border-t border-slate-800 space-y-2.5">
            <textarea
              rows={4}
              value={textoManual}
              onChange={(e) => setTextoManual(e.target.value)}
              placeholder="Solo si tu PDF es una imagen escaneada sin texto seleccionable, pega aquí el texto OCR y pulsa Interpretar..."
              className="w-full bg-slate-950 border border-slate-700 rounded-xl p-3 text-xs text-slate-100 placeholder-slate-500 focus:outline-none focus:border-amber-500"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowManualAccordion(false)}
                className="px-3 py-1.5 rounded-xl bg-slate-800 text-slate-300 text-xs font-bold flex items-center gap-1 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
                <span>Cerrar</span>
              </button>
              <button
                type="button"
                disabled={busy || !textoManual.trim()}
                onClick={() => onInterpret(order.order_id, textoManual)}
                className="px-4 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-black flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>{busy ? 'Interpretando…' : 'Interpretar con IA'}</span>
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
