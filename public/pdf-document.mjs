import {getDocument,GlobalWorkerOptions} from './vendor/pdfjs/build/pdf.min.mjs';
import {chapterIndex} from './chapters.mjs';
import {shelf} from './reading-store.mjs';

export {TextLayer} from './vendor/pdfjs/build/pdf.min.mjs';
export const sampleName = 'The Language of Trees.pdf';
const vendor = new URL('./vendor/pdfjs/',import.meta.url).href;
GlobalWorkerOptions.workerSrc = vendor + 'build/pdf.worker.min.mjs';

export function pdfTask(data) {
  return getDocument({
    data, cMapUrl:vendor + 'cmaps/', cMapPacked:true, wasmUrl:vendor + 'wasm/',
    iccUrl:vendor + 'iccs/', standardFontDataUrl:vendor + 'standard_fonts/',
    useWorkerFetch:true, useSystemFonts:false, enableXfa:false, isEvalSupported:false
  });
}

export async function resolveDestination(doc,dest) {
  if (typeof dest === 'string') dest = await doc.getDestination(dest);
  if (!Array.isArray(dest) || dest[0] == null) throw Error('无效目标');
  const ref = dest[0];
  const n = 1 + (Number.isInteger(ref) ? ref : await doc.getPageIndex(ref));
  if (!Number.isInteger(n) || n < 1 || n > doc.numPages) throw Error('未知页码');
  return {dest,n};
}

export function readChapters(doc,active) {
  return chapterIndex(doc.getOutline(),dest => resolveDestination(doc,dest),active);
}

// Filters may be used in a standalone tab before a book has been reopened.
// Only inspect an existing browser copy. Never request a file grant or password.
export async function cachedChapters(id) {
  const source = id === 'sample' ? await fetch('./assets/sample.pdf').then(r => r.blob()) : await shelf.source(id);
  if (!(source instanceof Blob)) return [];
  const task = pdfTask(await source.arrayBuffer());
  try { return await readChapters(await task.promise,() => true); }
  finally { await task.destroy(); }
}
