import {keyOf, tidyText, sentenceBounds} from './core.mjs';

// The text layer, source anchors and off-screen search must agree on offsets.
// Preserve PDF.js run boundaries even when whitespace is inferred from geometry.
export function pageText(items, spans) {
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
    if (spans) offsets.set(spans[i], text.length);
    text += item.str;
    last = item;
  });
  return {text,offsets};
}

// Emit one range per run. This also handles text split over lines, without
// inserting elements into the PDF.js layer or changing the user's selection.
export function* textRanges(page, hits) {
  let i = 0;
  for (const [span,offset] of page.offsets) {
    const text = span?.firstChild;
    if (text?.nodeType !== Node.TEXT_NODE) continue;
    const end = offset + text.length;
    while (i < hits.length && hits[i].end <= offset) ++i;
    if (i === hits.length) break;
    for (let j = i; j < hits.length && hits[j].start < end; ++j) {
      const hit = hits[j];
      const startOffset = Math.max(0, hit.start - offset);
      const endOffset = Math.min(text.length, hit.end - offset);
      if (endOffset > startOffset) yield [hit, {
        startContainer:text, startOffset, endContainer:text, endOffset
      }];
    }
  }
}

// Most letters can be copied in runs. Map each folded character back to both
// ends of its source, including ligatures, soft hyphens and wrapped words.
function fold(text) {
  const starts = [], ends = [];
  let value = '', last = 0;
  const changes = /(?<=[a-z])-\s*\n\s*(?=[a-z])|\s+|[a-z]\p{M}+|[^\x00-\x7f]\p{M}*/giu;
  function copy(to) {
    value += text.slice(last,to).toLowerCase();
    for (let i = last; i < to; i++) { starts.push(i); ends.push(i+1); }
  }
  for (const {0:raw,index} of text.matchAll(changes)) {
    copy(index);
    last = index + raw.length;
    const replacement = raw[0] === '-' ? '' : /^\s/u.test(raw) ? ' ' : keyOf(raw);
    value += replacement;
    for (let i = 0; i < replacement.length; ++i) { starts.push(index); ends.push(last); }
  }
  copy(text.length);
  return {value,starts,ends};
}

const letter = /[\p{Script=Latin}\p{N}\p{M}_]/u;
export function findMatches(text, query, whole = false) {
  const key = keyOf(query);
  if (!key || !text) return [];
  const {value,starts,ends} = fold(text);
  const hits = [];
  let i = 0;
  while ((i = value.indexOf(key,i)) !== -1) {
    const right = i + key.length;
    if (!whole || !(
      (i > 0 && letter.test(key[0]) && letter.test(value[i-1])) ||
      (right < value.length && letter.test(key.at(-1)) && letter.test(value[right]))
    )) hits.push({start:starts[i],end:ends[right-1]});
    i = right;
  }
  return hits;
}

export function sourceMatch(text, record, page = record.page) {
  const a = record.anchor;
  if (a?.endPage) {
    const start = page === record.page ? a.start : 0;
    const end = page === a.endPage ? a.end : text.length;
    if (start >= 0 && end <= text.length && start < end) return {start,end,focus:{start,end}};
    return null;
  }
  if (a && a.start >= 0 && a.end <= text.length && a.start < a.end &&
      tidyText(text.slice(a.start,a.end)) === a.quote) {
    return {...sentenceBounds(text,a.start,a.end),focus:a};
  }
  // Older records have no coordinates. Never silently choose the first of
  // several identical sentences or the first occurrence of a repeated word.
  const sentences = findMatches(text,record.sentence || '');
  if (sentences.length > 1) return null;
  const words = findMatches(text,record.surface || record.word,true);
  if (sentences.length) {
    const hit = sentences[0];
    const focus = words.find(w => w.start >= hit.start && w.end <= hit.end) || hit;
    return {...hit,focus};
  }
  if (words.length !== 1) return null;
  const [focus] = words;
  return {...sentenceBounds(text,focus.start,focus.end),focus};
}
