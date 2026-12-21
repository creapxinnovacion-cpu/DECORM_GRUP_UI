import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  Upload,
  Camera,
  FileText,
  Image as ImageIcon,
  Sparkles,
  CheckCircle2,
  AlertTriangle,
  TrendingUp,
  TrendingDown,
  ChevronDown,
  ChevronUp,
  RefreshCw,
  Search,
  Check,
  X,
  Plus,
  Trash2,
  PackagePlus,
  ShoppingCart,
} from 'lucide-react';
import { Modal } from './Modal';
import { useCatalogo, invalidateCatalogoCache } from '../hooks/useCatalogo';
import { api, preciosBatchApi } from '../services/api';
import { extractPdfTextFromFile } from '../utils/pdfTextExtractor';

const TALLERES_CANONICOS = ['Bodega', 'Sonsonate', 'Santa Ana', 'Taller Central', 'Instaladores'];
const TIPOS_DTE_COMPRA = [
  { value: 'CCF', label: 'CCF (DTE-03)' },
  { value: 'Factura', label: 'Factura (DTE-01)' },
  { value: 'Pendiente', label: 'Pendiente (máx. 5 días)' },
];

const IVA_RATE = 0.13;
const IVA_FACTOR = 1 + IVA_RATE;
const IVA_STORAGE_KEY = 'dicorms_iva_por_proveedor';

const DEFAULT_IVA_BY_PROVIDER = {
  freund: false,
  didelco: false,
  lemus: true,
  'santa sofia': true,
  'santa sofía': true,
  'ferreteria santa sofia': true,
  'ferretería santa sofía': true,
};

const FAMILIAS_CATALOGO = [
  { prefijo: 'MET', label: 'MET — Metales / Perfiles / Láminas', categoria: 'Metal y estructura', unidad: 'barra 6 m' },
  { prefijo: 'HER', label: 'HER — Herrajes / Cerraduras / Bisagras', categoria: 'Herrajes y cerrajería', unidad: 'unidad' },
  { prefijo: 'VID', label: 'VID — Vidrios y Cristalería', categoria: 'Vidrio', unidad: 'm²' },
  { prefijo: 'ABR', label: 'ABR — Abrasivos / Discos / Lijas', categoria: 'Consumibles taller', unidad: 'unidad' },
  { prefijo: 'CON', label: 'CON — Consumibles / Soldadura', categoria: 'Consumibles taller', unidad: 'unidad' },
  { prefijo: 'PIN', label: 'PIN — Pintura / Anticorrosivo / Thinner', categoria: 'Pintura y acabado', unidad: 'galón' },
  { prefijo: 'SEL', label: 'SEL — Selladores / Silicones / Masillas', categoria: 'Selladores y adhesivos', unidad: 'unidad' },
  { prefijo: 'EQU', label: 'EQU — Equipos y Herramientas', categoria: 'Equipos', unidad: 'unidad' },
];

const UNIDADES_COMUNES = ['barra 6 m', 'lámina', 'unidad', 'juego', 'galón', 'litro', 'metro', 'libra', 'caja', 'paquete', 'm²'];

function normalizeProviderKey(name) {
  return String(name || '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

function readLearnedIvaMap() {
  try {
    const raw = localStorage.getItem(IVA_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function getLearnedIvaForProvider(providerName, fallback = false) {
  const key = normalizeProviderKey(providerName);
  const stored = readLearnedIvaMap();
  if (key && typeof stored[key] === 'boolean') return stored[key];
  if (key && typeof DEFAULT_IVA_BY_PROVIDER[key] === 'boolean') return DEFAULT_IVA_BY_PROVIDER[key];
  if (key.includes('lemus') || key.includes('santa sofia')) return true;
  if (key.includes('freund') || key.includes('didelco')) return false;
  return typeof fallback === 'boolean' ? fallback : false;
}

function saveLearnedIvaForProvider(providerName, incluyeIva) {
  const key = normalizeProviderKey(providerName);
  if (!key) return;
  try {
    const map = readLearnedIvaMap();
    map[key] = Boolean(incluyeIva);
    localStorage.setItem(IVA_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // ignore storage quota errors
  }
}

function calcNeto(precio, incluyeIva) {
  const num = Number(precio || 0);
  if (!(num > 0)) return 0;
  return incluyeIva ? num / IVA_FACTOR : num;
}

/**
 * Preprocesamiento de imagen en canvas offscreen para mejorar OCR de tablas (ej. Didelco_1.jpeg):
 * - Escala a 2.5x (mínimo 1600px de ancho, tope seguro 4000px).
 * - Escala de grises + aumento de contraste (~1.6x).
 */
async function preprocessImageForOcr(file) {
  const imgUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('No se pudo cargar la imagen para OCR.'));
      el.src = imgUrl;
    });

    const srcW = img.naturalWidth || img.width || 800;
    const srcH = img.naturalHeight || img.height || 600;
    const desiredScale = Math.max(2.5, 1600 / srcW);
    const clampedScale = Math.min(desiredScale, 4000 / Math.max(srcW, srcH));
    const targetW = Math.max(1, Math.round(srcW * clampedScale));
    const targetH = Math.max(1, Math.round(srcH * clampedScale));

    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, targetW, targetH);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, 0, 0, targetW, targetH);

    const imageData = ctx.getImageData(0, 0, targetW, targetH);
    const data = imageData.data;
    const contrast = 1.6;

    for (let i = 0; i < data.length; i += 4) {
      const gray = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
      const enhanced = Math.max(0, Math.min(255, Math.round((gray - 128) * contrast + 128)));
      data[i] = enhanced;
      data[i + 1] = enhanced;
      data[i + 2] = enhanced;
    }
    ctx.putImageData(imageData, 0, 0);

    const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
    return blob || canvas.toDataURL('image/png');
  } finally {
    URL.revokeObjectURL(imgUrl);
  }
}

async function runBrowserOcr(imageSource, onProgress) {
  const TesseractModule = await import('tesseract.js');
  const Tesseract = TesseractModule.default || TesseractModule;

  const executeWithLang = async (lang) => {
    const worker = await Tesseract.createWorker(lang, 1, {
      logger: (m) => {
        if (m && typeof m.progress === 'number' && onProgress) {
          onProgress(Math.max(5, Math.min(99, Math.round(m.progress * 100))), m.status || '');
        }
      },
    });
    try {
      await worker.setParameters({ tessedit_pageseg_mode: '6' });
      const { data } = await worker.recognize(imageSource);
      return String(data?.text || '').trim();
    } finally {
      await worker.terminate();
    }
  };

  try {
    return await executeWithLang('spa+eng');
  } catch {
    return await executeWithLang('spa');
  }
}

function SkuSearchSelect({ value, catalogo, onChange, isMissing }) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const boxRef = useRef(null);

  useEffect(() => {
    const onDocClick = (e) => {
      if (boxRef.current && !boxRef.current.contains(e.target)) {
        setOpen(false);
      }
    };
    if (open) document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, [open]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return catalogo.slice(0, 35);
    return catalogo
      .filter(
        (c) =>
          String(c.sku || '').toLowerCase().includes(q) ||
          String(c.descripcion || '').toLowerCase().includes(q)
      )
      .slice(0, 40);
  }, [catalogo, query]);

  const currentItem = useMemo(
    () => catalogo.find((c) => String(c.sku || '').toUpperCase() === String(value || '').toUpperCase()),
    [catalogo, value]
  );

  return (
    <div ref={boxRef} className="relative min-w-[150px] flex-1">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className={`w-full px-2.5 py-1.5 rounded-lg border text-left text-xs flex items-center justify-between gap-1.5 cursor-pointer transition ${
          isMissing
            ? 'bg-amber-500/15 border-amber-400/70 text-amber-200 font-bold'
            : 'bg-slate-950 border-slate-700 text-slate-100 hover:border-amber-500/60'
        }`}
        title={currentItem ? `${currentItem.sku} — ${currentItem.descripcion}` : 'Seleccionar SKU interno'}
      >
        <span className="font-mono truncate">
          {isMissing ? 'SIN_MATCH · Elegir' : value}
        </span>
        <ChevronDown className="w-3.5 h-3.5 shrink-0 opacity-70" />
      </button>

      {open && (
        <div className="absolute left-0 top-full mt-1 z-50 w-72 max-w-[80vw] bg-slate-900 border border-slate-700 rounded-xl shadow-2xl overflow-hidden">
          <div className="p-2 border-b border-slate-800 bg-slate-950/80 flex items-center gap-1.5">
            <Search className="w-3.5 h-3.5 text-slate-400 shrink-0" />
            <input
              type="text"
              autoFocus
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Buscar SKU o descripción..."
              className="w-full bg-transparent text-xs text-slate-100 placeholder-slate-500 focus:outline-none"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery('')}
                className="text-slate-500 hover:text-slate-300 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
          <div className="max-h-56 overflow-y-auto divide-y divide-slate-800/70">
            {filtered.length === 0 ? (
              <div className="p-3 text-center text-[11px] text-slate-500">
                Sin coincidencias en catálogo activo
              </div>
            ) : (
              filtered.map((item) => {
                const selected = String(item.sku || '').toUpperCase() === String(value || '').toUpperCase();
                return (
                  <button
                    key={item.sku}
                    type="button"
                    onClick={() => {
                      onChange(item.sku, item);
                      setOpen(false);
                      setQuery('');
                    }}
                    className={`w-full px-3 py-2 text-left text-xs hover:bg-slate-800/90 flex items-start justify-between gap-2 cursor-pointer ${
                      selected ? 'bg-amber-500/15 text-amber-200' : 'text-slate-200'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="font-mono font-bold text-[11px] text-amber-400">{item.sku}</div>
                      <div className="text-[11px] text-slate-300 truncate">{item.descripcion}</div>
                    </div>
                    {selected && <Check className="w-3.5 h-3.5 text-amber-400 shrink-0 mt-0.5" />}
                  </button>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function guessFamiliaFromDesc(desc) {
  const d = String(desc || '').toLowerCase();
  if (/tubo|lamina|lámina|platina|angulo|ángulo|varilla|hierro|chapa|perfil/.test(d)) return 'MET';
  if (/cerradura|haladera|bisagra|manillon|manillón|pasador|chapa/.test(d)) return 'HER';
  if (/vidrio|cristal|espejo|nevado|bronce/.test(d)) return 'VID';
  if (/disco|lija|abrasivo|corte|desbaste/.test(d)) return 'ABR';
  if (/pintura|thinner|anticorrosivo|esmalte|base|laca|primer/.test(d)) return 'PIN';
  if (/silicon|silicón|sellador|masilla|pegamento|sikaflex/.test(d)) return 'SEL';
  if (/taladro|pulidora|soldadora|equipo|herramienta/.test(d)) return 'EQU';
  return 'CON';
}

export function CargarCotizacionIaModal({ isOpen, onClose, presetProveedor, onSaved, mode = 'cotizacion' }) {
  const isCompraMode = mode === 'compra';
  const { catalogo, loading: loadingCatalogo, refresh: refreshCatalogo } = useCatalogo();

  const fileInputRef = useRef(null);
  const cameraInputRef = useRef(null);

  const [proveedor, setProveedor] = useState(presetProveedor?.nombre || 'Freund');
  const [ivaProveedorDefault, setIvaProveedorDefault] = useState(() =>
    getLearnedIvaForProvider(presetProveedor?.nombre || 'Freund', presetProveedor?.incluyeIvaDefault)
  );
  const [fecha, setFecha] = useState(() => new Date().toISOString().split('T')[0]);
  const [refDoc, setRefDoc] = useState('');
  // Campos extra para mode="compra"
  const [tallerDestino, setTallerDestino] = useState('Bodega');
  const [tipoDte, setTipoDte] = useState('CCF');
  const [numDte, setNumDte] = useState('');
  const [observacionesCompra, setObservacionesCompra] = useState('');
  const [actualizarPreciosTambien, setActualizarPreciosTambien] = useState(true);
  const [duplicateWarning, setDuplicateWarning] = useState('');

  const [fileName, setFileName] = useState('');
  const [isDragging, setIsDragging] = useState(false);

  const [stageText, setStageText] = useState('');
  const [ocrProgress, setOcrProgress] = useState(0);
  const [errorMsg, setErrorMsg] = useState('');

  const [textoExtraido, setTextoExtraido] = useState('');
  const [showTextoAccordion, setShowTextoAccordion] = useState(false);

  const [lineas, setLineas] = useState([]);
  const [totalDocumento, setTotalDocumento] = useState(0);
  const [preciosRefRows, setPreciosRefRows] = useState([]);
  const [metalesRefRows, setMetalesRefRows] = useState([]);
  const [observacionesIa, setObservacionesIa] = useState([]);
  const [saving, setSaving] = useState(false);
  const [resultadoGuardado, setResultadoGuardado] = useState(null);

  // Mini-modal "+ Catálogo" para filas SIN_MATCH
  const [nuevoSkuModal, setNuevoSkuModal] = useState(null); // { lineId, prefijo, sku, descripcion, categoria, unidad, proveedor_pref, sku_anterior }
  const [loadingNextSku, setLoadingNextSku] = useState(false);
  const [savingNewSku, setSavingNewSku] = useState(false);
  const [newSkuError, setNewSkuError] = useState('');

  useEffect(() => {
    if (!isOpen) return;
    const provInit = presetProveedor?.nombre || 'Freund';
    const ivaInit = getLearnedIvaForProvider(provInit, presetProveedor?.incluyeIvaDefault);
    setProveedor(provInit);
    setIvaProveedorDefault(ivaInit);
    setFecha(new Date().toISOString().split('T')[0]);
    setRefDoc('');
    setTallerDestino('Bodega');
    setTipoDte('CCF');
    setNumDte('');
    setObservacionesCompra('');
    setActualizarPreciosTambien(true);
    setDuplicateWarning('');
    setFileName('');
    setStageText('');
    setOcrProgress(0);
    setErrorMsg('');
    setTextoExtraido('');
    setShowTextoAccordion(false);
    setLineas([]);
    setTotalDocumento(0);
    setObservacionesIa([]);
    setSaving(false);
    setResultadoGuardado(null);
    setNuevoSkuModal(null);
    setNewSkuError('');

    // Cargar precios actuales de Precios_Proveedor y Metales_Precios_Ref para candado de variación extrema (>= 40%)
    Promise.all([
      api.getPreciosProveedor().catch(() => ({ rows: [] })),
      api.metalesPrecios?.list ? api.metalesPrecios.list().catch(() => ({ rows: [] })) : Promise.resolve({ rows: [] }),
    ]).then(([preRes, metRes]) => {
      setPreciosRefRows(preRes?.rows || []);
      setMetalesRefRows(metRes?.rows || []);
    });
  }, [isOpen, presetProveedor]);

  const getPrecioActualNeto = (sku, provName) => {
    const skuUp = String(sku || '').trim().toUpperCase();
    if (!skuUp || skuUp === 'SIN_MATCH') return 0;
    const provKey = normalizeProviderKey(provName);

    // 1. Mismo SKU + mismo proveedor en Precios_Proveedor
    const exact = preciosRefRows.find(
      (r) => String(r.sku || '').trim().toUpperCase() === skuUp && normalizeProviderKey(r.proveedor) === provKey
    );
    if (exact) {
      const n = Number(exact.precio_neto || calcNeto(exact.ultimo_precio, exact.incluye_iva === true || String(exact.incluye_iva || '').toUpperCase() === 'SI'));
      if (n > 0) return n;
    }

    // 2. Metales_Precios_Ref (Didelco / Lemus / mejor_precio)
    const met = metalesRefRows.find((m) => String(m.sku || '').trim().toUpperCase() === skuUp);
    if (met) {
      if (provKey.includes('didelco') && Number(met.didelco_sin_iva) > 0) return Number(met.didelco_sin_iva);
      if (provKey.includes('lemus') && Number(met.lemus_sin_iva) > 0) return Number(met.lemus_sin_iva);
      if (Number(met.mejor_precio) > 0) return Number(met.mejor_precio);
    }

    // 3. Cualquier proveedor en Precios_Proveedor
    const anyProv = preciosRefRows.find((r) => String(r.sku || '').trim().toUpperCase() === skuUp);
    if (anyProv) {
      const n = Number(anyProv.precio_neto || calcNeto(anyProv.ultimo_precio, anyProv.incluye_iva === true || String(anyProv.incluye_iva || '').toUpperCase() === 'SI'));
      if (n > 0) return n;
    }

    // 4. Respaldo en catálogo (precio_ref_neto / costo_valoracion / pmp)
    const cat = catalogo.find((c) => String(c.sku || '').trim().toUpperCase() === skuUp);
    if (cat) {
      const n = Number(cat.precio_ref_neto || cat.costo_valoracion || cat.pmp || 0);
      if (n > 0) return n;
    }
    return 0;
  };

  const evaluateLineaGuards = (ln, totalDocVal = totalDocumento, provName = proveedor) => {
    const precio = Number(ln.ultimo_precio || 0);
    const cant = Number(ln.cantidad || 1);
    const totalLinea = Number(ln.total_linea || 0);
    const neto = calcNeto(precio, ln.incluye_iva);
    const sinPrecioUnitario = Boolean(ln.sin_precio_unitario) || !(precio > 0);

    const isPosibleTotalLinea = cant > 1 && totalLinea > 0 && precio > 0 && Math.abs(precio - totalLinea) < 0.05;
    const isPosibleTotalDoc = cant > 1 && Number(totalDocVal) > 0 && precio > 0 && Math.abs(precio - Number(totalDocVal)) < 0.05;
    const isPosibleTotal = isPosibleTotalLinea || isPosibleTotalDoc;
    const baseTotalParaDividir = isPosibleTotalLinea ? totalLinea : (isPosibleTotalDoc ? Number(totalDocVal) : 0);

    const precioActualNeto = getPrecioActualNeto(ln.sku, provName);
    const variacionPct =
      precioActualNeto > 0 && neto > 0
        ? Number((((neto - precioActualNeto) / precioActualNeto) * 100).toFixed(1))
        : null;
    const isAnomaliaExtrema = variacionPct !== null && Math.abs(variacionPct) >= 40;
    const requiereConfirmarAtipico = isAnomaliaExtrema && !ln.anomaliaConfirmada;

    return {
      neto,
      precioActualNeto,
      variacionPct,
      isAnomaliaExtrema,
      requiereConfirmarAtipico,
      sinPrecioUnitario,
      isPosibleTotal,
      baseTotalParaDividir,
    };
  };

  const handleToggleProveedorIva = () => {
    const nextIva = !ivaProveedorDefault;
    setIvaProveedorDefault(nextIva);
    saveLearnedIvaForProvider(proveedor, nextIva);
    setLineas((prev) => prev.map((l) => ({ ...l, incluye_iva: nextIva })));
  };

  const mapLineasFromIa = (rawLineas, resolvedIva, totalDocVal = 0, provName = proveedor) =>
    (rawLineas || []).map((l, idx) => {
      const skuClean = String(l.sku || 'SIN_MATCH').trim().toUpperCase() || 'SIN_MATCH';
      const isMatch = skuClean !== 'SIN_MATCH';
      const precioNum = Number(
        l.precio_unitario !== undefined ? l.precio_unitario : (l.ultimo_precio !== undefined ? l.ultimo_precio : 0)
      );
      const cantNum = Number(l.cantidad || l.cant_recibida || 0);
      const cantidad = cantNum > 0 ? cantNum : 1;
      const totalLinea = Number(l.total_linea || 0);
      const sinPrecioUnit = Boolean(l.sin_precio_unitario) || !(precioNum > 0);
      const codProv = String(l.codigo_prov !== undefined ? l.codigo_prov : (l.codigo_proveedor || '')).trim();

      const draft = {
        _id: `ln-${Date.now()}-${idx}`,
        incluir: false,
        sku: skuClean,
        codigo_proveedor: codProv,
        descripcion: String(l.descripcion || '').trim(),
        cantidad,
        ultimo_precio: precioNum,
        total_linea: totalLinea,
        sin_precio_unitario: sinPrecioUnit,
        anomaliaConfirmada: false,
        incluye_iva: Boolean(resolvedIva),
        confianza: String(l.confianza || 'MEDIA').toUpperCase(),
      };

      const g = evaluateLineaGuards(draft, totalDocVal, provName);
      draft.incluir = isMatch && !g.sinPrecioUnitario && !g.isPosibleTotal && !g.isAnomaliaExtrema;
      return draft;
    });

  const ejecutarExtraccionIa = async (texto, nombreRef) => {
    const clean = String(texto || '').trim();
    if (clean.length < 10) {
      setShowTextoAccordion(true);
      throw new Error('El archivo produjo muy poco texto. Revisa o pega el texto manualmente en el acordeón.');
    }
    setStageText('Analizando cotización y precios con IA…');
    setOcrProgress(0);

    const provActual = proveedor || presetProveedor?.nombre || '';
    const refFinal = nombreRef || refDoc || fileName || 'Cotización PDF/Foto';

    const res = await preciosBatchApi.extraerDesdeTexto(clean, {
      proveedor: provActual,
      ref: refFinal,
    });

    let provFinal = provActual;
    if (res?.proveedor_detectado && !presetProveedor?.nombre) {
      provFinal = res.proveedor_detectado;
      setProveedor(provFinal);
    }
    if (res?.fecha_detectada) setFecha(res.fecha_detectada);
    if (res?.ref_detectada) setRefDoc(res.ref_detectada);
    else if (nombreRef) setRefDoc(nombreRef);

    const learnedIva = getLearnedIvaForProvider(provFinal, ivaProveedorDefault);
    setIvaProveedorDefault(learnedIva);

    const totalDocNum = Number(res?.total_documento || 0);
    setTotalDocumento(totalDocNum);

    const mapped = mapLineasFromIa(res?.lineas || [], learnedIva, totalDocNum, provFinal);
    setLineas(mapped);
    setObservacionesIa(Array.isArray(res?.observaciones) ? res.observaciones : []);

    if (mapped.length === 0) {
      setShowTextoAccordion(true);
      setErrorMsg('La IA no detectó líneas con precios en el texto extraído. Puedes revisar el texto abajo y reintentar.');
    }
  };

  const handleFileSelected = async (file) => {
    if (!file) return;
    setErrorMsg('');
    setResultadoGuardado(null);
    setFileName(file.name);
    if (!refDoc) setRefDoc(file.name);

    const isPdf = file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf');
    const isImage = file.type.startsWith('image/') || /\.(png|jpe?g|webp)$/i.test(file.name);

    if (!isPdf && !isImage) {
      setErrorMsg('Formato no soportado. Selecciona un archivo PDF o imagen (JPG, PNG, WEBP).');
      return;
    }

    try {
      let texto = '';
      if (isPdf) {
        setStageText('Leyendo PDF…');
        const extracted = await extractPdfTextFromFile(file);
        texto = extracted.text || '';
        setTextoExtraido(texto);
        if (!extracted.hasText) {
          setShowTextoAccordion(true);
          setErrorMsg(
            'El PDF parece ser escaneado (sin texto seleccionable). Tómale una foto o pega el texto en el acordeón para procesarlo.'
          );
          setStageText('');
          return;
        }
      } else {
        setStageText('Mejorando contraste y resolución de foto…');
        setOcrProgress(5);
        const processedBlob = await preprocessImageForOcr(file);
        setStageText('Leyendo foto (OCR tabla)…');
        texto = await runBrowserOcr(processedBlob, (pct, status) => {
          setOcrProgress(pct);
          if (status === 'recognizing text') {
            setStageText(`Leyendo foto… ${pct}%`);
          } else {
            setStageText(`Preparando OCR… ${pct}%`);
          }
        });
        setTextoExtraido(texto);
        setOcrProgress(100);
      }

      await ejecutarExtraccionIa(texto, file.name);
    } catch (err) {
      setErrorMsg(err?.message || 'Error al procesar el archivo de cotización.');
    } finally {
      setStageText('');
      setOcrProgress(0);
    }
  };

  const handleDrop = (e) => {
    e.preventDefault();
    setIsDragging(false);
    const f = e.dataTransfer?.files?.[0];
    if (f) handleFileSelected(f);
  };

  const updateLinea = (id, patch) => {
    if (typeof patch.incluye_iva === 'boolean') {
      saveLearnedIvaForProvider(proveedor, patch.incluye_iva);
      setIvaProveedorDefault(patch.incluye_iva);
    }
    setLineas((prev) =>
      prev.map((l) => {
        if (l._id !== id) return l;
        const next = { ...l, ...patch };
        if (patch.ultimo_precio !== undefined) {
          if (Number(patch.ultimo_precio) > 0) next.sin_precio_unitario = false;
          // Si cambia el precio manualmente, resetear confirmación de anomalía para re-evaluar
          if (patch.anomaliaConfirmada === undefined) next.anomaliaConfirmada = false;
        }
        if (patch.sku && patch.sku !== 'SIN_MATCH' && l.sku === 'SIN_MATCH' && Number(next.ultimo_precio) > 0) {
          const g = evaluateLineaGuards(next);
          if (!g.isAnomaliaExtrema && !g.isPosibleTotal) next.incluir = true;
        }
        return next;
      })
    );
  };

  const removeLinea = (id) => {
    setLineas((prev) => prev.filter((l) => l._id !== id));
  };

  const addLineaVacia = () => {
    setLineas((prev) => [
      ...prev,
      {
        _id: `ln-manual-${Date.now()}`,
        incluir: false,
        sku: 'SIN_MATCH',
        codigo_proveedor: '',
        descripcion: '',
        cantidad: 1,
        ultimo_precio: 0,
        total_linea: 0,
        sin_precio_unitario: true,
        anomaliaConfirmada: false,
        incluye_iva: Boolean(ivaProveedorDefault),
        confianza: 'MEDIA',
      },
    ]);
  };

  // --- Mini-modal "+ Catálogo" para crear SKU desde fila SIN_MATCH ---
  const fetchSuggestedSku = async (prefijo) => {
    setLoadingNextSku(true);
    try {
      const res = await api.getNextSku(prefijo);
      const next = res?.formatted || res?.nextSku || res?.sku || (typeof res === 'string' ? res : '');
      if (next) return String(next).toUpperCase();
    } catch {
      // fallback local si no responde nextSku
    } finally {
      setLoadingNextSku(false);
    }
    const regex = new RegExp(`^${prefijo}-(\\d+)$`, 'i');
    let maxNum = 0;
    catalogo.forEach((c) => {
      const m = String(c.sku || '').match(regex);
      if (m) maxNum = Math.max(maxNum, Number(m[1]));
    });
    return `${prefijo}-${String(maxNum + 1).padStart(3, '0')}`;
  };

  const openNuevoSkuModal = async (ln) => {
    setNewSkuError('');
    const prefijo = guessFamiliaFromDesc(ln.descripcion);
    const fam = FAMILIAS_CATALOGO.find((f) => f.prefijo === prefijo) || FAMILIAS_CATALOGO[0];
    setNuevoSkuModal({
      lineId: ln._id,
      prefijo,
      sku: '',
      descripcion: ln.descripcion || '',
      categoria: fam.categoria,
      unidad: /lamina|lámina/i.test(ln.descripcion || '') ? 'lámina' : fam.unidad,
      proveedor_pref: proveedor || presetProveedor?.nombre || '',
      sku_anterior: ln.codigo_proveedor || '',
    });
    const suggested = await fetchSuggestedSku(prefijo);
    setNuevoSkuModal((prev) => (prev && prev.lineId === ln._id ? { ...prev, sku: suggested } : prev));
  };

  const handleChangeFamiliaModal = async (prefijo) => {
    const fam = FAMILIAS_CATALOGO.find((f) => f.prefijo === prefijo) || FAMILIAS_CATALOGO[0];
    setNuevoSkuModal((prev) =>
      prev ? { ...prev, prefijo, categoria: fam.categoria, unidad: fam.unidad } : prev
    );
    const suggested = await fetchSuggestedSku(prefijo);
    setNuevoSkuModal((prev) => (prev && prev.prefijo === prefijo ? { ...prev, sku: suggested } : prev));
  };

  const handleCrearArticuloCatalogo = async (e) => {
    e.preventDefault();
    if (!nuevoSkuModal) return;
    const skuClean = String(nuevoSkuModal.sku || '').trim().toUpperCase();
    const descClean = String(nuevoSkuModal.descripcion || '').trim();
    if (!skuClean || !descClean || !nuevoSkuModal.categoria || !nuevoSkuModal.unidad) {
      setNewSkuError('SKU, descripción, categoría y unidad son obligatorios.');
      return;
    }

    setSavingNewSku(true);
    setNewSkuError('');
    try {
      await api.createArticulo({
        sku: skuClean,
        descripcion: descClean,
        categoria: nuevoSkuModal.categoria,
        unidad: nuevoSkuModal.unidad,
        origen: 'Compra',
        proveedor_pref: nuevoSkuModal.proveedor_pref || proveedor || '',
        sku_anterior: nuevoSkuModal.sku_anterior || '',
        stock_inicial: 0,
        stock_minimo: 0,
        activo: 'SI',
        estado_ciclo: 'ACTIVO',
      });
      invalidateCatalogoCache();
      await refreshCatalogo(true);

      updateLinea(nuevoSkuModal.lineId, {
        sku: skuClean,
        descripcion: descClean,
      });
      setNuevoSkuModal(null);
    } catch (err) {
      setNewSkuError(err?.message || 'No se pudo crear el artículo en Catálogo.');
    } finally {
      setSavingNewSku(false);
    }
  };

  const lineasMarcadas = useMemo(() => lineas.filter((l) => l.incluir), [lineas]);

  const invalidMarkedCount = useMemo(
    () =>
      lineasMarcadas.filter((l) => {
        const badSku = !l.sku || l.sku === 'SIN_MATCH';
        const badQty = isCompraMode && !(Number(l.cantidad) > 0);
        const badPrice = !(Number(l.ultimo_precio) > 0);
        const g = evaluateLineaGuards(l);
        return badSku || badQty || badPrice || g.requiereConfirmarAtipico;
      }).length,
    [lineasMarcadas, isCompraMode, totalDocumento, proveedor, preciosRefRows, metalesRefRows, catalogo]
  );

  const lineasSeleccionadas = useMemo(
    () =>
      lineasMarcadas.filter((l) => {
        const g = evaluateLineaGuards(l);
        return (
          l.sku &&
          l.sku !== 'SIN_MATCH' &&
          Number(l.ultimo_precio) > 0 &&
          (!isCompraMode || Number(l.cantidad) > 0) &&
          !g.requiereConfirmarAtipico
        );
      }),
    [lineasMarcadas, isCompraMode, totalDocumento, proveedor, preciosRefRows, metalesRefRows, catalogo]
  );

  const sinMatchCount = useMemo(
    () => lineas.filter((l) => !l.sku || l.sku === 'SIN_MATCH').length,
    [lineas]
  );

  // Detectar si la cotización no traía columna de precio unitario (solo total general o precios en 0)
  const sinPrecioUnitarioCount = useMemo(
    () => lineas.filter((l) => !(Number(l.ultimo_precio) > 0)).length,
    [lineas]
  );

  const handleAprobarYGuardar = async () => {
    if (lineasSeleccionadas.length === 0 || invalidMarkedCount > 0) {
      setErrorMsg(
        isCompraMode
          ? 'Revisa las filas marcadas: todas deben tener SKU válido (no SIN_MATCH), cantidad > 0 y precio > 0.'
          : 'Marca al menos una fila con SKU interno válido (distinto de SIN_MATCH) y precio > 0.'
      );
      return;
    }
    setSaving(true);
    setErrorMsg('');
    setDuplicateWarning('');
    try {
      const fechaFinal = fecha || new Date().toISOString().split('T')[0];
      const provFinal = proveedor || presetProveedor?.nombre || 'Proveedor';
      const refFinal = refDoc || fileName || (isCompraMode ? 'Compra PDF/Foto' : 'Cotización IA');

      if (isCompraMode) {
        const compraRes = await api.createComprasBatch({
          cabecera: {
            fecha: fechaFinal,
            proveedor: provFinal,
            taller_destino: tallerDestino || 'Bodega',
            tipo_dte: tipoDte || 'CCF',
            n_dte: numDte.trim(),
            n_cot_ref: refFinal,
            observaciones: observacionesCompra.trim() || `Carga IA (${refFinal})`,
          },
          lineas: lineasSeleccionadas.map((l) => ({
            sku: l.sku,
            cant_pedida: Number(l.cantidad),
            cant_recibida: Number(l.cantidad),
            precio_unit_pagado: Number(l.ultimo_precio),
          })),
        });

        let preciosRes = null;
        if (actualizarPreciosTambien) {
          try {
            preciosRes = await preciosBatchApi.importBatch(
              lineasSeleccionadas.map((l) => ({
                sku: l.sku,
                proveedor: provFinal,
                codigo_proveedor: l.codigo_proveedor,
                descripcion: l.descripcion,
                ultimo_precio: Number(l.ultimo_precio),
                incluye_iva: Boolean(l.incluye_iva),
                fecha: fechaFinal,
                ref: numDte.trim() || refFinal,
              }))
            );
          } catch (preErr) {
            console.warn('Compra registrada, pero no se pudieron actualizar precios:', preErr);
          }
        }

        const mergedResult = {
          mode: 'compra',
          compras_registradas: compraRes?.count || lineasSeleccionadas.length,
          importados: preciosRes?.importados || 0,
          metales_actualizados: preciosRes?.metales_actualizados || 0,
          alertas_inflacion: preciosRes?.alertas_inflacion || [],
          ahorros_detectados: preciosRes?.ahorros_detectados || [],
          omitidos: preciosRes?.omitidos || [],
        };
        setResultadoGuardado(mergedResult);
        invalidateCatalogoCache();
        if (onSaved) await onSaved(mergedResult);
      } else {
        const payload = lineasSeleccionadas.map((l) => ({
          sku: l.sku,
          proveedor: provFinal,
          codigo_proveedor: l.codigo_proveedor,
          descripcion: l.descripcion,
          ultimo_precio: Number(l.ultimo_precio),
          incluye_iva: Boolean(l.incluye_iva),
          fecha: fechaFinal,
          ref: refFinal,
        }));

        const res = await preciosBatchApi.importBatch(payload);
        setResultadoGuardado({ mode: 'cotizacion', ...res });
        invalidateCatalogoCache();
        if (onSaved) await onSaved(res);
      }
    } catch (err) {
      const msg = String(err?.message || 'Error al guardar.');
      const code = String(err?.code || '');
      if (code === 'DUPLICATE_PURCHASE' || msg.includes('DUPLICATE_PURCHASE') || msg.includes('409')) {
        setDuplicateWarning(`Compra duplicada detectada (409 DUPLICATE_PURCHASE): ${msg}`);
      } else {
        setErrorMsg(msg);
      }
    } finally {
      setSaving(false);
    }
  };

  const isBusy = Boolean(stageText) || saving;

  const badgeConfianzaClass = (c) => {
    if (c === 'ALTA') return 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40';
    if (c === 'BAJA') return 'bg-rose-500/15 text-rose-300 border-rose-500/40';
    return 'bg-amber-500/15 text-amber-300 border-amber-500/40';
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      maxWidth="max-w-6xl"
      title={
        <div className="flex items-center gap-2 flex-wrap">
          {isCompraMode ? (
            <ShoppingCart className="w-5 h-5 text-sky-400 shrink-0" />
          ) : (
            <Sparkles className="w-5 h-5 text-amber-400 shrink-0" />
          )}
          <span>
            {isCompraMode
              ? 'Cargar Compra (PDF / Foto) · Entrada a Stock'
              : 'Cargar Cotización (PDF / Foto) · Aprender Precios'}
          </span>
          {presetProveedor?.label && (
            <span className="text-xs font-bold px-2.5 py-0.5 rounded-full bg-amber-500/15 text-amber-300 border border-amber-500/35">
              {presetProveedor.label}
            </span>
          )}
        </div>
      }
    >
      <div className="space-y-4">
        {/* Cabecera editable del documento + Regla aprendida de IVA */}
        <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 bg-slate-950/60 border border-slate-800 rounded-xl p-3">
          <div className="sm:col-span-3">
            <label className="text-[11px] font-bold text-slate-400 uppercase block mb-1">Proveedor</label>
            <input
              type="text"
              value={proveedor}
              onChange={(e) => {
                const nextProv = e.target.value;
                setProveedor(nextProv);
                setIvaProveedorDefault(getLearnedIvaForProvider(nextProv, ivaProveedorDefault));
              }}
              disabled={isBusy}
              className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-xs text-slate-100 focus:outline-none focus:border-amber-500"
            />
          </div>
          <div className="sm:col-span-3">
            <label className="text-[11px] font-bold text-slate-400 uppercase block mb-1">
              {isCompraMode ? 'Fecha de Compra' : 'Fecha Cotización'}
            </label>
            <input
              type="date"
              value={fecha}
              onChange={(e) => setFecha(e.target.value)}
              disabled={isBusy}
              className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-xs text-slate-100 focus:outline-none focus:border-amber-500"
            />
          </div>
          <div className="sm:col-span-3">
            <label className="text-[11px] font-bold text-slate-400 uppercase block mb-1">
              {isCompraMode ? 'N.º Cotización / Ref.' : 'Referencia / N° Cotización'}
            </label>
            <input
              type="text"
              value={refDoc}
              onChange={(e) => setRefDoc(e.target.value)}
              placeholder="Ej. Didelco_1.jpeg"
              disabled={isBusy}
              className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-xs text-slate-100 focus:outline-none focus:border-amber-500"
            />
          </div>
          <div className="sm:col-span-3 flex flex-col justify-end">
            <label className="text-[11px] font-bold text-slate-400 uppercase block mb-1">
              Regla IVA ({proveedor || 'Proveedor'})
            </label>
            <button
              type="button"
              disabled={isBusy}
              onClick={handleToggleProveedorIva}
              className={`w-full px-3 py-2 rounded-lg text-xs font-bold border transition cursor-pointer flex items-center justify-between ${
                ivaProveedorDefault
                  ? 'bg-sky-500/15 text-sky-300 border-sky-500/45'
                  : 'bg-slate-900 text-slate-200 border-slate-700 hover:border-amber-500/50'
              }`}
              title="Se guarda en localStorage para recordar la regla de IVA de este proveedor"
            >
              <span>{ivaProveedorDefault ? 'Con IVA (÷ 1.13)' : 'Sin IVA (Neto)'}</span>
              <span className="text-[10px] opacity-75">Recordado</span>
            </button>
          </div>

          {/* Campos de Factura / DTE exclusivos del modo Compra */}
          {isCompraMode && (
            <>
              <div className="sm:col-span-3">
                <label className="text-[11px] font-bold text-sky-400 uppercase block mb-1">Taller Destino</label>
                <select
                  value={tallerDestino}
                  onChange={(e) => setTallerDestino(e.target.value)}
                  disabled={isBusy}
                  className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-xs text-slate-100 focus:outline-none focus:border-sky-500"
                >
                  {TALLERES_CANONICOS.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
              </div>
              <div className="sm:col-span-3">
                <label className="text-[11px] font-bold text-sky-400 uppercase block mb-1">Tipo de DTE</label>
                <select
                  value={tipoDte}
                  onChange={(e) => setTipoDte(e.target.value)}
                  disabled={isBusy}
                  className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-xs text-slate-100 focus:outline-none focus:border-sky-500"
                >
                  {TIPOS_DTE_COMPRA.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
              <div className="sm:col-span-4">
                <label className="text-[11px] font-bold text-sky-400 uppercase block mb-1">
                  N.º DTE / Código de Generación (manual)
                </label>
                <input
                  type="text"
                  value={numDte}
                  onChange={(e) => setNumDte(e.target.value)}
                  placeholder="Pegar código de generación o N° factura"
                  disabled={isBusy}
                  className="w-full bg-slate-900 border border-sky-500/40 rounded-lg px-3 py-2 text-xs font-mono text-slate-100 focus:outline-none focus:border-sky-400"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="text-[11px] font-bold text-slate-400 uppercase block mb-1">Observaciones</label>
                <input
                  type="text"
                  value={observacionesCompra}
                  onChange={(e) => setObservacionesCompra(e.target.value)}
                  placeholder="Opcional..."
                  disabled={isBusy}
                  className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-xs text-slate-100 focus:outline-none focus:border-sky-500"
                />
              </div>
            </>
          )}
        </div>

        {/* Zona Drag & Drop + Selector PDF / Foto + Cámara móvil */}
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={handleDrop}
          className={`border-2 border-dashed rounded-2xl p-4 sm:p-5 transition text-center ${
            isDragging
              ? 'border-amber-400 bg-amber-500/10'
              : 'border-slate-700 bg-slate-950/50 hover:border-slate-600'
          }`}
        >
          <input
            ref={fileInputRef}
            type="file"
            accept=".pdf,image/png,image/jpeg,image/webp"
            disabled={isBusy}
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) handleFileSelected(f);
              e.target.value = '';
            }}
            className="hidden"
          />
          <input
            ref={cameraInputRef}
            type="file"
            accept="image/*"
            capture="environment"
            disabled={isBusy}
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) handleFileSelected(f);
              e.target.value = '';
            }}
            className="hidden"
          />

          <div className="flex flex-col items-center gap-2">
            <div className="flex items-center gap-2 text-amber-400">
              <FileText className="w-6 h-6" />
              <ImageIcon className="w-6 h-6 text-sky-400" />
            </div>
            <p className="text-xs sm:text-sm font-bold text-slate-200">
              {fileName ? `Archivo cargado: ${fileName}` : 'Arrastra aquí tu cotización en PDF o foto (JPG / PNG / WEBP)'}
            </p>
            <p className="text-[11px] text-slate-400">
              {ivaProveedorDefault
                ? `Regla activa para ${proveedor}: Con IVA incluido (Neto = Precio ÷ 1.13) · OCR HD 2.5x para fotos`
                : `Regla activa para ${proveedor}: Sin IVA (Neto = Precio) · OCR HD 2.5x para fotos`}
            </p>

            <div className="flex flex-wrap items-center justify-center gap-2 mt-2">
              <button
                type="button"
                disabled={isBusy}
                onClick={() => fileInputRef.current?.click()}
                className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-xs flex items-center gap-1.5 cursor-pointer min-h-[42px] disabled:opacity-50"
              >
                <Upload className="w-4 h-4" />
                <span>Subir PDF o Foto</span>
              </button>
              <button
                type="button"
                disabled={isBusy}
                onClick={() => cameraInputRef.current?.click()}
                className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-sky-300 border border-sky-500/35 font-bold text-xs flex items-center gap-1.5 cursor-pointer min-h-[42px] disabled:opacity-50"
              >
                <Camera className="w-4 h-4" />
                <span>Tomar Foto</span>
              </button>
            </div>
          </div>

          {/* Barra de progreso OCR / PDF / IA */}
          {stageText && (
            <div className="mt-4 max-w-md mx-auto space-y-1.5">
              <div className="flex items-center justify-center gap-2 text-xs font-bold text-amber-300">
                <RefreshCw className="w-4 h-4 animate-spin" />
                <span>{stageText}</span>
              </div>
              {ocrProgress > 0 && (
                <div className="w-full h-2 rounded-full bg-slate-800 overflow-hidden">
                  <div
                    className="h-full bg-gradient-to-r from-amber-500 to-emerald-400 transition-all duration-200"
                    style={{ width: `${ocrProgress}%` }}
                  />
                </div>
              )}
            </div>
          )}
        </div>

        {/* Acordeón opcional: Ver / editar texto extraído */}
        <div className="bg-slate-950/60 border border-slate-800 rounded-xl overflow-hidden">
          <button
            type="button"
            onClick={() => setShowTextoAccordion((v) => !v)}
            className="w-full px-3.5 py-2.5 flex items-center justify-between text-xs font-bold text-slate-300 hover:bg-slate-900/70 cursor-pointer"
          >
            <span className="flex items-center gap-2">
              <FileText className="w-3.5 h-3.5 text-slate-400" />
              <span>Ver / editar texto extraído {textoExtraido ? `(${textoExtraido.length} caracteres)` : '(opcional)'}</span>
            </span>
            {showTextoAccordion ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
          </button>
          {showTextoAccordion && (
            <div className="p-3 border-t border-slate-800 space-y-2">
              <textarea
                rows={5}
                value={textoExtraido}
                onChange={(e) => setTextoExtraido(e.target.value)}
                placeholder="Aquí aparece el texto leído del PDF o foto OCR. Puedes corregir números dudosos o pegar texto manualmente y pulsar Re-extraer con IA."
                className="w-full bg-slate-900 border border-slate-700 rounded-xl p-2.5 text-xs font-mono text-slate-200 focus:outline-none focus:border-amber-500"
              />
              <div className="flex justify-end">
                <button
                  type="button"
                  disabled={isBusy || textoExtraido.trim().length < 10}
                  onClick={async () => {
                    setErrorMsg('');
                    setResultadoGuardado(null);
                    try {
                      await ejecutarExtraccionIa(textoExtraido, refDoc || fileName || 'Texto editado');
                    } catch (err) {
                      setErrorMsg(err?.message || 'Error al re-extraer con IA.');
                    } finally {
                      setStageText('');
                    }
                  }}
                  className="px-3.5 py-1.5 rounded-lg bg-sky-500/20 hover:bg-sky-500/30 text-sky-300 border border-sky-500/40 text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>Re-extraer precios con IA</span>
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Advertencia 409 DUPLICATE_PURCHASE */}
        {duplicateWarning && (
          <div className="p-3.5 rounded-xl bg-amber-500/20 border border-amber-400/60 text-amber-100 text-xs font-bold flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 text-amber-300 shrink-0 mt-0.5" />
            <span>{duplicateWarning}</span>
          </div>
        )}

        {/* Error */}
        {errorMsg && (
          <div className="p-3 rounded-xl bg-rose-500/15 border border-rose-500/40 text-rose-200 text-xs font-semibold flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
            <span>{errorMsg}</span>
          </div>
        )}

        {/* Aviso visual si la cotización no trae columna de precio unitario (solo total general) */}
        {lineas.length > 0 && sinPrecioUnitarioCount > 0 && (
          <div className="p-3 rounded-xl bg-amber-500/15 border border-amber-500/45 text-amber-200 text-xs font-semibold flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
            <span>
              <strong>{sinPrecioUnitarioCount} fila(s) sin precio unitario detectado</strong> (posible cotización que solo muestra Total general). Ingresa el precio unitario manualmente en la columna <strong>Precio $</strong> antes de aprobar.
            </span>
          </div>
        )}

        {/* Resumen tras guardar */}
        {resultadoGuardado && (
          <div className="bg-emerald-500/10 border border-emerald-500/40 rounded-2xl p-4 space-y-3">
            <div className="flex items-center gap-2 text-emerald-300 font-black text-sm">
              <CheckCircle2 className="w-5 h-5 shrink-0" />
              <span>
                {resultadoGuardado.mode === 'compra'
                  ? `¡Entrada registrada en Compras (${resultadoGuardado.compras_registradas} línea(s) ingresadas a stock)!`
                  : '¡Precios actualizados y aprendidos correctamente!'}
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              {resultadoGuardado.mode === 'compra' && (
                <div className="bg-slate-950/70 border border-sky-500/40 rounded-xl p-2.5">
                  <div className="text-[10px] uppercase font-bold text-slate-400">Entradas Compras</div>
                  <div className="text-xl font-black text-sky-400">{resultadoGuardado.compras_registradas || 0}</div>
                </div>
              )}
              <div className="bg-slate-950/70 border border-emerald-500/30 rounded-xl p-2.5">
                <div className="text-[10px] uppercase font-bold text-slate-400">Precios_Proveedor</div>
                <div className="text-xl font-black text-emerald-400">{resultadoGuardado.importados || 0}</div>
              </div>
              <div className="bg-slate-950/70 border border-sky-500/30 rounded-xl p-2.5">
                <div className="text-[10px] uppercase font-bold text-slate-400">Metales_Precios_Ref</div>
                <div className="text-xl font-black text-sky-400">{resultadoGuardado.metales_actualizados || 0}</div>
              </div>
              <div className="bg-slate-950/70 border border-rose-500/30 rounded-xl p-2.5">
                <div className="text-[10px] uppercase font-bold text-slate-400">Alertas Inflación (≥5%)</div>
                <div className="text-xl font-black text-rose-400">
                  {resultadoGuardado.alertas_inflacion?.length || 0}
                </div>
              </div>
              {resultadoGuardado.mode !== 'compra' && (
                <div className="bg-slate-950/70 border border-emerald-500/30 rounded-xl p-2.5">
                  <div className="text-[10px] uppercase font-bold text-slate-400">Ahorros (≤-3%)</div>
                  <div className="text-xl font-black text-emerald-300">
                    {resultadoGuardado.ahorros_detectados?.length || 0}
                  </div>
                </div>
              )}
            </div>

            {resultadoGuardado.alertas_inflacion?.length > 0 && (
              <div className="space-y-1.5">
                <div className="text-xs font-bold text-rose-300 flex items-center gap-1.5">
                  <TrendingUp className="w-4 h-4" />
                  <span>Alertas de Inflación Detectadas</span>
                </div>
                <div className="space-y-1">
                  {resultadoGuardado.alertas_inflacion.map((a, i) => (
                    <div
                      key={`${a.sku}-${i}`}
                      className="px-3 py-2 rounded-lg bg-rose-500/15 border border-rose-500/35 text-xs text-rose-200 flex flex-wrap items-center justify-between gap-2"
                    >
                      <span className="font-mono font-bold">
                        {a.sku} · {a.proveedor}
                      </span>
                      <span>
                        ${Number(a.precio_anterior_neto || 0).toFixed(2)} →{' '}
                        <strong>${Number(a.precio_nuevo_neto || 0).toFixed(2)}</strong>{' '}
                        <span className="font-black text-rose-300">(+{a.variacion_pct}%)</span>
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {resultadoGuardado.ahorros_detectados?.length > 0 && (
              <div className="space-y-1.5">
                <div className="text-xs font-bold text-emerald-300 flex items-center gap-1.5">
                  <TrendingDown className="w-4 h-4" />
                  <span>Ahorros Detectados</span>
                </div>
                <div className="space-y-1">
                  {resultadoGuardado.ahorros_detectados.map((ah, i) => (
                    <div
                      key={`${ah.sku}-${i}`}
                      className="px-3 py-2 rounded-lg bg-emerald-500/15 border border-emerald-500/35 text-xs text-emerald-200 flex flex-wrap items-center justify-between gap-2"
                    >
                      <span className="font-mono font-bold">
                        {ah.sku} · {ah.proveedor}
                      </span>
                      <span>
                        ${Number(ah.precio_anterior_neto || 0).toFixed(2)} →{' '}
                        <strong>${Number(ah.precio_nuevo_neto || 0).toFixed(2)}</strong>{' '}
                        <span className="font-black text-emerald-300">({ah.variacion_pct}%)</span>
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {resultadoGuardado.omitidos?.length > 0 && (
              <div className="text-[11px] text-amber-300">
                ⚠ {resultadoGuardado.omitidos.length} línea(s) omitida(s):{' '}
                {resultadoGuardado.omitidos.map((o) => `${o.sku || 'S/SKU'} (${o.motivo})`).join(', ')}
              </div>
            )}
          </div>
        )}

        {/* Tabla / Tarjetas de Revisión Editable */}
        {lineas.length > 0 && (
          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-xs font-black text-slate-200 uppercase tracking-wide">
                  Revisión de Precios ({lineas.length} ítem{lineas.length === 1 ? '' : 's'})
                </span>
                {sinMatchCount > 0 && (
                  <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-300 border border-amber-500/40">
                    ⚠ {sinMatchCount} SIN_MATCH (elige SKU o crea con + Catálogo)
                  </span>
                )}
                {loadingCatalogo && (
                  <span className="text-[11px] text-slate-400">Cargando catálogo…</span>
                )}
              </div>
              <button
                type="button"
                onClick={addLineaVacia}
                className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-xs font-bold flex items-center gap-1 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Agregar fila</span>
              </button>
            </div>

            {observacionesIa.length > 0 && (
              <div className="px-3 py-2 rounded-xl bg-sky-500/10 border border-sky-500/30 text-[11px] text-sky-200">
                <strong>Notas IA:</strong> {observacionesIa.join(' · ')}
              </div>
            )}

            {/* Vista Escritorio (Tabla) */}
            <div className="hidden md:block overflow-x-auto border border-slate-800 rounded-xl">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-950/90 text-[10px] uppercase tracking-wider text-slate-400 border-b border-slate-800">
                    <th className="p-2.5 w-8 text-center">Inc.</th>
                    <th className="p-2.5">SKU Interno</th>
                    <th className="p-2.5 w-24">Cód. Prov.</th>
                    <th className="p-2.5">Descripción</th>
                    {isCompraMode && <th className="p-2.5 w-20 text-right">Cant.</th>}
                    <th className="p-2.5 w-24 text-right">{isCompraMode ? 'Precio Pag. $' : 'Precio $'}</th>
                    <th className="p-2.5 w-24 text-center">IVA</th>
                    <th className="p-2.5 w-24 text-right">NETO S/IVA</th>
                    <th className="p-2.5 w-16 text-center">Conf.</th>
                    <th className="p-2.5 w-8"></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/80">
                  {lineas.map((ln) => {
                    const isMissing = !ln.sku || ln.sku === 'SIN_MATCH';
                    const g = evaluateLineaGuards(ln);
                    const neto = g.neto;
                    const missingPrice = g.sinPrecioUnitario;
                    const badQty = isCompraMode && !(Number(ln.cantidad) > 0);
                    const rowBg = g.isAnomaliaExtrema
                      ? 'bg-rose-500/15 hover:bg-rose-500/20'
                      : isMissing || badQty || g.isPosibleTotal || missingPrice
                      ? 'bg-amber-500/10 hover:bg-amber-500/15'
                      : 'bg-slate-900/50 hover:bg-slate-800/40';
                    return (
                      <tr key={ln._id} className={rowBg}>
                        <td className="p-2 text-center">
                          <input
                            type="checkbox"
                            checked={ln.incluir}
                            disabled={missingPrice || g.requiereConfirmarAtipico}
                            onChange={(e) => updateLinea(ln._id, { incluir: e.target.checked })}
                            className="w-4 h-4 accent-amber-500 cursor-pointer disabled:opacity-40"
                            title={
                              g.requiereConfirmarAtipico
                                ? 'Activa "Confirmar precio atípico" para incluir esta fila'
                                : missingPrice
                                ? 'Ingresa un precio unitario > 0'
                                : 'Incluir fila'
                            }
                          />
                        </td>
                        <td className="p-2">
                          <div className="flex items-center gap-1.5">
                            <SkuSearchSelect
                              value={ln.sku}
                              catalogo={catalogo}
                              isMissing={isMissing}
                              onChange={(sku, item) =>
                                updateLinea(ln._id, {
                                  sku,
                                  descripcion: ln.descripcion || item?.descripcion || '',
                                })
                              }
                            />
                            {isMissing && (
                              <button
                                type="button"
                                onClick={() => openNuevoSkuModal(ln)}
                                className="px-2 py-1.5 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-300 border border-emerald-500/45 text-[11px] font-bold flex items-center gap-1 shrink-0 cursor-pointer transition"
                                title="Crear este material nuevo en Catálogo Maestro"
                              >
                                <PackagePlus className="w-3.5 h-3.5" />
                                <span>+ Catálogo</span>
                              </button>
                            )}
                          </div>
                        </td>
                        <td className="p-2">
                          <input
                            type="text"
                            value={ln.codigo_proveedor}
                            onChange={(e) => updateLinea(ln._id, { codigo_proveedor: e.target.value })}
                            className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2 py-1 text-xs font-mono text-slate-200"
                          />
                        </td>
                        <td className="p-2 space-y-1">
                          <input
                            type="text"
                            value={ln.descripcion}
                            onChange={(e) => updateLinea(ln._id, { descripcion: e.target.value })}
                            className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2 py-1 text-xs text-slate-200"
                          />
                          <div className="flex flex-wrap items-center gap-1.5">
                            {g.sinPrecioUnitario && (
                              <span className="px-1.5 py-0.5 rounded bg-amber-500/20 border border-amber-400/50 text-amber-200 text-[10px] font-bold">
                                Sin P.Unitario — manual
                              </span>
                            )}
                            {g.isPosibleTotal && (
                              <>
                                <span className="px-1.5 py-0.5 rounded bg-rose-500/25 border border-rose-400/50 text-rose-200 text-[10px] font-bold">
                                  POSIBLE_TOTAL_EN_PRECIO
                                </span>
                                <button
                                  type="button"
                                  onClick={() => {
                                    const dividido = Number((g.baseTotalParaDividir / Number(ln.cantidad || 1)).toFixed(2));
                                    updateLinea(ln._id, { ultimo_precio: dividido, sin_precio_unitario: false });
                                  }}
                                  className="px-2 py-0.5 rounded bg-amber-500 hover:bg-amber-400 text-slate-950 text-[10px] font-black cursor-pointer"
                                >
                                  Dividir ÷ {ln.cantidad} → ${(g.baseTotalParaDividir / Number(ln.cantidad || 1)).toFixed(2)}
                                </button>
                              </>
                            )}
                            {g.isAnomaliaExtrema && (
                              <>
                                <span className="px-1.5 py-0.5 rounded bg-rose-600/30 border border-rose-400/60 text-rose-100 text-[10px] font-black">
                                  Anomalía {g.variacionPct > 0 ? `+${g.variacionPct}%` : `${g.variacionPct}%`} (Ref ${g.precioActualNeto.toFixed(2)})
                                </span>
                                <label className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-950/90 border border-rose-400/50 text-[10px] font-bold text-rose-200 cursor-pointer">
                                  <input
                                    type="checkbox"
                                    checked={Boolean(ln.anomaliaConfirmada)}
                                    onChange={(e) =>
                                      updateLinea(ln._id, {
                                        anomaliaConfirmada: e.target.checked,
                                        incluir: e.target.checked ? true : false,
                                      })
                                    }
                                    className="w-3 h-3 accent-rose-500"
                                  />
                                  <span>Confirmar precio atípico</span>
                                </label>
                              </>
                            )}
                          </div>
                        </td>
                        {isCompraMode && (
                          <td className="p-2">
                            <input
                              type="number"
                              step="0.01"
                              min="0.01"
                              value={ln.cantidad}
                              onChange={(e) => updateLinea(ln._id, { cantidad: e.target.value })}
                              className={`w-full bg-slate-950 border rounded-lg px-2 py-1 text-xs font-mono text-right font-bold ${
                                badQty ? 'border-rose-400 text-rose-300' : 'border-sky-500/50 text-sky-300'
                              }`}
                            />
                          </td>
                        )}
                        <td className="p-2">
                          <input
                            type="number"
                            step="0.01"
                            min="0"
                            value={ln.ultimo_precio}
                            onChange={(e) => updateLinea(ln._id, { ultimo_precio: e.target.value })}
                            className={`w-full bg-slate-950 border rounded-lg px-2 py-1 text-xs font-mono text-right font-bold ${
                              missingPrice
                                ? 'border-amber-400 text-amber-300'
                                : 'border-slate-700 text-amber-300'
                            }`}
                          />
                        </td>
                        <td className="p-2 text-center">
                          <button
                            type="button"
                            onClick={() => updateLinea(ln._id, { incluye_iva: !ln.incluye_iva })}
                            className={`px-2 py-1 rounded-lg text-[11px] font-bold border cursor-pointer transition ${
                              ln.incluye_iva
                                ? 'bg-sky-500/15 text-sky-300 border-sky-500/40'
                                : 'bg-slate-800 text-slate-300 border-slate-700'
                            }`}
                          >
                            {ln.incluye_iva ? 'Con IVA' : 'Sin IVA'}
                          </button>
                        </td>
                        <td className="p-2 text-right font-mono font-bold text-emerald-400">
                          ${neto.toFixed(2)}
                        </td>
                        <td className="p-2 text-center">
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${badgeConfianzaClass(
                              ln.confianza
                            )}`}
                          >
                            {ln.confianza}
                          </span>
                        </td>
                        <td className="p-2 text-center">
                          <button
                            type="button"
                            onClick={() => removeLinea(ln._id)}
                            className="p-1 text-slate-500 hover:text-rose-400 cursor-pointer"
                            title="Quitar fila"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Vista Móvil (<768px): Tarjetas Apiladas */}
            <div className="md:hidden space-y-2.5">
              {lineas.map((ln) => {
                const isMissing = !ln.sku || ln.sku === 'SIN_MATCH';
                const g = evaluateLineaGuards(ln);
                const neto = g.neto;
                const missingPrice = g.sinPrecioUnitario;
                const cardCls = g.isAnomaliaExtrema
                  ? 'bg-rose-500/15 border-rose-500/55'
                  : isMissing || g.isPosibleTotal || missingPrice
                  ? 'bg-amber-500/10 border-amber-500/45'
                  : 'bg-slate-950/70 border-slate-800';
                return (
                  <div key={ln._id} className={`rounded-xl border p-3 space-y-2.5 ${cardCls}`}>
                    <div className="flex items-center justify-between gap-2">
                      <label className="flex items-center gap-2 text-xs font-bold text-slate-200">
                        <input
                          type="checkbox"
                          checked={ln.incluir}
                          disabled={isMissing || missingPrice || g.requiereConfirmarAtipico}
                          onChange={(e) => updateLinea(ln._id, { incluir: e.target.checked })}
                          className="w-4 h-4 accent-amber-500 disabled:opacity-40"
                        />
                        <span>Incluir</span>
                      </label>
                      <div className="flex items-center gap-2">
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${badgeConfianzaClass(
                            ln.confianza
                          )}`}
                        >
                          {ln.confianza}
                        </span>
                        <button
                          type="button"
                          onClick={() => removeLinea(ln._id)}
                          className="p-1 text-slate-500 hover:text-rose-400"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>

                    {/* Alertas anti-error móvil */}
                    {(g.sinPrecioUnitario || g.isPosibleTotal || g.isAnomaliaExtrema) && (
                      <div className="flex flex-wrap items-center gap-1.5">
                        {g.sinPrecioUnitario && (
                          <span className="px-2 py-0.5 rounded bg-amber-500/20 border border-amber-400/50 text-amber-200 text-[10px] font-bold">
                            Sin P.Unitario — manual
                          </span>
                        )}
                        {g.isPosibleTotal && (
                          <>
                            <span className="px-2 py-0.5 rounded bg-rose-500/25 border border-rose-400/50 text-rose-200 text-[10px] font-bold">
                              POSIBLE_TOTAL_EN_PRECIO
                            </span>
                            <button
                              type="button"
                              onClick={() => {
                                const dividido = Number((g.baseTotalParaDividir / Number(ln.cantidad || 1)).toFixed(2));
                                updateLinea(ln._id, { ultimo_precio: dividido, sin_precio_unitario: false });
                              }}
                              className="px-2.5 py-1 rounded bg-amber-500 text-slate-950 text-[11px] font-black"
                            >
                              Dividir ÷ {ln.cantidad} → ${(g.baseTotalParaDividir / Number(ln.cantidad || 1)).toFixed(2)}
                            </button>
                          </>
                        )}
                        {g.isAnomaliaExtrema && (
                          <>
                            <span className="px-2 py-0.5 rounded bg-rose-600/30 border border-rose-400/60 text-rose-100 text-[10px] font-black">
                              Anomalía {g.variacionPct > 0 ? `+${g.variacionPct}%` : `${g.variacionPct}%`} (Ref ${g.precioActualNeto.toFixed(2)})
                            </span>
                            <label className="inline-flex items-center gap-1.5 px-2 py-1 rounded bg-slate-950/90 border border-rose-400/50 text-[11px] font-bold text-rose-200">
                              <input
                                type="checkbox"
                                checked={Boolean(ln.anomaliaConfirmada)}
                                onChange={(e) =>
                                  updateLinea(ln._id, {
                                    anomaliaConfirmada: e.target.checked,
                                    incluir: e.target.checked ? true : false,
                                  })
                                }
                                className="w-3.5 h-3.5 accent-rose-500"
                              />
                              <span>Confirmar precio atípico</span>
                            </label>
                          </>
                        )}
                      </div>
                    )}

                    <div className="grid grid-cols-1 gap-2">
                      <div>
                        <span className="text-[10px] text-slate-400 uppercase font-bold block mb-0.5">SKU Interno</span>
                        <div className="flex items-center gap-1.5">
                          <SkuSearchSelect
                            value={ln.sku}
                            catalogo={catalogo}
                            isMissing={isMissing}
                            onChange={(sku, item) =>
                              updateLinea(ln._id, {
                                sku,
                                descripcion: ln.descripcion || item?.descripcion || '',
                              })
                            }
                          />
                          {isMissing && (
                            <button
                              type="button"
                              onClick={() => openNuevoSkuModal(ln)}
                              className="px-2.5 py-1.5 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-300 border border-emerald-500/45 text-[11px] font-bold flex items-center gap-1 shrink-0"
                            >
                              <PackagePlus className="w-3.5 h-3.5" />
                              <span>+ Catálogo</span>
                            </button>
                          )}
                        </div>
                      </div>

                      <input
                        type="text"
                        value={ln.descripcion}
                        onChange={(e) => updateLinea(ln._id, { descripcion: e.target.value })}
                        placeholder="Descripción"
                        className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-slate-100"
                      />

                      <div className={`grid ${isCompraMode ? 'grid-cols-3' : 'grid-cols-2'} gap-2`}>
                        <div>
                          <span className="text-[10px] text-slate-400 uppercase font-bold block mb-0.5">Cód. Prov.</span>
                          <input
                            type="text"
                            value={ln.codigo_proveedor}
                            onChange={(e) => updateLinea(ln._id, { codigo_proveedor: e.target.value })}
                            className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs font-mono text-slate-200"
                          />
                        </div>
                        {isCompraMode && (
                          <div>
                            <span className="text-[10px] text-sky-400 uppercase font-bold block mb-0.5">Cant. Recib.</span>
                            <input
                              type="number"
                              step="0.01"
                              min="0.01"
                              inputMode="decimal"
                              value={ln.cantidad}
                              onChange={(e) => updateLinea(ln._id, { cantidad: e.target.value })}
                              className={`w-full bg-slate-900 border rounded-lg px-2.5 py-1.5 text-xs font-mono font-bold ${
                                !(Number(ln.cantidad) > 0)
                                  ? 'border-rose-400 text-rose-300'
                                  : 'border-sky-500/50 text-sky-300'
                              }`}
                            />
                          </div>
                        )}
                        <div>
                          <span className="text-[10px] text-slate-400 uppercase font-bold block mb-0.5">
                            {isCompraMode ? 'Precio Pag. $' : 'Precio $'}
                          </span>
                          <input
                            type="number"
                            step="0.01"
                            min="0"
                            inputMode="decimal"
                            value={ln.ultimo_precio}
                            onChange={(e) => updateLinea(ln._id, { ultimo_precio: e.target.value })}
                            className={`w-full bg-slate-900 border rounded-lg px-2.5 py-1.5 text-xs font-mono text-amber-300 font-bold ${
                              missingPrice ? 'border-amber-400' : 'border-slate-700'
                            }`}
                          />
                        </div>
                      </div>

                      <div className="flex items-center justify-between pt-1 border-t border-slate-800/80">
                        <button
                          type="button"
                          onClick={() => updateLinea(ln._id, { incluye_iva: !ln.incluye_iva })}
                          className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border ${
                            ln.incluye_iva
                              ? 'bg-sky-500/15 text-sky-300 border-sky-500/40'
                              : 'bg-slate-800 text-slate-300 border-slate-700'
                          }`}
                        >
                          {ln.incluye_iva ? 'Incluye IVA' : 'Sin IVA'}
                        </button>
                        <div className="text-xs">
                          <span className="text-slate-400 mr-1">NETO S/IVA:</span>
                          <span className="font-mono font-black text-emerald-400">${neto.toFixed(2)}</span>
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Footer de acciones */}
        <div className="space-y-3 pt-3 border-t border-slate-800">
          {isCompraMode && lineas.length > 0 && (
            <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={actualizarPreciosTambien}
                onChange={(e) => setActualizarPreciosTambien(e.target.checked)}
                className="w-4 h-4 accent-emerald-500"
              />
              <span>
                Actualizar también precios en <span className="font-mono text-emerald-300">Precios_Proveedor</span> /{' '}
                <span className="font-mono text-sky-300">Metales_Precios_Ref</span>
              </span>
            </label>
          )}

          {invalidMarkedCount > 0 && (
            <div className="text-xs font-bold text-amber-300 flex items-center gap-1.5">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>
                Hay {invalidMarkedCount} fila(s) marcada(s) con SIN_MATCH, cantidad ≤ 0 o precio ≤ 0. Corrige o desmarca antes de guardar.
              </span>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="text-xs text-slate-400">
              {lineasSeleccionadas.length > 0 ? (
                isCompraMode ? (
                  <span>
                    <strong className="text-sky-400">{lineasSeleccionadas.length}</strong> ítem(s) listos para dar entrada en{' '}
                    <span className="font-mono text-slate-300">Compras</span> ({tallerDestino})
                  </span>
                ) : (
                  <span>
                    <strong className="text-emerald-400">{lineasSeleccionadas.length}</strong> precio(s) listos para actualizar en{' '}
                    <span className="font-mono text-slate-300">Precios_Proveedor</span>
                  </span>
                )
              ) : (
                <span>Sube un PDF o foto para extraer ítems con IA.</span>
              )}
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold cursor-pointer min-h-[42px]"
              >
                Cerrar
              </button>
              <button
                type="button"
                disabled={isBusy || lineasSeleccionadas.length === 0 || invalidMarkedCount > 0}
                onClick={handleAprobarYGuardar}
                className={`px-5 py-2 rounded-xl font-black text-xs flex items-center gap-2 cursor-pointer min-h-[42px] shadow-lg disabled:opacity-40 ${
                  isCompraMode
                    ? 'bg-sky-500 hover:bg-sky-400 text-slate-950 shadow-sky-500/20'
                    : 'bg-emerald-500 hover:bg-emerald-400 text-slate-950 shadow-emerald-500/20'
                }`}
              >
                {saving ? (
                  <RefreshCw className="w-4 h-4 animate-spin" />
                ) : isCompraMode ? (
                  <ShoppingCart className="w-4 h-4" />
                ) : (
                  <CheckCircle2 className="w-4 h-4" />
                )}
                <span>
                  {isCompraMode
                    ? `Registrar Entrada en Compras (${lineasSeleccionadas.length})`
                    : `Aprobar y Actualizar Precios (${lineasSeleccionadas.length})`}
                </span>
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Mini-Modal: Crear Artículo Nuevo en Catálogo Maestro (+ Catálogo) */}
      {nuevoSkuModal && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center p-3 bg-black/75 backdrop-blur-xs"
          onClick={() => !savingNewSku && setNuevoSkuModal(null)}
        >
          <form
            onSubmit={handleCrearArticuloCatalogo}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg bg-slate-900 border border-emerald-500/40 rounded-2xl shadow-2xl overflow-hidden"
          >
            <div className="px-5 py-3.5 border-b border-slate-800 bg-slate-950/80 flex items-center justify-between">
              <div className="flex items-center gap-2 text-sm font-black text-emerald-300">
                <PackagePlus className="w-4 h-4" />
                <span>Alta Rápida en Catálogo Maestro</span>
              </div>
              <button
                type="button"
                disabled={savingNewSku}
                onClick={() => setNuevoSkuModal(null)}
                className="p-1 text-slate-400 hover:text-slate-200 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-3 text-xs">
              {newSkuError && (
                <div className="p-2.5 rounded-lg bg-rose-500/15 border border-rose-500/40 text-rose-200 font-semibold">
                  {newSkuError}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-[11px] font-bold text-slate-400 uppercase block mb-1">Familia / Prefijo</label>
                  <select
                    value={nuevoSkuModal.prefijo}
                    onChange={(e) => handleChangeFamiliaModal(e.target.value)}
                    disabled={savingNewSku}
                    className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-2 text-xs text-slate-100"
                  >
                    {FAMILIAS_CATALOGO.map((f) => (
                      <option key={f.prefijo} value={f.prefijo}>
                        {f.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="text-[11px] font-bold text-slate-400 uppercase block mb-1">
                    SKU Sugerido {loadingNextSku && '(calculando…)'}
                  </label>
                  <input
                    type="text"
                    required
                    value={nuevoSkuModal.sku}
                    onChange={(e) => setNuevoSkuModal((prev) => ({ ...prev, sku: e.target.value.toUpperCase() }))}
                    placeholder="Ej. MET-012"
                    className="w-full bg-slate-950 border border-emerald-500/50 rounded-lg px-2.5 py-2 text-xs font-mono font-bold text-emerald-300"
                  />
                </div>
              </div>

              <div>
                <label className="text-[11px] font-bold text-slate-400 uppercase block mb-1">Descripción *</label>
                <input
                  type="text"
                  required
                  value={nuevoSkuModal.descripcion}
                  onChange={(e) => setNuevoSkuModal((prev) => ({ ...prev, descripcion: e.target.value }))}
                  placeholder="Ej. LAMINA 2X1"
                  className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-2 text-xs text-slate-100"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-[11px] font-bold text-slate-400 uppercase block mb-1">Categoría *</label>
                  <input
                    type="text"
                    required
                    value={nuevoSkuModal.categoria}
                    onChange={(e) => setNuevoSkuModal((prev) => ({ ...prev, categoria: e.target.value }))}
                    className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-2 text-xs text-slate-100"
                  />
                </div>
                <div>
                  <label className="text-[11px] font-bold text-slate-400 uppercase block mb-1">Unidad *</label>
                  <input
                    type="text"
                    list="dicorms-unidades-list"
                    required
                    value={nuevoSkuModal.unidad}
                    onChange={(e) => setNuevoSkuModal((prev) => ({ ...prev, unidad: e.target.value }))}
                    placeholder="barra 6 m, lámina, unidad..."
                    className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-2 text-xs text-slate-100"
                  />
                  <datalist id="dicorms-unidades-list">
                    {UNIDADES_COMUNES.map((u) => (
                      <option key={u} value={u} />
                    ))}
                  </datalist>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-[11px] font-bold text-slate-400 uppercase block mb-1">Proveedor Preferido</label>
                  <input
                    type="text"
                    value={nuevoSkuModal.proveedor_pref}
                    onChange={(e) => setNuevoSkuModal((prev) => ({ ...prev, proveedor_pref: e.target.value }))}
                    className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-2 text-xs text-slate-100"
                  />
                </div>
                <div>
                  <label className="text-[11px] font-bold text-slate-400 uppercase block mb-1">Cód. Proveedor</label>
                  <input
                    type="text"
                    value={nuevoSkuModal.sku_anterior}
                    onChange={(e) => setNuevoSkuModal((prev) => ({ ...prev, sku_anterior: e.target.value }))}
                    className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-2 text-xs font-mono text-slate-200"
                  />
                </div>
              </div>
            </div>

            <div className="px-5 py-3 border-t border-slate-800 bg-slate-950/60 flex items-center justify-end gap-2">
              <button
                type="button"
                disabled={savingNewSku}
                onClick={() => setNuevoSkuModal(null)}
                className="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={savingNewSku || loadingNextSku}
                className="px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-black flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                {savingNewSku ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
                <span>Crear SKU y Asignar</span>
              </button>
            </div>
          </form>
        </div>
      )}
    </Modal>
  );
}
