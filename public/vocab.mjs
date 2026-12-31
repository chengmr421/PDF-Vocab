import {managePanel} from './collections.mjs';
import {senseGroup} from './senses.mjs';
import {studyStore,lookup} from './storage.mjs';
import {dictionarySenses, formatSense, formatSenses, renderLemma} from './open-dictionary.mjs';
import {listPhonetics, renderPhonetics, pronunciationList} from './phonetics.mjs';
import {keyOf, wordFilter} from './core.mjs';
import {exportWords} from './downloads.mjs';
import {createReview} from './review.mjs';
import {studyState,isDue,defaults,isLeech} from './study.mjs';
import {createStudyDetail} from './study-detail.mjs';
import {createSourceFilter,sourceLabel} from './source-filter.mjs';

const $ = id => document.getElementById(id);
const rows = $('word-rows'), scroll = $('word-scroll'), toggle = $('toggle-definitions');
const listSounds = pronunciationList(scroll);
const sources = createSourceFilter($('book-filter'),$('chapter-filter'),render);
$('manage').onclick=managePanel(()=>filtered,async()=>{notify();await refresh();});
const preference = 'pdf-vocab:hide-definitions';
const alphabet = new Intl.Collator('en', {sensitivity:'base', numeric:true});
const sync = typeof BroadcastChannel === 'function' ? new BroadcastChannel('pdf-vocab-sync') : null;
const notify = () => sync?.postMessage('review');
const review = createReview({notify,refresh});
const studyDetail = createStudyDetail({
  practice(item) { detail.close(); review.practiceOne(item); },
  changed() { notify(); return refresh(); }
});
let settings = defaults, leechesOnly = false;
let items = [], masked = false, request = 0, ready = false;
let filterItems, alphabetical, filtered = [], first = 0;
const revealed = new Set();
try { masked = localStorage.getItem(preference) === '1'; } catch {}

function node(tag, style, text) {
  const el = document.createElement(tag);
  if (style) el.className = style;
  if (text != null) el.textContent = text;
  return el;
}

function displayMode() {
  toggle.classList.toggle('masked',masked);
  toggle.querySelector('span').textContent = masked ? '显示中文释义' : '隐藏中文释义';
  toggle.querySelector('use').setAttribute('href','./assets/icons.svg#' + (masked ? 'eye' : 'eye-off'));
}

function sourceLink(item,compact = false) {
  const link = node('a','source-link');
  link.href = './#source=' + item.id + (item.exampleIndex==null?'':'.'+item.exampleIndex);
  link.target = '_blank';
  link.rel = 'noopener';
  link.title = '打开 PDF 原文 · ' + sourceLabel(item);
  link.setAttribute('aria-label',link.title);
  if (compact) link.textContent = item.page ? '原文 · 第 ' + item.page + ' 页' : '打开原文';
  else {
    link.append(node('span',null,item.filename || '打开原文'));
    const info = sourceLabel({...item,filename:''});
    if (info) link.append(node('small',null,info));
  }
  link.onclick = event => {
    if (event.ctrlKey || event.shiftKey || event.metaKey || event.altKey) return;
    try {
      const reader = window.opener;
      if (!reader || reader.closed || reader.location.origin !== location.origin ||
          !reader.document.getElementById('reader') || reader.document.querySelector('dialog[open],#card:not([hidden])') ||
          reader.document.getElementById('bookmarks').disabled) return;
      reader.postMessage({type:'pdf-vocab-source',id:item.id,exampleIndex:item.exampleIndex},location.origin);
      reader.focus();
      event.preventDefault();
    } catch { /* A closed or navigated reader falls back to the ordinary link. */ }
  };
  return link;
}

function meaningCell(item) {
  const td = node('td','meaning-cell');
  if (!masked) {
    td.append(node('span','definition',item.definition));
    return td;
  }
  // While concealed, keep the answer out of the DOM, including tooltips,
  // text selection, the accessibility tree and the browser's Find command.
  const button = node('button','peek');
  function reveal(open) {
    if (open) revealed.add(item.id);
    else revealed.delete(item.id);
    const label = open ? '收起释义' : '查看释义';
    const icon = open ? 'eye-off' : 'eye';
    button.setAttribute('aria-label',label + '，' + item.word);
    button.setAttribute('aria-expanded',String(open));
    button.classList.toggle('visible',open);
    button.innerHTML = '<svg aria-hidden="true"><use href="./assets/icons.svg#' + icon + '"/></svg>';
    if (open) {
      button.title = label;
      button.before(node('span','definition',item.definition));
    } else {
      td.querySelector('.definition')?.remove();
      button.removeAttribute('title');
      button.append(label);
    }
    button.onclick = () => reveal(!open);
  }
  td.append(button);
  reveal(revealed.has(item.id));
  return td;
}

const detail = $('word-detail');
let detailId = 0, detailItem, detailGroup;
function sameWordCards(item) {
  const key = keyOf(item.word);
  return items.filter(r => keyOf(r.word) === key);
}
function clearDetail() {
  ++detailId;
  studyDetail.clear();
  detailItem = null;
  detailGroup = null;
  for (const id of ['detail-term','detail-phonetics','detail-review','detail-original','detail-senses','detail-lemma','saved-meaning','sense-status','sense-list']) {
    $(id).replaceChildren();
  }
}
// Opening one word is an explicit reveal, independent of the table's mask.
// Never send a saved word to a translator, or write a lookup back to storage.
async function showDetail(item) {
  clearDetail();
  detailItem = item;
  const token = detailId;
  const status = $('sense-status');
  $('detail-term').textContent = item.word;
  $('detail-family').href = './families.html' + (Number.isSafeInteger(item.id) ? '#card='+item.id : '');
  const state = {learning:'学习中',difficult:'需巩固',mastered:'已掌握'}[studyState(item)];
  $('detail-review').textContent = !item.review ? '新词 · 待首次复习'
    : state + ' · 已复习 ' + item.review.count + ' 次 · ' + (isDue(item) ? '已到复习时间'
      : '下次复习 ' + new Date(item.review.due).toLocaleString('zh-CN',{dateStyle:'medium',timeStyle:'short',hour12:false}));
  renderPhonetics($('detail-phonetics'),item.phonetics);
  if (item.sentence) $('detail-original').append(node('p','example',item.sentence));
  if (item.filename || item.bookId) {
    const original = sourceLink(item);
    original.prepend('重读原文 · ');
    $('detail-original').append(original);
  }
  detailGroup = sameWordCards(item);
  senseGroup($('detail-senses'),item,detailGroup,showDetail,sourceLink);
  $('saved-section').hidden = false;
  $('saved-meaning').textContent = item.definition;
  const showExamples = studyDetail.show(item,items,settings,detailGroup);
  status.textContent = '正在查询本地词典…';
  if (!detail.open) detail.showModal();
  $('detail-scroll').scrollTop = 0;
  try {
    const result = await lookup(item.word, item.dictionaryKey);
    if (!detail.open || token !== detailId) return;
    showExamples(result);
    renderLemma($('detail-lemma'),result,item.word);
    const senses = dictionarySenses(result);
    const sounds = await listPhonetics(item.word,result).catch(() => null);
    if (!detail.open || token !== detailId) return;
    if (sounds) renderPhonetics($('detail-phonetics'),sounds);
    if (!senses.length) {
      status.textContent = result.warning || '本地词典未收录此词，已显示收藏时的释义。';
      return;
    }
    // A short gloss may belong to several senses. Keep it separate in that
    // case, without guessing which one the reader meant. Match old saves too.
    const matches = senses.filter(s => s.definition === item.definition || formatSense(s) === item.definition);
    const savedAll = !matches.length && senses.length > 1 && item.definition === formatSenses(senses);
    const savedIndex = matches.length === 1 ? senses.indexOf(matches[0]) : -1;
    $('saved-section').hidden = savedAll || savedIndex !== -1;
    const sources = [...new Set(senses.map(s => s.source))].join(' · ');
    const savedLabel = senses.every(s => s.gloss) ? '已全部收藏' : '已收藏全部短译';
    status.textContent = [sources, senses.length + ' 个义项', savedAll && savedLabel, result.warning].filter(Boolean).join(' · ');
    for (const [index, sense] of senses.entries()) {
      const li = node('li','sense-row');
      const custom = sense.source.startsWith('自定义');
      const labels = [sense.pos || (custom && sense.part), sense.priority, custom && '自定义'].filter(Boolean);
      if (index === savedIndex) labels.push('已收藏');
      if (labels.length) li.append(node('small','sense-label',labels.join(' · ')));
      li.append(node('p','sense-text',sense.definition));
      $('sense-list').append(li);
    }
  } catch {
    if (detail.open && token === detailId) status.textContent = '暂时无法读取本地词典，已保留收藏释义。';
  }
}
$('close-detail').onclick = () => detail.close();
detail.onclick = event => { if (event.target === detail) detail.close(); };
detail.onclose = () => { if (!detail.open) clearDetail(); };
function syncDetail() {
  if (!detail.open || !detailItem) return;
  const item = items.find(r => r.id === detailItem.id);
  if (!item) {
    detail.close();
    clearDetail();
  } else if (JSON.stringify(item) !== JSON.stringify(detailItem)) {
    showDetail(item);
  } else {
    const group = sameWordCards(item);
    if (JSON.stringify(group) === JSON.stringify(detailGroup)) return;
    // Refresh peer links and saved examples without clearing the open editor.
    detailGroup = group;
    senseGroup($('detail-senses'),item,group,showDetail,sourceLink);
    studyDetail.updateRelated(group);
  }
}

function makeRow(item, index) {
  const tr = node('tr');
  tr.dataset.id = item.id;
  tr.setAttribute('aria-rowindex',index + 2);
  const word = node('th');
  word.scope = 'row';
  const term = node('button','term',item.word);
  term.type = 'button';
  term.dir = 'auto';
  term.title = '查看全部释义';
  term.setAttribute('aria-haspopup','dialog');
  term.onclick = () => showDetail(item);
  const sounds = node('div','phonetics');
  word.append(term,sounds);
  if (isLeech(item,settings)) word.append(node('span','leech-badge','顽固生词 · 遗忘 ' + item.review.lapses + ' 次'));
  listSounds.attach(tr,sounds,item);
  const source = node('td','source');
  if (item.filename || item.bookId) {
    source.append(sourceLink(item));
    const mobile = sourceLink(item,true);
    mobile.classList.add('mobile-source');
    word.append(mobile);
  } else source.textContent = sourceLabel(item) || '—';
  tr.append(node('td','index',index + 1),word,meaningCell(item),source);
  return tr;
}

function message(title, detail = '', reset = false) {
  $('word-table').hidden = true;
  $('empty-words').hidden = false;
  $('empty-words').querySelector('h2').textContent = title;
  $('empty-words').querySelector('p').textContent = detail;
  $('reset-filter').hidden = !reset;
}

// Use real row bounds within the window: multi-line definitions and IPA
// change the height. Estimate only the rows that are outside the DOM.
const windowSize = 128, estimate = 70;
const above = rows.previousElementSibling, below = rows.nextElementSibling;
function gap(group,count) {
  group.hidden = !count;
  group.querySelector('td').style.height = count * estimate + 'px';
}
function anchor() {
  if (!scroll.scrollTop || !rows.children.length) return null;
  const y = $('word-table').querySelector('thead th').getBoundingClientRect().bottom + 2;
  for (const row of rows.children) {
    const box = row.getBoundingClientRect();
    if (box.top > y) return null;
    if (box.bottom > y) return {id:row.dataset.id, index:first+row.sectionRowIndex, y:box.top, edge:y};
  }
  return null;
}
function draw(start,previous) {
  first = Math.max(0,Math.min(start,filtered.length-windowSize));
  const end = Math.min(first + windowSize,filtered.length);
  const focused = document.activeElement;
  const focusId = focused.closest('#word-rows tr')?.dataset.id;
  listSounds.reset();
  const fragment = document.createDocumentFragment();
  let next, focus;
  for (let i=first; i<end; i++) {
    const row = makeRow(filtered[i],i);
    if (row.dataset.id === previous?.id) next = row;
    if (row.dataset.id === focusId) focus = row.querySelector(focused.matches('.peek') ? '.peek' : '.term');
    fragment.append(row);
  }
  gap(above,first);
  gap(below,filtered.length-end);
  rows.replaceChildren(fragment);
  if (next) {
    const box = next.getBoundingClientRect();
    const top = previous.y + box.height < previous.edge + 2 ? previous.edge - 2 : previous.y;
    scroll.scrollTop += box.top - top;
  }
  focus?.focus({preventScroll:true});
}
scroll.addEventListener('scroll', () => {
  if (!ready || filtered.length <= windowSize) return;
  const top = scroll.scrollTop, bottom = top + scroll.clientHeight;
  const atEnd = bottom >= scroll.scrollHeight - 1;
  const end = first + rows.children.length;
  const low = first * estimate, high = low + rows.offsetHeight;
  if ((!first || top >= low + 700) && (end === filtered.length || bottom <= high - 700)) return;
  const previous = anchor();
  // A drag of the scrollbar can jump directly into either spacer.
  const target = top < low ? top / estimate : end + (top-high)/estimate;
  const index = previous?.index ?? Math.max(0,Math.min(filtered.length-1,Math.floor(target)));
  const start = atEnd ? filtered.length-windowSize : Math.min(filtered.length-windowSize,Math.max(0,index-40));
  if (start === first) return;
  draw(start,previous);
  if (atEnd) scroll.scrollTop = scroll.scrollHeight;
  else if (!previous) {
    const box = rows.children[index-first].getBoundingClientRect();
    const edge = $('word-table').querySelector('thead th').getBoundingClientRect().bottom;
    scroll.scrollTop += box.top - edge + (target-index) * box.height;
  }
},{passive:true});
function render(keepPosition = false) {
  if (!ready) return;
  const previous = keepPosition && anchor();
  const oldRows = filtered;
  const query = keyOf($('find-word').value);
  const order = $('word-order').value;
  if (order === 'az') alphabetical ||= items.slice().sort((a,b) => alphabet.compare(a.word,b.word));
  filtered = sources.filter(filterItems(query,order === 'az' ? alphabetical : items));
  if (leechesOnly) filtered = filtered.filter(item => isLeech(item,settings));
  if (order === 'old') filtered = filtered.slice().reverse();
  $('total').textContent = items.length.toLocaleString('zh-CN') + ' 条';
  $('export-words').disabled = !items.length;
  $('leech-filter').setAttribute('aria-pressed',String(leechesOnly));
  $('matches').hidden = !query && !sources.active && !leechesOnly;
  $('matches').textContent = '找到 ' + filtered.length + ' 条';
  $('match-actions').hidden = $('matches').hidden;
  $('export-filtered').disabled = !filtered.length;
  $('word-table').setAttribute('aria-rowcount',filtered.length+1);
  // Refining a query often leaves all visible rows unchanged. In that case
  // keep their DOM, pronunciation observers and focus, updating just the gap.
  const reuse = !keepPosition && !revealed.size && !first && filtered.length &&
    rows.children.length === Math.min(windowSize,filtered.length) &&
    filtered.slice(0,windowSize).every((item,i) => item === oldRows[i]);
  revealed.clear();
  if (!items.length) message('还没有收藏的生词','在阅读页划词收藏或手动添加，生词会自动出现在这里。');
  else if (!filtered.length && leechesOnly) message('当前范围没有顽固生词',
    '正式复习中累计遗忘 ' + settings.threshold + ' 次的词会自动加入。可在智能复习中调整阈值。',true);
  else if (!filtered.length) message('没有找到匹配的生词','请更换关键词、书籍或章节。',true);
  else {
    $('empty-words').hidden = true;
    $('word-table').hidden = false;
  }
  const index = previous ? filtered.findIndex(item => String(item.id) === previous.id) : -1;
  if (reuse) gap(below,filtered.length-rows.children.length);
  else draw(index < 0 ? (keepPosition ? first : 0) : index-40,previous);
  if (!keepPosition) scroll.scrollTop = 0;
}

async function refresh() {
  const token = ++request;
  try {
    const snapshot = await studyStore.snapshot();
    if (token !== request) return;
    ready = true;
    items = snapshot.items;
    settings = snapshot.settings;
    $('leech-count').textContent = items.filter(item => isLeech(item,settings)).length;
    sources.update(items);
    $('book-filter').parentElement.hidden = !items.length;
    review.update(items,settings,snapshot.totals);
    filterItems = wordFilter(items);
    alphabetical = null;
    syncDetail();
    render(true);
  } catch {
    if (token !== request) return;
    ready = false;
    review.update([]);
    if (detail.open) detail.close();
    listSounds.reset();
    rows.replaceChildren();
    message('无法读取生词本','请检查当前浏览器的站点存储权限，然后刷新页面。');
    $('export-words').disabled = true;
    $('match-actions').hidden = true;
  }
}

toggle.onclick = () => {
  masked = !masked;
  try { localStorage.setItem(preference,masked ? '1' : '0'); } catch {}
  displayMode();
  render(true);
};
$('word-order').onchange = () => render();
$('leech-filter').onclick = () => { leechesOnly = !leechesOnly; render(); };
$('find-word').oninput = () => render();
$('reset-filter').onclick = () => {
  leechesOnly = false;
  $('find-word').value = '';
  sources.reset();
  render();
  $('find-word').focus();
};
$('export-words').onclick = () => exportWords(items);
$('export-filtered').onclick = () => exportWords(filtered,true);
$('reader-link').onclick = event => {
  if (event.ctrlKey || event.shiftKey || event.metaKey || event.altKey) return;
  try {
    if (window.opener && !window.opener.closed && window.opener.location.origin === location.origin &&
        window.opener.document.getElementById('reader')) {
      event.preventDefault();
      window.opener.focus();
      window.close();
    }
  } catch { /* The reader tab may now contain a different site. Follow the ordinary link. */ }
};

sync?.addEventListener('message', refresh);
window.addEventListener('storage', event => {
  if (event.key !== preference) return;
  masked = event.newValue === '1';
  displayMode();
  render(true);
});
window.addEventListener('pageshow', event => { if (event.persisted) refresh(); });
document.addEventListener('visibilitychange', () => { if (!document.hidden) refresh(); });
displayMode();
refresh();
