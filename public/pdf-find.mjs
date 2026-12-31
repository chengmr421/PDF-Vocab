import {tidyText} from './core.mjs';
import {searchTerms,matchesFor} from './book-search.mjs';
import {sourceMatch,textRanges} from './pdf-text.mjs';

const $ = id => document.getElementById(id);

export function createPdfFind({goTo,center,readText,total,toast}) {
  const bar = $('pdf-find'), toggle = $('find-toggle'), field = $('pdf-query');
  const whole = $('find-whole'), count = $('find-count'), results = $('find-results');
  const status = $('find-status'), prev = $('find-prev'), next = $('find-next');
  const mounted = new Map(), cache = new Map(), byPage = new Map();
  const groups = {};
  if (window.Highlight && window.CSS?.highlights) {
    for (const [name,priority] of [['match',1],['source',2],['current',3]]) {
      const group = groups[name] = new Highlight();
      group.priority = priority;
      CSS.highlights.set('pdf-' + name,group);
    }
  }
  let target, pending = false, generation = 0, timer, cachedChars = 0;
  let hits = [], selected = -1, shown = 0, scanned = 0, failed = 0, empty = 0;

  function mark(map,matches,group) {
    if (!map || !group || !matches?.length) return;
    for (const [,bounds] of textRanges(map,matches)) group.add(new StaticRange(bounds));
  }
  function redraw() {
    for (const group of Object.values(groups)) group.clear();
    for (const [n,map] of mounted) {
      mark(map,byPage.get(n)?.hits,groups.match);
      if (!target || n < target.page || n > (target.anchor?.endPage || target.page)) continue;
      const match = map && (target.source ? sourceMatch(map.text,target,n) : target);
      if (match && target.source) mark(map,[match],groups.source);
      const focus = match?.focus || match;
      if (focus && !target.anchor?.endPage) mark(map,[focus],groups.current);
      if (!pending || n !== target.page) continue;
      pending = false;
      const first = focus && textRanges(map,[focus]).next().value;
      if (!first) {
        if (target.source) toast('已跳到第 ' + n + ' 页，无法唯一定位原句。',true);
        continue;
      }
      const {startContainer,startOffset,endOffset} = first[1];
      const range = new Range();
      range.setStart(startContainer,startOffset);
      range.setEnd(startContainer,endOffset);
      center(n,range.getBoundingClientRect());
      if (!groups.current) toast('已定位文字，当前浏览器不支持高亮。',true);
    }
  }
  function move(hit) {
    target = hit;
    pending = true;
    goTo(hit.page);
    redraw();
  }
  function showResults(open) {
    results.hidden = !open;
    count.setAttribute('aria-expanded',String(open));
    if (!open) return;
    shown = 0;
    results.replaceChildren();
    appendResults();
    results.scrollTop = 0;
    results.children[selected]?.scrollIntoView({block:'nearest'});
  }
  function appendResults() {
    const limit = Math.min(shown+60,hits.length);
    const fragment = document.createDocumentFragment();
    for (; shown < limit; ++shown) {
      const i = shown, {page,start,end} = hits[i], {text} = byPage.get(page);
      const row = document.createElement('button'), label = document.createElement('small');
      const line = document.createElement('span'), match = document.createElement('mark');
      label.textContent = '第 ' + page + ' 页';
      match.textContent = tidyText(text.slice(start,end));
      // Trim fragments at word boundaries while keeping very long words readable.
      let before = text.slice(Math.max(0,start-42),start).split('\n\n').at(-1);
      let after = text.slice(end,end+48).split('\n\n')[0];
      if (before.length === 42 && start > 42) before = '…' + before.replace(/^\S{1,16}\s/,'');
      if (after.length === 48 && end+48 < text.length) after = after.replace(/\s\S{1,16}$/,'') + '…';
      line.append(before,match,after);
      row.append(label,line);
      row.setAttribute('aria-current',String(i === selected));
      row.onclick = () => { select(i); field.focus(); };
      fragment.append(row);
    }
    results.append(fragment);
  }
  results.onscroll = () => {
    if (results.scrollTop + results.clientHeight >= results.scrollHeight-150) appendResults();
  };
  function progress() {
    count.disabled = next.disabled = prev.disabled = !hits.length;
    count.querySelector('span').textContent = hits.length ? (selected+1) + ' / ' + hits.length : '0 处';
    count.setAttribute('aria-label','查看所有匹配位置，共 ' + hits.length + ' 处' +
      (selected < 0 ? '' : '，当前第 ' + (selected+1) + ' 处'));
    const done = scanned === total();
    const hint = failed ? failed + ' 页读取失败' : empty ? empty + ' 页无文字' : '';
    status.textContent = !field.value.trim() ? '' : !done ? '搜索中 ' + scanned + '/' + total()
      : empty === scanned ? '没有可搜索的文字，请先做 OCR'
      : [!hits.length && '未找到',hint].filter(Boolean).join(' · ');
    status.title = status.textContent;
  }
  function select(i) {
    if (!hits.length) return;
    selected = (i+hits.length) % hits.length;
    showResults(false);
    progress();
    move(hits[selected]);
  }
  function clear() {
    ++generation;
    clearTimeout(timer);
    timer = null;
    hits = [];
    byPage.clear();
    selected = -1;
    scanned = failed = empty = 0;
    target = null;
    pending = false;
    showResults(false);
    results.replaceChildren();
    redraw();
    progress();
  }
  // Only text is cached. PDF pages outside the reader's normal rendering
  // buffer never need canvases or DOM nodes. Discard stale reads on each edit.
  async function scan() {
    timer = null;
    const stamp = generation, query = field.value.trim(), exact = whole.checked;
    const terms=await searchTerms(query,$('find-forms').checked);
    if(stamp!==generation)return;
    let lastYield = performance.now();
    for (let n = 1; n <= total() && generation === stamp; ++n) {
      let text = cache.get(n);
      if (text === undefined) {
        try { text = mounted.get(n)?.text ?? await readText(n); }
        catch { if (stamp !== generation) return; ++failed; }
        if (stamp !== generation) return;
        if (text !== undefined && cachedChars + text.length <= 6000000) {
          cache.set(n,text);
          cachedChars += text.length;
        }
      }
      scanned = n;
      if (text !== undefined && !text.trim()) ++empty;
      const matches = matchesFor(text,terms,exact);
      if (matches.length) {
        for (const hit of matches) {
          hit.page = n;
          hits.push(hit);
        }
        byPage.set(n,{text,hits:matches});
        if (selected === -1 && $('card').hidden && !document.querySelector('dialog[open]')) select(0);
        else mark(mounted.get(n),matches,groups.match);
        if (!results.hidden && shown < 60) appendResults();
      }
      if (performance.now()-lastYield > 24 || n === total()) {
        progress();
        if (n < total()) await new Promise(resolve => setTimeout(resolve,0));
        lastYield = performance.now();
      }
    }
  }
  function search() {
    clear();
    if (field.value.trim()) timer = setTimeout(scan,160);
  }
  function close(focus = false) {
    bar.hidden = true;
    toggle.setAttribute('aria-expanded','false');
    clear();
    if (focus) $('viewport').focus({preventScroll:true});
  }
  function open(query) {
    if (toggle.disabled) return;
    if (query) field.value = query;
    if (bar.hidden || query) {
      bar.hidden = false;
      toggle.setAttribute('aria-expanded','true');
      search();
    }
    field.focus();
    field.select();
  }
  toggle.onclick = () => bar.hidden ? open() : close(true);
  $('find-close').onclick = () => close(true);
  field.oninput = whole.onchange = $('find-forms').onchange = search;
  prev.onclick = () => select(selected-1);
  next.onclick = () => select(selected+1);
  count.onclick = () => showResults(results.hidden);
  field.onkeydown = e => {
    if (e.isComposing || e.key !== 'Enter') return;
    e.preventDefault();
    if (timer) { clearTimeout(timer); scan(); }
    else select(selected + (e.shiftKey ? -1 : 1));
  };
  document.addEventListener('pointerdown',e => {
    if (!results.hidden && !results.contains(e.target) && !count.contains(e.target)) showResults(false);
  });
  document.addEventListener('keydown',e => {
    if (e.isComposing || e.defaultPrevented || document.querySelector('dialog[open]') ||
        !$('card').hidden || document.body.classList.contains('drawer') || !$('marks-panel').hidden) return;
    if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === 'f' &&
        !toggle.disabled && !$('notes').contains(e.target)) {
      e.preventDefault();
      open();
    } else if (e.key === 'Escape' && (!bar.hidden || target) &&
        !(e.target.closest('input,textarea,select') && !bar.contains(e.target))) {
      e.preventDefault();
      e.stopImmediatePropagation();
      if (!results.hidden) { showResults(false); field.focus(); }
      else close(true);
    }
  },true);
  return {
    open,
    add(n,map) { mounted.set(n,map); if (target || byPage.has(n)) redraw(); },
    remove(n) { if (mounted.delete(n) && (target || byPage.has(n))) redraw(); },
    recenter(n) {
      if (target?.page !== n || !n) return;
      pending = true;
      if (mounted.has(n)) redraw();
    },
    cancelJump() {
      pending = false;
      if (target?.source) { target = null; redraw(); }
    },
    source(item) {
      close();
      if (!Number.isInteger(item.page) || item.page < 1 || item.page > total()) return toast('已打开 PDF，但没有有效的来源页码。',true);
      move({...item,source:true});
      $('viewport').focus({preventScroll:true});
    },
    reset() { close(); cache.clear(); cachedChars = 0; field.value = ''; }
  };
}
