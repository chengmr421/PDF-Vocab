import {phonetics, renderPhonetics} from './phonetics.mjs';

const $ = id => document.getElementById(id);
const parts = {
  n:'名词', v:'动词', vt:'及物动词', vi:'不及物动词', a:'形容词', adj:'形容词', adv:'副词',
  prep:'介词', conj:'连词', pron:'代词', art:'冠词', num:'数词', interj:'感叹词', int:'感叹词',
  aux:'助动词', det:'限定词', abbr:'缩写', modal:'情态动词', 'phr.v':'短语动词', phrase:'短语',
  prefix:'前缀', suffix:'后缀'
};
const forms = [
  ['present','现在式'],['s','复数'],['3','第三人称单数'],['p','过去式'],['d','过去分词'],
  ['i','现在分词'],['r','比较级'],['t','最高级']
];
function node(tag, text) {
  const el = document.createElement(tag);
  el.textContent = text;
  return el;
}
function renderExample(detail) {
  const pairs = detail.examples;
  const box = $('example-box');
  box.hidden = !pairs?.length;
  const button = $('next-example');
  button.onclick = null;
  if (box.hidden) return;
  const label = detail.exampleRoot ? '原形例句 · ' + detail.exampleRoot : '双语例句';
  button.hidden = pairs.length < 2;
  let index = 0;
  function showPair() {
    const [en, zh, credit] = pairs[index];
    $('example-label').textContent = label;
    $('example-en').textContent = en;
    $('example-zh').textContent = zh;
    const ref = $('example-attribution');
    ref.hidden = !credit;
    ref.open = false;
    ref.querySelector('small').textContent = credit || '';
    button.textContent = '换一句  ' + (index + 1) + ' / ' + pairs.length;
  }
  button.onclick = () => { index = (index + 1) % pairs.length; showPair(); };
  showPair();
}
function formValues(info) {
  const map = new Map();
  if (typeof info.forms === 'string') map.set(info.forms, []);
  else for (const [code,label] of forms) {
    const value = info.forms?.[code];
    if (!value) continue;
    if (!map.has(value)) map.set(value, []);
    map.get(value).push(label);
  }
  const values = [];
  for (const [text, labels] of map) {
    const item = node('span','');
    if (labels.length) item.append(node('small',labels.join(' / ')));
    item.append(node('b',text));
    values.push(item);
  }
  return values;
}
function row(parent, name, values) {
  if (!values?.length) return;
  const group = node('div','');
  group.className = 'lex-row';
  const list = node('div','');
  list.append(...values);
  group.append(node('span',name),list);
  parent.append(group);
}

export function resetDetail() {
  for (const id of ['pronunciations','word-forms','related-words']) $(id).replaceChildren();
  $('lexical-info').hidden = $('pronunciations').hidden = $('example-box').hidden = true;
  $('next-example').onclick = null;
  $('example-en').textContent = $('example-zh').textContent = '';
}
export function renderDetail(detail, message) {
  resetDetail();
  const sounds = $('pronunciations');
  renderPhonetics(sounds,phonetics({detail}));
  sounds.hidden = !sounds.childElementCount;

  const category = $('dictionary-result');
  const pos = [...new Set((detail.pos || []).map(code => parts[code.replace(/\.$/,'')] || code))];
  category.textContent = message || (pos.length ? '词性　' + pos.join(' · ') : '本地词典');
  renderExample(detail);
  const variations = $('word-forms');
  row(variations, '词形变化', formValues(detail));
  const related = $('related-words');
  // Display only relations actually supplied by a dictionary entry.
  if (detail.syn?.length) row(related, '同近义词', [detail.syn.join(' · ')]);
  if (detail.ant?.length) row(related, '反义词', [detail.ant.join(' · ')]);
  $('lexical-info').hidden = $('example-box').hidden && !variations.childElementCount && !related.childElementCount;
}
