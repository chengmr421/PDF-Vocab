import {recordsCsv} from './core.mjs';

export function download(name, text) {
  const url = URL.createObjectURL(new Blob([text], {type:'text/csv;charset=utf-8'}));
  const link = document.createElement('a');
  link.download = name;
  link.href = url;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}

export function exportWords(items) {
  if (!items.length) return;
  const now = new Date();
  const date = [now.getFullYear(), now.getMonth() + 1, now.getDate()].map(x => String(x).padStart(2, '0')).join('-');
  download('PDF生词本-' + date + '.csv', recordsCsv(items));
}
