import {keyOf} from './core.mjs';
import {records, RecordConflict} from './storage.mjs';
import {renderPhonetics} from './phonetics.mjs';
import {dueCounter, isDue, reviewQueue, ratings, schedule} from './study.mjs';
import {wordForms, cloze} from './word-matches.mjs';
import {createSourceFilter,sourceLabel} from './source-filter.mjs';

const $ = id => document.getElementById(id);
const modes = {en:'英译中', zh:'中译英', spell:'拼写测试', cloze:'原句填空'};
const same = (a,b) => JSON.stringify(a) === JSON.stringify(b);

function nextTime(items,now) {
  const next = items.reduce((time,item) => Math.min(time,item.review?.due ?? Infinity),Infinity);
  if (!Number.isFinite(next)) return '';
  const date = new Date(next);
  const today = date.toDateString() === new Date(now).toDateString();
  const label = today ? '今天 ' + date.toLocaleTimeString('zh-CN',{hour:'2-digit',minute:'2-digit',hour12:false})
    : date.toLocaleDateString('zh-CN',{month:'long',day:'numeric'});
  return '下次复习在' + label + '。';
}

export function createReview({notify, refresh}) {
  const dialog = $('review'), setup = $('review-setup'), card = $('review-card'), result = $('review-result');
  const source = $('review-source'), limit = $('review-limit'), input = $('review-input');
  const begin = $('begin-review'), reveal = $('reveal-answer'), error = $('review-error');
  let items = [], byId = new Map(), session, practice = false, busy = false;
  let direct = location.hash === '#review';
  const updateDue = dueCounter(count => {
    $('review-count').textContent = count;
    $('open-review').title = count + ' 条待复习，含未复习的新词';
    $('open-review').disabled = !items.length;
    if (!dialog.open) return;
    if (!setup.hidden) plan();
    if (!result.hidden) summary();
  });

  const sources = createSourceFilter(source,$('review-chapter'),plan,{all:'全部生词'});
  const scope = () => sources.filter(items);
  const mode = () => dialog.querySelector('[name="review-mode"]:checked').value;
  function plan() {
    const list = scope(), now = Date.now();
    const due = list.filter(item => isDue(item,now));
    const fresh = due.filter(item => !item.review).length;
    const count = practice ? list.length : due.length;
    $('scheduled-count').textContent = due.length;
    $('scheduled').setAttribute('aria-pressed',String(!practice));
    $('practice').setAttribute('aria-pressed',String(practice));
    $('plan-note').textContent = practice
      ? '随机练习所选范围内的 ' + count + ' 条生词，不改变复习计划。'
      : fresh && count === fresh ? '本次有 ' + fresh + ' 条新词，评分后会自动安排下次复习。'
      : count ? '有 ' + (count-fresh) + ' 条生词到期' + (fresh ? '，复习后再学 ' + fresh + ' 条新词。' : '。')
        : list.length ? '今天的复习已完成。' + nextTime(list,now) + ' 还可以切换到自由练习。' : '还没有收藏的生词。';
    $('cloze-info').hidden = mode() !== 'cloze';
    begin.disabled = !count || busy;
    begin.textContent = count ? (practice ? '开始练习' : '开始复习') + ' · ' + Math.min(count,Number(limit.value) || count) + ' 条'
      : list.length ? '暂无待复习的生词' : '暂无生词';
  }
  function stage(section) {
    for (const node of [setup,card,result]) node.hidden = node !== section;
    $('change-review').hidden = section !== card;
    error.hidden = true;
    $('review-body').scrollTop = 0;
  }
  function settings() {
    session = null;
    clearAnswer();
    $('question').textContent = '';
    stage(setup);
    sources.update(items);
    plan();
    if (!dialog.open) dialog.showModal();
    (begin.disabled ? $('practice') : begin).focus({preventScroll:true});
  }
  $('open-review').onclick = () => { practice = false; settings(); };
  $('close-review').onclick = $('end-review').onclick = () => dialog.close();
  $('change-review').onclick = settings;
  dialog.onclose = () => {
    if (dialog.open) return;
    session = null;
    clearAnswer();
    $('question').textContent = '';
  };
  $('practice').onclick = () => { practice = true; plan(); };
  $('scheduled').onclick = () => { practice = false; plan(); };
  setup.onchange = event => {
    if (!event.target.matches('#review-source,#review-chapter')) plan();
  };

  function start() {
    const queue = reviewQueue(scope(),practice,Number(limit.value));
    if (!queue.length) return plan();
    session = {queue:queue.map(item => item.id), mode:mode(), index:0, grades:[0,0,0,0], skipped:0};
    next();
  }
  begin.onclick = start;

  function report(message) {
    error.textContent = message;
    error.hidden = false;
  }
  function clearAnswer() {
    $('review-answer').hidden = $('grading').hidden = true;
    for (const id of ['review-verdict','answer-word','answer-meaning','answer-sentence','answer-source',
      'answer-sounds','question-sounds','meaning-hint']) $(id).replaceChildren();
    $('meaning-hint').hidden = true;
    input.value = '';
    input.readOnly = false;
    reveal.hidden = false;
  }
  async function next() {
    const s = session;
    clearAnswer();
    // Re-read later cards from the live snapshot, skipping any already
    // reviewed or removed in another tab since this round started.
    let item;
    while (s.index < s.queue.length) {
      item = byId.get(s.queue[s.index]);
      if (item && (practice || isDue(item))) break;
      s.index++;
      s.skipped++;
    }
    if (s.index === s.queue.length) {
      stage(result);
      summary();
      $('more-review').focus({preventScroll:true});
      return;
    }
    stage(card);
    s.item = item;
    s.revealed = false;
    $('review-position').textContent = (s.index+1) + ' / ' + s.queue.length;
    $('review-progress').max = s.queue.length;
    $('review-progress').value = s.index + 1;
    $('review-kind').textContent = (practice ? '自由练习' : '今日复习') + ' · ' + modes[s.mode];
    $('question').textContent = '';
    $('question-label').textContent = '正在准备题目…';
    input.hidden = $('show-hint').hidden = reveal.hidden = true;
    const blank = s.mode === 'cloze' && item.sentence ? cloze(item,await wordForms()) : null;
    if (s !== session || !dialog.open || s.item !== item) return;
    const typed = s.mode === 'spell' || s.mode === 'cloze';
    s.expected = blank?.answer || item.word;
    const english = s.mode === 'en';
    $('question-label').textContent = blank ? (blank.prompt.split('______').length > 2 ? '填入第一处空缺的原词' : '填入原句中缺少的词')
      : s.mode === 'cloze' ? '没有可用原句，请根据释义拼写' : english ? '回想中文释义' : typed ? '根据释义拼写英文' : '回想对应的英文';
    $('question').textContent = blank?.prompt || (english ? item.word : item.definition);
    $('question').className = blank ? 'sentence' : english ? 'english' : 'chinese';
    if (english) renderPhonetics($('question-sounds'),item.phonetics);
    $('show-hint').hidden = !blank;
    input.hidden = !typed;
    reveal.hidden = false;
    reveal.textContent = '显示答案';
    (typed ? input : reveal).focus({preventScroll:true});
  }
  $('show-hint').onclick = () => {
    $('meaning-hint').textContent = session.item.definition;
    $('meaning-hint').hidden = false;
    $('show-hint').hidden = true;
    input.focus();
  };
  input.oninput = () => { reveal.textContent = input.value.trim() ? '核对答案' : '显示答案'; };
  input.onkeydown = event => {
    if (event.key === 'Enter' && !event.isComposing) {
      event.preventDefault();
      if (!event.repeat) reveal.click();
    }
  };

  const buttons = ratings.map((name,index) => {
    const button = document.createElement('button');
    button.append(name,document.createElement('small'));
    button.title = '快捷键 ' + (index + 1);
    button.onclick = () => grade(index);
    $('rates').append(button);
    return button;
  });
  reveal.onclick = () => {
    const s = session;
    if (!s || s.revealed || reveal.hidden) return;
    const {item,expected} = s;
    s.revealed = true;
    reveal.hidden = $('show-hint').hidden = $('meaning-hint').hidden = true;
    input.readOnly = true;
    const verdict = $('review-verdict');
    if (!input.hidden) {
      const correct = keyOf(input.value) === keyOf(expected);
      verdict.className = correct ? 'correct' : 'missed';
      verdict.textContent = (correct ? '回答正确' : input.value.trim() ? '拼写不一致' : '参考答案') +
        (keyOf(expected) !== keyOf(item.word) ? ' · 原句用词 ' + expected : '');
    }
    if (s.mode !== 'en') {
      $('answer-word').textContent = item.word;
      renderPhonetics($('answer-sounds'),item.phonetics);
    }
    if (s.mode === 'en' || s.mode === 'cloze') $('answer-meaning').textContent = item.definition;
    $('answer-sentence').textContent = item.sentence || '';
    $('answer-source').textContent = sourceLabel(item);
    $('grade-label').textContent = practice ? '本轮自评，不影响复习计划' : '评分后自动保存 · 可按 1–4 选择';
    buttons.forEach((button,i) => {
      const days = schedule(item.review,i).days;
      button.lastChild.textContent = practice ? '' : days ? days + ' 天后' : '10 分钟后';
    });
    $('review-answer').hidden = $('grading').hidden = false;
    $('review-answer').focus({preventScroll:true});
    $('review-answer').scrollIntoView({block:'nearest'});
  };

  async function grade(rating) {
    const s = session;
    if (!s?.revealed || busy || card.hidden) return;
    const item = s.item;
    busy = true;
    $('change-review').disabled = true;
    buttons.forEach(button => button.disabled = true);
    error.hidden = true;
    let conflict = false;
    try {
      if (!practice) {
        const review = schedule(item.review,rating);
        await records.save({...item,review},item);
        const latest = byId.get(item.id);
        if (same(latest,item)) latest.review = review;
        updateDue(items);
        notify();
      }
      s.grades[rating]++;
    } catch (err) {
      if (!(err instanceof RecordConflict)) {
        report('保存失败，请检查浏览器存储空间后重新评分。');
        return;
      }
      conflict = true;
      s.skipped++;
      await refresh();
    } finally {
      busy = false;
      $('change-review').disabled = false;
      buttons.forEach(button => button.disabled = false);
      if (!setup.hidden) plan();
    }
    if (s !== session || !dialog.open) return;
    s.index++;
    await next();
    if (conflict && s === session) report('刚才的记录已在其他页面修改或删除，本次评分未写入。');
  }
  dialog.addEventListener('keydown',event => {
    if (!session?.revealed || card.hidden || event.isComposing || event.ctrlKey || event.metaKey || event.altKey) return;
    if (!/^[1-4]$/.test(event.key)) return;
    event.preventDefault();
    if (!event.repeat) buttons[Number(event.key)-1].click();
  });
  function summary() {
    const {grades,skipped} = session;
    const list = scope(), now = Date.now();
    const left = list.filter(item => isDue(item,now)).length;
    const total = grades.reduce((sum,n) => sum+n,0);
    $('result-title').textContent = '本轮' + (practice ? '练习' : '复习') + '完成';
    $('result-summary').textContent = '已练习 ' + total + ' 条。' + (skipped ? '另有 ' + skipped + ' 条已变更，自动跳过。' : '') +
      (practice ? '复习计划保持不变。' : left ? '还有 ' + left + ' 条待复习。' : nextTime(list,now));
    $('result-grades').replaceChildren(...grades.map((n,i) => {
      const cell = document.createElement('div'), label = document.createElement('small');
      label.textContent = ratings[i];
      cell.append(String(n),label);
      return cell;
    }));
    const more = $('more-review');
    more.textContent = !practice && left ? '继续复习' : '选择练习';
    more.onclick = !practice && left ? start : settings;
  }
  return function update(list) {
    items = list;
    byId = new Map(items.map(item => [item.id,item]));
    if (dialog.open && !setup.hidden) sources.update(items);
    updateDue(items);
    if (direct) {
      direct = false;
      history.replaceState(null,'',location.pathname + location.search);
      settings();
    }
  };
}
