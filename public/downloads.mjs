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

export function exportWords(items,subset = false) {
  chooseCsv(items,subset ? '筛选结果' : '全部',
    '完整记录另含全部释义、原句、PDF 文件名和页码，即使已隐藏释义。公开分享前请核对原文和词典的授权与署名。',
    date => download((subset ? 'PDF生词本-筛选-' : 'PDF生词本-') + date + '.csv',recordsCsv(items)));
}

export function chooseCsv(items,scope,notice,full) {
  if (!items.length) return;
  const dialog = document.createElement('dialog');
  dialog.className = 'sheet csv-options';
  dialog.setAttribute('aria-labelledby','csv-heading');
  dialog.innerHTML = `
    <div class="sheet-heading"><h2 id="csv-heading"></h2>
      <button type="button" class="icon" aria-label="取消导出"><svg aria-hidden="true"><use href="./assets/icons.svg#close"/></svg></button>
    </div>
    <div class="dialog-content">
      <p>分享前请检查单词和短语本身是否含有私人信息。</p>
      <button type="button" class="primary" id="csv-terms" autofocus>仅导出单词和短语</button>
      <p id="csv-notice"></p>
      <button type="button" class="secondary" id="csv-full">导出完整记录</button>
    </div>`;
  dialog.querySelector('h2').textContent = '导出 CSV · ' + scope + ' ' + items.length + ' 条';
  dialog.querySelector('#csv-notice').textContent = notice;
  function save(wordsOnly) {
    const now = new Date();
    const date = [now.getFullYear(), now.getMonth() + 1, now.getDate()].map(x => String(x).padStart(2, '0')).join('-');
    dialog.close();
    if (wordsOnly) download('PDF生词本-仅词条-' + date + '.csv',recordsCsv(items,true));
    else full(date);
  }
  dialog.querySelector('.icon').onclick = () => dialog.close();
  dialog.querySelector('#csv-terms').onclick = () => save(true);
  dialog.querySelector('#csv-full').onclick = () => save(false);
  dialog.onclose = () => dialog.remove();
  document.body.append(dialog);
  dialog.showModal();
}
