import {shelf} from './reading-store.mjs';
import {separator} from './chapters.mjs';

const $ = id => document.getElementById(id);
function el(tag, cls, label) {
  const node = document.createElement(tag);
  node.className = cls;
  if (label != null) node.textContent = label;
  return node;
}
function action(icon, label) {
  const node = el('button','icon');
  node.title = label;
  node.setAttribute('aria-label',label);
  node.innerHTML = '<svg><use href="./assets/icons.svg#' + icon + '"/></svg>';
  return node;
}

export function createBookmarks({reader, ask, toast, onPreview}) {
  const panel = $('marks-panel'), field = $('mark-name'), mine = $('mark-list');
  const outline = $('outline-list'), search = $('outline-filter');
  let editing, session = 0, tree, activeBook, pending;
  const targets = new WeakMap();
  function destination(item) {
    if (!targets.has(item)) targets.set(item, reader.resolveDestination(item.dest));
    return targets.get(item);
  }
  function close(focus = false) {
    if (panel.hidden) return;
    panel.hidden = true;
    $('bookmarks').setAttribute('aria-expanded','false');
    session++;
    if (focus) $('bookmarks').focus();
  }
  function tip() {
    if (panel.hidden || editing) return;
    const pos = reader.position();
    if (!pos) return;
    const page = '第 ' + pos.page + ' 页';
    $('mark-tip').textContent = '记住' + page + '的当前位置和缩放比例';
    field.placeholder = page + ' · 名称选填';
    for (const row of mine.children) {
      row.classList.toggle('is-current',Number(row.dataset.page) === pos.page);
    }
  }
  $('viewport').addEventListener('scroll',tip,{passive:true});
  function rename(mark = null) {
    editing = mark;
    field.value = mark?.title || '';
    $('mark-save').textContent = mark ? '保存名称' : '添加书签';
    $('cancel-rename').hidden = !mark;
    if (mark) {
      $('mark-tip').textContent = '修改第 ' + mark.point.page + ' 页的书签名称';
      field.focus();
      field.select();
    } else tip();
  }
  async function loadMarks() {
    const stamp = session, book = reader.current.id;
    try {
      const marks = await shelf.marks(book);
      if (stamp !== session) return;
      marks.sort((a,b) => a.point.page-b.point.page || a.point.offset-b.point.offset || a.created-b.created);
      $('mark-count').textContent = marks.length;
      mine.replaceChildren();
      if (!marks.length) mine.append(el('p','jump-empty','还没有书签。阅读到想回看的地方时，点击「添加书签」。'));
      for (const mark of marks) {
        const row = el('div','mark-row');
        row.dataset.page = mark.point.page;
        row.dataset.key = mark.key;
        const link = el('button','mark-open');
        link.title = '跳转到「' + mark.title + '」';
        link.append(el('span','mark-text',mark.title),el('span','mark-page','第 ' + mark.point.page + ' 页'));
        link.onclick = () => {
          close();
          reader.goTo(mark.point.page,mark.point);
          $('viewport').focus({preventScroll:true});
        };
        const edit = action('edit','重命名书签');
        edit.classList.add('mark-edit');
        edit.onclick = () => rename(mark);
        const remove = action('trash','删除书签');
        remove.classList.add('mark-remove');
        remove.onclick = () => ask('删除书签','确定删除「' + mark.title + '」吗？','确认删除',async () => {
          await shelf.removeMark(mark.key);
          if (stamp !== session) return;
          if (editing?.key === mark.key) rename();
          await loadMarks();
        });
        row.append(link,edit,remove);
        mine.append(row);
      }
      tip();
    } catch {
      if (stamp === session) mine.textContent = '书签读取失败，请检查浏览器存储权限。';
    }
  }
  $('cancel-rename').onclick = () => rename();
  $('mark-form').onsubmit = async e => {
    e.preventDefault();
    const {id:book,lifetime} = reader.current, stamp = session;
    if (!book || !lifetime || $('mark-save').disabled || panel.hidden) return;
    const point = editing?.point || reader.position();
    const title = field.value.trim() || (point.offset <= .01 ? '页首' : '页内 ' + Math.round(point.offset*100) + '%');
    const mark = editing ? {...editing,title} :
      {book, point, title, key:crypto.randomUUID(), created: Date.now()};
    $('mark-save').disabled = true;
    try {
      const saved = await shelf.saveMark(mark,lifetime,!!editing);
      if (stamp !== session) return;
      if (!saved) {
        rename();
        await loadMarks();
        return toast('书签或阅读记录已被移除，本次未保存。',true);
      }
      toast(editing ? '书签名称已保存' : '已添加书签');
      rename();
      await loadMarks();
      if (stamp === session) {
        const row = [...mine.children].find(r => r.dataset.key === mark.key);
        row?.scrollIntoView({block:'nearest'});
      }
    } catch { toast('书签保存失败，请检查浏览器的存储权限和剩余空间。',true); }
    finally { $('mark-save').disabled = false; }
  };

  // Only internal PDF destinations can be followed. Ignore URLs, file links
  // and executable actions, even when they occur in an otherwise valid tree.
  function showTree() {
    const filter = search.value.trim().toLowerCase();
    outline.replaceChildren();
    const labels = [];
    const stamp = session;
    // Resolve a few links at a time, without rendering PDF pages. Starting a
    // new search or closing the panel also stops work on the previous tree.
    let next = 0;
    async function fillPages() {
      while (next < labels.length && stamp === session) {
        const {item, link, page, path} = labels[next++];
        if (!link.isConnected) return;
        try {
          const {n} = await destination(item);
          if (stamp !== session || !link.isConnected) return;
          page.textContent = '第 ' + n + ' 页';
          if (onPreview && reader.current.id && item.title?.trim()) {
            const preview = el('button','text-btn outline-preview','预习');
            preview.setAttribute('aria-label','预习 ' + link.title);
            preview.onclick = () => { close(); onPreview(path,n); };
            link.after(preview);
          }
        } catch {
          link.disabled = true;
          link.title = '没有可用的文档内位置';
        }
      }
    }
    function branch(items,parent,level,prefix = '') {
      let count = 0;
      for (const item of items) {
        const title = item.title?.trim() || '未命名章节';
        const path = item.title?.trim() ? (prefix ? prefix + separator : '') + title : prefix;
        const child = el('div','outline-children');
        const hasChildren = item.items?.length && level < 60 && branch(item.items,child,level + 1,path);
        if (filter && !hasChildren && !title.toLowerCase().includes(filter)) continue;
        const group = el('div','outline-group');
        const row = el('div','outline-row');
        const link = el('button','outline-open');
        const name = el('span','outline-title',title);
        name.dir = 'auto';
        link.append(name);
        if (item.dest) {
          const page = el('span','outline-page');
          link.append(page);
          labels.push({item, link, page, path});
        }
        link.title = title;
        if (hasChildren) {
          const toggle = action('down','展开或收起章节');
          toggle.classList.add('outline-toggle');
          function expand(open) {
            child.hidden = !open;
            toggle.setAttribute('aria-expanded',String(open));
          }
          expand(!!filter || (level < 2 && !(item.count < 0)));
          toggle.onclick = () => expand(child.hidden);
          row.append(toggle);
          if (!item.dest) link.onclick = toggle.onclick;
        } else row.append(el('span','outline-indent'));
        if (item.dest) link.onclick = async () => {
          link.disabled = true;
          try {
            const target = await destination(item);
            if (stamp !== session) return;
            await reader.followDestination(target);
            if (stamp === session) {
              close();
              $('viewport').focus({preventScroll:true});
            }
          } catch { if (stamp === session) toast('这个目录项没有可用的文档内位置。',true); }
          finally { link.disabled = false; }
        };
        else if (!hasChildren) {
          link.disabled = true;
          link.title = '没有文档内跳转位置';
        }
        row.append(link);
        group.append(row);
        if (hasChildren) group.append(child);
        parent.append(group);
        ++count;
      }
      return count;
    }
    if (!branch(tree || [],outline,0)) {
      outline.append(el('p','jump-empty',filter ? '没有匹配的章节。' : '此 PDF 没有内置目录。可在「我的书签」中添加阅读位置。'));
    }
    search.closest('label').hidden = !tree?.length;
    for (let i = 0; i < Math.min(6,labels.length); i++) fillPages();
  }
  async function showOutline() {
    const stamp = session;
    if (tree !== undefined) return showTree();
    outline.textContent = '正在读取 PDF 目录…';
    try {
      pending ||= reader.outline();
      const items = await pending;
      if (stamp !== session) return;
      tree = items || [];
      showTree();
    } catch {
      if (stamp === session) {
        pending = null;
        outline.textContent = '此文档的目录无法读取。仍可使用个人书签。';
      }
    }
  }
  function activate(name) {
    const personal = name === 'mine';
    $('tab-mine').setAttribute('aria-pressed',String(personal));
    $('tab-outline').setAttribute('aria-pressed',String(!personal));
    $('mine-pane').hidden = !personal;
    $('outline-pane').hidden = personal;
    if (!personal) showOutline();
    else tip();
  }
  $('tab-mine').onclick = () => activate('mine');
  $('tab-outline').onclick = () => activate('outline');
  search.oninput = () => { if (tree !== undefined) showTree(); };
  function syncAvailability() {
    if (panel.hidden) return;
    $('tab-mine').disabled = !reader.current.lifetime;
    $('mark-count').textContent = $('tab-mine').disabled ? '0' : '…';
    mine.replaceChildren();
    if (!$('tab-mine').disabled) loadMarks();
  }
  $('bookmarks').onclick = () => {
    if (!panel.hidden) return close();
    session++;
    if (activeBook !== reader.current.id) {
      activeBook = reader.current.id;
      tree = pending = undefined;
      search.value = '';
      outline.replaceChildren();
      search.closest('label').hidden = true;
    }
    panel.hidden = false;
    $('bookmarks').setAttribute('aria-expanded','true');
    syncAvailability();
    rename();
    activate('outline');
  };
  $('hide-marks').onclick = () => close(true);
  document.addEventListener('pointerdown', e => {
    if (!panel.hidden && !panel.contains(e.target) && !$('bookmarks').contains(e.target) &&
        !e.target.closest('dialog')) close();
  });
  document.addEventListener('keydown', e => {
    if (panel.hidden || document.querySelector('dialog[open]') || e.key !== 'Escape') return;
    e.stopImmediatePropagation();
    e.preventDefault();
    if (editing) rename();
    else close(true);
  },true);
  return {close,syncAvailability};
}
