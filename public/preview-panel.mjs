import {prefs} from './reading-store.mjs';
import {keyOf} from './core.mjs';
import {grammarGloss,lookup,records} from './storage.mjs';
import {dictionarySenses,formatSenses} from './open-dictionary.mjs';
import {phonetics} from './phonetics.mjs';
import {previewRanges,previewRecord,previewSource,savedWords,scanPreview,splitPreview} from './preview.mjs';
import {familyIndex,relatedBasis} from './families.mjs';
import {familyLink} from './family-ui.mjs';
import {examplePool} from './learning.mjs';

const $ = id => document.getElementById(id);
const labels = {learning:'学习中',difficult:'需巩固',mastered:'复习已掌握'};
const pageSize = 20;
const articles = new Map([['a','art 一个；一种'],['an','art 一个；一种'],['the','art 这；那（表示特指）']]);
const functionWords = new Set(('and or but if so as though although since because unless until while whether when ' +
  'of in on to with from at for by about through into over under after before between without during against ' +
  'i you he she it we they me him her us them my your his its our their which who what that this these those ' +
  'can could will would may might must shall should').split(' '));

async function previewDefinition(word,result) {
  const senses = dictionarySenses(result).filter(s => s.gloss);
  const personal = senses.filter(s => s.source.startsWith('自定义'));
  if (personal.length) return formatSenses(personal);
  if (articles.has(word)) return articles.get(word);
  if (functionWords.has(word)) {
    const grammar = await grammarGloss(word).catch(() => '');
    if (grammar) return grammar;
  }
  const ordinary = senses.filter(s => s.part !== 'name');
  const candidates = ordinary.length ? ordinary : senses;
  for (const priority of ['核心','常用']) {
    const matches = candidates.filter(s => s.priority === priority);
    if (matches.length) return formatSenses(matches);
  }
  return formatSenses(candidates);
}
function element(tag,cls,text) {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  if (text != null) node.textContent = text;
  return node;
}
function button(label,title,handler,cls = 'text-btn') {
  const control = element('button',cls,label);
  control.title = title;
  control.setAttribute('aria-label',title);
  control.onclick = handler;
  return control;
}

export function createPreview({reader,known,items,updated,closeDrawer}) {
  const dialog = $('preview'), chapter = $('preview-chapter'), pages = $('preview-pages');
  const from = $('preview-from'), to = $('preview-to'), search = $('preview-query'), order = $('preview-order');
  const foundation = $('preview-foundation');
  const names=$('preview-names'),margins=$('preview-margins'),ignore=$('ignore-selected'),restore=$('restore-ignored');
  for(const choice of [names,margins]) {
    choice.checked=prefs.get(choice.id)===true;
    choice.onchange=()=>{prefs.set(choice.id,choice.checked);draw(true);};
  }
  function exclude(words) {
    const s=session;
    if(!s||s.saving)return;
    if(!prefs.set('skipped:'+s.id,[...words]))return status('未能保存本书忽略记录。',true);
    s.ignored=words;
    s.notice='';
    draw(true);
  }
  ignore.onclick=()=>exclude(new Set([...session.ignored,...[...session.selected].map(r=>r.word)]));
  restore.onclick=()=>{
    const s=session;
    if(!s||!s.ignored.size)return;
    const selected=window.prompt('编辑本书忽略列表。删去需要恢复的词，清空可全部恢复。',[...s.ignored].join(', '));
    if(selected!=null)exclude(new Set(selected.toLowerCase().split(/[,，、\s]+/).filter(Boolean)));
  };
  const all = $('preview-all'), list = $('preview-list'), savedList = $('preview-saved');
  let state, session, error = '';
  const live = s => s === session && dialog.open && s.doc === reader.document && s.id === reader.current.id;

  function status(message,failed = false) {
    $('preview-status').textContent = message;
    $('preview-status').classList.toggle('error',failed);
  }
  function open(path,n,recommendation) {
    const {id,filename,page,total} = reader.current;
    if (!id || !total || reader.loading) return;
    closeDrawer();
    session = {id,filename,doc:reader.document,path,n,page,offset:reader.position()?.offset || 0,recommendation};
    session.ignored=new Set(prefs.get('skipped:'+id)||[]);
    from.max = to.max = total;
    from.value = to.value = page;
    $('preview-filename').textContent = filename;
    $('preview-filename').title = filename;
    $('preview-body').hidden = pages.hidden = true;
    search.value = '';
    chapter.replaceChildren(new Option('正在读取目录…',''));
    chapter.disabled = true;
    status('正在读取已掌握词库…');
    actions();
    dialog.showModal();
    configure();
  }
  $('open-preview').onclick = () => open();
  dialog.onclose = () => {
    if (dialog.open) return;
    session = null;
    $('preview-practice').onclick = null;
    list.replaceChildren();
    savedList.replaceChildren();
  };

  function configure() {
    const s = session;
    if (!s || !dialog.open) return;
    if (!live(s)) return dialog.close();
    if (error) return status(error,true);
    const book = state?.books.find(b => b.id === s.id);
    if (!book) {
      const issue = state?.issues.find(b => b.id === s.id);
      if (issue) status(issue.reason,true);
      return;
    }
    if (s.book && s.book.splits.join() === book.splits.join()) {
      if (s.data && !s.saving) draw(false,true);
      return;
    }
    s.book = book;
    const ranges = s.ranges = previewRanges(book);
    const valid = ranges.map((range,i) => {
      const first = range.start.page, last = range.end.page - (range.end.at ? 0 : 1);
      const suffix = last > first ? first + '–' + last : first;
      return new Option(range.title + ' · 第 ' + suffix + ' 页',String(i));
    });
    const divided = book.hasOutline || book.splits.length > 0;
    if (divided) valid.push(new Option('全文 · ' + book.total + ' 页','whole'));
    chapter.replaceChildren(...valid,new Option('自选页码…','pages'));
    chapter.disabled = false;
    const here = book.chapters.findLast(c => c.page < s.page || c.page === s.page && c.offset <= s.offset+.002);
    const selected = s.path ? ranges.findIndex(r => r.title === s.path && r.start.page === s.n)
      : ranges.findIndex(r => r.start === here && r.title === here.title);
    if (s.recommendation) {
      const {index} = s.recommendation;
      chapter.value = index < 0 && divided ? 'whole' : String(Math.max(0,index));
    } else if (!divided && book.total > 1) chapter.value = 'pages';
    else chapter.selectedIndex = Math.max(0,selected);
    choose();
  }
  function choose() {
    pages.hidden = chapter.value !== 'pages';
    chapter.title = chapter.selectedOptions[0]?.textContent || '';
    const recommendation = session.recommendation;
    session.recommendation = null;
    extract(recommendation?.words);
  }
  chapter.onchange = choose;
  pages.onsubmit = event => { event.preventDefault(); extract(); };
  from.oninput = to.oninput = () => {
    if (!session || session.saving) return;
    session.scan = null;
    session.data = null;
    $('preview-body').hidden = true;
    status('核对起止页码后，点击「提取单词」。');
    actions();
  };
  async function extract(recommended) {
    const s = session;
    if (!s?.book || s.saving) return;
    const scan = s.scan = {};
    const active = () => live(s) && s.scan === scan;
    s.data = null;
    foundation.checked = false;
    s.selected = new Set();
    s.hidden = new Set();
    s.pageIndex = s.savedIndex = 0;
    s.visible = [];
    s.notice = '';
    search.value = '';
    $('preview-body').hidden = true;
    actions();
    let range = chapter.value === 'whole' ? {start:{page:1,at:0},end:{page:s.book.total+1,at:0}}
      : s.ranges[Number(chapter.value)];
    if (!pages.hidden) {
      if (!pages.checkValidity() || +from.value > +to.value) {
        return status('请输入有效的起止页码，结束页不能早于起始页。',true);
      }
      range = {start:{page:+from.value,at:0},end:{page:+to.value+1,at:0}};
    }
    try {
      const examples = examplePool();
      const [families,data] = await Promise.all([familyIndex(),scanPreview({book:s.book,range,read:reader.readText,root:state.root,examples,
        saved:savedWords(items(),state.root),active,
        progress:(i,total) => status('正在提取章节单词 · ' + i + ' / ' + total + ' 页')})]);
      s.families = families;
      if (!active()) return;
      s.examples = examples;
      s.data = data;
      if (recommended) {
        order.value = 'freq';
        s.selected = new Set(data.rows.filter(row => recommended.has(row.word)));
        s.notice = '已预选高频新词，可调整勾选';
      }
      $('preview-body').hidden = false;
      draw(true);
    } catch {
      if (active()) status('无法读取这段 PDF 文字，请尝试较小的页码范围或重新打开文件。',true);
    }
  }

  // Fetch compact glosses for visible words only. Do not keep entire rich
  // dictionary entries in memory or send document text to a translator.
  async function definition(row) {
    if (row.definition !== undefined) return;
    return row.pending ||= (async () => {
      try {
        const result = await lookup(row.word);
        row.definition = await previewDefinition(row.word,result);
        row.dictionaryKey = result.match?.headword;
        row.phonetics = phonetics(result,row.word);
        if (!row.definition && result.warning) row.warning = result.warning;
      } catch {
        row.definition = '';
        row.warning = '暂时无法查词';
      }
    })();
  }
  async function fill(s,rows,active) {
    let next = 0;
    async function worker() {
      while (active() && next < rows.length) {
        const row = rows[next++];
        await definition(row);
        if (active()) s.paint.get(row)?.();
      }
    }
    await Promise.all([worker(),worker(),worker()]);
  }
  function actions() {
    const s = session;
    const count = s?.data ? s.selected.size : 0;
    ignore.disabled=!count||s.saving;
    restore.disabled=!s?.ignored.size||!!s?.saving;
    restore.textContent='本书忽略列表 · '+(s?.ignored.size||0);
    names.disabled=margins.disabled=!s?.data||!!s.saving;
    const selected = s?.data ? s.visible.filter(r => s.selected.has(r)).length : 0;
    $('preview-clear').textContent = '已选 ' + count + ' 词' + (count ? ' · 清空' : '');
    $('preview-clear').disabled = $('preview-known').disabled = $('preview-add').disabled = !count || !!s?.saving;
    search.disabled = !s?.data || s.saving;
    order.disabled = !!s?.saving;
    chapter.disabled = !s?.book || s.saving;
    for (const el of pages.elements) el.disabled = !!s?.saving;
    all.checked = !!selected && selected === s.visible.length;
    all.indeterminate = !!selected && !all.checked;
    all.disabled = !s?.data || !s.visible.length || s.saving;
    $('preview-body').inert = !!s?.saving;
    for (const box of list.querySelectorAll('input[type=checkbox]')) {
      box.checked = !!s?.selected?.has(s.visible[Number(box.value)]);
    }
  }
  function showBasis(meta,basis) {
    meta.querySelector('.family-link')?.remove();
    if (!basis) return;
    const link = familyLink(basis.word,(basis.inferred?'推定熟词':'已掌握')+' · '+basis.word+' ↗');
    link.title = '查看同族词 '+basis.word+' 的构词关系';
    link.href += '?tree';
    meta.append(link);
  }
  const locationFor = row => previewSource(row,margins.checked);
  const recordFor = (row,book) => previewRecord(row,book,margins.checked);
  function info(row) {
    const meta = element('div','preview-info');
    const word = element('strong',null,row.word);
    word.lang = 'en';
    const source = element('small',null,(row.visibleCount??row.count) + ' 次 · 第 ' + locationFor(row).page + ' 页');
    source.title = '原文词形 · ' + [...row.forms].join('、');
    meta.append(word,source);
    return meta;
  }
  function newRow(s,row,i) {
    const line = element('div','preview-row');
    const check = element('input');
    check.type = 'checkbox';
    check.value = i;
    check.setAttribute('aria-label','选择 ' + row.word);
    check.onchange = () => {
      if (check.checked) s.selected.add(row);
      else s.selected.delete(row);
      actions();
    };
    const detail = element('div','preview-editor');
    const field = element('textarea');
    field.rows = 2;
    field.placeholder = '输入要收藏的释义';
    field.setAttribute('aria-label','编辑 ' + row.word + ' 的释义');
    field.oninput = () => { row.definition = field.value; paint(); };
    const sentence = element('p');
    sentence.lang = 'en';
    detail.append(sentence,field);
    const gloss = button('正在查词…','查看原句和修改 ' + row.word + ' 的释义',() => {
      row.expanded = !row.expanded;
      paint();
      if (row.expanded) field.focus();
    },'preview-gloss');
    function paint() {
      const ready = row.definition !== undefined;
      gloss.disabled = !ready;
      const text = row.definition?.trim();
      gloss.textContent = !ready ? '正在查词…' : text || (row.warning || '词典未收录') + '，点击补充释义';
      gloss.classList.toggle('missing',ready && !text);
      detail.hidden = !row.expanded || !ready;
      gloss.setAttribute('aria-expanded',String(!detail.hidden));
      if (!detail.hidden && document.activeElement !== field) {
        field.value = row.definition;
        sentence.textContent = recordFor(row,s.book).sentence;
      }
    }
    const tools = element('div','preview-quick');
    tools.append(button('已掌握','标记已掌握 ' + row.word,() => save(true,[row])),
      button('＋ 生词本','将 ' + row.word + ' 加入生词本',() => save(false,[row])));
    const meta = info(row);
    showBasis(meta,row.basis);
    line.append(check,meta,gloss,tools,detail);
    s.paint.set(row,paint);
    paint();
    return line;
  }
  function savedRow(row) {
    const line = element('div','preview-saved-row');
    const heading = info(row);
    heading.append(element('span','preview-state ' + row.state,labels[row.state]));
    line.append(heading,element('p',null,row.definition));
    return line;
  }
  function paginate(id,rows,prop,box) {
    const s = session, bar = $(id), last = Math.max(0,Math.ceil(rows.length/pageSize)-1);
    const page = s[prop] = Math.min(s[prop],last);
    bar.hidden = last === 0;
    bar.querySelector('span').textContent = (page+1) + ' / ' + (last+1);
    bar.firstElementChild.disabled = page === 0;
    bar.lastElementChild.disabled = page === last;
    bar.firstElementChild.onclick = () => { --s[prop]; draw(); box.scrollTop = 0; };
    bar.lastElementChild.onclick = () => { ++s[prop]; draw(); box.scrollTop = 0; };
    return rows.slice(page*pageSize,(page+1)*pageSize);
  }
  function draw(reset = false,refresh = false) {
    const s = session;
    if (!s?.data || !live(s)) return;
    const groups = splitPreview(s.data.rows,savedWords(items(),state.root),state.library);
    const available = new Set(groups.fresh.filter(r => {
      r.visibleCount=r.count-(margins.checked?r.marginHits:0);
      return r.visibleCount>0&&!s.hidden.has(r.word)&&!s.ignored.has(r.word)&&!(names.checked&&r.nameCandidate);
    }));
    for (const row of s.selected) if (!available.has(row)) s.selected.delete(row);
    const q = keyOf(search.value);
    const matches = r => !q || r.word.includes(q) || [...r.forms].some(f => f.includes(q));
    const matchesSearch = [...available].filter(matches);
    const related = matchesSearch.filter(row=>(row.basis = relatedBasis(s.families,row.word,state.library)));
    $('foundation-count').textContent = related.length;
    foundation.disabled = !related.length && !foundation.checked;
    const fresh = s.filtered = foundation.checked ? related : matchesSearch;
    const review = groups.review.filter(row => {
      row.visibleCount = row.count - (margins.checked ? row.marginHits : 0);
      return row.visibleCount > 0 && matches(row);
    });
    if (margins.checked && order.value !== 'az') fresh.sort((a,b) => {
      const first = locationFor(a), second = locationFor(b);
      return first.page-second.page || first.anchor.start-second.anchor.start;
    });
    if (order.value === 'freq') fresh.sort((a,b) => b.visibleCount-a.visibleCount);
    if (order.value === 'az') fresh.sort((a,b) => a.word.localeCompare(b.word,'en'));
    $('preview-count').textContent = fresh.length;
    $('preview-saved-count').textContent = review.length;
    const practice = $('preview-practice');
    practice.disabled = !review.length;
    practice.onclick = () => {
      const words = new Set(review.map(row => row.word));
      // Include later saves without changing the unfiltered examples on toggle.
      const pool = examplePool();
      for (const row of s.examples.rows) {
        if (words.has(row.word) && !(margins.checked && row.margin)) pool.add(row);
      }
      for (const row of review) pool.add(recordFor(row,s.book));
      const examples = pool.rows;
      const tab = window.open('./vocab.html#chapter-review','_blank');
      if (!tab) return status('请允许打开复习标签页后重试。',true);
      // Keep article text out of URLs and persistent storage. Reply only to
      // this newly opened same-origin tab and discard the handoff on timeout.
      const cleanup = () => window.removeEventListener('message',send);
      function send(event) {
        if (event.source !== tab || event.origin !== location.origin || event.data !== 'chapter-ready') return;
        tab.postMessage({type:'chapter-examples',examples},location.origin);
        cleanup();
        clearTimeout(timeout);
      }
      window.addEventListener('message',send);
      const timeout = setTimeout(cleanup,30000);
    };
    const visible = paginate('preview-pager',fresh,'pageIndex',list);
    const saved = paginate('preview-saved-pager',review,'savedIndex',savedList);
    // A delayed library sync after a save must not destroy a new edit,
    // interrupt the user's input method or hide a missing-definition error.
    const unchanged = refresh && visible.length === s.visible.length && visible.every((r,i) => r === s.visible[i]);
    if (unchanged) list.querySelectorAll('.preview-info').forEach((meta,i)=>showBasis(meta,visible[i].basis));
    if (!unchanged) {
      s.visible = visible;
      s.paint = new Map();
      list.replaceChildren(...visible.map((row,i) => newRow(s,row,i)));
      if (!fresh.length) list.append(element('p','preview-empty',foundation.checked ? '暂无符合筛选的同族新词，可取消「已有词汇基础」。' : q ? '没有匹配的新词' :
        groups.fresh.length ? '未显示新词，可调整上方过滤条件。' : !s.data.rows.length ? '未提取到英文单词。扫描件需要先做 OCR。' : '这个范围内的单词都已掌握或收藏。'));
      fill(s,visible,() => live(s) && s.visible === visible);
    }
    savedList.replaceChildren(...saved.map(savedRow));
    if (!review.length) savedList.append(element('p','preview-empty',q ? '没有匹配的生词' : '本次预习范围内没有已收藏的生词。'));
    if (reset) list.scrollTop = savedList.scrollTop = 0;
    if (!unchanged || !$('preview-status').classList.contains('error')) {
      status([s.notice,available.size<groups.fresh.length?'按设置隐藏 '+(groups.fresh.length-available.size)+' 词':'','已过滤 ' + groups.known + ' 个熟词',s.data.empty ? s.data.empty + ' 页无文字' : '',
        '点击释义可查看原句或修改释义'].filter(Boolean).join(' · '));
    }
    actions();
  }

  async function save(mastered,rows) {
    const s = session;
    if (!s?.data || !rows.length || s.saving) return;
    s.saving = true;
    actions();
    status(mastered ? '正在确认掌握…' : '正在准备释义…');
    try {
      if (!mastered) await fill(s,rows,() => live(s));
      if (!live(s)) return;
      const missing = !mastered && rows.find(row => !row.definition?.trim());
      if (missing) {
        missing.expanded = true;
        s.saving = false;
        if (!s.filtered.includes(missing)) {
          search.value = '';
          foundation.checked = false;
          draw();
        }
        s.pageIndex = Math.floor(s.filtered.indexOf(missing)/pageSize);
        draw(true);
        list.querySelectorAll('textarea')[s.visible.indexOf(missing)]?.focus();
        status('「' + missing.word + '」缺少释义，请先补充。本次尚未收藏，已保留勾选。',true);
        return;
      }
      if (mastered) {
        const words = rows.map(r => r.word);
        await known.confirm(words);
        for (const word of words) s.hidden.add(word);
        s.notice = '已标记 ' + words.length + ' 个熟词';
      } else {
        const entries = rows.map(row => ({...recordFor(row,s.book),definition:row.definition.trim()}));
        const added = await records.addPreview(entries,latest => new Set(savedWords(latest,state.root).keys()));
        await updated();
        s.notice = '已加入生词本 ' + added.length + ' 词' + (added.length < rows.length ? '，已跳过重复词' : '');
      }
      for (const row of rows) s.selected.delete(row);
      draw();
    } catch {
      if (live(s)) status('未能保存，请检查浏览器的存储权限和空间。',true);
    } finally {
      if (live(s)) { s.saving = false; actions(); }
    }
  }
  search.oninput = order.onchange = foundation.onchange = () => {
    session.pageIndex = session.savedIndex = 0;
    draw(true);
  };
  all.onchange = () => {
    for (const row of session.visible) {
      if (all.checked) session.selected.add(row);
      else session.selected.delete(row);
    }
    actions();
  };
  $('preview-clear').onclick = () => { session.selected.clear(); actions(); };
  $('preview-add').onclick = () => save(false,[...session.selected]);
  $('preview-known').onclick = () => save(true,[...session.selected]);
  return {
    open,
    recommend(index,words) { open(null,null,{index,words}); },
    sync(next,warning) {
      state = next;
      error = warning;
      session?.hidden?.clear();
      configure();
    }
  };
}
