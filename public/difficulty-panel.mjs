import {scanDifficulty,analyzeDifficulty} from './difficulty.mjs';
import {savedWords} from './preview.mjs';

const $ = name => document.getElementById('difficulty-'+name);
const number = n => n.toLocaleString('zh-CN');
const percent = (part,total) => total ? (100*part/total).toFixed(1)+'%' : '—';
const coverage = row => percent(row.knownTokens,row.tokens);

function node(tag,text,cls) {
  const el = document.createElement(tag);
  if (text != null) el.textContent = text;
  if (cls) el.className = cls;
  return el;
}
function level(row,calibrated) {
  if (!row.tokens) return '无英文';
  if (!calibrated) return '待校准';
  const ratio = row.knownTokens/row.tokens;
  return ratio >= .98 ? '轻松' : ratio >= .95 ? '适中' : ratio >= .9 ? '较难' : '困难';
}
function chapterRow(button,row,calibrated) {
  const range = row.range;
  const name = node('span',range?.name || '全文','difficulty-name');
  if (range) {
    const first = range.start.page, last = first+row.pages-1;
    name.append(node('small','第 ' + (first === last ? first : first+'–'+last) + ' 页'));
    name.style.paddingLeft = Math.min(range.depth,3)*12 + 'px';
    button.title = range.title;
  }
  const rate = node('span',coverage(row),'difficulty-rate');
  const bar = node('i');
  bar.style.setProperty('--rate',row.tokens ? coverage(row) : '0%');
  rate.append(bar);
  const badge = node('span',level(row,calibrated),'difficulty-level');
  badge.dataset.level = badge.textContent;
  button.replaceChildren(name,rate,node('span',number(row.fresh)),badge);
  button.disabled = !row.tokens;
}

export function createDifficulty({reader,preview,closeDrawer,items}) {
  const dialog = document.getElementById('difficulty');
  const body = $('body'), list = $('chapters'), limit = $('limit'), progress = $('progress');
  const ring = dialog.querySelector('.difficulty-ring');
  // The PDF document owns this cache. Updating a card only reclassifies
  // counts, while changing a chapter boundary requires a new scan.
  const cache = new WeakMap();
  let state, error, session;
  const live = s => s === session && dialog.open && s.doc === reader.document && reader.current.id === s.id;

  function message(text,loading = false,retry = false) {
    body.hidden = true;
    $('empty').hidden = false;
    $('status').textContent = text;
    $('retry').hidden = !retry;
    progress.hidden = !loading;
    progress.removeAttribute('value');
  }
  function plan() {
    const {row} = session;
    const top = row.top.slice(0,Number(limit.value));
    const words = $('top'), gain = $('gain'), start = $('start');
    limit.hidden = row.fresh <= 10;
    words.hidden = start.hidden = !top.length;
    words.replaceChildren(...top.map(({word,count}) => {
      const entry = node('li'), term = node('span',word);
      term.lang = 'en';
      entry.append(term,node('small',number(count)+' 次'));
      return entry;
    }));
    words.scrollTop = 0;
    if (!top.length) {
      gain.textContent = row.learning ? '没有潜在新词。还有 '+number(row.learning)+' 个词头在学习中，可继续复习。'
        : '这个范围内的词头都已掌握。';
      return;
    }
    const hits = top.reduce((n,w) => n+w.count,0);
    gain.replaceChildren('这 '+top.length+' 个词共出现 '+number(hits)+' 次。全部掌握后，预计熟词覆盖率可达 ',
      node('strong',percent(row.knownTokens+hits,row.tokens)),'。');
    start.textContent = '去预习这 '+top.length+' 个词';
  }
  function select(index) {
    const s = session;
    const row = s.result.chapters[index] || s.result.whole;
    s.index = index;
    s.row = row;
    $('whole').setAttribute('aria-pressed',String(index === -1));
    for (const button of list.children) button.setAttribute('aria-pressed',String(+button.dataset.index === index));
    const title = row.range?.title || '全文';
    $('scope').textContent = $('scope').title = title;
    const rating = $('level');
    rating.dataset.level = rating.textContent = level(row,s.calibrated);
    $('coverage').textContent = coverage(row);
    ring.style.setProperty('--known',coverage(row));
    ring.style.setProperty('--studied',percent(row.knownTokens+row.learningTokens,row.tokens));
    for (const key of ['tokens','heads','known','learning','fresh']) $(key).textContent = number(row[key]);
    for (const key of ['known','learning','fresh']) $(key+'-tokens').textContent = number(row[key+'Tokens'])+' 词次';
    $('average').textContent = row.perPage.toFixed(1);
    const notes = [];
    if (!s.calibrated) notes.push('还没有熟词记录。可先在预习中勾选认识的词并标为已掌握，再看难度。');
    else if (row.inferredTokens) {
      const confirmed = percent(row.knownTokens-row.inferredTokens,row.tokens);
      notes.push('熟词中有 '+number(row.inferredTokens)+' 词次来自阅读推定。仅计算手动和复习确认的词，覆盖率为 '+confirmed+'。');
    }
    if (row.emptyPages) notes.push(row.emptyPages+' 页无文字，扫描页需先做 OCR。');
    if (!state.hasForms) notes.push('未加载词形索引，按原词统计。');
    if (state.issues.length || state.books.some(b => b.warning || b.skipped.length)) {
      notes.push('部分阅读记录未能回溯，覆盖率可能偏低。');
    }
    $('note').textContent = notes.join(' ');
    $('note').hidden = !notes.length;
    plan();
  }
  function draw(s,data) {
    const first = !s.result;
    s.result = analyzeDifficulty(data,savedWords(items(),state.root),state.library);
    const {whole,chapters} = s.result;
    if (!whole.tokens) {
      message('未提取到英文单词。请确认 PDF 含有英文文字层，扫描件需先做 OCR。');
      return;
    }
    s.calibrated = !!(state.library.total || whole.known);
    const divided = s.book.hasOutline || s.book.splits.length > 0;
    $('empty').hidden = true;
    body.hidden = false;
    $('pages').textContent = '共 '+number(whole.pages)+' 页 · '+number(whole.englishPages)+' 页含英文';
    chapterRow($('whole'),whole,s.calibrated);
    list.hidden = !divided;
    if (divided) {
      const buttons = chapters.map((row,i) => {
        const button = node('button',null,'difficulty-row');
        button.dataset.index = i;
        chapterRow(button,row,s.calibrated);
        return button;
      });
      list.replaceChildren(...buttons);
    }
    $('chapter-hint').textContent = divided ? '点击章节查看详情。上级章节包含下属小节。'
      : '此 PDF 没有目录。可在「已掌握词库 → 章节与回溯」中按页分章。';
    select(s.index);
    if (first) body.scrollTop = list.scrollTop = 0;
  }
  async function configure() {
    const s = session;
    if (!s || !dialog.open) return;
    if (!live(s)) return dialog.close();
    const book = state?.books.find(b => b.id === s.id);
    const issue = state?.issues.find(b => b.id === s.id);
    if (error || !book) {
      s.scan = null;
      const reason = error || issue?.reason;
      return message(reason || '正在读取已掌握词库和目录…',!reason);
    }
    const splits = book.splits.join();
    if (s.scan && s.splits === splits) return;
    if (s.splits !== splits) {
      s.index = -1;
      s.result = null;
    }
    s.splits = splits;
    s.book = book;
    const scan = s.scan = {};
    const active = () => live(s) && s.scan === scan;
    try {
      let data = cache.get(s.doc);
      if (!data || data.splits !== splits) {
        message('正在分析 PDF…',true);
        data = await scanDifficulty({book,root:state.root,read:reader.readText,active,
          progress:(page,total) => {
            progress.max = total;
            progress.value = page;
            $('status').textContent = '正在分析第 '+page+' / '+total+' 页，关闭窗口可中止。';
          }});
        if (!active()) return;
        data.splits = splits;
        cache.set(s.doc,data);
      }
      draw(s,data);
    } catch {
      if (active()) {
        cache.delete(s.doc);
        message('暂时无法分析，请重试或重新打开这份 PDF。',false,true);
      }
    } finally {
      if (active()) s.scan = null;
    }
  }
  document.getElementById('open-difficulty').onclick = () => {
    const {id,filename,total} = reader.current;
    if (!id || !total || reader.loading) return;
    closeDrawer();
    session = {id,doc:reader.document};
    $('filename').textContent = $('filename').title = filename;
    $('method').open = false;
    message('正在读取已掌握词库和目录…',true);
    dialog.showModal();
    configure();
  };
  dialog.onclose = () => {
    if (dialog.open) return;
    session = null;
    list.replaceChildren();
    $('top').replaceChildren();
  };
  $('retry').onclick = configure;
  $('whole').onclick = () => select(-1);
  list.onclick = event => {
    const button = event.target.closest('button[data-index]');
    if (button) select(+button.dataset.index);
  };
  limit.onchange = plan;
  $('start').onclick = () => {
    const s = session;
    if (!s || !live(s)) return;
    const words = new Set(s.row.top.slice(0,Number(limit.value)).map(w => w.word));
    dialog.close();
    preview.recommend(s.index,words);
  };
  return {
    sync(next,warning) {
      state = next;
      error = warning;
      configure();
    }
  };
}
