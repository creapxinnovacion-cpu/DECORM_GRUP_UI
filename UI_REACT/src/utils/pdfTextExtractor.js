import * as pdfjsLib from 'pdfjs-dist';
import workerSrc from 'pdfjs-dist/build/pdf.worker.min.mjs?url';

pdfjsLib.GlobalWorkerOptions.workerSrc = workerSrc;

/**
 * Extrae el texto completo de todas las páginas de un archivo PDF en el navegador
 * usando pdfjs-dist (sin subir binarios ni requerir Drive/OCR externo).
 */
export async function extractPdfTextFromFile(file) {
  if (!file) {
    throw new Error('Debe seleccionar un archivo PDF.');
  }
  const arrayBuffer = await file.arrayBuffer();
  const loadingTask = pdfjsLib.getDocument({ data: arrayBuffer });
  const pdf = await loadingTask.promise;

  const pageBlocks = [];
  for (let pageNum = 1; pageNum <= pdf.numPages; pageNum++) {
    const page = await pdf.getPage(pageNum);
    const content = await page.getTextContent();

    let lastY = null;
    const lines = [];
    let currentLine = [];

    for (const item of content.items || []) {
      const str = typeof item.str === 'string' ? item.str : '';
      const y = Array.isArray(item.transform) ? Math.round(item.transform[5]) : null;
      if (lastY !== null && y !== null && Math.abs(y - lastY) > 4) {
        if (currentLine.length) {
          lines.push(currentLine.join(' ').replace(/\s+/g, ' ').trim());
          currentLine = [];
        }
      }
      if (str.trim()) currentLine.push(str.trim());
      if (y !== null) lastY = y;
    }
    if (currentLine.length) {
      lines.push(currentLine.join(' ').replace(/\s+/g, ' ').trim());
    }

    const pageText = lines.filter(Boolean).join('\n');
    pageBlocks.push(`--- PÁGINA ${pageNum} ---\n${pageText}`);
  }

  const fullText = pageBlocks.join('\n\n').trim();
  return {
    text: fullText,
    numPages: pdf.numPages,
    hasText: fullText.replace(/---\s*PÁGINA\s*\d+\s*---/g, '').trim().length > 0,
  };
}
