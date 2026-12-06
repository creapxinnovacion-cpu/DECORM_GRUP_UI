import { jsPDF } from 'jspdf';

export const CAPA_FILTROS_EXPORT = [
  {
    id: 'TODOS',
    label: 'Todos',
    short: 'Todos',
    pdfTitle: 'REQUERIMIENTO DE MATERIALES',
    fileTag: 'Materiales',
  },
  {
    id: 'MET',
    label: 'Metales (MET)',
    short: 'Metales',
    pdfTitle: 'REQUERIMIENTO DE METALES',
    fileTag: 'Metales',
  },
  {
    id: 'HER',
    label: 'Herrajes (HER)',
    short: 'Herrajes',
    pdfTitle: 'REQUERIMIENTO DE HERRAJES',
    fileTag: 'Herrajes',
  },
  {
    id: 'PIN',
    label: 'Pintura (PIN)',
    short: 'Pintura',
    pdfTitle: 'REQUERIMIENTO DE PINTURA',
    fileTag: 'Pintura',
  },
];

export function getCapaFiltroMeta(filtroId = 'TODOS') {
  const key = String(filtroId || 'TODOS').toUpperCase();
  return CAPA_FILTROS_EXPORT.find((c) => c.id === key) || CAPA_FILTROS_EXPORT[0];
}

export function normalizarCapaExport(capaRaw, skuRaw) {
  const c = String(capaRaw || '').trim().toUpperCase();
  if (c === 'METAL' || c === 'HERRAJE' || c === 'PINTURA_ESPECIAL') return c;
  const s = String(skuRaw || '').trim().toUpperCase();
  if (s.startsWith('HER-')) return 'HERRAJE';
  if (s.startsWith('PIN-')) return 'PINTURA_ESPECIAL';
  return 'METAL';
}

export function matchesCapaFiltro(item, filtroId = 'TODOS') {
  const key = String(filtroId || 'TODOS').toUpperCase();
  if (key === 'TODOS') return true;
  const capa = normalizarCapaExport(item?.capa, item?.sku);
  if (key === 'MET') return capa === 'METAL';
  if (key === 'HER') return capa === 'HERRAJE';
  if (key === 'PIN') return capa === 'PINTURA_ESPECIAL';
  return true;
}

export function getCapaBadgeExport(capaRaw, skuRaw) {
  const capa = normalizarCapaExport(capaRaw, skuRaw);
  if (capa === 'HERRAJE') {
    return {
      code: 'HER',
      label: 'Herraje',
      cls: 'bg-violet-500/15 text-violet-300 border-violet-500/35',
    };
  }
  if (capa === 'PINTURA_ESPECIAL') {
    return {
      code: 'PIN',
      label: 'Pintura',
      cls: 'bg-cyan-500/15 text-cyan-300 border-cyan-500/35',
    };
  }
  return {
    code: 'MET',
    label: 'Metal',
    cls: 'bg-amber-500/15 text-amber-300 border-amber-500/35',
  };
}

export function calcularTotalesPorUnidad(rows = [], qtyKey = 'total') {
  return (rows || []).reduce((acc, r) => {
    const u = String(r.unidad || 'unidad').trim() || 'unidad';
    const qty = Number(r[qtyKey] ?? r.cantidad ?? r.total ?? 0) || 0;
    acc[u] = Math.round(((acc[u] || 0) + qty) * 100) / 100;
    return acc;
  }, {});
}

export function formatResumenUnidades(mapObj) {
  const entries = Object.entries(mapObj || {}).filter(([, v]) => Number(v) > 0);
  if (!entries.length) return 'Sin líneas';
  return entries
    .map(([u, v]) => `${Number(Number(v).toFixed(2))} ${u}`)
    .join(' · ');
}

function getPorPuertaObj(fila) {
  return fila?.por_puerta || fila?.porPuerta || {};
}

export function buildWhatsAppMateriales({
  mode = 'CONSOLIDADO',
  pedidoId = '',
  puertaInfo = null,
  puertasIds = [],
  filasIndividual = [],
  filasConsolidado = [],
  totalesUnidad = {},
  capaFiltro = 'TODOS',
}) {
  const meta = getCapaFiltroMeta(capaFiltro);
  const filtroTag = meta.id !== 'TODOS' ? `\nFiltro de capa: *${meta.label}*` : '';
  const pedidoTag = pedidoId ? ` (${pedidoId})` : '';

  if (mode === 'INDIVIDUAL' && puertaInfo) {
    const pid = puertaInfo.puerta_id || puertaInfo.sku_puerta || puertasIds[0] || '';
    const header =
      `*${meta.pdfTitle}${pedidoTag} — ${pid}${puertaInfo.cliente ? ` (${puertaInfo.cliente})` : ''}*\n` +
      `Estado: ${puertaInfo.estado || '-'} | Taller: ${puertaInfo.taller || '-'} | Medidas: ${puertaInfo.medidas || '-'}` +
      `${filtroTag}\n`;

    const body = (filasIndividual || [])
      .map((l) => {
        const conf = String(l.confirmada || '').toUpperCase() === 'SI';
        return `• *${l.sku || 'NUEVO'}* · ${l.material}: *${l.cantidad} ${l.unidad}*${
          l.uso ? ` [${l.uso}]` : ''
        }${!conf ? ' _(Por confirmar)_' : ''}${l.nota ? ` — ${l.nota}` : ''}`;
      })
      .join('\n');

    return `${header}\n${body}\n\n*Resumen por unidad:* ${formatResumenUnidades(totalesUnidad)}`;
  }

  const header =
    `*${meta.pdfTitle} CONSOLIDADO${pedidoTag} (${puertasIds.length} puerta${
      puertasIds.length === 1 ? '' : 's'
    }: ${puertasIds.join(', ')})*${filtroTag}\n`;

  const body = (filasConsolidado || [])
    .map((f) => {
      const total = Number(f.total || 0);
      const conf = Number(f.confirmado || 0);
      const falta = Math.max(0, Math.round((total - conf) * 100) / 100);
      const desglose = Object.entries(getPorPuertaObj(f))
        .filter(([, q]) => Number(q) > 0)
        .map(([pid, q]) => `${pid}: ${q}`)
        .join(', ');
      return `• *${f.sku || 'NUEVO'}* · ${f.material}: *${total} ${f.unidad}*${
        falta > 0 ? ` _(confirmado ${conf}, falta ${falta})_` : ''
      }${desglose ? ` [${desglose}]` : ''}`;
    })
    .join('\n');

  return `${header}\n${body}\n\n*Resumen por unidad:* ${formatResumenUnidades(totalesUnidad)}`;
}

export function buildTsvMateriales({
  mode = 'CONSOLIDADO',
  puertasIds = [],
  filasIndividual = [],
  filasConsolidado = [],
}) {
  if (mode === 'INDIVIDUAL') {
    const rows = [
      ['SKU', 'Capa', 'Material', 'Cantidad', 'Unidad', 'Uso', 'Confirmada', 'Nota'].join('\t'),
      ...(filasIndividual || []).map((l) =>
        [
          l.sku || 'NUEVO',
          getCapaBadgeExport(l.capa, l.sku).label,
          l.material || '',
          l.cantidad ?? 0,
          l.unidad || '',
          l.uso || '',
          l.confirmada || 'NO',
          l.nota || '',
        ].join('\t')
      ),
    ];
    return rows.join('\n');
  }

  const rows = [
    ['SKU', 'Capa', 'Material', ...puertasIds, 'Total', 'Confirmado', 'Falta', 'Unidad'].join('\t'),
    ...(filasConsolidado || []).map((f) => {
      const porP = getPorPuertaObj(f);
      const total = Number(f.total || 0);
      const conf = Number(f.confirmado || 0);
      const falta = Math.max(0, Math.round((total - conf) * 100) / 100);
      return [
        f.sku || 'NUEVO',
        getCapaBadgeExport(f.capa, f.sku).label,
        f.material || '',
        ...puertasIds.map((pid) => porP[pid] || 0),
        total,
        conf,
        falta,
        f.unidad || '',
      ].join('\t');
    }),
  ];
  return rows.join('\n');
}

export function downloadCsvMateriales({
  pedidoId = `PMT-${new Date().toISOString().slice(0, 10)}`,
  mode = 'CONSOLIDADO',
  puertasIds = [],
  filasIndividual = [],
  filasConsolidado = [],
  capaFiltro = 'TODOS',
}) {
  const meta = getCapaFiltroMeta(capaFiltro);
  const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  let csvRows = [];

  if (mode === 'INDIVIDUAL') {
    csvRows = [
      ['Pedido', 'Puerta', 'Capa', 'SKU', 'Material', 'Cantidad', 'Unidad', 'Uso', 'Confirmada', 'Nota']
        .map(esc)
        .join(','),
      ...(filasIndividual || []).map((l) =>
        [
          pedidoId,
          l.puerta_id || puertasIds[0] || '',
          getCapaBadgeExport(l.capa, l.sku).label,
          l.sku || 'NUEVO',
          l.material || '',
          l.cantidad ?? 0,
          l.unidad || '',
          l.uso || '',
          l.confirmada || 'NO',
          l.nota || '',
        ]
          .map(esc)
          .join(',')
      ),
    ];
  } else {
    csvRows = [
      ['Pedido', 'Capa', 'SKU', 'Material', ...puertasIds, 'Total', 'Confirmado', 'Falta', 'Unidad']
        .map(esc)
        .join(','),
      ...(filasConsolidado || []).map((f) => {
        const porP = getPorPuertaObj(f);
        const total = Number(f.total || 0);
        const conf = Number(f.confirmado || 0);
        const falta = Math.max(0, Math.round((total - conf) * 100) / 100);
        return [
          pedidoId,
          getCapaBadgeExport(f.capa, f.sku).label,
          f.sku || 'NUEVO',
          f.material || '',
          ...puertasIds.map((pid) => porP[pid] || 0),
          total,
          conf,
          falta,
          f.unidad || '',
        ]
          .map(esc)
          .join(',');
      }),
    ];
  }

  const blob = new Blob(['\uFEFF' + csvRows.join('\n')], {
    type: 'text/csv;charset=utf-8;',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${pedidoId}_${meta.fileTag}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

/**
 * Generador PDF con salto de línea automático (splitTextToSize) para evitar recortes
 * en descripciones largas de herrajes, metales y notas técnicas.
 */
export function downloadPdfMateriales({
  pedidoId = `PMT-${new Date().toISOString().slice(0, 10)}`,
  mode = 'CONSOLIDADO',
  puertaInfo = null,
  puertasIds = [],
  filasIndividual = [],
  filasConsolidado = [],
  totalesUnidad = {},
  capaFiltro = 'TODOS',
  fechaTexto = '',
}) {
  const meta = getCapaFiltroMeta(capaFiltro);
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'letter' });
  const left = 14;
  const right = 202;
  const contentW = right - left; // 188 mm

  // Columnas con anchos seguros (sin solapamiento ni recorte)
  const colSkuX = 14;
  const colMatX = 37;
  const colMatW = 95; // 37..132 mm (soporta descripciones largas multi-línea)
  const colTotX = 149; // right-aligned
  const colConfX = 165; // right-aligned
  const colUniX = 169;
  const colUniW = 33; // 169..202 mm

  let y = 16;

  // Título principal
  doc.setFontSize(13);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(15, 23, 42);
  const titleLines = doc.splitTextToSize(`GRUPO DECORM — ${pedidoId} (${meta.pdfTitle})`, contentW);
  doc.text(titleLines, left, y);
  y += titleLines.length * 5.5 + 1.5;

  // Metadatos del encabezado (con salto de línea automático)
  doc.setFontSize(9);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(51, 65, 85);

  const metaLine1 = `Tipo: ${mode}  |  Filtro de capa: ${meta.label}  |  Fecha: ${
    fechaTexto || new Date().toLocaleString('es-SV')
  }`;
  const m1Lines = doc.splitTextToSize(metaLine1, contentW);
  doc.text(m1Lines, left, y);
  y += m1Lines.length * 4.3;

  const puertasLine = `Puertas (${puertasIds.length}): ${puertasIds.join(', ')}`;
  const pLines = doc.splitTextToSize(puertasLine, contentW);
  doc.text(pLines, left, y);
  y += pLines.length * 4.3;

  if (mode === 'INDIVIDUAL' && puertaInfo) {
    const infoStr = [
      puertaInfo.cliente ? `Cliente: ${puertaInfo.cliente}` : '',
      puertaInfo.modelo ? `Modelo: ${puertaInfo.modelo}` : '',
      puertaInfo.taller ? `Taller: ${puertaInfo.taller}` : '',
      puertaInfo.medidas ? `Medidas: ${puertaInfo.medidas}` : '',
    ]
      .filter(Boolean)
      .join('  |  ');
    if (infoStr) {
      const iLines = doc.splitTextToSize(infoStr, contentW);
      doc.text(iLines, left, y);
      y += iLines.length * 4.3;
    }
  }

  y += 3;

  const drawTableHeader = () => {
    doc.setFillColor(241, 245, 249);
    doc.rect(left, y - 4.2, contentW, 6.8, 'F');
    doc.setFontSize(8.5);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(15, 23, 42);
    doc.text('SKU', colSkuX + 1, y);
    doc.text('Material / Especificación', colMatX, y);
    doc.text('Total', colTotX, y, { align: 'right' });
    doc.text('Conf.', colConfX, y, { align: 'right' });
    doc.text('Unidad', colUniX, y);
    doc.setDrawColor(148, 163, 184);
    doc.line(left, y + 2.6, right, y + 2.6);
    y += 6.5;
  };

  drawTableHeader();

  const rowsPrint =
    mode === 'INDIVIDUAL'
      ? (filasIndividual || []).map((l) => ({
          sku: String(l.sku || 'NUEVO'),
          material: `${l.material || ''}${l.uso ? ` [${l.uso}]` : ''}`,
          subtexto: l.nota ? `Nota: ${l.nota}` : '',
          total: Number(l.cantidad || 0),
          confirmado: String(l.confirmada || '').toUpperCase() === 'SI' ? Number(l.cantidad || 0) : 0,
          unidad: String(l.unidad || ''),
        }))
      : (filasConsolidado || []).map((f) => {
          const porP = getPorPuertaObj(f);
          const desglose = Object.entries(porP)
            .filter(([, q]) => Number(q) > 0)
            .map(([pid, q]) => `${pid} (${q})`)
            .join(', ');
          return {
            sku: String(f.sku || 'NUEVO'),
            material: String(f.material || ''),
            subtexto: desglose ? `Puertas: ${desglose}` : '',
            total: Number(f.total || 0),
            confirmado: Number(f.confirmado || 0),
            unidad: String(f.unidad || ''),
          };
        });

  rowsPrint.forEach((f) => {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.8);
    const matLines = doc.splitTextToSize(f.material || '-', colMatW);
    const uniLines = doc.splitTextToSize(f.unidad || '-', colUniW);
    const skuLines = doc.splitTextToSize(f.sku || 'NUEVO', 21);

    let subLines = [];
    if (f.subtexto) {
      doc.setFontSize(7.6);
      subLines = doc.splitTextToSize(f.subtexto, colMatW);
    }

    const mainLineCount = Math.max(matLines.length, uniLines.length, skuLines.length, 1);
    const rowHeight = mainLineCount * 4.2 + (subLines.length > 0 ? subLines.length * 3.5 + 0.8 : 0) + 2.2;

    // Salto de página limpio si la fila completa no cabe
    if (y + rowHeight > 256) {
      doc.addPage();
      y = 18;
      drawTableHeader();
    }

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.4);
    doc.setTextColor(30, 41, 59);
    doc.text(skuLines, colSkuX + 1, y);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.8);
    doc.setTextColor(15, 23, 42);
    doc.text(matLines, colMatX, y);

    doc.setFont('helvetica', 'bold');
    doc.text(String(f.total), colTotX, y, { align: 'right' });

    doc.setFont('helvetica', 'normal');
    doc.setTextColor(f.confirmado < f.total ? 180 : 15, f.confirmado < f.total ? 83 : 23, f.confirmado < f.total ? 9 : 42);
    doc.text(String(f.confirmado), colConfX, y, { align: 'right' });

    doc.setTextColor(51, 65, 85);
    doc.text(uniLines, colUniX, y);

    if (subLines.length > 0) {
      const subY = y + matLines.length * 4.2 + 0.4;
      doc.setFontSize(7.6);
      doc.setTextColor(100, 116, 139);
      doc.text(subLines, colMatX, subY);
    }

    const lineY = y + rowHeight - 2.6;
    doc.setDrawColor(226, 232, 240);
    doc.line(left, lineY, right, lineY);
    y += rowHeight;
  });

  // Resumen por unidad al pie
  if (y + 18 > 265) {
    doc.addPage();
    y = 20;
  }
  y += 2;
  doc.setDrawColor(100, 116, 139);
  doc.line(left, y, right, y);
  y += 5.5;

  doc.setFontSize(9.5);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(15, 23, 42);
  const resText = `Resumen por unidad: ${formatResumenUnidades(totalesUnidad)}`;
  const resLines = doc.splitTextToSize(resText, contentW);
  doc.text(resLines, left, y);

  // Pie de página con numeración y sello de no-inventario
  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    doc.setFontSize(7.5);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(100, 116, 139);
    doc.text(
      'Grupo Decorm · Documento de planeación y requerimiento (no genera salida de inventario)',
      left,
      270
    );
    doc.text(`Página ${p} de ${totalPages}`, right, 270, { align: 'right' });
  }

  doc.save(`${pedidoId}_${meta.fileTag}.pdf`);
}
