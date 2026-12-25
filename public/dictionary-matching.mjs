import {keyOf, lookupKey} from './core.mjs';

export const wordKeys = text => [...new Set([keyOf(text), lookupKey(text)])].filter(Boolean);

export function properGroup(group) {
  return group.proper_name || group.pos === 'name';
}

export function ordinaryGroup(group) {
  return !properGroup(group) && group.meanings.some(m => m.short_gloss?.trim() || m.learner_explanation?.trim());
}

export function listsForm(group, word, standardOnly = false) {
  return group.forms.some(form => keyOf(form.text) === word && (!standardOnly ||
    !form.tags.some(tag => ['dialectal','rare','archaic','obsolete','nonstandard','dated'].includes(tag))));
}

// A root alone can indicate a derivation such as backhander → backhand.
export function inflectionRoot([translation,,root] = []) {
  if (!root) return;
  const gloss = keyOf(translation).replaceAll(' ','');
  const marker = root.replaceAll(' ','') + '的';
  const at = gloss.indexOf(marker);
  if (at >= 0 && /^(?:名词)?(?:复数|过去式|过去时|过去分词|现在分词|第三人称|比较级|最高级)/u.test(gloss.slice(at + marker.length))) {
    return root;
  }
}
