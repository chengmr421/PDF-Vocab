import {bookSearch} from './book-search.mjs';
import {historyPanel} from './collections.mjs';
import {priorSenses} from './senses.mjs';
import {appendExample,parseTags} from './study-tools.mjs';
import {records, RecordConflict, custom, lookup, dictionaryHealth,studyStore} from './storage.mjs';
import {dictionaryRows, keyOf, lookupKey, wordFilter} from './core.mjs';
import {download, exportWords} from './downloads.mjs';
import {createReader} from './reader.mjs';
import {createBooks} from './books.mjs';
import {prefs} from './reading-store.mjs';
import {renderDetail, resetDetail} from './lexicon.mjs';
import {renderOpen, renderLemma, clearOpen, dictionarySenses, formatSense, formatSenses} from './open-dictionary.mjs';
import {initAppearance} from './appearance.mjs';
import {phonetics, pronunciationList, renderPhonetics} from './phonetics.mjs';
import {dueCounter} from './study.mjs';
import {createSourceFilter,sourceLabel} from './source-filter.mjs';
import {createKnownPanel} from './known-panel.mjs';
import {createCardFamily} from './family-ui.mjs';
import {createPreview} from './preview-panel.mjs';
import {createDifficulty} from './difficulty-panel.mjs';

const $ = id => document.getElementById(id);
initAppearance();
const icon = name => './assets/icons.svg#' + name;
let items = [], online = false, notification;
const reader = createReader({onSelect: (r, range) => showCard('selection', r, range),
  onChange: closeCard, onRelayout: detachSelection, toast});
const books = createBooks({reader, ask, toast,onShelfChange:() => known.refresh(),
  onPreview:(path,page) => preview.open(path,page)});
bookSearch(reader,books);
reader.navigation(books.follow);
const known = createKnownPanel({reader,toast,ask,closeDrawer,
  items:() => items,learn:word => showCard('manual',{word}),
  onReady:(state,error) => {
    preview.sync(state,error);
    cardFamily.sync();
    difficulty.sync(state,error);
  },
  reopen:issue => issue.id ? books.follow({...issue.item,bookId:issue.id,filename:issue.filename}) : $('open').click()});
const cardFamily = createCardFamily({known,items:()=>items,updated,toast});
const preview = createPreview({reader,known,closeDrawer,updated,items:() => items});
const difficulty = createDifficulty({reader,preview,closeDrawer,items:() => items});
$('open-lookups').onclick=historyPanel({known,reader,items:()=>items,updated,follow:books.follow,
  manual:record=>showCard('manual',record)});
const changes = typeof BroadcastChannel === 'function' ? new BroadcastChannel('pdf-vocab-sync') : null;
const updateDue = dueCounter((count,load) => {
  $('today-review').hidden = !items.length;
  $('today-count').textContent = count ? count + ' 条待复习' : load.later ? '稍后到期 ' + load.later + ' 条' : '已完成 · 自由练习';
});
changes?.addEventListener('message', () => refresh());
window.addEventListener('pageshow', event => { if (event.persisted) refresh(); });
if (!changes) document.addEventListener('visibilitychange', () => { if (!document.hidden) refresh(); });
function toast(message, error = false) {
  clearTimeout(notification);
  $('toast').textContent = message;
  $('toast').hidden = false;
  $('toast').style.background = error ? '#90392d' : '';
  notification = setTimeout(() => { $('toast').hidden = true; }, error ? 4800 : 2350);
}
function storageError() {
  $('storage-status').classList.add('error');
  $('storage-status').querySelector('span').textContent = '请检查浏览器的本地存储权限';
  toast('无法读写 IndexedDB，请检查浏览器权限和可用空间。', true);
}

const narrow = matchMedia('(max-width: 850px)');
const notesButton = $('show-notes');
let sidebarVisible = prefs.get('showNotes') !== false;
function updateNotes(openDrawer = false) {
  const visible = narrow.matches ? openDrawer : sidebarVisible;
  $('notes').hidden = !visible;
  document.body.classList.toggle('drawer', openDrawer);
  $('shade').hidden = !openDrawer;
  const label = visible ? '隐藏生词本' : '显示生词本';
  notesButton.querySelector('span').textContent = label;
  notesButton.title = label;
  notesButton.setAttribute('aria-label', label);
  notesButton.setAttribute('aria-expanded', String(visible));
}
function closeDrawer() {
  if ($('shade').hidden) return;
  updateNotes();
  notesButton.focus();
}
notesButton.onclick = () => {
  if (narrow.matches) return updateNotes($('notes').hidden);
  sidebarVisible = !sidebarVisible;
  prefs.set('showNotes', sidebarVisible);
  updateNotes();
};
$('hide-notes').onclick = $('shade').onclick = closeDrawer;
narrow.addEventListener('change', () => updateNotes());
updateNotes();

function ask(title, message, action, callback, option = '') {
  $('confirm').querySelector('h2').textContent = title;
  $('confirm').querySelector('p').textContent = message;
  const checkbox = $('confirm-extra');
  checkbox.checked = false;
  checkbox.parentElement.hidden = !option;
  $('confirm-option').textContent = option;
  $('confirm-action').textContent = action;
  $('confirm-action').onclick = async () => {
    const selected = !!option && checkbox.checked;
    $('confirm').close();
    try { await (option ? callback(selected) : callback()); } catch { storageError(); }
  };
  $('confirm').showModal();
}

const listSounds = pronunciationList($('list'));
const sources = createSourceFilter($('book-filter'),$('chapter-filter'),inferred => updateList(!inferred),{reader});
function entryElement(item) {
  const node = $('entry-template').content.firstElementChild.cloneNode(true);
  node.querySelector('.reopen').textContent = item.word;
  listSounds.attach(node, node.querySelector('.phonetics'), item);
  node.querySelector('.meaning').textContent = item.definition;
  node.querySelector('.example').textContent = item.sentence;
  node.querySelector('.example').hidden = !item.sentence;
  const source = node.querySelector('.origin');
  const label = sourceLabel(item);
  source.textContent = label;
  source.hidden = !label;
  source.disabled = !item.bookId && !item.filename;
  source.title = label + (source.disabled ? '' : '（打开 PDF 原文）');
  source.onclick = () => { closeDrawer(); books.follow(item); };
  node.querySelector('.reopen').onclick = node.querySelector('.modify').onclick = () => showCard('edit', item);
  node.querySelector('.remove').onclick = () => {
    ask('删除生词', '将「' + item.word + '」和学习记录移入回收站？可在全部生词的批量管理中恢复。', '确认删除', async () => {
      try { await records.remove(item.id,item); }
      catch (error) {
        if (!(error instanceof RecordConflict)) throw error;
        await refresh();
        return toast(error.message + '请核对最新列表。',true);
      }
      await updated();
      toast('已移入回收站');
    });
  };
  return node;
}
let filtered = [], shown = 0, filterItems = wordFilter(items), refreshId = 0;
function appendBatch() {
  const slice = filtered.slice(shown, shown + 80);
  $('entries').append(...slice.map(entryElement));
  shown += slice.length;
}
function updateList(search = false) {
  const query = keyOf($('search').value);
  const previous = filtered;
  filtered = sources.filter(filterItems(query));
  const subset = $('export-filtered');
  subset.hidden = !(sources.active || query);
  subset.disabled = !filtered.length;
  subset.textContent = '导出筛选结果 CSV · '+filtered.length+' 条';
  $('count').textContent = sources.active || query ? filtered.length : items.length;
  if (search) {
    $('list').scrollTop = 0;
    if (shown === Math.min(80,filtered.length) && shown &&
        filtered.slice(0,shown).every((item,i) => item === previous[i])) return;
  }
  $('empty').hidden = items.length !== 0;
  $('no-results').hidden = !items.length || !!filtered.length;
  $('export').disabled = !items.length;
  $('export').title = items.length ? '导出全部 ' + items.length + ' 条记录' : '收藏生词后即可导出';
  listSounds.reset();
  $('entries').replaceChildren();
  shown = 0;
  appendBatch();
}
$('list').onscroll = () => {
  const list = $('list');
  if (shown < filtered.length && list.scrollHeight - list.scrollTop - list.clientHeight < 320) appendBatch();
};
async function refresh() {
  const id = ++refreshId;
  try {
    const snapshot = await studyStore.snapshot();
    if (id !== refreshId) return;
    items = snapshot.items;
    filterItems = wordFilter(items);
    sources.update(items);
    $('book-filter').parentElement.hidden = !items.length;
    updateList();
    updateDue(items,snapshot.settings,snapshot.totals);
    reader.updateHighlights(items);
    known.update(items);
  } catch { storageError(); }
}
async function updated() {
  changes?.postMessage('change');
  await refresh();
}
$('search').oninput = () => updateList(true);
$('reset-search').onclick = () => { $('search').value = ''; sources.reset(); updateList(true); };
$('export').onclick = () => exportWords(items);
$('export-filtered').onclick = () => exportWords(filtered,true);
$('manual').onclick = () => {
  const {filename, page, isSample, id} = reader.current;
  showCard('manual', {filename: isSample ? '' : filename, page: !isSample && filename ? page : '',
    bookId:isSample ? null : id, offset:reader.position()?.offset});
};

// A floating form is shared by a selection, a manual entry and an edit.
const card = $('card');
let current, requestId = 0, lookupTimer;
let onlineRequest, beforeAll, allText = '', missingGlosses = 0;
const collectAll = $('collect-all');
const compact = $('compact-toggle');
function displayCompact(enabled) {
  card.classList.toggle('compact',enabled);
  compact.setAttribute('aria-pressed',String(enabled));
  compact.textContent = enabled ? '展开完整词典' : '精简';
  compact.title = enabled ? '查看全部义项、双语例句和收藏内容' : '仅显示音标和核心释义';
  $('form-body').scrollTop = 0;
  sizeWord();
  placeCard();
}
$('definition').addEventListener('invalid',() => {
  if (card.classList.contains('compact')) displayCompact(false);
});
compact.onclick = () => {
  const enabled = !card.classList.contains('compact');
  prefs.set('compact',enabled);
  displayCompact(enabled);
};
function compactResult() {
  const value = $('definition').value.trim();
  const combined = allText && value === allText;
  renderPhonetics($('compact-ipa'),current.phonetics);
  $('compact-gloss').textContent = combined ? current.shortGloss || value : value;
  $('compact-note').textContent = combined ? '仅展示核心释义 · 收藏时保留全部短译'
    : value ? '将收藏上方释义' : '展开完整词典可手动填写释义';
}
function showOnlineButton() {
  $('online').hidden = !online || current?.kind !== 'selection' ||
    current.record.word.trim() !== $('word').value.trim();
  $('online').disabled = !!onlineRequest;
  $('online-notice').hidden = $('online').hidden;
  $('online').textContent = onlineRequest ? '翻译中…' : '用 DeepL 翻译选文';
}
function cancelTranslation() {
  onlineRequest?.abort();
  onlineRequest = null;
  showOnlineButton();
  $('dictionary-result').classList.remove('translating');
}
function detachSelection() {
  if (!current?.range) return;
  current.range = null;
  window.CSS?.highlights?.delete('chosen-word');
  placeCard();
}
function closeCard() {
  if (card.hidden) return;
  card.hidden = true;
  cardFamily.setWord();
  known.card();
  cancelTranslation();
  current = null;
  ++requestId;
  clearTimeout(lookupTimer);
  window.CSS?.highlights?.delete('chosen-word');
  if ($('paper').contains(getSelection().anchorNode)) getSelection().removeAllRanges();
}
function placeCard() {
  if (!current) return;
  const w = card.offsetWidth, h = card.offsetHeight;
  let x = (innerWidth - w) / 2, y = (innerHeight - h) / 2;
  if (current.range) {
    const box = current.range.getBoundingClientRect();
    const middle = (box.left + box.right) / 2;
    x = middle - w / 2;
    if (box.bottom + h + 17 < innerHeight) y = box.bottom + 10;
    else if (box.top > h + 16) y = box.top - h - 10;
    else {
      x = box.right + w + 20 <= innerWidth || middle < innerWidth / 2
        ? box.right + 11 : box.left - w - 11;
      y = box.top - h * .38;
    }
  }
  card.style.left = Math.max(12, Math.min(x, innerWidth - w - 12)) + 'px';
  card.style.top = Math.max(12, Math.min(y, innerHeight - h - 12)) + 'px';
}
new ResizeObserver(placeCard).observe(card);
window.addEventListener('resize', placeCard);
function sizeWord() {
  $('word').style.height = 'auto';
  $('word').style.height = Math.max(30, $('word').scrollHeight) + 'px';
}
function setSaveWord(lemma) {
  current.lemma = lemma;
  const action = current.kind === 'edit' ? '保存修改' : '加入生词本';
  $('save').querySelector('span').textContent = lemma ? action + '（' + lemma + '）' : action;
}
function resetResults() {
  $('definition').required=true;
  $('prior-senses').hidden=true;
  $('prior-senses').replaceChildren();
  current.appendTo=null;
  current.standalone=false;
  cardFamily.setWord();
  known.card();
  cancelTranslation();
  allText = '';
  beforeAll = null;
  missingGlosses = 0;
  collectAll.hidden = true;
  collectAll.setAttribute('aria-pressed','false');
  current.phonetics = undefined;
  current.shortGloss = '';
  for (const id of ['compact-ipa','compact-gloss','compact-note']) $(id).replaceChildren();
  setSaveWord();
  resetDetail();
  clearOpen();
  $('choices').replaceChildren();
}
const chapterField = $('source-chapter');
function fillChapter() {
  const session = current;
  if (!session || session.customChapter) return;
  const {record} = session;
  const n = Number($('source-page').value);
  const sameFile = $('source-file').value.trim() === record.filename;
  const original = sameFile && n === record.page;
  chapterField.value = original ? record.chapter || '' : '';
  const auto = sameFile && record.bookId && record.bookId === reader.current.id &&
    (!original || record.chapter === undefined);
  const request = session.chapterReady = auto
    ? reader.chapter(n,original ? record.offset : 0).catch(() => '') : Promise.resolve('');
  request.then(value => {
    if (session !== current || session.chapterReady !== request || session.customChapter) return;
    if (value) chapterField.value = value;
    chapterField.title = chapterField.value;
  });
}
chapterField.oninput = () => { current.customChapter = true; chapterField.title = chapterField.value; };
$('source-file').oninput = $('source-page').oninput = fillChapter;
function showCard(kind, record, range) {
  closeCard();
  if (!$('toast').style.background) $('toast').hidden = true;
  const editing = kind === 'edit', selection = kind === 'selection';
  current = {kind, record, range, dictionaryKey:record.dictionaryKey, definitionKind:editing ? 'saved' : 'auto'};
  $('card-heading').textContent = editing ? '编辑生词' : selection ? '划词查询' : '手动添加';
  $('card-keys').hidden = compact.hidden = !selection;
  displayCompact(selection && prefs.get('compact') === true);
  $('save').querySelector('use').setAttribute('href', icon(editing ? 'check' : 'plus'));
  $('save').disabled = $('save').hidden = $('form-body').inert = false;
  $('edit-conflict').hidden = true;
  $('form-error').textContent = '';
  resetResults();
  $('word').value = record.word || '';
  $('word-tags').value=(record.tags||[]).join('，');
  $('definition').value = record.definition || '';
  $('sentence').value = record.sentence || '';
  $('source-fields').hidden = selection;
  $('source-file').value = record.filename || '';
  $('source-page').value = record.page || '';
  $('source-page').disabled = selection;
  $('source-note').hidden = !selection;
  $('source-note').textContent = sourceLabel(record);
  fillChapter();
  showOnlineButton();
  card.hidden = false;
  $('form-body').scrollTop = 0;
  sizeWord();
  placeCard();
  if (selection && window.Highlight && CSS.highlights) {
    // Retain native selection for Ctrl+C and keep a highlight when the form receives focus.
    const highlight = new Highlight(range);
    highlight.priority = 4;
    CSS.highlights.set('chosen-word',highlight);
  }
  if (!selection) $('word').focus();
  query(selection);
}
function markChoices(value, selected) {
  const selectedAll = !!allText && value === allText;
  collectAll.setAttribute('aria-pressed',String(selectedAll));
  $('choice-hint').textContent = selectedAll
    ? (missingGlosses ? missingGlosses + ' 项仅有解释，已略过' : '已全选，可点选单条')
    : '选好后可继续修改';
  collectAll.title = selectedAll ? '恢复之前的释义' : '按词性合并短译，包括生僻义，省略详细解释';
  // Different senses can share a short gloss. Only mark a unique match
  // when there was no explicit button selection (e.g. reopening a record).
  const buttons = [...$('lookup-body').querySelectorAll('button.choice')];
  if (!selected && !selectedAll) {
    const matches = buttons.filter(btn => btn.definition === value);
    if (matches.length === 1) selected = matches[0];
  }
  for (const btn of buttons) btn.setAttribute('aria-pressed', String(btn === selected));
  compactResult();
}
function selectDefinition(value, selected, kind = 'auto') {
  current.definitionKind = kind;
  $('definition').value = value;
  $('definition').scrollTop = 0;
  markChoices(value,selected);
  $('form-error').textContent = '';
}
collectAll.onclick = () => {
  if (!allText) return;
  const value = $('definition').value;
  if (value === allText) selectDefinition(beforeAll.value,beforeAll.choice,beforeAll.kind);
  else {
    beforeAll = {value, kind:current.definitionKind, choice:$('lookup-body').querySelector('button.choice[aria-pressed="true"]')};
    selectDefinition(allText, null, 'choice');
  }
};
function makeChoice(definition, source, label = definition) {
  const btn = document.createElement('button');
  btn.className = 'choice';
  btn.type = 'button';
  btn.definition = definition;
  btn.textContent = label;
  if (source) {
    const badge = document.createElement('span');
    badge.textContent = source;
    btn.prepend(badge);
  }
  btn.setAttribute('aria-pressed', String($('definition').value === definition));
  btn.onclick = () => selectDefinition(definition,btn,'choice');
  return btn;
}
function addChoice(definition, source, first = false) {
  const btn = makeChoice(definition, source);
  if (first) $('choices').prepend(btn);
  else $('choices').append(btn);
}

// Saved and handwritten text belongs to the user. Suggested and explicitly
// picked dictionary text belongs to one query, including its chosen lemma.
function resetSuggestion() {
  if (['saved','manual'].includes(current.definitionKind)) return;
  current.definitionKind = 'auto';
  $('definition').value = '';
}
// A selection or an explicit search is one lookup. Keep only the last
// automatic query of a saved manual entry. Discarding a draft leaves
// no automatic query in the lookup history.
function countLookup(term,source) {
  const key = lookupKey(term);
  if (!/^[a-z]+(?:['-][a-z]+)*(?: [a-z]+(?:['-][a-z]+)*){0,3}$/.test(key)) return;
  studyStore.lookup(key,source).catch(() => toast('本次查词次数未能保存。',true));
}
async function query(active = false) {
  clearTimeout(lookupTimer);
  const id = ++requestId;
  const term = $('word').value.trim();
  resetResults();
  $('save').disabled = !!term;
  $('dictionary-result').textContent = term ? '正在查询本地词典…' : '输入后自动查询本地词典';
  if (!term) return;
  try {
    const newWord = current.kind !== 'edit' || term !== current.record.word || current.pickedHeadword;
    const result = await lookup(term, current.dictionaryKey, {preferLemma:newWord});
    if (id !== requestId) return;
    const {choices, entries, warning, detail} = result;
    if (newWord && result.lemma) setSaveWord(result.lemma);
    if (active) {
      current.typedLookup = null;
      const fromPdf = current.kind === 'selection' && current.record.word.trim() === term;
      countLookup(current.lemma || term,fromPdf ? current.record : undefined);
    } else if (current.kind === 'manual'&&(!current.record.fromHistory||current.record.word!==term)) current.typedLookup = current.lemma || term;
    // Never attach a surface form's pronunciation to the saved lemma.
    if (!warning) current.phonetics = current.lemma
      ? phonetics({entries},current.lemma) : phonetics(result,term);
    renderLemma($('od-matches'), result, term, key => {
      current.dictionaryKey = key;
      current.pickedHeadword = true;
      resetSuggestion();
      query();
    });
    renderDetail(detail, !entries && !choices.length ? '未收录，可手动填写释义' : '');
    const senses = dictionarySenses(result);
    const short = senses.filter(s => s.gloss && s.part !== 'name');
    const preferred = short.filter(s => s.source.startsWith('自定义') || s.priority === '核心');
    current.shortGloss = formatSenses((preferred.length ? preferred : short.length ? short : senses).slice(0,3));
    let suggestion;
    // The initial choices are the custom and ECDICT lines, ahead of the rich entries.
    for (const sense of senses.slice(0, choices.length)) {
      const translation = formatSense(sense);
      if (!translation) continue;
      const label = sense.source.startsWith('自定义') && sense.part ? translation : sense.definition;
      const button = makeChoice(translation,sense.source,label);
      $('choices').append(button);
      suggestion ||= button;
    }
    $('choices').scrollTop = 0;
    if (entries) {
      current.dictionaryKey = result.match.headword;
      const local = renderOpen(result, term, makeChoice);
      suggestion ||= local;
    } else if (choices.length) {
      const sources = [...new Set(choices.map(c => c.source.split(' · ')[0]))];
      const result = $('dictionary-result');
      if (result.textContent !== '本地词典') sources.push(result.textContent);
      result.textContent = sources.join(' · ');
    }
    if (senses.length > 1) {
      const combined = formatSenses(senses);
      allText = senses.some(s => formatSense(s) === combined) ? '' : combined;
      missingGlosses = senses.filter(s => !s.gloss).length;
      beforeAll = {value:suggestion?.definition || '', choice:suggestion, kind:'choice'};
      collectAll.hidden = $('choice-hint').hidden = !allText;
      markChoices($('definition').value);
    }
    if (warning) $('dictionary-result').append('　' + warning);
    $('save').disabled = false;
    if (current.definitionKind === 'auto') {
      if (current.kind === 'selection' && allText) selectDefinition(allText);
      else if (suggestion) selectDefinition(suggestion.definition,suggestion);
    }
    // A cached lookup can reopen the same size card within one frame.
    // ResizeObserver then sees no change from the previous editor.
    placeCard();
  } catch {
    if (id === requestId) {
      $('save').disabled = false;
      $('dictionary-result').textContent = '暂时无法查词，可手动填写释义';
    }
  } finally {
    if (id === requestId) {
      compactResult();
      const session = current;
      const head=current.lemma || term;
      priorSenses($('prior-senses'),items,session,head,item=>showCard('edit',item),
        row=>{closeCard();closeDrawer();books.follow(row);});
      placeCard();
      cardFamily.setWord(head);
      known.card(current.kind === 'edit' ? '' : current.lemma || term,() => {
        if (session === current) closeCard();
      });
    }
    if (id === requestId && current?.quickSave) {
      current.quickSave = false;
      $('word-form').requestSubmit($('save'));
    }
  }
}
$('word').oninput = () => {
  current.typedLookup = null;
  sizeWord();
  current.dictionaryKey = undefined;
  current.pickedHeadword = false;
  resetResults();
  $('save').disabled = !!$('word').value.trim();
  $('dictionary-result').textContent = '';
  ++requestId;
  resetSuggestion();
  $('form-error').textContent = '';
  clearTimeout(lookupTimer);
  lookupTimer = setTimeout(query, 260);
};
$('word').onkeydown = event => {
  if (event.key === 'Enter' && !event.isComposing && !event.ctrlKey && !event.metaKey) {
    event.preventDefault();
    query(true);
  }
};
$('lookup').onclick = () => query(true);
$('definition').oninput = () => {
  current.definitionKind = 'manual';
  markChoices($('definition').value);
};
$('online').onclick = async () => {
  const session = current, id = requestId;
  if (!online || session?.kind !== 'selection' || onlineRequest ||
      session.record.word.trim() !== $('word').value.trim()) return;
  const request = onlineRequest = new AbortController();
  const active = () => session === current && id === requestId && onlineRequest === request;
  showOnlineButton();
  $('form-error').textContent = '';
  try {
    const response = await fetch('./api/translate', {
      method: 'POST', headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({text: session.record.word}), signal:request.signal
    });
    const data = await response.json();
    if (!active()) return;
    if (!response.ok) { $('form-error').textContent = data.error; return; }
    addChoice(data.translation, 'DeepL', true);
    $('choices').scrollTop = $('lookup-body').scrollTop = 0;
    if (current.definitionKind === 'auto') selectDefinition(data.translation,null,'choice');
  } catch {
    if (active()) $('form-error').textContent = '无法连接翻译服务，可手动填写。';
  } finally {
    if (onlineRequest === request) {
      onlineRequest = null;
      showOnlineButton();
    }
  }
};
$('word-form').onsubmit = async event => {
  event.preventDefault();
  if (!current || $('save').disabled || $('save').hidden) return;
  const session = current;
  const {kind, record} = session;
  const editing = kind === 'edit';
  const word = current.lemma || $('word').value.trim(), definition = $('definition').value.trim();
  if (!word || (!definition&&!session.appendTo)) { $('form-error').textContent = '请填写单词和释义。'; return; }
  const filename = kind === 'selection' ? record.filename : $('source-file').value.trim();
  const page = kind === 'selection' ? record.page : Number($('source-page').value) || '';
  const entry = {word, definition, sentence: $('sentence').value.trim(), filename, page};
  const tags=parseTags($('word-tags').value);
  if(tags.length)entry.tags=tags;
  if(session.standalone||editing&&record.standalone)entry.standalone=true;
  const knownSource = !editing && known.source(word);
  if (knownSource && knownSource !== 'exclude') entry.recollected = knownSource;
  if (record.preview) entry.preview = true;
  if (record.fromHistory&&record.surface&&word===record.word)entry.surface=record.surface;
  if (record.bookId && filename === record.filename) entry.bookId = record.bookId;
  if (filename === record.filename && page === record.page) {
    if (record.anchor) entry.anchor = record.anchor;
    if (Number.isFinite(record.offset)) entry.offset = record.offset;
  }
  if (kind === 'selection' && current.lemma && record.word === $('word').value.trim()) entry.surface = record.word;
  if (editing && keyOf(word) === keyOf(record.word)) {
    if(record.examples)entry.examples=record.examples.filter((_,i)=>!session.dropExamples?.has(i));
    if (record.surface) entry.surface = record.surface;
    if (record.review) entry.review = record.review;
    if (record.recollected) entry.recollected = record.recollected;
    if (record.studySentence) entry.studySentence = record.studySentence;
    if (record.studyCredit) entry.studyCredit = record.studyCredit;
  }
  if (current.dictionaryKey) entry.dictionaryKey = current.dictionaryKey;
  if (current.phonetics) entry.phonetics = current.phonetics;
  else if (editing && word === record.word && record.phonetics) entry.phonetics = record.phonetics;
  if (editing) entry.id = record.id;
  const chapter = chapterField.value.trim();
  $('save').disabled = $('form-body').inert = true;
  cancelTranslation();
  try {
    const title = session.customChapter ? chapter : chapter || await session.chapterReady;
    if (title || session.customChapter || !editing || record.chapter !== undefined) entry.chapter = title || '';
    if(session.appendTo) {
      if(!entry.sentence){displayCompact(false);$('sentence').focus();}
      const target=session.appendTo;
      let next;
      try{next=appendExample(target,entry);}
      catch(e){$('form-error').textContent=e.message;$('save').disabled=$('form-body').inert=false;return;}
      await records.save(next,target);
    } else await records.save(entry,editing ? record : undefined);
    if (session.typedLookup) countLookup(session.typedLookup);
    const active = current === session;
    if (active) {
      closeCard();
      $('search').value = '';
      if (!sources.filter([entry]).length) sources.reset();
      if (!editing) $('list').scrollTop = 0;
    }
    await updated();
    if (!current) toast(session.appendTo ? '已追加原句，保留原复习进度' : editing ? '已保存修改' : '已加入生词本');
  } catch (error) {
    const conflict = error instanceof RecordConflict;
    const message = conflict ? error.message : '保存失败，请检查浏览器的存储权限和可用空间。';
    if (current !== session) return toast(message,true);
    $('save').disabled = $('form-body').inert = false;
    if(session.appendTo&&conflict){$('form-error').textContent='原卡已变动，请重新查询并选择义项。';await refresh();return;}
    if (!conflict) { $('form-error').textContent = message; return; }
    $('toast').hidden = true;
    const notice = $('edit-conflict');
    notice.querySelector('p').textContent = message + '本次未保存，草稿仍在。';
    notice.hidden = false;
    $('save').hidden = true;
    $('reload-record').hidden = !error.latest;
    $('reload-record').onclick = async () => {
      try {
        const latest = await records.get(record.id);
        if (current !== session || session.kind !== 'edit') return;
        if (latest) return showCard('edit',latest);
        notice.querySelector('p').textContent = '这条生词已在其他页面删除。草稿仍在。';
        $('reload-record').hidden = true;
      } catch { storageError(); }
    };
    $('keep-draft').onclick = () => {
      session.kind = 'manual';
      $('card-heading').textContent = '手动添加';
      $('save').querySelector('use').setAttribute('href',icon('plus'));
      setSaveWord(session.lemma);
      notice.hidden = true;
      $('save').hidden = false;
    };
    await refresh();
  }
};
$('dismiss').onclick = closeCard;
$('word-form').addEventListener('input',() => {
  if (current) { current.quickSave = false; current.edited = true; }
});
document.addEventListener('keydown',event => {
  if (event.defaultPrevented || event.isComposing || event.altKey || event.shiftKey ||
      document.querySelector('dialog[open]')) return;
  const save = (event.ctrlKey || event.metaKey) && event.key === 'Enter';
  const typing = event.target.isContentEditable || event.target.closest('input,textarea,select');
  if (save && !current && !typing) reader.checkSelection();
  if (!current || $('form-body').inert || $('save').hidden) return;
  if (current.kind === 'selection' && !typing && (event.ctrlKey || event.metaKey) &&
      event.key.toLowerCase() === 'f' && !current.edited) {
    event.preventDefault();
    const query = current.record.word;
    closeCard();
    reader.findText(query);
    return;
  }
  if (save) {
    event.preventDefault();
    if (event.repeat) return;
    if (!$('save').disabled) $('word-form').requestSubmit($('save'));
    else if (current.kind === 'selection') current.quickSave = true;
    return;
  }
  if (current.kind !== 'selection' || event.ctrlKey || event.metaKey || typing ||
      !/^(ArrowUp|ArrowDown|[0-9])$/.test(event.key)) return;
  const choices = [...$('lookup-body').querySelectorAll('button.choice:enabled')];
  if (!choices.length) return;
  event.preventDefault();
  if (event.key === '0') {
    if (allText && $('definition').value !== allText) collectAll.click();
    return;
  }
  const index = choices.findIndex(button => button.getAttribute('aria-pressed') === 'true');
  let next = Number(event.key) - 1;
  if (event.key === 'ArrowDown') next = (index+1) % choices.length;
  if (event.key === 'ArrowUp') next = (index <= 0 ? choices.length : index) - 1;
  const button = choices[next];
  if (!button) return;
  const fold = button.closest('details');
  if (fold) fold.open = true;
  button.click();
  if (!card.classList.contains('compact')) button.scrollIntoView({block:'nearest'});
});
document.addEventListener('pointerdown', event => {
  if (!card.hidden && !card.contains(event.target) && !event.target.closest('.family-dialog')) closeCard();
});
document.addEventListener('keydown', e => {
  if (e.key !== 'Escape' || document.querySelector('dialog[open]')) return;
  if (!card.hidden) closeCard();
  else closeDrawer();
});

// Dictionary management. Imported rows stay in IndexedDB and are never uploaded.
document.querySelectorAll('[data-close]').forEach(btn => {
  btn.onclick = () => btn.closest('dialog').close();
});
$('help').onclick = () => $('guide').showModal();
async function showCount() {
  try {
    const count = await custom.count();
    $('custom-total').textContent = count.toLocaleString('zh-CN') + ' 词条';
    $('clear-custom').disabled = !count;
  } catch { storageError(); }
}
$('manage').onclick = () => {
  $('import-status').textContent = '';
  $('settings').showModal();
  showCount();
};
$('template').onclick = () => download('自定义词库模板.csv',
  '\ufeffword,definition,uk,us,pos,example,translation,forms,synonyms,antonyms\r\n' +
  'canopy,林冠层,ˈkænəpi,ˈkænəpi,n,Light came through the canopy.,阳光穿过林冠层。,复数 canopies,,\r\n' +
  'at first glance,乍一看,,,phrase,,,,,\r\n');
$('import').onclick = () => $('csv-input').click();
$('csv-input').onchange = async event => {
  const file = event.target.files[0];
  event.target.value = '';
  if (!file) return;
  const feedback = $('import-status');
  $('import').disabled = true;
  feedback.classList.remove('error');
  feedback.textContent = '正在校验 CSV…';
  try {
    let text;
    try { text = new TextDecoder('utf-8', {fatal: true}).decode(await file.arrayBuffer()); }
    catch { throw Error('请将文件保存为 UTF-8 编码的 CSV 后重试。'); }
    const entries = dictionaryRows(text);
    feedback.textContent = '正在保存词条…';
    try { await custom.add(entries); }
    catch { throw Error('导入失败，未写入词条。请检查本地存储空间。'); }
    await showCount();
    feedback.textContent = '已导入 ' + entries.length.toLocaleString('zh-CN') + ' 个词条。';
  } catch (err) {
    feedback.textContent = err.message;
    feedback.classList.add('error');
  } finally { $('import').disabled = false; }
};
$('clear-custom').onclick = () => ask('清空自定义词库', '确定删除所有导入的词条吗？已收藏的生词和内置词典会保留。', '确认清空', async () => {
  await custom.clear();
  await showCount();
  $('import-status').textContent = '自定义词库已清空。';
  $('import-status').classList.remove('error');
});
async function status() {
  try {
    const data = await fetch('./api/status').then(r => r.json());
    online = data.online;
    showOnlineButton();
    if (online) {
      $('online-status').textContent = '已配置';
      $('online-info').textContent = '点击「用 DeepL 翻译选文」才会发送最初选中的文本。不会附带文件、原句栏或生词记录。API Free 和 Pro 的数据处理规则不同，请勿提交个人信息或机密内容。';
    }
  } catch {}
}
let dictionarySummary, failedShards = false;
function updateDictionaryStatus() {
  if (!dictionarySummary) return;
  const {ready,label} = dictionarySummary;
  $('status-text').textContent = ready && failedShards ? '部分词典可用' : label;
  $('offline').classList.toggle('error',!ready || failedShards);
  $('offline').title = failedShards ? '部分词库分片读取失败，请检查本地词库后重新查词。' : '';
}
dictionaryHealth.addEventListener('change',event => {
  failedShards = event.detail;
  updateDictionaryStatus();
});
async function dictionaryStatus() {
  const load = async path => {
    const r = await fetch('./dictionary/' + path + 'meta.json');
    if (!r.ok) throw Error();
    return r.json();
  };
  const [open, ec] = await Promise.all(['open/',''].map(path=>load(path).catch(()=>null)));
  const fmt = n => n.toLocaleString('zh-CN');
  const first = open ? 'Open Dictionary v2.0 收录 ' + fmt(open.count) + ' 个词条，含 ' +
    fmt(open.senses) + ' 个义项和 ' + fmt(open.pairs) + ' 组双语例句。' : 'Open Dictionary 暂不可用。';
  const second = ec ? '原词和原形均未命中时使用 ECDICT 释义（' + fmt(ec.count) + ' 个词条）。' : 'ECDICT 暂不可用。';
  $('dict-info').textContent = '优先使用自定义释义。' + first + second;
  dictionarySummary = {ready:!!(open && ec),
    label:open && ec ? '离线词典已就绪' : open || ec ? '部分词典可用' : '离线词典不可用'};
  updateDictionaryStatus();
}
// Use only the local record id for a cross-tab link. No filename, PDF text
// or definition travels in the URL or the message.
async function openOriginal(id,exampleIndex) {
  try {
    const item = await records.get(id);
    if (item) {
      const example=Number.isSafeInteger(exampleIndex)?item.examples?.[exampleIndex]:null;
      if (!Number.isSafeInteger(exampleIndex) || example) {
        closeDrawer();
        return books.follow(example ? {...example,word:item.word} : item);
      }
      toast('该例句已变动，请重新选择。',true);
    } else toast('这条收藏已被删除。',true);
  } catch { storageError(); }
  // A stale deep link can also be the initial navigation of a new tab.
  if (!reader.current.total && !reader.loading) return books.start();
}
window.addEventListener('message',event => {
  if (event.origin === location.origin && event.data?.type === 'pdf-vocab-source' &&
      Number.isSafeInteger(event.data.id)) openOriginal(event.data.id,event.data.exampleIndex);
});
function followLink() {
  if (location.hash === '#known') {
    history.replaceState(null,'',location.pathname + location.search);
    known.open();
    return;
  }
  const original = /^#source=(\d+)(?:\.(\d+))?$/.exec(location.hash);
  if (!original) return;
  history.replaceState(null,'',location.pathname + location.search);
  return openOriginal(Number(original[1]),Number(original[2]));
}
window.addEventListener('hashchange',followLink);
Promise.all([refresh(), status(), dictionaryStatus(), followLink() || books.start()]);
