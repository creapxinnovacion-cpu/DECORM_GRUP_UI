import React, { useState, useEffect } from 'react';
import {
  TrendingDown,
  Plus,
  RefreshCw,
  Search,
  Edit2,
  DollarSign,
  Award,
  CheckCircle2,
  BarChart3,
  Building2,
  Coins,
  Upload,
} from 'lucide-react';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  Legend,
  CartesianGrid,
} from 'recharts';
import { useAuth } from '../context/AuthContext';
import { metalesPreciosApi } from '../services/api';
import { MetalPrecioModal } from '../components/v43/MetalPrecioModal';
import { ImportarPreciosModal } from '../components/ImportarPreciosModal';

export function MetalesPreciosView() {
  const { user } = useAuth();
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [searchTerm, setSearchTerm] = useState('');

  // Modales
  const [showModal, setShowModal] = useState(false);
  const [showImportModal, setShowImportModal] = useState(false);
  const [selectedRow, setSelectedRow] = useState(null);
  const [toastMessage, setToastMessage] = useState(null);

  const canEdit = user && (user.role === 'admin' || user.role === 'compras');

  const fetchItems = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await metalesPreciosApi.list({ pageSize: 500 });
      setItems(res.rows || []);
    } catch (err) {
      console.error('Error cargando precios de metales:', err);
      setError(err.message || 'Error al conectar con Metales_Precios_Ref');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchItems();
  }, []);

  const showToast = (msg) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 4000);
  };

  // Filtrado
  const filtered = items.filter((it) => {
    const s = searchTerm.trim().toLowerCase();
    return (
      !s ||
      (it.sku || '').toLowerCase().includes(s) ||
      (it.material || '').toLowerCase().includes(s) ||
      (it.cod_didelco || '').toLowerCase().includes(s) ||
      (it.cod_lemus || '').toLowerCase().includes(s)
    );
  });

  // Datos para gráfico de barras comparativo (artículos que tienen ambos precios)
  const chartData = filtered
    .filter((it) => Number(it.didelco_sin_iva || 0) > 0 && Number(it.lemus_sin_iva || 0) > 0)
    .slice(0, 10)
    .map((it) => ({
      sku: it.sku,
      Didelco: Number(it.didelco_sin_iva || 0),
      Lemus: Number(it.lemus_sin_iva || 0),
    }));

  // Estadísticas rápidas
  const conPreciosAmbos = items.filter((i) => Number(i.didelco_sin_iva || 0) > 0 && Number(i.lemus_sin_iva || 0) > 0);
  const didelcoGana = conPreciosAmbos.filter((i) => Number(i.didelco_sin_iva) < Number(i.lemus_sin_iva)).length;
  const lemusGana = conPreciosAmbos.filter((i) => Number(i.lemus_sin_iva) < Number(i.didelco_sin_iva)).length;
  const totalAhorroPotencial = conPreciosAmbos.reduce((acc, i) => {
    return acc + Math.abs(Number(i.didelco_sin_iva) - Number(i.lemus_sin_iva));
  }, 0);

  return (
    <div className="space-y-5 animate-fade-in pb-12">
      {/* Toast Alert */}
      {toastMessage && (
        <div className="fixed top-5 right-5 z-50 bg-emerald-500 text-slate-950 font-bold px-4 py-3 rounded-xl shadow-2xl flex items-center gap-2 border border-emerald-400">
          <CheckCircle2 className="w-5 h-5" />
          <span>{toastMessage}</span>
        </div>
      )}

      {/* Header View */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-slate-900 border border-slate-800 p-4 sm:p-5 rounded-2xl">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <TrendingDown className="w-6 h-6 text-emerald-400" />
            <h1 className="text-xl font-bold text-slate-100">
              Comparativo de Precios de Metales (Didelco vs. Lemus)
            </h1>
            <span className="px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase bg-emerald-500/10 text-emerald-400 border border-emerald-500/30">
              Módulo D · v4.3
            </span>
          </div>
          <p className="text-xs text-slate-400">
            Compara precios unitarios netos sin IVA entre Didelco y Lemus para seleccionar el proveedor más barato antes de emitir cotización.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={fetchItems}
            disabled={loading}
            className="p-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white transition cursor-pointer"
            title="Refrescar lista"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin text-emerald-400' : ''}`} />
          </button>

          {canEdit && (
            <>
              <button
                type="button"
                onClick={() => setShowImportModal(true)}
                className="px-4 py-2.5 bg-sky-500/15 hover:bg-sky-500/25 border border-sky-500/40 text-sky-300 font-bold rounded-xl text-xs transition flex items-center gap-1.5 cursor-pointer"
              >
                <Upload className="w-4 h-4" />
                Importar Precios (Lote / IA)
              </button>
              <button
                onClick={() => {
                  setSelectedRow(null);
                  setShowModal(true);
                }}
                className="px-4 py-2.5 bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold rounded-xl text-xs transition flex items-center gap-1.5 shadow-lg shadow-emerald-500/20 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                Agregar / Actualizar Metal
              </button>
            </>
          )}
        </div>
      </div>

      {/* 4 KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        {/* 1. Didelco Más Barato */}
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 space-y-1 shadow-sm">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Didelco Más Barato</span>
            <Building2 className="w-4 h-4 text-sky-400" />
          </div>
          <div className="text-2xl font-black text-sky-400 font-mono">{didelcoGana} SKUs</div>
          <span className="text-[11px] text-slate-500">Mejor opción en cotización</span>
        </div>

        {/* 2. Lemus Más Barato */}
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 space-y-1 shadow-sm">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Lemus Más Barato</span>
            <Building2 className="w-4 h-4 text-amber-400" />
          </div>
          <div className="text-2xl font-black text-amber-400 font-mono">{lemusGana} SKUs</div>
          <span className="text-[11px] text-slate-500">Mejor opción neta sin IVA</span>
        </div>

        {/* 3. Artículos Comparados */}
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 space-y-1 shadow-sm">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Metales con Precios</span>
            <Coins className="w-4 h-4 text-emerald-400" />
          </div>
          <div className="text-2xl font-black text-emerald-400 font-mono">{items.length}</div>
          <span className="text-[11px] text-slate-500">{conPreciosAmbos.length} con ambos proveedores</span>
        </div>

        {/* 4. Ahorro Diferencial */}
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 space-y-1 shadow-sm">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Ahorro Acumulado</span>
            <DollarSign className="w-4 h-4 text-emerald-400" />
          </div>
          <div className="text-2xl font-black text-emerald-400 font-mono">${totalAhorroPotencial.toFixed(2)}</div>
          <span className="text-[11px] text-slate-500">Diferencia total por barra</span>
        </div>
      </div>

      {/* Gráfico Recharts Comparativo */}
      {chartData.length > 0 && (
        <div className="bg-slate-900 border border-slate-800 p-4 sm:p-5 rounded-2xl space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-bold text-slate-200 uppercase tracking-wider flex items-center gap-2">
              <BarChart3 className="w-4 h-4 text-emerald-400" />
              Comparativa Precio Neto Sin IVA: Didelco vs. Lemus ($ USD)
            </h3>
            <span className="text-[11px] text-slate-500">Barras de 6m y perfiles</span>
          </div>

          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData} margin={{ top: 10, right: 10, left: -20, bottom: 20 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                <XAxis dataKey="sku" stroke="#64748b" tick={{ fontSize: 11 }} />
                <YAxis stroke="#64748b" tick={{ fontSize: 11 }} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#0f172a',
                    border: '1px solid #334155',
                    borderRadius: '0.75rem',
                    fontSize: '11px',
                  }}
                />
                <Legend wrapperStyle={{ fontSize: '11px' }} />
                <Bar dataKey="Didelco" name="Didelco Sin IVA" fill="#38bdf8" radius={[4, 4, 0, 0]} />
                <Bar dataKey="Lemus" name="Lemus Sin IVA" fill="#f59e0b" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}

      {/* Barra de Filtro de Búsqueda */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-3 sm:p-4 flex items-center justify-between gap-3">
        <div className="text-xs text-slate-400">
          Mostrando <strong>{filtered.length}</strong> metales registrados
        </div>

        <div className="relative min-w-[240px]">
          <input
            type="text"
            placeholder="Buscar por SKU, material o código proveedor..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full bg-slate-950 border border-slate-800 rounded-xl pl-8 pr-3 py-1.5 text-xs text-slate-200 placeholder-slate-500 focus:outline-none focus:border-emerald-500"
          />
          <Search className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-1/2 -translate-y-1/2" />
        </div>
      </div>

      {/* Tabla Principal */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden shadow-sm">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-800 text-slate-400 bg-slate-950/60 uppercase font-semibold">
                <th className="py-3 px-3">SKU</th>
                <th className="py-3 px-3">Material / Especificación</th>
                <th className="py-3 px-3 text-right">Didelco Sin IVA $</th>
                <th className="py-3 px-3 text-right">Lemus Sin IVA $</th>
                <th className="py-3 px-3 text-center">Mejor Proveedor</th>
                <th className="py-3 px-3 text-right">Mejor Precio $</th>
                <th className="py-3 px-3 text-right">Ahorro $/u</th>
                <th className="py-3 px-3 text-center">Últ. Fecha</th>
                <th className="py-3 px-3">Cód. Didelco</th>
                <th className="py-3 px-3">Cód. Lemus</th>
                <th className="py-3 px-3 text-right">Acciones</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60 font-medium">
              {loading ? (
                <tr>
                  <td colSpan={11} className="py-8 text-center text-slate-500">
                    <RefreshCw className="w-6 h-6 animate-spin mx-auto text-emerald-400 mb-2" />
                    Cargando comparativo de metales...
                  </td>
                </tr>
              ) : filtered.length === 0 ? (
                <tr>
                  <td colSpan={11} className="py-8 text-center text-slate-500">
                    No se encontraron metales con los criterios actuales.
                  </td>
                </tr>
              ) : (
                filtered.map((r, idx) => {
                  const dPrice = Number(r.didelco_sin_iva || 0);
                  const lPrice = Number(r.lemus_sin_iva || 0);

                  let mejor = r.mejor_proveedor;
                  let mPrecio = r.mejor_precio ? Number(r.mejor_precio) : 0;
                  let ahorro = r.ahorro_unitario ? Number(r.ahorro_unitario) : 0;

                  if (!mejor) {
                    if (dPrice > 0 && lPrice > 0) {
                      if (dPrice < lPrice) {
                        mejor = 'Didelco';
                        mPrecio = dPrice;
                        ahorro = lPrice - dPrice;
                      } else if (lPrice < dPrice) {
                        mejor = 'Lemus';
                        mPrecio = lPrice;
                        ahorro = dPrice - lPrice;
                      } else {
                        mejor = 'Empate';
                        mPrecio = dPrice;
                        ahorro = 0;
                      }
                    } else if (dPrice > 0) {
                      mejor = 'Didelco';
                      mPrecio = dPrice;
                    } else if (lPrice > 0) {
                      mejor = 'Lemus';
                      mPrecio = lPrice;
                    }
                  }

                  return (
                    <tr key={r.sku || idx} className="hover:bg-slate-800/40 transition">
                      <td className="py-3 px-3 font-mono font-bold text-amber-400">
                        {r.sku}
                      </td>
                      <td className="py-3 px-3 text-slate-100 max-w-[220px] truncate" title={r.material}>
                        {r.material}
                      </td>
                      <td className="py-3 px-3 text-right font-mono text-sky-400">
                        {dPrice > 0 ? `$${dPrice.toFixed(2)}` : '-'}
                      </td>
                      <td className="py-3 px-3 text-right font-mono text-amber-400">
                        {lPrice > 0 ? `$${lPrice.toFixed(2)}` : '-'}
                      </td>
                      <td className="py-3 px-3 text-center">
                        {mejor ? (
                          <span
                            className={`px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase border ${
                              mejor === 'Didelco'
                                ? 'bg-sky-500/10 text-sky-400 border-sky-500/30'
                                : mejor === 'Lemus'
                                ? 'bg-amber-500/10 text-amber-400 border-amber-500/30'
                                : 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30'
                            }`}
                          >
                            {mejor}
                          </span>
                        ) : (
                          <span className="text-slate-600">-</span>
                        )}
                      </td>
                      <td className="py-3 px-3 text-right font-mono font-bold text-emerald-400">
                        {mPrecio > 0 ? `$${mPrecio.toFixed(2)}` : '-'}
                      </td>
                      <td className="py-3 px-3 text-right font-mono text-emerald-300">
                        {ahorro > 0 ? `+$${ahorro.toFixed(2)}` : '-'}
                      </td>
                      <td className="py-3 px-3 text-center font-mono text-slate-400 text-[11px]">
                        {r.ult_fecha || '-'}
                      </td>
                      <td className="py-3 px-3 text-slate-400 font-mono text-[11px]">
                        {r.cod_didelco || '-'}
                      </td>
                      <td className="py-3 px-3 text-slate-400 font-mono text-[11px]">
                        {r.cod_lemus || '-'}
                      </td>
                      <td className="py-3 px-3 text-right whitespace-nowrap">
                        {canEdit && (
                          <button
                            onClick={() => {
                              setSelectedRow(r);
                              setShowModal(true);
                            }}
                            className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition cursor-pointer"
                            title="Editar Precios"
                          >
                            <Edit2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Modal Editar / Agregar Precios */}
      <MetalPrecioModal
        isOpen={showModal}
        onClose={() => {
          setShowModal(false);
          setSelectedRow(null);
        }}
        initialData={selectedRow}
        onSaved={() => {
          showToast('Precios de metales guardados correctamente.');
          fetchItems();
        }}
      />

      {/* Modal Importación de Precios en 3 Niveles (Lote + IA + Alerta Inflación) */}
      <ImportarPreciosModal
        isOpen={showImportModal}
        onClose={() => setShowImportModal(false)}
        onImported={(res) => {
          const inf = res?.alertas_inflacion?.length || 0;
          showToast(
            `✔ ${res?.importados || 0} precio(s) importado(s)${
              inf > 0 ? ` · ⚠ ${inf} alerta(s) de inflación` : ''
            }.`
          );
          fetchItems();
        }}
      />
    </div>
  );
}
