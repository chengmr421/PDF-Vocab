import {confidence} from './study-tools.mjs';
import {keyOf} from './core.mjs';
import {chooseCsv,download} from './downloads.mjs';
import {createKnownIndex} from './known-index.mjs';
import {spelling,chapterPages} from './known-words.mjs';
import {studyStore} from './storage.mjs';
import {createQuiz} from './known-quiz.mjs';
import {isSuspect,readingMetrics,quizWords} from './learning.mjs';
import {localDay} from './study.mjs';

const $ = id => document.getElementById(id);
const format = n => n.toLocaleString('zh-CN');
const labels = {reading:'阅读推定',review:'复习确认',manual:'手动确认',exclude:'已排除'};
const pageSize = 50;
function node(tag,text,cls) {
  const el = document.createElement(tag);
  if (text != null) el.textContent = text;
  if (cls) el.className = cls;
  return el;
}
function action(text,handler,title) {
  const el = node('button',text,'text-btn');
  el.onclick = handler;
  if (title) el.title = title;
  return el;
}

export function createKnownPanel({reader,toast,ask,closeDrawer,reopen,onReady,learn,items}) {
  const dialog = $('known'), search = $('known-search'), filter = $('known-book');
  const mark = $('mark-known'), scroll = $('known-scroll');
  const index = createKnownIndex(reader,render,status);
  const totals = [...dialog.querySelectorAll('[data-kind]')], tabs = [...dialog.querySelectorAll('[data-view]')];
  let state, view = 'words', kind = '', page = 0, sort = 'hits', filtered = [];
  let message = '', busy = true, cardTerm, closeCard;
  const expanded = new Map(), drafts = new Map();
  let lookups = [], metrics = new Map(), suspects = new Set(), quizEntries;
  const queries = word => metrics.get(word)?.queries || 0;
  function quizRows() {
    return quizEntries ||= [...state.library.words.values()].map(row => {
      const evidence = metrics.get(row.word);
      return evidence ? {...row,count:evidence.hits,books:evidence.books} : row;
    });
  }
  function detect() {
    if (!state) return;
    const chapters = new Map(state.books.map(book => [book.id,book.chapters]));
    quizEntries = null;
    metrics = readingMetrics({chapters,root:state.root},lookups);
    suspects = new Set();
    for (const row of state.library.words.values()) {
      if (isSuspect(row,queries(row.word),state.checks.get(row.word))) suspects.add(row.word);
    }
    $('suspect-count').textContent = format(suspects.size);
  }
  const quiz = createQuiz({index,items,getState:() => state,queries});
  $('quiz-start').onclick = () => {
    if (!state) return;
    const rows = quizRows().filter(r => !filter.value || r.books.has(filter.value));
    quiz(quizWords(rows,suspects,state.checks,localDay(Date.now()),Number($('quiz-size').value)));
  };

  function status(text,working) {
    message = text;
    busy = working;
    $('recount-known').disabled = busy;
    if (!state && !busy) $('known-count').textContent = '暂不可用';
    const info = $('known-status');
    info.classList.toggle('working',busy);
    info.classList.toggle('failed',!busy && !!text);
    if (text) info.textContent = text;
    else if (!state) info.textContent = '正在读取已掌握词库…';
    else if (view === 'suspect') {
      info.textContent = '主动查词满 3 次或自测未通过。自测确认后重新计数，查词不会自动改动掌握状态。';
    } else if (view === 'chapters') {
      const counts = state.books.map(b => b.chapters.filter(c => !c.ignored && c.until).length);
      const missed = state.books.reduce((n,b) => n + b.skipped.length,0);
      info.textContent = '已统计 ' + counts.filter(Boolean).length + ' 份 PDF 的 ' +
        counts.reduce((a,b) => a+b,0) + ' 个章节' +
        (missed ? ' · ' + missed + ' 条收藏未能定位' : '') +
        (state.issues.length ? ' · ' + state.issues.length + ' 份文档待处理' : '');
    } else info.textContent = (state.hasForms ? '' : '无词形索引，暂按原词统计。') +
      (view === 'exclude' ? '恢复后，重新按阅读、复习和手动确认记录判断。'
        : '按词头去重。阅读推定来自每章开头到最靠后收藏之间的未收藏单词。');
    info.title = info.textContent;
    if (!working) onReady?.(state,text);
  }

  async function change(key,value) {
    status('正在更新词库…',true);
    try { await index.setMany([key],value); return true; }
    catch {
      status('设置未保存，请检查浏览器存储权限和空间。',false);
      if (!dialog.open) toast('设置未保存，请检查浏览器存储权限和空间。',true);
      return false;
    }
  }
  function updateCard() {
    const word = state?.root(spelling(cardTerm));
    mark.hidden = !word || state.library.blocked.has(word);
    if (mark.hidden) return;
    const source = state.library.words.get(word)?.source;
    mark.textContent = source === 'reading' ? '推定已掌握' : source === 'review' ? '复习已掌握'
      : source === 'manual' ? '已手动确认' : '标为已掌握';
    mark.disabled = source === 'manual' || source === 'review';
    mark.title = source === 'reading' ? '点击确认已掌握 ' + word : word + ' · ' + mark.textContent;
    mark.onclick = async () => {
      const close = closeCard;
      if (await change(['word',word],'manual')) {
        close?.();
        toast('已确认掌握 ' + word);
      }
    };
  }

  function choose(next,source = '') {
    view = next;
    kind = source;
    for (const tab of tabs) tab.setAttribute('aria-pressed',String(tab.dataset.view === view));
    for (const tile of totals) tile.setAttribute('aria-pressed',String(view === 'words' && tile.dataset.kind === kind));
    $('known-chapters').hidden = view !== 'chapters';
    $('known-vocabulary').hidden = view === 'chapters';
    $('quiz-tools').hidden = view !== 'suspect';
    search.value = filter.value = '';
    $('known-frequent').checked = false;
    page = 0;
    status(message,busy);
    draw(true);
  }
  for (const tab of tabs) tab.onclick = () => choose(tab.dataset.view);
  for (const tile of totals) tile.onclick = () => choose('words',tile.dataset.kind);
  function open() {
    closeDrawer();
    if (!dialog.open) dialog.showModal();
    choose('words');
    readLookups();
    search.focus({preventScroll:true});
  }
  function readLookups() {
    $('quiz-start').disabled = true;
    studyStore.lookups().then(entries => {
      $('quiz-start').disabled = false;
      lookups = entries;
      detect();
      if (dialog.open && view !== 'chapters') draw(false);
    }).catch(() => toast('暂时无法读取查词次数。',true));
  }
  $('open-known').onclick = open;
  $('recount-known').onclick = () => {
    choose('chapters');
    status('正在重新读取 PDF…',true);
    index.refresh(true);
  };
  function render(next) {
    state = next;
    if (dialog.open) detect();
    const {library,books,issues} = state;
    $('known-count').textContent = format(library.total) + ' 词';
    const problems = issues.length + books.filter(b => b.warning || b.skipped.length).length;
    $('known-count').classList.toggle('has-issue',problems > 0);
    $('open-known').title = problems ? problems + ' 份文档有未能回溯的记录，点击查看「章节与回溯」' : '查看已掌握的单词和阅读统计';
    $('known-alert').hidden = !problems;
    $('known-alert').textContent = problems;
    for (const tile of totals) {
      tile.querySelector('strong').textContent = format(tile.dataset.kind ? library.totals[tile.dataset.kind] : library.total);
    }
    const selected = filter.value;
    filter.replaceChildren(new Option('全部书籍',''));
    for (const book of books) filter.add(new Option(bookLabel(book),book.id));
    if (books.some(b => b.id === selected)) filter.value = selected;
    updateCard();
    if (dialog.open) draw(false);
  }

  function bookLabel(book) {
    return book.filename + (state.books.some(b => b !== book && b.filename === book.filename)
      ? ' · ' + book.id.slice(0,6) : '');
  }
  function wordRow(row) {
    const {word,source,count,books} = row;
    const tr = node('tr'), buttons = node('td');
    const badge = node('td');
    badge.append(node('span',labels[source],'known-source ' + source));
    if (source==='reading' && view!=='suspect') {
      const level=node('small',' · '+confidence(row,queries(word)));
      level.title='推定可信度。仅见 1 次或查词满 3 次为低，至少 2 本书共 4 次且未查词为高，其他为中。';
      badge.append(level);
    }
    const volume = node('td',format(books.size));
    volume.title = [...books].map(([id,n]) => (state.documents.get(id)?.filename || id) + ' · ' + n + ' 次').join('\n');
    const set = value => change(['word',word],value);
    if (view === 'suspect') {
      if (state.checks.get(word)?.failed) badge.firstChild.textContent = '未通过';
      buttons.append(action('自测',() => quiz([row]),'检测 '+word));
      if (source !== 'review') buttons.append(action('收藏',() => { dialog.close(); learn(word); },'查词并添加到生词本'));
      else buttons.append(node('small',' · 已收藏'));
    } else if (source === 'reading') buttons.append(action('确认',() => set('manual'),'手动确认已掌握'));
    else if (source === 'manual') buttons.append(action('撤销确认',() => set(null),'恢复按阅读记录判断'));
    else if (source === 'exclude') buttons.append(action('恢复',() => set(state.choices.get(word) === 'exclude-manual' ? 'manual' : null)));
    if (view !== 'suspect' && (source === 'reading' || source === 'manual')) buttons.append(action('排除',() =>
      set(source === 'manual' ? 'exclude-manual' : 'exclude'),'从熟词统计中排除'));
    if (view !== 'suspect' && source === 'review') buttons.append(node('small','随复习更新'));
    const term = node('th',word);
    term.scope = 'row';
    term.lang = 'en';
    tr.append(term,badge,node('td',format(count)),volume,node('td',format(queries(word))),buttons);
    return tr;
  }
  function draw(reset) {
    if (!state) return;
    if (view === 'chapters') return chapters(reset);
    const query = keyOf(search.value);
    const match = state.root(query);
    filtered = (view === 'suspect' ? quizRows() : [...state.library.words.values()]).filter(row =>
      (view === 'suspect' ? suspects.has(row.word) :
        view === 'exclude' ? row.source === 'exclude' : row.source !== 'exclude' && (!kind || row.source === kind)) &&
      (!filter.value || row.books.has(filter.value)) && (!$('known-frequent').checked || row.count >= 3) &&
      (!query || row.word.includes(query) || row.word === match));
    filtered.sort((a,b) => (sort === 'hits' ? b.count-a.count : 0) || a.word.localeCompare(b.word,'en'));
    const last = Math.max(0,Math.ceil(filtered.length / pageSize)-1);
    page = Math.min(page,last);
    $('known-rows').replaceChildren(...filtered.slice(page*pageSize,(page+1)*pageSize).map(wordRow));
    $('known-table').hidden = !filtered.length;
    $('known-empty').hidden = !!filtered.length;
    $('known-empty').textContent = !query && !filter.value && !kind && !state.library.total && view === 'words'
      ? '在 PDF 中收藏生词，或在「章节与回溯」标记读完的章节。' : view === 'suspect' ? '当前范围没有疑似词，也可以抽测阅读推定词。' : '没有符合条件的单词';
    $('sort-known').textContent = sort === 'az' ? '单词 ↑' : '单词';
    $('sort-hits').replaceChildren('出现',node('span','次数'),sort === 'hits' ? ' ↓' : '');
    $('known-matches').textContent = '共 ' + format(filtered.length) + ' 词' + (filter.value ? ' · 次数为所有书籍合计' : '');
    $('known-page').textContent = (page+1) + ' / ' + (last+1);
    $('known-prev').disabled = page === 0;
    $('known-next').disabled = page === last;
    $('known-export').disabled = !filtered.length;
    if (reset) scroll.scrollTop = 0;
  }
  search.oninput = filter.onchange = $('known-frequent').onchange = () => { page = 0; draw(true); };
  $('known-next').onclick = () => { ++page; draw(true); };
  $('known-prev').onclick = () => { --page; draw(true); };
  $('sort-known').onclick = () => { sort = 'az'; page = 0; draw(true); };
  $('sort-hits').onclick = () => { sort = 'hits'; page = 0; draw(true); };
  $('known-export').onclick = () => {
    const list = filtered, suspect = view === 'suspect';
    const title = suspect ? '疑似未掌握' : '已掌握词库';
    const columns = '来源、出现次数、涉及书籍数' + (suspect ? '、查词次数和疑似未掌握的原因' : '');
    chooseCsv(list,title,'完整记录另含' + columns + '。这些信息会透露学习情况。',() => {
      const header = '单词,来源,出现次数,涉及书籍' + (suspect ? ',查词次数,原因' : '');
      const rows = list.map(r => {
        const fields = [r.word,labels[r.source],r.count,r.books.size];
        if (suspect) fields.push(queries(r.word),state.checks.get(r.word)?.failed ? '自测未通过' : '多次查词');
        return fields.join(',');
      });
      download(title+'.csv','\ufeff'+header+'\r\n'+rows.join('\r\n')+'\r\n');
    });
  };

  function chapterRow(book,section,current) {
    const {key,title,complete,ignored,until,emptyPages} = section;
    const row = node('div',null,'known-chapter' + (ignored ? ' ignored' : ''));
    const detail = node('div'), controls = node('div');
    const words = new Set();
    for (const [raw] of section.counts) {
      const word = state.root(raw), entry = state.library.words.get(word);
      if (entry && entry.source !== 'exclude') words.add(word);
    }
    const word = section.lastWord || '';
    const limit = word ? '「' + (word.length > 32 ? word.slice(0,32) + '…' : word) + '」' : '';
    const label = ignored ? '已排除' : complete ? '整章已读' : until ? '统计至第 ' + until.page + ' 页' + limit : '暂无可定位的收藏';
    const name = node('strong',title);
    if (current) name.append(node('span','当前章节','known-current'));
    detail.append(name,node('small','第 ' + section.page + ' 页起 · ' + label +
      (!ignored && until ? ' · ' + format(words.size) + ' 个熟词' + (emptyPages ? ' · ' + emptyPages + ' 页无文字' : '') : '')));
    const save = (done,off) => change(['chapter',book.id,key],done || off ? {complete:done,ignored:off} : null);
    if (!ignored) controls.append(action(complete ? '撤销读完' : '本章已读完',() => save(!complete,false)));
    controls.append(action(ignored ? '恢复统计' : '排除本章',() => save(complete,!ignored)));
    row.append(detail,controls);
    return row;
  }

  function pageSettings(book) {
    const form = node('form',null,'known-splits');
    const input = node('input'), error = node('small');
    input.setAttribute('aria-label','各章起始页码');
    input.autocomplete = 'off';
    input.placeholder = '例如 1, 15, 38';
    input.value = drafts.get(book.id) ?? [1,...book.splits].join(', ');
    input.oninput = () => { error.textContent = ''; drafts.set(book.id,input.value); };
    const apply = node('button','按页分章','text-btn');
    form.append(node('span','无内置目录 · 各章起始页'),input,apply,error);
    error.setAttribute('role','alert');
    form.onsubmit = async event => {
      event.preventDefault();
      const pages = chapterPages(input.value,book.total);
      if (!pages) {
        error.textContent = '请填写 1 到 ' + book.total + ' 之间的页码，用逗号隔开。';
        return;
      }
      drafts.delete(book.id);
      if (pages.join() === book.splits.join()) { input.value = [1,...pages].join(', '); return; }
      await change(['pages',book.id],pages.length ? pages : null);
    };
    return form;
  }

  function chapters(reset) {
    const panel = $('known-chapters');
    const oldTop = panel.scrollTop;
    const active = reader.current, cursor = reader.position();
    const problems = $('known-issues');
    problems.replaceChildren();
    for (const issue of state.issues) {
      const row = node('div',null,'known-warning');
      row.append(node('div',issue.filename + ' · ' + issue.reason));
      row.append(action('打开原 PDF',() => { dialog.close(); reopen(issue); }));
      if (!issue.id && active.id && !active.isSample) {
        row.append(action('关联当前 PDF',() => ask('关联旧收藏',
          '把仅有文件名「' + issue.filename + '」的旧收藏关联到当前「' + active.filename + '」进行回溯？可以随时解除关联，原收藏保持不变。',
          '确认关联',() => change(['link',issue.filename],active.id))));
      }
      problems.append(row);
    }
    for (const [name,id] of state.bindings) {
      const row = node('div',null,'known-warning');
      row.append(node('div',name + ' · 已关联 ' + (state.documents.get(id)?.filename || id.slice(0,6))),
        action('解除关联',() => change(['link',name],null)));
      problems.append(row);
    }
    const nodes = state.books.map(book => {
      const details = node('details'), summary = node('summary');
      const current = book.id === active.id;
      const count = book.chapters.filter(c => !c.ignored && c.until).length;
      const caption = node('span',bookLabel(book));
      if (current) caption.prepend(node('b','当前阅读','known-current'));
      summary.append(caption,node('small',count + ' / ' + book.chapters.length + ' 章已统计'));
      details.append(summary);
      if (!book.hasOutline && book.total > 1) details.append(pageSettings(book));
      if (book.warning) details.append(node('p',book.warning,'known-warning'));
      if (book.skipped.length) {
        const skipped = book.skipped.slice(0,6).map(i => i.word + (i.page ? '（第 ' + i.page + ' 页）' : '（无页码）'));
        details.append(node('p',book.skipped.length + ' 条收藏无法唯一定位，已跳过。' + skipped.join('、') +
          (book.skipped.length > 6 ? '…' : ''),'known-warning'));
      }
      const here = current && book.chapters.findLast(c => c.page < active.page ||
        c.page === active.page && c.offset <= Math.max(0,cursor?.offset || 0) + .002);
      function rows() {
        if (details.querySelector('.known-chapter')) return;
        details.append(...book.chapters.map(c => chapterRow(book,c,c === here)));
      }
      details.open = expanded.get(book.id) ?? (current || !!book.skipped.length || !!book.warning);
      if (details.open) rows();
      details.ontoggle = () => {
        if (!details.isConnected) return;
        expanded.set(book.id,details.open);
        if (details.open) rows();
      };
      return details;
    });
    $('known-sources').replaceChildren(...nodes);
    panel.scrollTop = reset ? 0 : oldTop;
  }
  return {
    open,update:index.update,
    refresh() {
      if (dialog.open) readLookups();
      index.refresh();
    },
    get state() { return state; },
    source:term => state?.library.words.get(state.root(spelling(term)))?.source,
    confirm:words => index.setMany(words.map(word => ['word',word]),'manual'),
    card(term,close) { cardTerm = term; closeCard = close; updateCard(); }
  };
}
