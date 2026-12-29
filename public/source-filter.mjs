import {separator} from './chapters.mjs';

export const bookKey = item => item.bookId ? 'id:' + item.bookId : 'name:' + (item.filename || '');
const outlines = new Map();
function chapterName(item) {
  if (item.chapter !== undefined || !item.page) return item.chapter;
  // Old saves only identify a page. A page with several new headings
  // cannot be assigned to just one of them without a selection offset.
  const index = outlines.get(item.bookId);
  if (!index) return '';
  const i = index.findLastIndex(entry => entry.n <= item.page);
  if (i < 0 || index[i-1]?.n === item.page) return '';
  return index[i].path;
}
export function sourceLabel(item) {
  return [item.filename,chapterName(item),item.page && '第 ' + item.page + ' 页'].filter(Boolean).join(' · ');
}

function options(select,all,choices,previous) {
  select.replaceChildren(new Option(all,''),...[...choices].map(([value,label]) => new Option(label,value)));
  if (choices.has(previous)) select.value = previous;
  select.title = select.selectedOptions[0].textContent;
}

export function createSourceFilter(book,chapter,change,{all='全部书籍',reader} = {}) {
  let items = [], loading;
  async function infer(id) {
    if (loading === id) return;
    loading = id;
    try {
      const index = reader?.current.id === id ? await reader.outlineIndex()
        : await (await import('./pdf-document.mjs')).cachedChapters(id);
      outlines.set(id,index);
    } catch { outlines.set(id,[]); }
    if (loading !== id) return;
    loading = null;
    if (book.value !== 'id:' + id) return;
    chapters();
    change(true);
  }
  function chapters(previous = '') {
    const choices = new Map();
    book.title = book.selectedOptions[0].textContent;
    if (book.value) {
      const entries = items.filter(item => bookKey(item) === book.value);
      const id = entries[0]?.bookId;
      if (id && !outlines.has(id) && entries.some(item => item.page && item.chapter === undefined)) {
        chapter.replaceChildren(new Option('读取目录…',''));
        chapter.disabled = true;
        infer(id);
        return;
      }
      entries.sort((a,b) => (a.page || Infinity) - (b.page || Infinity));
      for (const item of entries) {
        const name = chapterName(item);
        if (name) {
          let path = '';
          for (const part of name.split(separator)) {
            path = path ? path + separator + part : part;
            choices.set('chapter:' + path,path);
          }
        } else if (item.page) choices.set('page:' + item.page,'第 ' + item.page + ' 页 · 未分章');
        else choices.set('none','未标章节');
      }
    }
    options(chapter,'全部章节',choices,previous);
    chapter.disabled = !choices.size;
    if (chapter.disabled) chapter.title = '先选择书籍';
  }
  function update(list) {
    items = list;
    const unique = new Map(), names = new Map();
    for (const item of list) {
      const id = bookKey(item);
      if (unique.has(id)) continue;
      unique.set(id,item);
      names.set(item.filename,(names.get(item.filename) || 0) + 1);
    }
    const labels = new Map();
    for (const [id,item] of unique) {
      let name = item.filename || '无来源';
      if (names.get(item.filename) > 1) name += ' · ' + (item.bookId?.slice(0,6) || '按文件名');
      labels.set(id,name);
    }
    options(book,all,labels,book.value);
    book.disabled = !items.length;
    chapters(chapter.value);
  }
  function filter(list) {
    const key = book.value, value = chapter.value;
    if (!key) return list;
    return list.filter(item => {
      if (bookKey(item) !== key) return false;
      if (!value) return true;
      const name = chapterName(item);
      if (!name) return value === (item.page ? 'page:' + item.page : 'none');
      const path = 'chapter:' + name;
      return path === value || path.startsWith(value + separator);
    });
  }
  function reset() { book.value = ''; chapters(); }
  book.onchange = () => { chapters(); change(); };
  chapter.onchange = () => { chapter.title = chapter.selectedOptions[0].textContent; change(); };
  return {update,filter,reset,get active() { return !!book.value; }};
}
