import {keyOf} from '../public/core.mjs';
import {wordRoots} from '../public/known-words.mjs';
import {seedRows} from '../public/family-seed.mjs';

const posNames = {noun:'n',verb:'v',adj:'adj',adv:'adv'};
const prefixes = ['un','re','dis','non','mis','over','under','pre','inter','anti','in','il','im','ir'];
const suffixes = ['ness','ly','less','ful','ment','able','ible','ability','ibility','ish','ship','hood',
  'er','or','ist','ism','ity','al','ous','ive','ize','ise','ization','ation','ion','tion','sion','ance','ence','ic','ical','en','y'];
// Some links belong to another sense or share only a historical stem.
// For the learner view keep the transparent, present-day sense.
const omit = new Set((`after authority accession factory hippy hummer nappy prefix rubber armor army banner batter bower buddy
  bunny copper cotter error gotten happen hubby badger blazer bunker county cursory customer final lesser
  luster mister muller party porter position quarter question saucer section shower slater slurry spooner
  traction tractor wager
  jagger kitty laity listen maiden patter puppy renal supper tier witness ziggy successive faction charter
  discourse disease disguise disgust dispose dissolve distract distribute immediate intense
  intercom internet interview intermediate inpatient inset intermission mistake precede precursor prescribe
  preserve pretext recap recognition recommend reconciliation recreation redress refuse reliable repair
  repetition repose republic research reserve resolve resort resource retract retreat return revamp review`).split(/\s+/));
// Require both a dictionary edge and a productive formation. Never infer an
// edge from spelling alone, e.g. an unrelated word ending in -er.
function formation(base,word,entry,target) {
  if (word.length <= base.length || entry.forms.has(word)) return '';
  if (word.endsWith(base)) {
    const prefix = word.slice(0,-base.length);
    if (prefixes.includes(prefix) && target.pos.some(p=>entry.pos.includes(p)) &&
        (!['in','il','im','ir'].includes(prefix) || target.pos.includes('adj'))) return prefix + '-';
  }
  if (word.startsWith(base)) {
    const suffix = word.slice(base.length);
    if (suffixes.includes(suffix)) {
      if (suffix === 'er' && !target.pos.includes('n')) return '';
      if (suffix === 'ly' && !target.pos.some(p=>p==='adv'||p==='adj')) return '';
      return '-' + suffix;
    }
  }
  const rules = [
    [/y$/, 'i', ['ly','ness','er','ful','able','ment','al','cation','ty']],
    [/e$/, '', ['able','er','or','ity','ous','ive','ion','ation','al','y','ist','ize','ism','ance','ence']],
    [/le$/, 'l', ['y']], [/ic$/, 'ic', ['ally']], [/ble$/, 'bil', ['ity']],
    [/ate$/, 'at', ['ion','or','ive']], [/ent$/, 'en', ['ce','cy']], [/ant$/, 'an', ['ce','cy']],
    [/ize$/, 'iz', ['ation']], [/ise$/, 'is', ['ation']],
    [/[aeiou][bdfgklmnprst]$/, '$&'+base.at(-1), ['er','able','y','en']]
  ];
  for (const [pattern,stem,endings] of rules) {
    if (!pattern.test(base)) continue;
    const part = base.replace(pattern,stem);
    if (word.startsWith(part) && endings.includes(word.slice(part.length))) return '词干变化';
  }
  return '';
}

export function familyBuilder() {
  const entries = new Map();
  const forms = Object.create(null);
  function add({headword,pos_groups}) {
    // Use precisely the reader's unambiguous form mapping. Otherwise a
    // selectable headword could be saved under a different study key.
    const key = keyOf(headword);
    for (const group of pos_groups) for (const {text} of group.forms) {
      const form = keyOf(text);
      if (form!==key && /\p{L}/u.test(form)) (forms[key] ||= []).push(form);
    }
    if (!/^[a-z]{3,}$/.test(headword)) return;
    const groups = pos_groups.filter(g=>!g.proper_name && posNames[g.pos]);
    const best = groups.flatMap(g=>g.meanings.map(m=>({m,g})))
      .filter(({m})=>m.priority!=='rare' && m.short_gloss)
      .sort((a,b)=>Number(b.m.priority==='core')-Number(a.m.priority==='core'))[0];
    if (!best) return;
    const relations = groups.flatMap(g=>g.relations)
      .filter(r=>['derived_term','related_term'].includes(r.type) && (!r.lang_code || r.lang_code==='en') && /^[a-z]{3,}$/.test(r.word));
    entries.set(headword,{pos:groups.map(g=>posNames[g.pos]),label:posNames[best.g.pos],
      gloss:best.m.short_gloss,forms:new Set(groups.flatMap(g=>g.forms.map(f=>f.text))),relations});
  }
  function finish() {
    const rows = new Map(seedRows().map(row=>[row[0],row]));
    const root = wordRoots(forms);
    const links = new Map();
    for (const [source,entry] of entries) {
      for (const {word:other,type} of entry.relations) {
        const [base,word] = source.length<other.length ? [source,other] : [other,source];
        if (root(base)!==base || root(word)!==word) continue;
        if (!entries.has(other) || rows.has(word) || omit.has(word) || /(?:ed|ing)$/.test(word) || (type==='derived_term' && base!==source)) continue;
        const label = formation(base,word,entries.get(base),entries.get(word));
        if (!label) continue;
        const pos = entries.get(word).pos;
        if (['-y','-less','-ful','-ive','-ous','-able','-ible','-ish'].includes(label) && !pos.includes('adj')) continue;
        if (['-or','-er','-ion','-ment','-ness','-ity','-ist','-ism'].includes(label) && !pos.includes('n')) continue;
        if (['-or','-er'].includes(label) && !entries.get(base).pos.includes('v')) continue;
        const old = links.get(word);
        if (!old || old.base.length<base.length) links.set(word,{base,label});
      }
    }
    function put(word) {
      if (rows.has(word)) return;
      const {label,gloss} = entries.get(word);
      const link = links.get(word);
      rows.set(word,[word,link?.base || '',label,gloss,link?.label || '']);
    }
    for (const [word,{base}] of links) { put(base); put(word); }
    for (const row of rows.values()) {
      const [word,base] = row;
      if (!base || row[4]) continue;
      const info = key=>entries.get(key) || {pos:[rows.get(key)[2]],forms:new Set()};
      row[4] = formation(base,word,info(base),info(word)) || '同族词';
    }
    return [...rows.values()].sort(([a],[b])=>a<b?-1:a>b?1:0);
  }
  return {add,finish};
}
