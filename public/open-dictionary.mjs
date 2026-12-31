import {keyOf, lookupKey} from './core.mjs';

// The order of entries, (pos, etymology_id) groups and senses is the order
// shipped by the upstream distribution. The editor saves compact translations.
const $ = id => document.getElementById(id);
const posNames = {noun:'名词', verb:'动词', adj:'形容词', adv:'副词', pron:'代词', name:'专有名词',
  num:'数词', prep:'介词', intj:'感叹词', det:'限定词', phrase:'短语', proverb:'谚语', prefix:'前缀', suffix:'后缀'};
const priorities = {core:'核心',common:'常用',rare:'生僻'};
const formNames = {'third-person':'第三人称','second-person':'第二人称','first-person':'第一人称',
  present:'现在式',past:'过去式',singular:'单数',plural:'复数',superlative:'最高级',comparative:'比较级',
  subjunctive:'虚拟式',imperative:'祈使式',archaic:'古用',obsolete:'废用',nonstandard:'非标准',
  colloquial:'口语',rare:'罕用',UK:'英',US:'美',participle:'分词',dialectal:'方言',canonical:'标准形式',
  Early:'早期',Modern:'现代',formal:'正式',informal:'非正式',especially:'尤指',proscribed:'不推荐',
  sometimes:'有时',uncommon:'不常用',possibly:'可能',common:'常用',slang:'俚语',Scotland:'苏格兰',
  regional:'地区用法',suppletive:'异根形式',childish:'儿语','Southern-US':'美国南部',Lao:'老挝语',
  humorous:'诙谐',alternative:'变体',Commonwealth:'英联邦',dated:'旧式',nominative:'主格',
  reflexive:'反身',hypercorrect:'矫枉过正',Australia:'澳大利亚',poetic:'诗歌用语',perfect:'完成式',
  subjective:'主格',objective:'宾格',also:'亦作',Canada:'加拿大',Internet:'网络用语',
  'pronunciation-spelling':'按读音拼写',Geordie:'纽卡斯尔方言','Northern-England':'英格兰北部',
  'gender-neutral':'性别中立',feminine:'阴性',masculine:'阳性',literary:'文学用语',often:'常用',
  modal:'情态',misconstruction:'误用','in-compounds':'用于复合词',usually:'通常',
  'multiword-construction':'多词结构','error-unknown-tag':'标签不详','error-unrecognized-form':'词形未识别'};
function el(tag, cls, text) {
  const item = document.createElement(tag);
  if (cls) item.className = cls;
  if (text) item.textContent = text;
  return item;
}
function fold(label, cls) {
  const block = el('details',cls);
  block.append(el('summary','',label));
  return block;
}
function formLabel(tags) {
  if (tags.join('/') === 'present/singular/third-person') return '第三人称单数';
  if (tags.includes('participle') && (tags.includes('past') || tags.includes('present'))) {
    return [...tags.filter(t => !['participle','past','present'].includes(t)).map(t=>formNames[t] || t),
      tags.includes('past') ? '过去分词' : '现在分词'].join(' ');
  }
  return tags.map(t => formNames[t] || t).join(' ') || '词形';
}
const openName = 'Open Dictionary v2.0';
export function formKinds({entries, match}) {
  if (!match || match.headword === match.word) return '';
  const kinds = new Set();
  for (const entry of entries) for (const group of entry.pos_groups) {
    for (const {text,tags} of group.forms) {
      if (keyOf(text) !== match.word) continue;
      if (tags.some(tag => ['archaic','obsolete','dialectal','nonstandard'].includes(tag))) continue;
      if (tags.includes('participle')) kinds.add(tags.includes('past') ? '过去分词' : '现在分词');
      else if (tags.includes('past')) kinds.add('过去式');
      else if (tags.includes('present')) kinds.add(tags.includes('third-person') && match.word !== 'are' ? '第三人称单数' : '现在式');
      else for (const tag of ['plural','comparative','superlative']) {
        if (tags.includes(tag)) kinds.add(formNames[tag]);
      }
    }
  }
  return [...kinds].sort((a,b) => Number(a === '过去分词') - Number(b === '过去分词')).join(' / ');
}

// Keep the lemma outside both the scrolling senses and the editable text.
// The review dialog shows the saved choice without changing the record.
export function renderLemma(box, result, term, chooseMatch) {
  box.replaceChildren();
  const {match, choices, detail} = result;
  if (!match && !choices.length) return;
  const roots = match ? match.matches.filter(key => key !== match.word) : [];
  const exact = match && match.headword === match.word;
  const interactive = chooseMatch && match?.matches.length > 1;
  const headword = result.lemma || match?.headword || detail.key || lookupKey(term);
  function add(label, word) {
    const pair = el(interactive ? 'button' : 'span','lemma-pair');
    const spelling = el('strong','',word);
    spelling.lang = 'en';
    pair.append(el('small','',label), ' ', spelling);
    if (interactive) {
      pair.type = 'button';
      pair.setAttribute('aria-pressed',String(word === headword));
      pair.onclick = () => { if (word !== headword) chooseMatch(word); };
    }
    box.append(pair);
  }
  if (interactive) {
    for (const word of roots) add('原形',word);
    if (match.matches.includes(match.word)) add('原词',match.word);
  } else if (exact && roots.length) {
    add('可选原形',roots.join(' / '));
  } else {
    add(match || result.lemma || choices.some(c => c.source.startsWith('ECDICT')) ? '原形' : '词条',headword);
  }
  const kinds = formKinds(result);
  if (kinds) box.append(el('span','lemma-kind',kinds));
}
function groupInfo(section, group) {
  const header = el('div','od-head');
  header.append(el('strong','',posNames[group.pos] || group.pos));
  function pair(parent, name, value) {
    const span = el('span','od-pair');
    const word = el('span','',value);
    word.lang = 'en';
    span.append(el('small','',name),word);
    parent.append(span);
  }
  for (const [region,label] of [['UK','英'],['US','美'],['','音标']]) {
    for (const p of group.pronunciations) {
      if ((p.tags[0] || '') !== region || !(p.ipa || p.text)) continue;
      pair(header, !p.ipa && !region ? '读音' : label, p.ipa || p.text);
    }
  }
  if (group.forms.length === 1) {
    const f = group.forms[0];
    pair(header, formLabel(f.tags), f.text);
  }
  section.append(header);
  if (group.forms.length > 1) {
    const list = el('div', 'od-forms');
    for (const f of group.forms) pair(list, formLabel(f.tags), f.text);
    if (group.forms.length > 6) {
      const forms = fold('词形变化 · ' + group.forms.length, 'od-more');
      forms.append(list);
      section.append(forms);
    } else section.append(list);
  }
}
function groupNotes(section, group) {
  if (group.usage_note) {
    const usage = fold((posNames[group.pos] || group.pos) + '用法总览', 'od-more');
    usage.append(el('p','',group.usage_note));
    section.append(usage);
  }
  for (const [type,label] of [['synonym','近义词'],['antonym','反义词']]) {
    const words = [...new Set(group.relations.filter(r=>r.type === type).map(r=>r.word).filter(Boolean))];
    if (!words.length) continue;
    const line = el('p','od-related');
    line.append(el('b','',label),words.join(' · '));
    section.append(line);
  }
}
function senseText({short_gloss:short, learner_explanation:full}) {
  return short && short !== full ? short + '　' + full : full;
}

// Keep the full definition for reading and the short gloss for saving.
// Both include the senses inside collapsed rare groups.
export function dictionarySenses({choices, entries = []}) {
  const senses = choices.map(choice => choice.gloss === undefined ? {...choice, ...plainGloss(choice)} : choice);
  for (const entry of entries) {
    for (const group of entry.pos_groups) {
      for (const meaning of group.meanings) {
        senses.push({
          source:openName,
          pos:[entries.length > 1 && entry.headword, posNames[group.pos] || group.pos].filter(Boolean).join(' · '),
          priority:priorities[meaning.priority], definition:senseText(meaning),
          part:group.pos, gloss:meaning.short_gloss?.trim() || ''
        });
      }
    }
  }
  return senses;
}

const abbreviations = {
  noun:'n', verb:'v', name:'prop.n', intj:'int', phrase:'phr', proverb:'prov',
  prefix:'pref', suffix:'suf', a:'adj', ad:'adv', interj:'int'
};
function abbreviate(part) {
  const key = part.toLowerCase().replace(/\.$/,'');
  return Object.hasOwn(abbreviations,key) ? abbreviations[key] : key;
}

// CSV and ECDICT have translation lines rather than separate learner notes.
// Respect the user's translation when there is no explicit part of speech.
function plainGloss({definition, source, parts}) {
  let gloss = definition.trim();
  if (source.startsWith('ECDICT')) gloss = gloss.replace(/^\[[^\]]+\]\s*/u,'');
  const prefix = gloss.match(/^(phr\.v|n|v|vt|vi|a|adj|ad|adv|prep|pron|art|conj|num|interj|int|aux|det|abbr|pl)\.\s*/i);
  if (prefix) return {part:prefix[1], gloss:gloss.slice(prefix[0].length).trim()};
  return {part:parts?.map(abbreviate).join('/') || '', gloss};
}

export function formatSense({part, gloss}) {
  if (!gloss?.trim()) return '';
  const code = abbreviate(part);
  return (code ? code + ' ' : '') + gloss.trim().replace(/\r\n?/g,'\n');
}

export function formatSenses(senses) {
  // Keep the first appearance of each part and frequency group. Related
  // glosses stay together even when the dictionary interleaves priorities.
  const groups = new Map();
  for (const {part, priority, gloss} of senses) {
    if (!gloss) continue; // An explanation alone is not a translation.
    const code = abbreviate(part);
    if (!groups.has(code)) groups.set(code,new Map());
    const byPriority = groups.get(code);
    if (!byPriority.has(priority)) byPriority.set(priority,[]);
    byPriority.get(priority).push(gloss);
  }
  const lines = [];
  for (const [code, byPriority] of groups) {
    const translations = new Set([...byPriority.values()].flat());
    lines.push(formatSense({part:code, gloss:[...translations].join(',')}));
  }
  return lines.join('\n');
}

function renderSense(meaning, part, number, makeChoice) {
  const box = el('article','od-sense');
  box.dataset.sense = meaning.sense_id;
  box.dataset.priority = meaning.priority;
  const {short_gloss:short, learner_explanation:full} = meaning;
  const translation = formatSense({part, gloss:short});
  const choice = translation && makeChoice ? makeChoice(translation) : el('div','choice');
  choice.classList.add('od-choice');
  if (translation && makeChoice) choice.title = '将「' + translation + '」填入收藏释义';
  const caption = el('span','od-caption');
  caption.append(el('b','od-number', String(number)),el('small','',priorities[meaning.priority]));
  if (!translation) caption.append(el('small','','暂无短译，可手填'));
  else if (short !== full) caption.append(el('strong','od-gloss',short));
  choice.replaceChildren(caption,el('span','od-main',full));
  box.append(choice);
  for (const example of meaning.examples) {
    const pair = el('div','od-example');
    const en = el('p','',example.text);
    en.lang = 'en';
    pair.append(en,el('p','',example.translation));
    box.append(pair);
  }
  if (meaning.usage_note) {
    const detail = fold('用法与搭配','od-usage');
    detail.append(el('p','',meaning.usage_note));
    box.append(detail);
  }
  return box;
}

// Pick a starting point without sorting the source. For example, the lowercase
// word "forest" starts at its common noun, with the family name still above it.
function initialSense(entry, term, match) {
  const senses = entry.pos_groups.flatMap(g => g.meanings.map(m => ({group:g, sense:m})));
  const translated = senses.filter(x => x.sense.short_gloss?.trim());
  const ordinary = translated.filter(x=>!x.group.proper_name && x.sense.priority !== 'rare');
  const inflected = match && match.headword !== match.word
    ? ordinary.filter(x => x.group.forms.some(f => keyOf(f.text) === match.word)) : [];
  const pool = inflected.length ? inflected : ordinary.length && term === term.toLowerCase() ? ordinary : translated;
  return pool.find(x=>x.sense.priority === 'core') || pool.find(x=>x.sense.priority === 'common') || pool[0] || senses[0];
}

export function clearOpen() {
  $('card').classList.remove('has-open','no-pairs');
  $('open-entries').replaceChildren();
  $('od-matches').replaceChildren();
  $('od-nav').replaceChildren();
  $('show-pairs').hidden = $('choice-hint').hidden = true;
  $('show-pairs').onclick = null;
}
export function renderOpen({entries, match, choices}, term, makeChoice) {
  const root = $('open-entries'), body = $('lookup-body'), nav = $('od-nav');
  const custom = choices.length > 0;
  $('card').classList.add('has-open');
  $('choice-hint').hidden = false;
  const {suggested,start,count,examples,sections} = renderEntries(root,{entries,match},term,makeChoice);
  return wireEntries({body,nav,custom,suggested,start,count,examples,sections});
}

// A separate read-only view can share every sense, example and usage note
// without binding the reader's editing controls or changing the chosen gloss.
export function renderEntries(root,{entries,match},term,makeChoice) {
  const target = entries.find(entry => entry.headword === term) || entries[0];
  const initial = initialSense(target, term, match);
  let suggested, start, count = 0, examples = 0;
  const sections = [];
  for (const entry of entries) {
    let number = 0;
    const onlyRare = entry.pos_groups.every(g=>g.meanings.every(m=>m.priority === 'rare'));
    if (entries.length > 1) root.append(el('h3','od-headword',entry.headword));
    for (const group of entry.pos_groups) {
      const section = el('section','od-group');
      section.dataset.pos = group.pos;
      section.dataset.etymology = group.etymology_id;
      groupInfo(section,group);
      let rare;
      for (const meaning of group.meanings) {
        // A rare run stays between the same two regular senses when expanded.
        if (meaning.priority !== 'rare') rare = null;
        else if (!rare) {
          rare = fold('生僻义','od-rare');
          rare.open = onlyRare;
          section.append(rare);
        }
        const box = renderSense(meaning, group.pos, ++number, makeChoice);
        if (meaning === initial.sense) {
          suggested = box.querySelector('button');
          start = section;
        }
        (rare || section).append(box);
        if (rare) rare.firstChild.textContent = '生僻义 · ' + (rare.childElementCount-1);
        examples += meaning.examples.length;
      }
      groupNotes(section,group);
      root.append(section);
      sections.push({section, label:(entries.length > 1 ? entry.headword + ' ' : '') + (posNames[group.pos] || group.pos)});
    }
    count += number;
    if (entry.study_notes?.length) {
      const notes = fold('学习提示','od-more');
      for (const note of entry.study_notes) notes.append(el('p','',note));
      root.append(notes);
    }
  }

  return {suggested,start,count,examples,sections};
}
function wireEntries({body,nav,custom,suggested,start,count,examples,sections}) {
  function jump(section) {
    body.scrollTop += section.getBoundingClientRect().top - body.getBoundingClientRect().top;
  }
  if (sections.length > 1) {
    const names = new Map();
    for (const {section,label} of sections) {
      const index = (names.get(label) || 0) + 1;
      names.set(label,index);
      const link = el('button','',label + (index > 1 ? ' ' + index : ''));
      link.type = 'button';
      link.onclick = () => jump(section);
      nav.append(link);
    }
  }
  const toggle = $('show-pairs');
  toggle.hidden = !examples;
  toggle.textContent = '收起例句';
  toggle.setAttribute('aria-expanded','true');
  toggle.onclick = () => {
    const hidden = $('card').classList.toggle('no-pairs');
    toggle.textContent = hidden ? '展开例句' : '收起例句';
    toggle.setAttribute('aria-expanded', String(!hidden));
    if (!custom) jump(start);
  };
  const result = $('dictionary-result');
  result.textContent = (custom ? '自定义优先 · ' : '') + openName + ' · ' + count + ' 个义项';
  // Reset after the panel has a layout. While hidden, an element can retain
  // its old scroll offset, even when its descendants have all been replaced.
  body.scrollTop = 0;
  nav.scrollLeft = 0;
  if (!custom && start !== sections[0].section) jump(start);
  return suggested;
}
