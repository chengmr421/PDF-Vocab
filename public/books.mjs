import {shelf, prefs, getPosition, lifetime, onPositionRemoved} from './reading-store.mjs';
import {createBookmarks} from './bookmarks.mjs';
import {createFolderPicker} from './folder-picker.mjs';
import {sampleName} from './pdf-document.mjs';
import {clearHistory} from './known-index.mjs';
import {studyStore} from './storage.mjs';

const $ = id => document.getElementById(id);
const kinds = {copy:'浏览器副本', link:'关联原文件', manual:'仅记位置'};
const supported = typeof window.showOpenFilePicker === 'function';
const modeInfo = {
  copy:'自动续读时打开本机浏览器保存的 PDF 副本。文件不上传。取消勾选不会移除已有副本。',
  link:'优先记住原文件的只读访问权限，不保存 PDF 副本。若授权到期，点击「允许读取并继续」即可重新授权。',
  manual:'当前浏览器无法关联原文件。关闭副本后只记住阅读位置和书签，下次需要重新选择文件。'
};

function element(tag, cls, value) {
  const node = document.createElement(tag);
  node.className = cls;
  if (value != null) node.textContent = value;
  return node;
}
function formatSize(size) {
  return size >= 1048576 ? (size / 1048576).toFixed(1) + ' MB' : Math.max(1,Math.round(size/1024)) + ' KB';
}

export function createBooks({reader, ask, toast, onShelfChange, onPreview}) {
  const marks = createBookmarks({reader, ask, toast, onPreview});
  const recent = $('history'), reconnect = $('reconnect');
  let serial = 0, pendingSave = Promise.resolve();
  const changes = typeof BroadcastChannel === 'function' ? new BroadcastChannel('pdf-vocab-reading') : null;
  function removedElsewhere(id, version) {
    const active = reader.current;
    if (id === active.id && (!version || version === active.lifetime)) {
      marks.close();
      reader.forgetPosition();
      badge('已移除');
      toast('其他页面已移除此阅读记录。仍可阅读，重新打开文件后可保存进度和书签。',true);
    }
    if (recent.open) list();
    onShelfChange?.();
  }
  changes?.addEventListener('message', e => {
    if (e.data.cleared) onShelfChange?.();
    else removedElsewhere(e.data.id,e.data.lifetime);
  });
  onPositionRemoved(removedElsewhere);
  let copies = prefs.get('copy') !== false;
  function syncMode(value) {
    copies = $('keep-copy').checked = $('save-copy').checked = value;
    $('save-info').textContent = modeInfo[value ? 'copy' : supported ? 'link' : 'manual'];
    $('open').title = '点击选择或拖入 PDF。' + $('save-info').textContent;
  }
  syncMode(copies);
  for (const key of ['keep-copy','save-copy']) {
    $(key).onchange = e => {
      syncMode(e.target.checked);
      if (!prefs.set('copy',copies)) toast('无法保存偏好，只在本次有效。',true);
      else if (!recent.open) toast(copies ? '新打开的 PDF 将在当前浏览器保存副本' :
        supported ? '新打开的 PDF 将直接关联原文件' : '新打开的 PDF 将只记住位置和书签');
    };
  }
  function badge(text) {
    $('file-kind').hidden = !text;
    $('file-kind').textContent = text || '';
  }
  async function sample(remember = true, target) {
    const ticket = ++serial;
    marks.close();
    const result = await reader.open(undefined,{returnPoint:target?.returnPoint});
    if (!result || ticket !== serial) return;
    badge('');
    if (remember) prefs.set('last',null);
    if (target && !target.returnPoint) reader.showSource(target,true);
    onShelfChange?.();
  }
  async function display(ticket, file, {handle, existing, copy=false, target} = {}) {
    if (ticket !== serial) return;
    marks.close();
    const fromCache = existing?.kind === 'copy';
    const result = await reader.open(file,{copy, cachedId:fromCache ? existing.id : '',
      expectedId:target?.bookId,returnPoint:target?.returnPoint});
    if (ticket !== serial || !result) return;
    if (result.mismatch) return promptAgain(target,null,'文件内容与收藏时不同。请选择原来的 PDF，改名不影响识别。',target);
    const {id, blob, filename, total} = result;
    if (target && !target.returnPoint) reader.showSource(target,true);
    const kind = fromCache || blob ? 'copy' : handle ? 'link' : 'manual';
    const info = {id, filename, total, kind, size:file.size, opened:Date.now()};
    badge('保存中…');
    // Never replace a good entry if decoding or a write fails. A handle
    // pointing at changed content represents a new document.
    pendingSave = (async () => {
      try {
        const version = existing?.id === id ? await shelf.touch(existing,info.opened)
          : await shelf.put(info,blob || handle);
        if (ticket !== serial) return;
        if (!version) return removedElsewhere(id);
        if (reader.current.id !== id) return;
        reader.trackPosition(id,version);
        marks.syncAvailability();
        badge(kinds[kind]);
        if (!prefs.set('last',id)) throw Error('无法保存索引');
        if (kind === 'manual') toast('已记住进度。浏览器未提供文件关联，下次需重新选择 PDF。',true);
        else if (existing && existing.id !== id) toast('原文件内容已改变。已作为新文档打开，旧书签和进度仍保留。');
      } catch {
        if (ticket !== serial) return;
        badge('未保存');
        toast('PDF 可正常阅读，但未能保存续读文件。请检查浏览器空间和存储权限。',true);
      }
    })();
    await pendingSave;
    onShelfChange?.();
    return id;
  }
  const folder = createFolderPicker({reader, toast,
    openFile:(file,handle) => display(++serial,file,{copy:copies,handle:copies ? null : handle})});
  $('open-folder').onclick = () => { marks.close(); folder.open(); };
  let fileTarget;
  function pickFile(target) {
    fileTarget = target;
    $('pdf-input').click();
  }
  async function choose(target) {
    if (copies || !supported) return pickFile(target);
    const ticket = ++serial;
    try {
      const [handle] = await window.showOpenFilePicker({
        multiple:false, types:[{description:'PDF 文档', accept:{'application/pdf':['.pdf']}}]
      });
      await display(ticket,await handle.getFile(),{handle,target});
    } catch (e) {
      if (e.name === 'AbortError' || ticket !== serial) return;
      toast('无法关联原文件，可使用普通文件选择方式。',true);
      pickFile(target);
    }
  }
  $('open').onclick = $('retry').onclick = () => choose();
  $('pdf-input').oncancel = () => { fileTarget = null; };
  $('pdf-input').onchange = e => {
    const file = e.target.files[0];
    const target = fileTarget;
    fileTarget = null;
    e.target.value = '';
    if (file) display(++serial,file,{copy:copies,target});
  };
  $('open-sample').onclick = () => { $('guide').close(); sample(); };

  document.addEventListener('dragover', e => {
    if (!e.dataTransfer.types.includes('Files')) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'copy';
    $('drop').hidden = false;
  });
  document.addEventListener('dragleave', e => { if (!e.relatedTarget) $('drop').hidden = true; });
  document.addEventListener('drop', async e => {
    $('drop').hidden = true;
    if (!e.dataTransfer.types.includes('Files')) return;
    e.preventDefault();
    if (document.querySelector('dialog[open]')) return;
    const file = e.dataTransfer.files[0], item = e.dataTransfer.items[0];
    const directory = item?.webkitGetAsEntry?.()?.isDirectory;
    const previous = serial, copy = copies;
    let handle;
    if (!copy || directory) {
      // Capture the handle inside the drop event, before DataTransfer is cleared.
      try { handle = await item?.getAsFileSystemHandle?.(); } catch {}
      if (serial !== previous || document.querySelector('dialog[open]')) return;
    }
    if (handle?.kind === 'directory') {
      marks.close();
      return folder.load(handle);
    }
    if (directory) return toast('请点击「打开文件夹」选择这个文件夹。',true);
    if (file) await display(++serial,file,{handle:handle?.kind === 'file' ? handle : null,copy});
  });

  async function promptAgain(meta,handle,message,target) {
    if (!reader.current.total) {
      const expected = serial + 1;
      await sample(false);
      if (serial !== expected) return;
    }
    if (recent.open || reconnect.open) return;
    const pos = target || getPosition(meta.id);
    $('resume-heading').textContent = target ? '打开生词原文' : '继续阅读';
    $('resume-file').textContent = meta.filename + (pos?.page ? ' · 第 ' + pos.page + ' 页' : '');
    $('resume-help').textContent = message;
    $('grant').hidden = !handle;
    $('grant').onclick = async () => {
      try {
        if (await handle.requestPermission({mode:'read'}) !== 'granted') {
          $('resume-help').textContent = '没有获得读取权限。可重新授权或重新选择 PDF。';
          return;
        }
        const file = await handle.getFile();
        if (!reconnect.open) return;
        reconnect.close();
        await display(++serial,file,{handle,existing:meta,target});
      } catch {
        $('grant').hidden = true;
        $('resume-help').textContent = '无法读取原文件，可能已移动或删除。请重新选择 PDF。';
      }
    };
    $('locate').onclick = () => { reconnect.close(); choose(target); };
    reconnect.showModal();
  }
  async function restore(meta,target) {
    const ticket = ++serial;
    try {
      const source = await shelf.source(meta.id);
      if (ticket !== serial) return;
      if (meta.kind === 'copy' && source instanceof Blob) {
        const file = new File([source],meta.filename,{type:'application/pdf'});
        return display(ticket,file,{existing:meta,target});
      }
      if (meta.kind === 'link' && source?.getFile) {
        const permission = await source.queryPermission({mode:'read'});
        if (ticket !== serial) return;
        if (permission !== 'granted') return promptAgain(meta,source,target
          ? '允许读取原文件后，将定位到收藏的原句。'
          : '浏览器需要你确认读取原文件。允许后将回到上次的阅读位置。',target);
        return display(ticket,await source.getFile(),{handle:source,existing:meta,target});
      }
      return promptAgain(meta,null,'本机只保留了阅读进度和书签。请重新选择同一份 PDF 继续阅读。',target);
    } catch {
      if (ticket === serial) return promptAgain(meta,null,'无法读取原 PDF。原文件可能已移动或删除。请重新选择文件。',target);
    }
  }

  async function follow(item) {
    if (reader.loading) return toast('PDF 正在打开，请稍后再试。');
    marks.close();
    const id = item.bookId;
    let meta;
    const previous = serial;
    await pendingSave;
    if (previous !== serial) return;
    const ticket = ++serial;
    if (id && id === reader.current.id) return reader.showSource(item);
    if (id === 'sample') return sample(true,item);
    try {
      if (id) meta = await shelf.get(id);
      else {
        // A filename alone can't disambiguate two editions of the same book.
        const docs = (await shelf.list()).filter(doc => doc.filename === item.filename);
        if (item.filename === sampleName) docs.push({id:'sample'});
        if (ticket !== serial) return;
        if (docs.length > 1) return promptAgain(item,null,'有多本同名 PDF。此收藏只记录了文件名，请选择对应原件。',item);
        meta = docs[0];
        if (meta?.id === 'sample') return sample(true,item);
        if (reader.current.filename === item.filename && (!meta || meta.id === reader.current.id)) {
          return reader.showSource(item);
        }
      }
    } catch { /* The user can still locate a local file without a saved copy. */ }
    if (ticket !== serial) return;
    if (meta) return restore(meta,item);
    return promptAgain(item,null,'没有可用的浏览器副本或文件关联。请选择原 PDF，打开后将定位到收藏位置。',item);
  }

  async function clean(matchesBook,options) {
    try {
      await clearHistory(matchesBook,options);
      changes?.postMessage({cleared:true});
      toast(matchesBook ? '已清理对应书籍的查词和章节记录' : '已清除全部查词记录');
    } catch {
      toast('部分记录可能仍在。请检查浏览器存储权限，再从「最近阅读」重试清理。',true);
    } finally {
      onShelfChange?.();
    }
  }
  $('clear-removed').onclick = () => ask('清理已移除书籍的记录',
    '永久清除已移除书籍的查词记录、章节统计、分章设置和旧记录关联。同时移除所有已无查词记录的忽略词。保留其他书籍和手动查询仍在用的忽略设置、生词、原句、来源和复习进度。此操作无法撤销。',
    '确认清理',async () => {
      await pendingSave;
      const keep = new Set((await shelf.list()).map(doc => doc.id));
      keep.add('sample');
      await clean(id => !keep.has(id),{pruneOrphans:true});
    });
  $('clear-ignored').onclick = () => ask('清空查词忽略列表',
    '清空所有书籍和手动查询共用的忽略列表，包括旧版遗留的忽略词。被忽略的查词记录将重新显示。保留查词记录、预习排除项、生词和复习进度。此操作无法撤销。',
    '确认清空',async () => {
      await studyStore.clearIgnored();
      changes?.postMessage({cleared:true});
      toast('已清空查词忽略列表');
    });
  $('clear-lookups').onclick = () => ask('清除全部查词记录',
    '永久清除所有书籍及手动查询的词语、位置、次数、日期和查词忽略列表。查词计数将重新开始。保留生词、章节统计、复习进度和自测结果。此操作无法撤销。',
    '确认清除',() => clean());

  async function list() {
    await pendingSave;
    const target = $('recent-list');
    let docs;
    try { docs = await shelf.list(); }
    catch { target.textContent = '无法读取最近文档，请检查浏览器存储权限。'; return; }
    target.replaceChildren();
    if (!docs.length) {
      target.append(element('p','jump-empty','还没有阅读记录。打开或拖入一份 PDF 后，可在这里继续阅读。'));
      return;
    }
    for (const meta of docs.sort((a,b) => b.opened - a.opened)) {
      const {id, filename, total, kind, size} = meta;
      const pos = getPosition(id);
      const current = id === reader.current.id;
      const row = element('div','recent-row' + (current ? ' is-current' : ''));
      const button = element('button','recent-open');
      button.title = filename;
      const title = element('strong','recent-name', filename);
      const line = element('span','recent-page', (current?'正在阅读 · ':'') + '第 ' + (pos?.page || 1) + ' / ' +
        total + ' 页　·　' + kinds[kind] + '　·　' + formatSize(size));
      const bar = document.createElement('progress');
      bar.max = total;
      bar.value = Math.min(total,pos?.page || 1);
      button.append(title,line,bar);
      button.onclick = () => {
        recent.close();
        if (id !== reader.current.id) restore(meta);
      };
      const remove = element('button','icon recent-remove');
      remove.setAttribute('aria-label','移除 ' + filename);
      remove.title = '移除这份文档的阅读数据';
      remove.innerHTML = '<svg><use href="./assets/icons.svg#trash"/></svg>';
      remove.onclick = () => ask('移除阅读记录','将移除「' + filename +
        '」在此浏览器中的副本或关联、阅读进度和个人书签。磁盘原件、生词及其原句和来源会保留。默认保留查词和章节记录。','确认移除',async erase => {
        if (!await shelf.remove(meta)) {
          toast('阅读记录已在其他页面更改，请核对最新列表。',true);
          return list();
        }
        const pos = getPosition(id);
        if (!pos || lifetime(pos) === lifetime(meta)) {
          prefs.set('position:' + id,null);
          if (prefs.get('last') === id) prefs.set('last',null);
        }
        changes?.postMessage({id,lifetime:lifetime(meta)});
        if (id === reader.current.id && lifetime(meta) === reader.current.lifetime) {
          reader.forgetPosition();
          await sample(false);
        }
        if (erase) await clean(book => book === id);
        else onShelfChange?.();
        await list();
      },'同时清除本书的查词记录、章节统计、分章设置、旧记录关联和仅在本书查过的词的忽略设置。其他书籍或手动查询仍在用的忽略设置会保留（无法撤销）');
      row.append(button,remove);
      target.append(row);
    }
  }
  $('recent').onclick = $('file-kind').onclick = () => {
    marks.close();
    recent.showModal();
    list();
  };
  async function start() {
    const id = prefs.get('last'), ticket = serial;
    if (id) {
      try {
        const meta = await shelf.get(id);
        if (ticket !== serial) return;
        if (meta) return restore(meta);
        prefs.set('last',null);
      } catch { toast('无法读取上次的文档。请检查浏览器存储权限。',true); }
    }
    if (serial === ticket) await sample(false);
  }
  return {start,follow};
}
