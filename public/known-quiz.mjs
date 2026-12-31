import {lookup} from './storage.mjs';
import {dictionarySenses,formatSenses} from './open-dictionary.mjs';
import {localDay} from './study.mjs';
import {termKey} from './learning.mjs';

const $ = id => document.getElementById(id);
export function createQuiz({index,items,getState,queries}) {
  const dialog = $('known-quiz'), reveal = $('quiz-reveal'), skip = $('quiz-skip');
  const pass = $('quiz-pass'), miss = $('quiz-miss'), hint = $('quiz-hint');
  const answer = $('quiz-answer'), error = $('quiz-error'), end = $('quiz-finish');
  let session;
  function show() {
    const s = session, row = s.queue[s.at];
    error.textContent = '';
    answer.hidden = pass.hidden = miss.hidden = true;
    answer.textContent = '';
    reveal.hidden = skip.hidden = !row;
    reveal.disabled = skip.disabled = pass.disabled = miss.disabled = false;
    end.hidden = !!row;
    $('quiz-word').textContent = row?.word || '';
    if (!row) {
      $('quiz-progress').textContent = s.at ? '自测完成' : '今天没有可抽测的词';
      hint.textContent = s.at ? '认识 '+s.correct+' 词 · 没想起 '+s.failed+' 词 · 跳过 '+(s.at-s.correct-s.failed)+
        ' 词。未通过的词可在「疑似未掌握」中重测。' : '可更换书籍，或在列表中单独自测。';
      end.focus();
      return;
    }
    $('quiz-progress').textContent = '第 '+(s.at+1)+' / '+s.queue.length+' 词 · 主动查词 '+queries(row.word)+' 次';
    hint.textContent = '先回想中文含义，再查看答案。';
    reveal.focus();
  }
  reveal.onclick = async () => {
    const s = session, row = s.queue[s.at], state = getState();
    reveal.disabled = true;
    const saved = items().filter(i => termKey(i.word,state.root) === row.word);
    let definition = [...new Set(saved.map(i => i.definition))].join('\n');
    if (!definition) {
      hint.textContent = '正在查询本地词典…';
      try {
        const senses = dictionarySenses(await lookup(row.word)).filter(s => s.gloss);
        const common = senses.filter(s => s.part !== 'name');
        definition = formatSenses((common.length ? common : senses).slice(0,5));
      } catch { /* A missing offline dictionary must not change mastery. */ }
    }
    if (s !== session || row !== s.queue[s.at]) return;
    reveal.hidden = true;
    hint.textContent = row.source === 'review' ? '只记录检测结果，不改变正式复习计划。'
      : '选「认识」会确认掌握，选「没想起」会从熟词统计中排除。';
    answer.hidden = pass.hidden = miss.hidden = false;
    answer.textContent = definition || '本地词典暂无释义，不确定时可跳过。';
    pass.focus();
  };
  async function decide(failed) {
    const s = session, row = s.queue[s.at];
    const current = getState().library.words.get(row.word);
    if (!current || current.source !== row.source) {
      error.textContent = '这个词的状态已改变，请跳过或重新开始。';
      return;
    }
    skip.disabled = pass.disabled = miss.disabled = true;
    const check = {day:localDay(Date.now()),queries:queries(row.word),failed};
    const entries = [[['check',row.word],check]];
    if (row.source !== 'review') entries.push([['word',row.word],failed ? 'exclude' : 'manual']);
    try {
      await index.write(entries);
      if (s !== session) return;
      if (failed) s.failed++; else s.correct++;
      s.at++;
      show();
    } catch {
      if (s === session) {
        error.textContent = '未能保存，检查浏览器存储后再试。';
        skip.disabled = pass.disabled = miss.disabled = false;
      }
    }
  }
  skip.onclick = () => { session.at++; show(); };
  pass.onclick = () => decide(false);
  miss.onclick = () => decide(true);
  dialog.onclose = () => { if (!dialog.open) session = null; };
  return queue => {
    session = {queue,at:0,correct:0,failed:0};
    dialog.showModal();
    show();
  };
}
