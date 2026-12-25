import {lookup, supplementalIPA} from './storage.mjs';

// A short reading aid for lists. Keep the full, per-sense pronunciations on
// the dictionary card. Never label a region-neutral IPA as British or American.
export function phonetics({detail = {}, entries = [], match}, word = '') {
  let {uk, us, generic} = detail;
  // A form such as "walked" needs its own IPA in the word list. The IPA
  // shown in the "walk" dictionary entry describes the headword only.
  const groups = match && match.headword !== match.word ? [] : entries.flatMap(entry => entry.pos_groups);
  const preferCommon = word === word.toLowerCase() && groups.some(g => !g.proper_name);
  for (const group of groups) {
    if (preferCommon && group.proper_name) continue;
    for (const {ipa, tags} of group.pronunciations) {
      if (!ipa) continue;
      if (tags.includes('UK')) uk ||= ipa;
      else if (tags.includes('US')) us ||= ipa;
      else if (!tags.length) generic ||= ipa;
    }
  }
  if (uk || us) return {uk, us};
  if (generic) return {generic};
}

export async function listPhonetics(word, result) {
  const sounds = phonetics(result,word);
  if (!sounds && result.entries) return supplementalIPA(word);
  return sounds;
}

export function renderPhonetics(box, sounds) {
  box.replaceChildren();
  for (const [key, label] of [['uk','英'], ['us','美'], ['generic','音标']]) {
    const ipa = sounds?.[key]?.trim();
    if (!ipa) continue;
    const pair = document.createElement('span');
    const region = document.createElement('small');
    region.textContent = label;
    const text = document.createElement('span');
    text.lang = 'en';
    text.textContent = /^(?:\/.*\/|\[.*\])$/u.test(ipa) ? ipa : '/' + ipa + '/';
    pair.append(region, text);
    box.append(pair);
  }
}

// Records saved before phonetics were added are read-only here. Resolve just
// the visible rows, with bounded parallelism, and cache only the tiny IPA data.
export function pronunciationList(root) {
  const cache = new Map(), waiting = new Map(), rows = new WeakMap();
  let running = 0;
  async function drain() {
    if (running >= 2) return;
    running++;
    try {
      while (waiting.size) {
        const [row, {box, word}] = waiting.entries().next().value;
        waiting.delete(row);
        if (!row.isConnected) continue;
        observer.unobserve(row);
        try {
          if (!cache.has(word)) {
            const result = await lookup(word);
            const sounds = await listPhonetics(word,result);
            if (!result.warning) cache.set(word, sounds);
            if (row.isConnected) renderPhonetics(box,sounds);
          } else renderPhonetics(box,cache.get(word));
        } catch { /* Leave the saved word available even if a shard fails. */ }
      }
    } finally { running--; }
  }
  const observer = new IntersectionObserver(events => {
    for (const {target, isIntersecting} of events) {
      if (isIntersecting && target.isConnected) waiting.set(target,rows.get(target));
      else waiting.delete(target);
    }
    drain();
    if (waiting.size) drain();
  }, {root, rootMargin: '80px 0px'});
  return {
    reset() { observer.disconnect(); waiting.clear(); },
    attach(row, box, item) {
      if (item.phonetics) return renderPhonetics(box, item.phonetics);
      if (cache.has(item.word)) return renderPhonetics(box, cache.get(item.word));
      rows.set(row, {box, word:item.word});
      observer.observe(row);
    }
  };
}
