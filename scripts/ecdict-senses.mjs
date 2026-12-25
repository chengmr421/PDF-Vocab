import {keyOf} from '../public/core.mjs';

const han = /\p{Script=Han}/u;
const parts = new Map(Object.entries({a:'adj', s:'adj', r:'adv', ad:'adv', j:'adj', pl:'n', int:'int',
  interj:'int', adjective:'adj', noun:'n', verb:'v', adverb:'adv', na:'', phrv:'phr.v',
  n:'n', v:'v', vt:'vt', vi:'vi', adj:'adj', adv:'adv', prep:'prep', conj:'conj', pron:'pron',
  art:'art', num:'num', aux:'aux', det:'det', abbr:'abbr', modal:'modal', 'phr.v':'phr.v',
  prefix:'pref', suffix:'suf'}));
const domainNames = new Map(Object.entries({anatomy:'解剖', astronomy:'天文', biology:'生物', botany:'植物',
  automotive:'汽车', architecture:'建筑', accounting:'会计', art:'艺术',
  business:'商业', chemistry:'化学', computing:'计算机', economics:'经济', finance:'金融',
  geology:'地质', geometry:'几何', grammar:'语法', law:'法律', linguistics:'语言学',
  mathematics:'数学', medicine:'医学', military:'军事', music:'音乐', nautical:'航海',
  physics:'物理', programming:'编程', taxonomy:'分类学', zoology:'动物', pathology:'病理',
  engineering:'工程', statistics:'统计', pharmacology:'药理', psychology:'心理学',
  semiotics:'符号学', rhetoric:'修辞学', logic:'逻辑学',
  surgery:'外科', electronics:'电子', ornithology:'鸟类学', entomology:'昆虫学',
  genetics:'遗传学', optics:'光学', phonetics:'语音学', graphology:'笔迹学'}));
const field = /\b(?:anatom(?:y|ical)|botan(?:y|ical)|zoolog(?:y|ical)|genus|species|taxonom(?:y|ic)|chemical compound|pharmacolog(?:y|ical)|medical term|mathematical|enzym(?:e|atic)|syndrome|chromosome|programming language)\b/i;
const chineseField = /[【[]\s*(?:医|化|生|植|动|计|数|物|法|经|商|金融|解剖|地质|天文|语|电|机|军|乐|农|病理)[^\]】]{0,8}[\]】]/u;
const cnForm = /[（(]([^()（）]{1,120}?)\s*的\s*(?:名词)?(?:复数|过去式|过去时|过去分词|现在分词|第三人称|比较级|最高级)[^()（）]*[)）]/u;
const enForm = /^(?:(?:plural|comparative|superlative|possessive|present participle|past participle|past tense(?: and past participle)?|simple past(?: and past participle)?|third-person singular(?: simple present)?|[+-]?(?:ing|ed|s) form|p\.\s*(?:pr\.\s*&\s*vb\.\s*n\.|p\.)|imp\.\s*(?:&\s*p\.\s*p\.)?|pl\.)\s+of\s+)(.+?)\.?$/i;
const redirect = /^(?:(?:comb\.?\s*form|var|alt|adj|adv|suf|pref|n|v|a|pl)\.?\s+)?(?:\[[^\]]+\][；;]?\s*)?(?:[=＝]\s*|[见同]\s*(?=[\p{Script=Latin}“"'‘-])|(?:see|same as|(?:alt\.?|misspelling) of|(?:alternative|variant|obsolete|archaic|dialectal) (?:form|spelling) of)\s+)[“"'‘]?(.+?)["”’]?\.?$/iu;
const posPrefix = /^([a-z]{1,10}(?:\.[a-z]+)?)(\.\s*|\s+)/i;
const labels = /^(?:\[([^\]]{1,40})\]|【([^】]{1,40})】)/u;
const englishLabel = /^(?:\(([^()]{1,55})\)|\[([^\]]{1,55})\])\s*/u;

export const hasHan = value => han.test(value);
export const linesOf = text => text.replace(/\\r\\n|\\r|\\n|\r\n?|\n/gu, '\n')
  .split('\n').map(v => v.trim()).filter(Boolean);
export const posFamily = part => ['v','vt','vi'].includes(part) ? 'v' : part;
export const englishKey = value => keyOf(value).replace(/[.!?]+$/u, '').replace(/^(?:a|an|the) /u, '');
export const uninformativeEnglish = (word,text) => !text || keyOf(text
  .replace(/\s+\((?:not comparable|uncountable|countable|plural|comparative|third-person|no plural|simple past)\b.*\)$/iu,'')) === word;

export function headingPart(word,en) {
  for (const line of linesOf(en)) {
    const header = /^(.+?)\s+\(((?:un)?countable|plural|third-person singular|simple past)\b[^)]*\)$/iu.exec(line);
    if (header && keyOf(header[1]) === word) return /^(?:third-person|simple past)/iu.test(header[2]) ? 'v' : 'n';
  }
  return '';
}

export function englishDomain(text) {
  const label = englishLabel.exec(text);
  return label ? (label[1] || label[2]).toLowerCase().split(/\s*,\s*/u)
    .flatMap(tag => domainNames.get(tag) || []).join('、') : '';
}

function splitPart(line, english) {
  const match = posPrefix.exec(line);
  if (!match || !parts.has(match[1].toLowerCase()) ||
      (!match[2].includes('.') && (!english || /^(?:a|an|the)$/i.test(match[1])))) return ['',line];
  return [parts.get(match[1].toLowerCase()), line.slice(match[0].length).trim()];
}

function targetKey(text) {
  const head = text.trim().split(/\s*(?:：|:|;\s|；|[（(])\s*/u)[0].replace(/^[“"]|[”"]$/gu, '');
  if (/^[\p{Script=Latin}'‘’ -]{1,90}$/u.test(head)) return keyOf(head);
}

export function references(word, en, zh, exchange) {
  const forms = Object.fromEntries(exchange.split('/').map(pair => {
    const i = pair.indexOf(':');
    return [pair.slice(0,i),pair.slice(i+1)];
  }));
  const root = forms['0'] ? keyOf(forms['0']) : '';
  const enLines = linesOf(en).filter(line => !line.startsWith('>'));
  const marked = enLines.map(line => targetKey(line.match(enForm)?.[1] || ''));
  const englishForm = marked.length && marked.every(target => target && target === marked[0]) ? marked[0] : '';
  const chineseForm = targetKey(zh.match(cnForm)?.[1] || '');
  const candidate = englishForm || chineseForm || (root && /^[s3pdir t]+$/u.test(forms['1'] || '-') ? root : '');
  const pointers = [...linesOf(zh), ...enLines].map(line => targetKey(line.match(redirect)?.[1] || ''));
  const pointer = pointers.find(Boolean);
  return {candidate:candidate === word ? '' : candidate, englishForm, chineseForm, root, pointer:pointer === word ? '' : pointer};
}

export function englishSenses(word, en, metadata = '') {
  const guessedParts = [...new Set(metadata.split('/').map(pair => parts.get(pair.split(':')[0])))]
    .filter(Boolean);
  const glosses = [];
  for (const raw of linesOf(en)) {
    if (/^(?:>|example(?:s)?\s*:|usage(?: notes)?\s*:)/iu.test(raw)) continue;
    if (uninformativeEnglish(word,raw) || enForm.test(raw) || redirect.test(raw)) continue;
    const numbered = raw.split(/\s+(?=\d{1,2}[.)]\s*(?:[A-Za-z]))/u);
    for (const item of numbered) {
      const [pos, text] = splitPart(item.replace(/^\d{1,2}[.)]\s*/u,''), true);
      let value = text.replace(/\s+/gu,' ').trim();
      const domain = englishDomain(value);
      if (domain) value = value.replace(englishLabel,'');
      if (!/\p{Script=Latin}{2}/u.test(value)) continue;
      const part = pos || (guessedParts.length === 1 ? guessedParts[0] : headingPart(word,en));
      if (!glosses.some(g => g.part === part && g.domain === domain && englishKey(g.en) === englishKey(value))) {
        glosses.push({part, domain, en:value});
      }
    }
  }
  return glosses;
}

export function chineseSenses(zh) {
  const result = [];
  for (let line of linesOf(zh)) {
    line = line.replace(cnForm,'').trim();
    if (!hasHan(line) || redirect.test(line) || /^(?:见|同)\s*[“"'‘]?[A-Za-z][^，；、。]*[”"']?$/u.test(line)) continue;
    let domain = '';
    let tag = labels.exec(line);
    if (tag) {
      domain = tag[1] || tag[2];
      line = line.slice(tag[0].length).trim();
    }
    const [part, contents] = splitPart(line,false);
    line = contents;
    tag = labels.exec(line);
    if (!domain && tag) {
      domain = tag[1] || tag[2];
      line = line.slice(tag[0].length).trim();
    }
    if (hasHan(line)) result.push({part, domain, zh:line});
  }
  return result;
}

export function technical(en, zh) {
  return field.test(en) || chineseField.test(zh);
}

export function commonEvidence(word, senses, zh) {
  if (senses.some(s => s.part && s.part !== 'n' && s.part !== 'abbr')) return true;
  const name = /\b(?:capital of|city (?:in|of|on)|town (?:in|of|on)|surname|given name|island (?:in|off)|county in|born in|personification|[12][0-9]{3}[-–][12][0-9]{3})\b/i;
  if (senses.some(s => /^(?:a|an) (?:\p{L}+ ){0,8}/iu.test(s.en) && !name.test(s.en))) return true;
  return word === keyOf(word) && /^(?:adj|adv|vt|vi|v)\./imu.test(zh);
}

// Recognise equivalent wording only when at least one actual Chinese gloss
// is shared. Comparing translation lengths or the number of commas is unsafe.
export function chineseTokens(text) {
  return text.replace(/[（(][^()（）]{0,80}[)）]/gu, '').split(/[，、；,;|/]/u).map(part => part
    .normalize('NFKC').replace(/[\s…·《》“”"'。.!]+/gu,'')
    .replace(/^(?:一种|一个|某种)(?=\p{Script=Han}{2})/u,'')
    .replace(/(?:地|的)$/u,'')).filter(part => hasHan(part));
}

export function overlapsChinese(candidate, existing, part) {
  const keys = new Set(chineseTokens(candidate));
  return existing.some(s => (!s.part || !part || posFamily(s.part) === posFamily(part)) &&
    chineseTokens(s.zh).some(gloss => keys.has(gloss)));
}
