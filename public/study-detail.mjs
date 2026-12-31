import {keyOf,lookupKey} from './core.mjs';
import {memory} from './fsrs.mjs';
import {modes,ratings,isLeech,intervalLabel} from './study.mjs';
import {records,RecordConflict,studyStore} from './storage.mjs';
import {wordForms,cloze} from './word-matches.mjs';

const $ = id => document.getElementById(id);
const dateFormat = new Intl.DateTimeFormat('zh-CN',{year:'numeric',month:'numeric',day:'numeric',
  hour:'2-digit',minute:'2-digit',hour12:false});

function displayHistory(entries,item) {
  const rows = entries.filter(e => e.card === item.id).reverse();
  const legacy = item.review?.fsrs ? rows.find(e => e.legacy)?.legacy : item.review;
  const old = legacy?.count || 0;
  const previous = old ? [
    Number.isFinite(legacy.last) && dateFormat.format(legacy.last),
    ['不认识','模糊','认识','熟练'][legacy.rating],
    Number.isFinite(legacy.days) && '间隔 ' + intervalLabel(legacy.days)
  ].filter(Boolean).join('，') : '';
  $('history-count').textContent = rows.length + ' 条';
  $('history-note').textContent = (old ? '旧版另有 ' + old + ' 次复习。' : '') +
    (previous ? '旧版最后一次为 ' + previous + '。' : '') +
    (rows.length ? '用时截至显示答案时。加练不改计划。' : '评分后将在这里显示明细。');
  const list = $('history-list');
  if (rows.length) {
    const line = (...values) => {
      const div = document.createElement('div');
      for (const value of values) {
        const cell = document.createElement('span');
        cell.textContent = value;
        div.append(cell);
      }
      return div;
    };
    list.append(line('时间','题型','评分','用时','下次间隔'));
    for (const e of rows) {
      const mode = (e.cross ? '跨书 · ' : '') + (modes[e.mode] || '历史练习') + (e.hinted ? ' · 提示' : '');
      const duration = Math.max(.1,e.answerMs/1000).toFixed(1) + ' 秒';
      const row = line(dateFormat.format(e.at),mode,ratings[e.rating],duration,e.practice ? '加练' : intervalLabel(e.days));
      if (e.due) row.title = '下次复习 ' + dateFormat.format(e.due);
      list.append(row);
    }
  }
  const attempts = entries.filter(e => e.context);
  const contexts = new Set(attempts.map(e => e.context));
  const passed = new Set(attempts.filter(e => e.correct && !e.hinted && e.rating > 0).map(e => e.context));
  $('cloze-stats').textContent = contexts.size
    ? '同词填空 · 在 ' + contexts.size + ' 个不同例句中练过，独立填对过 ' + passed.size + ' 个。' : '';
}

function showMemory(item,settings) {
  const state = memory(item.review);
  const stats = $('memory-stats'), warning = $('detail-leech');
  warning.hidden = !isLeech(item,settings);
  warning.textContent = '顽固生词 · 仍按计划复习。试试重读原句，或换一个例句做专项练习。';
  if (!state) return;
  const {difficulty,stability,retrievability} = state;
  const s = stability < 1 ? (24*stability).toFixed(1) + ' 小时' : stability.toFixed(1) + ' 天';
  const r = Number.isFinite(item.review.last) ? Math.round(retrievability*100) + '%' : '—';
  for (const [name,value,desc] of [
    ['难度',difficulty.toFixed(1) + ' / 10','数值越高，越难记住'],
    ['稳定性',s,'预计回忆概率降到 90% 所需时间'],
    ['当前回忆率',r,'按上次复习至今的时间估算']
  ]) {
    const box = document.createElement('div'), number = document.createElement('strong');
    number.textContent = value;
    box.title = desc;
    box.append(name,number);
    stats.append(box);
  }
  const note = document.createElement('p');
  note.textContent = item.review.fsrs ? '新版累计选「忘记」' + item.review.misses + ' 次 · 正式复习遗忘 ' +
    item.review.lapses + ' / ' + settings.threshold + ' 次' : '按旧间隔和末次评分估算，原到期日保留。';
  stats.append(note);
}

async function reading(item,items,active) {
  const target = $('reading-stats');
  const labels = {reading:'阅读推定',manual:'手动确认',review:'复习确认'};
  const again = items.filter(i => i.recollected && keyOf(i.word) === keyOf(item.word));
  const extra = again.length ? ' · 掌握后再收藏 ' + again.length + ' 次（' + labels[again[0].recollected] + '）' : '';
  try {
    const key = lookupKey(item.word);
    const rows = await studyStore.lookups(key);
    const {cachedReading} = await import('./known-index.mjs');
    if (!active()) return;
    const stats = await cachedReading(item.word,items,rows);
    if (!active()) return;
    target.textContent = '阅读遇见 ' + stats.count + ' 次 · 涉及 ' + stats.books + ' 本书 · 主动查词 ' +
      stats.queries + ' 次' + extra + (stats.partial ? '（部分 PDF 待回溯）' : '');
    target.title = '按已回溯的章节、收藏位置和划词位置去重，仅读取本机记录。';
  } catch {
    if (active()) target.textContent = '阅读统计暂不可用' + extra;
  }
}

export function createStudyDetail({practice,changed}) {
  const edit = $('edit-example'), form = $('example-form'), input = $('example-text');
  const options = $('example-options'), error = $('example-error');
  const credits = new Map();
  let current, generation = 0, related, dictionary;
  function editor(open) {
    form.hidden = !open;
    edit.setAttribute('aria-expanded',String(open));
    edit.textContent = open ? '收起例句' : '更换例句';
    error.hidden = true;
    if (!open) return;
    options.value = '';
    input.value = current.studySentence || current.sentence || '';
    $('example-credit').textContent = current.studyCredit || '';
    form.scrollIntoView({block:'nearest'});
  }
  edit.onclick = () => editor(form.hidden);
  $('practice-one').onclick = () => practice(current);
  options.onchange = () => {
    input.value = options.value;
    $('example-credit').textContent = credits.get(options.value) || '';
  };
  input.oninput = () => {
    options.value = '';
    $('example-credit').textContent = credits.get(input.value.trim()) || '';
  };
  $('reset-example').onclick = () => {
    options.value = '';
    input.value = current.sentence || '';
    $('example-credit').textContent = '';
  };
  form.onsubmit = async event => {
    event.preventDefault();
    const item = current, sentence = input.value.trim(), token = generation;
    const next = {...item};
    delete next.studyCredit;
    $('save-example').disabled = true;
    error.hidden = true;
    try {
      if (!sentence || sentence === item.sentence) delete next.studySentence;
      else {
        if (!cloze({...item,sentence},await wordForms())) {
          if (token === generation) {
            error.hidden = false;
            error.textContent = '请写一个包含该词或其词形的完整例句。';
          }
          return;
        }
        next.studySentence = sentence;
        if (credits.has(sentence)) next.studyCredit = credits.get(sentence);
      }
      if (token !== generation) return;
      await records.save(next,item);
      if (token === generation) editor(false);
      await changed();
    } catch (err) {
      if (token !== generation) return;
      error.hidden = false;
      error.textContent = err instanceof RecordConflict ? err.message + '请重新打开。' : '例句未能保存，请检查浏览器存储。';
    } finally { $('save-example').disabled = false; }
  };
  function clear() {
    generation++;
    current = related = dictionary = null;
    editor(false);
    input.value = '';
    credits.clear();
    $('example-credit').textContent = '';
    options.replaceChildren();
    $('review-history').open = false;
    for (const id of ['memory-stats','reading-stats','cloze-stats','history-count','history-list','history-note','active-example']) {
      $(id).replaceChildren();
    }
  }
  function show(item,items,settings,group) {
    current = item;
    const token = generation, active = () => token === generation;
    showMemory(item,settings);
    $('active-example').hidden = !item.studySentence;
    $('active-example').textContent = item.studySentence
      ? [item.studyCredit || '复习例句',item.studySentence].join(' · ') : '';
    $('reading-stats').textContent = '正在读取阅读统计…';
    reading(item,items,active);
    studyStore.history(item.word).then(entries => {
      if (active()) displayHistory(entries,item);
    }).catch(() => { if (active()) $('history-note').textContent = '暂时无法读取历史。'; });
    updateRelated(group);
    return result => {
      if (!active()) return;
      dictionary = result;
      updateRelated(related);
    };
  }
  function updateRelated(group) {
    related = group;
    const item = current, selected = options.value;
    credits.clear();
    if (item.studyCredit) credits.set(item.studySentence,item.studyCredit);
    const seen = new Set([item.sentence,item.studySentence]);
    options.replaceChildren();
    options.add(new Option('自行输入或选择例句',''));
    function add(text,source,credit) {
      if (!text || seen.has(text) || text.length > 2000 || seen.size >= 32) return;
      seen.add(text);
      if (credit) credits.set(text,credit);
      options.add(new Option(source + ' · ' + text,text));
    }
    for (const row of group) {
      add(row.sentence,'收藏');
      for(const e of row.examples||[])add(e.sentence,'追加例句');
    }
    for (const entry of dictionary?.entries || []) for (const pos of entry.pos_groups) {
      for (const sense of pos.meanings) for (const example of sense.examples) add(example.text,'词典','Open Dictionary');
    }
    for (const [text,,credit] of dictionary?.detail?.examples || []) add(text,'词典',credit);
    if (selected && seen.has(selected)) options.value = selected;
  }
  return {show,clear,updateRelated};
}
