import {prefs} from './reading-store.mjs';
import {wordForms, wordMatcher} from './word-matches.mjs';
import {textRanges} from './pdf-text.mjs';

const $ = id => document.getElementById(id);

export function createHighlights() {
  const toggle = $('toggle-highlights'), menu = $('highlight-menu'), panel = $('highlight-options');
  const mastered = $('highlight-mastered'), variants = $('highlight-forms');
  if (!window.Highlight || !window.CSS?.highlights) {
    toggle.disabled = true;
    toggle.title = '当前浏览器不支持生词高亮，请使用新版 Chrome 或 Edge。';
    menu.hidden = true;
    return {add() {}, remove() {}, update() {}};
  }
  const groups = {};
  for (const state of ['learning','difficult','mastered']) {
    const group = groups[state] = new Highlight();
    group.priority = -1; // Keep the active selection above the study colors.
    CSS.highlights.set('vocab-' + state,group);
  }
  const pages = new Map();
  let items = [], forms, loading = false, match;
  let enabled = prefs.get('highlight') !== false;
  mastered.checked = prefs.get('highlightMastered') !== false;
  variants.checked = prefs.get('highlightForms') !== false;

  function paint(page, ranges) {
    if (!match) return;
    const hits = match(page.text);
    if (!hits.length) return;
    for (const [hit,bounds] of textRanges(page,hits)) {
      const range = new StaticRange(bounds);
      const group = groups[hit.state];
      group.add(range);
      ranges.push([group,range]);
    }
  }
  function redraw() {
    toggle.setAttribute('aria-pressed',String(enabled));
    toggle.title = enabled ? '关闭生词高亮' : '开启生词高亮';
    for (const group of Object.values(groups)) group.clear();
    match = enabled && items.length ? wordMatcher(items,variants.checked ? forms : {},mastered.checked) : null;
    for (const [page,ranges] of pages) {
      ranges.length = 0;
      paint(page,ranges);
    }
    if (match && variants.checked && !forms && !loading) {
      loading = true;
      wordForms().then(data => {
        forms = data;
        $('form-unavailable').hidden = !!Object.keys(data).length;
        redraw();
      });
    }
  }
  function showMenu(open) {
    panel.hidden = !open;
    menu.setAttribute('aria-expanded',String(open));
  }
  menu.onclick = () => showMenu(panel.hidden);
  toggle.onclick = () => {
    enabled = !enabled;
    prefs.set('highlight',enabled);
    redraw();
  };
  mastered.onchange = variants.onchange = () => {
    prefs.set('highlightMastered',mastered.checked);
    prefs.set('highlightForms',variants.checked);
    redraw();
  };
  document.addEventListener('pointerdown',event => {
    if (!panel.hidden && !panel.contains(event.target) && !menu.contains(event.target)) showMenu(false);
  });
  document.addEventListener('keydown',event => {
    if (panel.hidden || event.key !== 'Escape' || document.querySelector('dialog[open]')) return;
    event.stopImmediatePropagation();
    showMenu(false);
    menu.focus();
  },true);
  redraw();
  return {
    add(page) {
      const ranges = [];
      pages.set(page,ranges);
      paint(page,ranges);
    },
    remove(page) {
      for (const [group,range] of pages.get(page) || []) group.delete(range);
      pages.delete(page);
    },
    update(records) {
      items = records;
      redraw();
    }
  };
}
