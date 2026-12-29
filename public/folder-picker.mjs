const $ = id => document.getElementById(id);
const byName = new Intl.Collator('zh-CN',{numeric:true,sensitivity:'base'});
const isPdf = name => /\.pdf$/i.test(name);

// Keep only names and handles while browsing. getFile() can be costly for
// cloud-backed folders and is only needed for the PDF the reader selects.
async function scan(directory,active) {
  const entries = [];
  let skipped = false;
  async function visit(dir,path) {
    for await (const handle of dir.values()) {
      if (!active()) return;
      if (handle.kind === 'directory') {
        try { await visit(handle,path + handle.name + '/'); }
        catch { skipped = true; }
      } else if (isPdf(handle.name)) {
        entries.push({name:handle.name,path,handle});
      }
    }
  }
  await visit(directory,'');
  return {name:directory.name,directory,entries,skipped};
}

// The directory input returns paths relative to the parent of the chosen folder.
function fromFiles(files) {
  const name = files[0]?.webkitRelativePath.split('/')[0] || '所选文件夹';
  const entries = [];
  for (const file of files) {
    if (!isPdf(file.name)) continue;
    const path = file.webkitRelativePath.slice(name.length+1,-file.name.length);
    entries.push({name:file.name,path,file});
  }
  return {name,entries};
}

export function createFolderPicker({reader,toast,openFile}) {
  const dialog = $('folder-dialog'), input = $('folder-input'), search = $('folder-query');
  const list = $('folder-list'), refresh = $('refresh-folder'), status = $('folder-status');
  let folder, current, matches = [], shown = 0, request = 0;

  async function select(entry) {
    const ticket = ++request;
    let file;
    try { file = entry.file || await entry.handle.getFile(); }
    catch {
      if (ticket === request && dialog.open) status.textContent = '无法读取这份 PDF。请检查文件是否已移动，或重新选择文件夹。';
      return;
    }
    if (ticket !== request || !dialog.open) return;
    dialog.close();
    const selectedFolder = folder;
    const id = await openFile(file,entry.handle);
    if (id && folder === selectedFolder) current = {id,path:entry.path + entry.name};
  }
  function appendRows() {
    const fragment = document.createDocumentFragment();
    const limit = Math.min(shown+80,matches.length);
    for (; shown < limit; ++shown) {
      const entry = matches[shown];
      const row = $('folder-item').content.firstElementChild.cloneNode(true);
      row.querySelector('.folder-name').textContent = entry.name;
      row.querySelector('.folder-path').textContent = entry.path.slice(0,-1);
      row.title = entry.path + entry.name;
      if (row.title === current?.path && current.id === reader.current.id) row.setAttribute('aria-current','true');
      row.onclick = () => select(entry);
      fragment.append(row);
    }
    list.append(fragment);
  }
  function filter() {
    const query = search.value.trim().toLowerCase();
    matches = query ? folder.entries.filter(item => (item.path + item.name).toLowerCase().includes(query)) : folder.entries;
    status.textContent = folder.skipped ? '部分子文件夹无法读取，仅显示可访问的 PDF。' : '';
    $('folder-count').textContent = (query ? matches.length + ' / ' : '') + folder.entries.length + ' 份 PDF';
    list.replaceChildren();
    shown = list.scrollTop = 0;
    if (matches.length) appendRows();
    else {
      const empty = document.createElement('p');
      empty.className = 'jump-empty';
      empty.textContent = folder.entries.length ? '没有匹配的 PDF，请换个关键词。' : '在文件夹及其子文件夹中没有找到 PDF。';
      list.append(empty);
    }
  }
  list.onscroll = () => {
    if (shown < matches.length && list.scrollTop + list.clientHeight >= list.scrollHeight-150) appendRows();
  };
  search.oninput = filter;
  search.onkeydown = e => {
    if (e.key === 'Enter' && !e.isComposing && matches.length === 1) select(matches[0]);
  };

  function show(name) {
    $('folder-name').textContent = $('folder-name').title = name;
    search.value = '';
    if (!dialog.open) dialog.showModal();
  }
  function render() {
    ++request;
    show(folder.name);
    $('open-folder').title = '查看「' + folder.name + '」中的 PDF 或更换文件夹';
    refresh.hidden = !folder.directory;
    search.disabled = !folder.entries.length;
    filter();
    if (matchMedia('(pointer:fine)').matches) search.focus();
  }
  function setFolder(next) {
    next.entries.sort((a,b) => byName.compare(a.path,b.path) || byName.compare(a.name,b.name));
    if (!next.directory || next.directory !== folder?.directory) current = null;
    folder = next;
    render();
  }
  async function load(directory) {
    const ticket = ++request;
    const active = () => ticket === request && dialog.open;
    show(directory.name);
    search.disabled = refresh.hidden = true;
    matches = [];
    list.replaceChildren();
    $('folder-count').textContent = '';
    status.textContent = '正在查找文件夹及子文件夹中的 PDF…';
    try {
      const next = await scan(directory,active);
      if (active()) setFolder(next);
    } catch {
      if (!active()) return;
      if (folder) render();
      status.textContent = '无法读取文件夹。请检查访问权限或更换文件夹。';
    }
  }
  async function choose() {
    if (typeof window.showDirectoryPicker !== 'function') return input.click();
    try {
      const directory = await window.showDirectoryPicker({mode:'read'});
      await load(directory);
    } catch (error) {
      if (error.name === 'AbortError') return;
      const message = '无法打开文件夹，请检查读取权限后重试。';
      if (dialog.open) status.textContent = message;
      else toast(message,true);
    }
  }
  input.onchange = () => {
    setFolder(fromFiles(input.files));
    input.value = '';
  };
  refresh.onclick = () => load(folder.directory);
  $('change-folder').onclick = choose;
  return {open:() => folder ? render() : choose(),load};
}
