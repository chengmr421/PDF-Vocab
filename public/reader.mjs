import {getDocument, GlobalWorkerOptions, TextLayer} from './vendor/pdfjs/build/pdf.min.mjs';
import {tidyText, sentenceAt} from './core.mjs';
import {prefs, getPosition, resumePosition, fingerprint} from './reading-store.mjs';

const vendor = new URL('./vendor/pdfjs/', import.meta.url).href;
GlobalWorkerOptions.workerSrc = vendor + 'build/pdf.worker.min.mjs';
const $ = id => document.getElementById(id);
const view = $('viewport');
const sampleName = 'The Language of Trees.pdf';

// Build offsets for the actual text runs. Searching the string for a word would
// return the wrong sentence when the selected word occurs multiple times.
function textMap(items, spans) {
  const offsets = new Map();
  let text = '', last;
  items.forEach((item, i) => {
    if (last) {
      const size = Math.max(1, last.height, item.height);
      const dy = Math.abs(item.transform[5] - last.transform[5]);
      const gap = item.transform[4] - (last.transform[4] + last.width);
      if (last.hasEOL || dy > size * .65) {
        const block = dy > size * 2 || (item.height && last.height &&
          Math.abs(last.height - item.height) > size * .22);
        text += block ? '\n\n' : '\n';
      } else if (gap > size * .16 && !text.endsWith(' ') && !item.str.startsWith(' ')) text += ' ';
    }
    offsets.set(spans[i], text.length);
    text += item.str;
    last = item;
  });
  return (range) => {
    function index(node, offset) {
      const span = node.nodeType === Node.TEXT_NODE ? node.parentNode : node;
      if (!offsets.has(span)) return null;
      return offsets.get(span) + (node === span && offset ? span.textContent.length : offset);
    }
    let start = index(range.startContainer, range.startOffset);
    let end = index(range.endContainer, range.endOffset);
    if (start == null || end == null) {
      const content = range.cloneContents();
      content.querySelectorAll('br').forEach(n => n.replaceWith('\n'));
      return {word: tidyText(content.textContent), sentence: ''};
    }
    while (start < end && /\s/.test(text[start])) ++start;
    while (end > start && /\s/.test(text[end - 1])) --end;
    const word = tidyText(text.slice(start, end));
    return {word, sentence: word ? sentenceAt(text, start, end) : ''};
  };
}

export function createReader({onSelect, onChange, onRelayout, toast}) {
  let pdf, filename = '', page = 1, mode = 'auto', percent = 100;
  let incoming = 0, activeTask, loadingTask, delayed, pendingSelection, resizing;
  let slots = [], frame = 0, workers = 0, padding = 0, fitArea = {};
  const paper = $('paper');
  const resident = new Set();
  let isSample = false, jump = null;
  let documentId, lifetime, lastCursor, storageWarning = false;
  history.scrollRestoration = 'manual';
  const defaultScale = 96 / 72;
  const levels = [25,33,50,67,75,80,90,100,110,125,150,175,200,250,300,350,400];
  function controls() {
    const pending = !pdf || !!loadingTask;
    $('bookmarks').disabled = pending;
    $('prev').disabled = pending || page <= 1;
    $('next').disabled = pending || page >= pdf?.numPages;
    $('page').disabled = $('zoom').disabled = $('fit').disabled = pending;
    $('minus').disabled = pending || percent <= levels[0];
    $('plus').disabled = pending || percent >= levels.at(-1);
    $('fit').classList.toggle('active', mode === 'fit');
    $('loading').hidden = true;
    clearTimeout(delayed);
    if (pending) delayed = setTimeout(() => { $('loading').hidden = false; }, 260);
    if (document.activeElement !== $('page')) $('page').value = page;
    $('page').style.width = Math.max(40, 17 + String(pdf?.numPages || 1).length * 9) + 'px';
    $('pages').textContent = pdf?.numPages || '–';
    $('percent').textContent = percent + '%';
    $('zoom').value = typeof mode === 'number' ? percent + '%' : mode;
  }
  function setNotice(message) {
    if ($('notice').querySelector('span').textContent === message) return;
    $('notice').querySelector('span').textContent = message;
    $('notice').hidden = !message;
  }
  function failed(message) {
    if (pdf) toast(message, true);
    else {
      $('filename').textContent = '未打开 PDF';
      $('open-error').querySelector('p').textContent = message;
      $('open-error').hidden = false;
      clearTimeout(delayed);
      $('loading').hidden = true;
    }
  }
  async function open(file, {copy = false, cachedId = ''} = {}) {
    if (file && !/\.pdf$/i.test(file.name) && file.type !== 'application/pdf') {
      return toast('请选择 PDF 文件。', true);
    }
    flushPosition();
    const request = ++incoming;
    onChange();
    loadingTask?.destroy().catch(() => {});
    loadingTask = {destroy: async () => {}};
    controls();
    let task;
    try {
      const data = file ? await file.arrayBuffer() : await fetch('./assets/sample.pdf').then(r => {
        if (!r.ok) throw Error();
        return r.arrayBuffer();
      });
      if (request !== incoming) return;
      // PDF.js transfers the buffer to a worker. Take a standalone snapshot first
      // only when the user has enabled browser copies for a new local document.
      const id = !file ? 'sample' : cachedId || await fingerprint(data);
      if (request !== incoming) return;
      const blob = file && copy ? new Blob([data], {type:'application/pdf'}) : null;
      const saved = resumePosition(id);
      task = loadingTask = getDocument({
        data, cMapUrl: vendor + 'cmaps/', cMapPacked: true, wasmUrl: vendor + 'wasm/',
        iccUrl: vendor + 'iccs/', standardFontDataUrl: vendor + 'standard_fonts/',
        useWorkerFetch: true, useSystemFonts: false, enableXfa: false, isEvalSupported: false
      });
      task.onPassword = (update, reason) => {
        if (request !== incoming) return;
        const password = window.prompt(reason === 2 ? '密码错误，请重新输入 PDF 密码' : '请输入 PDF 打开密码');
        if (password === null) update(new Error('cancelled'));
        else update(password);
      };
      const [doc, point] = await Promise.all([task.promise,saved]);
      if (request !== incoming) return task.destroy();
      const resume = point && point.page <= doc.numPages ? point : null;
      const startPages = new Set([1]);
      if (resume) {
        for (let n=resume.page-1; n<=resume.page+1; ++n) {
          if (n > 0 && n <= doc.numPages) startPages.add(n);
        }
      }
      const sizes = new Map(await Promise.all([...startPages].map(async n => {
        const sheet = await doc.getPage(n).catch(e => { if (n === 1) throw e; });
        return [n, sheet?.getViewport({scale: defaultScale})];
      })));
      if (request !== incoming) return task.destroy();
      flushPosition();
      for (const slot of resident) release(slot);
      activeTask?.destroy().catch(() => {});
      activeTask = task;
      pdf = doc;
      loadingTask = null;
      filename = file?.name || sampleName;
      isSample = !file;
      documentId = id;
      lifetime = isSample ? 'sample' : null;
      lastCursor = null;
      mode = zoomMode(resume?.mode);
      page = 1;
      $('filename').textContent = $('filename').title = filename;
      $('sample-badge').hidden = !!file;
      $('open-error').hidden = true;
      setNotice('');
      // Empty, correctly sized page frames keep the scrollbar independent of canvas rendering.
      const initial = sizes.get(1);
      const fragment = document.createDocumentFragment();
      slots = Array.from({length: doc.numPages}, (_, index) => {
        const element = document.createElement('div');
        element.className = 'pdf-page';
        element.dataset.page = index + 1;
        element.setAttribute('aria-label', '第 ' + (index + 1) + ' 页');
        fragment.append(element);
        return {index, element, base: sizes.get(index + 1) || initial, notice: '', map: null, work: null};
      });
      paper.replaceChildren(fragment);
      layout(false, resume);
      return {id, blob, filename, total: doc.numPages};
    } catch (err) {
      if (request !== incoming) return;
      task?.destroy().catch(() => {});
      loadingTask = null;
      controls();
      failed(err.message === 'cancelled' ? '已取消打开加密文档。' : '无法打开 PDF，请检查文件是否完整或更换文件。');
    }
  }
  function measure(slot) {
    const {width, height} = slot.base;
    const fit = Math.max(.01, fitArea.width / width);
    const factor = mode === 'fit' ? fit : mode === 'whole' ? Math.min(fit, Math.max(.01, fitArea.height / height))
      : mode === 'auto' ? Math.min(1, fit) : mode / 100;
    slot.zoom = Math.min(8, factor, 24000 / Math.max(width, height));
    slot.element.style.width = Math.max(1, Math.floor(width * slot.zoom)) + 'px';
    slot.element.style.height = Math.max(1, Math.floor(height * slot.zoom)) + 'px';
  }
  function indexAt(y) {
    let low = 0, high = slots.length - 1;
    while (low < high) {
      const mid = (low + high + 1) >> 1;
      if (slots[mid].element.offsetTop <= y) low = mid;
      else high = mid - 1;
    }
    return low;
  }
  function zoomMode(value) {
    return ['fit','whole','auto',...levels].includes(value) ? value : 'auto';
  }
  function currentSlot() {
    const y = view.scrollTop, h = view.clientHeight;
    const start = indexAt(y + padding);
    if (jump && Math.abs(y - jump.top) > .5) jump = null;
    return jump?.slot ?? (y + h >= view.scrollHeight - 2 && y > 0 ? slots.at(-1)
      : slots[indexAt(y + Math.min(h * .42, slots[start].element.offsetHeight * .65 + padding))]);
  }
  function position() {
    if (!slots.length) return null;
    const slot = currentSlot(), el = slot.element;
    const top = view.scrollTop + padding - el.offsetTop;
    // Store the viewport's top relative to a page, not a pixel count from the
    // beginning of the PDF. Unloaded portrait and landscape pages may differ.
    return {page: slot.index + 1, mode,
      offset: top / Math.max(1, top < 0 ? view.clientHeight : el.offsetHeight),
      x: (view.scrollLeft + view.clientWidth / 2 - el.offsetLeft) / Math.max(1, el.offsetWidth)
    };
  }
  function flushPosition() {
    if (!documentId || !lifetime || !view.clientHeight || !view.clientWidth) return;
    const point = position();
    if (!point || (lastCursor && Object.keys(point).every(k => point[k] === lastCursor[k]))) return;
    // The removal notification may be queued behind a scroll or pagehide.
    // Never recreate a removed position, even if the PDF was reopened elsewhere.
    if (lastCursor && !isSample && getPosition(documentId)?.lifetime !== lifetime) return;
    if (prefs.set('position:' + documentId, {...point,lifetime})) lastCursor = point;
    else if (!storageWarning) {
      storageWarning = true;
      toast('浏览器存储不可用，无法记住阅读位置。', true);
    }
  }
  window.addEventListener('pagehide', flushPosition);
  document.addEventListener('visibilitychange', () => { if (document.hidden) flushPosition(); });
  function layout(keepPosition, point = null) {
    if (!pdf) return;
    // Rebuilding the text layer invalidates its Range, not the user's draft.
    onRelayout?.();
    jump = null;
    const css = getComputedStyle(paper);
    padding = parseFloat(css.paddingTop);
    const width = view.clientWidth, height = view.clientHeight;
    // Pin the point near the reader's eye line during zoom or a window resize.
    const anchor = view.scrollTop > padding ? height * .35 : 0;
    const ref = slots[indexAt(view.scrollTop + anchor)];
    const fraction = (view.scrollTop + anchor - ref.element.offsetTop) / Math.max(1, ref.element.offsetHeight);
    const x = (view.scrollLeft + width / 2) / Math.max(1, view.scrollWidth);
    fitArea = {width: width - 2 * parseFloat(css.paddingLeft), height: height - padding - 12};
    for (const slot of resident) release(slot);
    for (const slot of slots) measure(slot);
    view.scrollTop = keepPosition && anchor ? ref.element.offsetTop + ref.element.offsetHeight * fraction - anchor : 0;
    view.scrollLeft = (keepPosition ? x : .5) * view.scrollWidth - width / 2;
    if (point) align(slots[point.page - 1], point);
    updateVisible();
    controls();
  }
  function release(slot) {
    const work = slot.work;
    slot.work = null;
    work?.paint?.cancel();
    work?.layer?.cancel();
    slot.map = null;
    const canvas = slot.element.querySelector('canvas');
    if (canvas) canvas.width = canvas.height = 0;
    slot.element.replaceChildren();
    delete slot.element.dataset.rendered;
    resident.delete(slot);
  }
  function schedule() {
    if (!frame) frame = requestAnimationFrame(() => { frame = 0; updateVisible(); });
  }
  function updateVisible() {
    if (!slots.length) return;
    const y = view.scrollTop, h = view.clientHeight;
    const current = currentSlot();
    flushPosition();
    const display = Math.max(1, Math.round(current.zoom * 100));
    if (page !== current.index + 1 || percent !== display) {
      page = current.index + 1;
      percent = display;
      controls();
    }
    setNotice(current.notice);
    const low = indexAt(y), high = indexAt(y + h);
    const from = Math.max(0, low - 1), to = Math.min(slots.length - 1, high + 1);
    // Retain a small buffer on both sides. Discard distant bitmaps, never the positions.
    for (const slot of resident) {
      if (slot.index >= from && slot.index <= to) continue;
      if (!$('card').hidden && slot.element.contains(getSelection().anchorNode)) continue;
      release(slot);
    }
    const queue = slots.slice(from, to + 1).filter(slot => !slot.work);
    const priority = s => (s.index < low || s.index > high ? 100000 : 0) + Math.abs(s.index - current.index);
    queue.sort((a, b) => priority(a) - priority(b));
    for (const slot of queue) {
      if (workers >= 2) break;
      paint(slot);
    }
  }
  async function paint(slot) {
    const work = {};
    const alive = () => slot.work === work;
    const element = slot.element;
    slot.work = work;
    resident.add(slot);
    workers++;
    try {
      const sheet = await pdf.getPage(slot.index + 1);
      if (!alive()) return;
      const base = sheet.getViewport({scale: defaultScale});
      if (base.width !== slot.base.width || base.height !== slot.base.height) {
        // An unseen page may be landscape or a different paper size.
        const ref = slots[indexAt(view.scrollTop + padding)].element;
        const top = ref.offsetTop, oldWidth = view.scrollWidth;
        const follow = jump && Math.abs(view.scrollTop - jump.top) <= .5;
        slot.base = base;
        measure(slot);
        if (follow) align(jump.slot, jump.point);
        else view.scrollTop += ref.offsetTop - top;
        if (!follow || !jump.point) view.scrollLeft += (view.scrollWidth - oldWidth) / 2;
      }
      const viewport = sheet.getViewport({scale: slot.zoom * defaultScale});
      const {width: w, height: h} = viewport;
      const ratio = Math.min(Math.max(1.5, window.devicePixelRatio), Math.sqrt(12000000 / (w * h)), 10000 / Math.max(w, h));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.floor(w * ratio));
      canvas.height = Math.max(1, Math.floor(h * ratio));
      const textReady = sheet.getTextContent().catch(() => null);
      work.paint = sheet.render({
        canvas, viewport, transform: [canvas.width / w, 0, 0, canvas.height / h, 0, 0]
      });
      const [, content] = await Promise.all([work.paint.promise, textReady]);
      if (!alive()) return;
      work.paint = null;
      slot.notice = '';
      element.style.setProperty('--total-scale-factor', viewport.scale * viewport.userUnit);
      element.replaceChildren(canvas);
      const items = content?.items.filter(item => typeof item.str === 'string') || [];
      if (items.some(x => x.str.trim().length)) {
        try {
          const layer = document.createElement('div');
          layer.className = 'textLayer';
          content.lang ||= 'en';
          layer.lang = content.lang;
          work.layer = new TextLayer({container: layer, viewport, textContentSource: content});
          await work.layer.render();
          if (!alive()) return;
          slot.map = textMap(items, work.layer.textDivs);
          work.layer = null;
          element.append(layer);
        } catch {
          if (!alive()) return;
          slot.notice = '本页文字层无法读取，可手动添加生词或先做 OCR。';
        }
      } else {
        slot.notice = '本页没有可选文字，可能是扫描件。请先做 OCR 识别再划词，或手动添加生词。';
      }
      element.dataset.rendered = 'true';
      sheet.cleanup();
    } catch {
      if (alive()) {
        slot.notice = '这一页无法显示，仍可滚动到其他页面。';
        element.dataset.rendered = 'error';
        element.textContent = slot.notice;
      }
    } finally {
      workers--;
      schedule();
    }
  }
  view.addEventListener('scroll', schedule, {passive: true});
  function align(slot, point = null) {
    const el = slot.element;
    const delta = point ? point.offset * (point.offset < 0 ? view.clientHeight : el.offsetHeight) : 0;
    view.scrollTop = Math.max(0, el.offsetTop - padding + delta);
    if (point) view.scrollLeft = el.offsetLeft + point.x * el.offsetWidth - view.clientWidth / 2;
    // Several end pages can share one scroll position when zoomed out.
    jump = {slot, point, top: view.scrollTop};
  }
  function goTo(n, point = null) {
    if (!pdf || loadingTask || !Number.isInteger(n) || n < 1 || n > pdf.numPages) {
      $('page').value = page;
      return;
    }
    onChange();
    if (point?.mode && zoomMode(point.mode) !== mode) {
      mode = zoomMode(point.mode);
      layout(false, point);
    } else {
      align(slots[n - 1], point);
      updateVisible();
    }
  }
  async function resolveDestination(dest) {
    const doc = pdf;
    if (typeof dest === 'string') dest = await doc.getDestination(dest);
    if (!Array.isArray(dest) || dest[0] == null) throw Error('无效目标');
    const ref = dest[0];
    const n = 1 + (Number.isInteger(ref) ? ref : await doc.getPageIndex(ref));
    if (!Number.isInteger(n) || n < 1 || n > doc.numPages) throw Error('未知页码');
    return {dest, n};
  }
  async function followDestination({dest, n}) {
    const doc = pdf;
    const sheet = await doc.getPage(n);
    if (doc !== pdf || loadingTask) return;
    const viewport = sheet.getViewport({scale: 1});
    const style = dest[1]?.name;
    // PDF destinations use bottom-left coordinates. Keep the reader's own zoom.
    const top = style === 'XYZ' ? dest[3] : style === 'FitR' ? dest[5]
      : style === 'FitH' || style === 'FitBH' ? dest[2] : null;
    const left = style === 'XYZ' || style === 'FitR' || style === 'FitV' || style === 'FitBV' ? dest[2] : null;
    const [x,y] = viewport.convertToViewportPoint(Number.isFinite(left) ? left : sheet.view[0],
      Number.isFinite(top) ? top : sheet.view[3]);
    const offset = Number.isFinite(top) ? Math.max(0, Math.min(.99, y / viewport.height)) : 0;
    const center = Number.isFinite(left) ? Math.min(1, Math.max(0, x / viewport.width +
      (view.clientWidth / 2 - padding) / slots[n-1].element.offsetWidth)) : .5;
    goTo(n, {page:n, offset, x:center});
  }
  function resize(what) { mode = what; layout(true); }
  function focusMode(value) {
    document.body.classList.toggle('focused', value);
    $('focus').title = value ? '退出专注阅读（Esc）' : '专注阅读';
    $('focus').setAttribute('aria-label', $('focus').title);
    $('focus').setAttribute('aria-pressed', String(value));
    $('focus').querySelector('use').setAttribute('href', './assets/icons.svg#' + (value ? 'shrink' : 'expand'));
  }
  $('prev').onclick = () => goTo(page - 1);
  $('next').onclick = () => goTo(page + 1);
  $('page').onfocus = e => e.target.select();
  $('page').onchange = e => goTo(Number(e.target.value));
  $('page').onblur = e => { e.target.value = page; };
  $('page').onkeydown = e => {
    if (e.key === 'Enter') e.target.blur();
    if (e.key === 'Escape') { e.target.value = page; e.target.blur(); }
  };
  $('minus').onclick = () => resize(levels.findLast(n => n < percent) || 25);
  $('plus').onclick = () => resize(levels.find(n => n > percent) || 400);
  $('zoom').onchange = e => resize(parseInt(e.target.value, 10) || e.target.value);
  $('fit').onclick = () => resize(mode === 'fit' ? 'auto' : 'fit');
  $('focus').onclick = () => focusMode(!document.body.classList.contains('focused'));
  document.addEventListener('keydown', e => {
    if (document.querySelector('dialog[open]') || !$('card').hidden || document.body.classList.contains('drawer')) return;
    if (e.key === 'Escape') focusMode(false);
    if (e.target.matches('input, textarea, select') || e.ctrlKey || e.altKey || e.shiftKey || loadingTask) return;
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      e.preventDefault();
      goTo(page + (e.key === 'ArrowLeft' ? -1 : 1));
    }
  });
  let lastWidth = view.clientWidth, lastHeight = view.clientHeight;
  new ResizeObserver(() => {
    const needsResize = lastWidth !== view.clientWidth || (mode === 'whole' && lastHeight !== view.clientHeight);
    lastWidth = view.clientWidth; lastHeight = view.clientHeight;
    if (!needsResize || typeof mode === 'number') return;
    clearTimeout(resizing);
    resizing = setTimeout(() => layout(true), 120);
  }).observe(view);

  function checkSelection() {
    const selection = getSelection();
    if (selection.isCollapsed || !selection.rangeCount || !$('card').hidden || loadingTask) return;
    const range = selection.getRangeAt(0).cloneRange();
    if (!paper.contains(range.commonAncestorContainer)) return;
    const pageOf = node => (node.nodeType === Node.ELEMENT_NODE ? node : node.parentElement)?.closest('.pdf-page');
    const first = pageOf(range.startContainer);
    const last = pageOf(range.endContainer);
    const slot = slots[Number(first?.dataset.page) - 1];
    if (!slot?.map || !last) return;
    let selected;
    if (first === last) selected = slot.map(range);
    else {
      const content = range.cloneContents();
      content.querySelectorAll('br').forEach(n => n.replaceWith('\n'));
      const word = tidyText([...content.querySelectorAll('.textLayer')].map(layer => layer.textContent).join('\n'));
      selected = {word, sentence: word};
    }
    if (!selected.word) return;
    onSelect({...selected, filename, page: slot.index + 1}, range);
  }
  let pressed = false;
  view.addEventListener('pointerdown', () => { pressed = true; clearTimeout(pendingSelection); });
  document.addEventListener('pointerup', () => {
    if (!pressed) return;
    pressed = false;
    clearTimeout(pendingSelection);
    pendingSelection = setTimeout(checkSelection, 15);
  });
  document.addEventListener('pointercancel', () => { pressed = false; });
  document.addEventListener('selectionchange', () => {
    if (pressed || !view.contains(getSelection().anchorNode)) return;
    clearTimeout(pendingSelection);
    pendingSelection = setTimeout(checkSelection, 280);
  });
  return {
    open, goTo, position, resolveDestination, followDestination,
    outline: () => pdf?.getOutline(),
    trackPosition(id,version) {
      if (documentId !== id) return;
      lifetime = version;
      flushPosition();
    },
    forgetPosition() { documentId = lifetime = null; },
    get current() { return {filename, page, total: pdf?.numPages || 0, isSample, id:documentId,lifetime}; },
    exitFocus: () => focusMode(false),
  };
}
