import {forecast} from './study.mjs';
import {studyStore} from './storage.mjs';

const $ = id => document.getElementById(id);
const sum = rows => rows.reduce((n,row) => n+row.count,0);

function drawForecast(rows,expanded) {
  const week = rows.slice(0,7);
  $('forecast-total').textContent = '7 天 ' + sum(week) + ' 条 · 30 天 ' + sum(rows) + ' 条';
  const range = expanded ? rows : week;
  const max = Math.max(...range.map(row => row.count),1);
  const bars = $('forecast-bars');
  bars.setAttribute('aria-label','未来 ' + range.length + ' 天到期量');
  $('forecast-range').textContent = expanded ? '只看 7 天' : '展开 30 天';
  $('forecast-range').setAttribute('aria-pressed',String(expanded));
  bars.replaceChildren(...range.map(({date,count}) => {
    const column = document.createElement('div'), bar = document.createElement('i');
    const label = document.createElement('small');
    bar.style.height = (count/max * (expanded ? 28 : 44) + 2) + 'px';
    label.textContent = new Date(date).toLocaleDateString('zh-CN',{month:'numeric',day:'numeric'});
    column.title = label.textContent + ' 到期 ' + count + ' 条';
    column.append(String(count),bar,label);
    return column;
  }));
}

export function createPlanPanel(onChange) {
  const form = $('plan-settings'), toggle = $('edit-plan'), error = $('settings-error');
  let settings, rows, expanded = false;
  $('forecast-range').onclick = () => {
    expanded = !expanded;
    drawForecast(rows,expanded);
  };
  function edit(open) {
    error.hidden = true;
    form.hidden = !open;
    toggle.setAttribute('aria-expanded',String(open));
    if (!open) return;
    $('retention').value = settings.retention;
    $('new-limit').value = settings.newLimit;
    $('review-goal').value = settings.goal;
    $('leech-threshold').value = settings.threshold;
    $('auto-reduce').checked = settings.reduce;
    $('retention').focus({preventScroll:true});
    form.scrollIntoView({block:'nearest'});
  }
  toggle.onclick = () => edit(form.hidden);
  $('cancel-plan').onclick = () => { edit(false); toggle.focus(); };
  form.onsubmit = async event => {
    event.preventDefault();
    $('save-plan').disabled = true;
    try {
      await studyStore.configure({
        retention:Number($('retention').value),
        newLimit:$('new-limit').valueAsNumber,
        goal:$('review-goal').valueAsNumber,
        threshold:$('leech-threshold').valueAsNumber,
        reduce:$('auto-reduce').checked
      });
      await onChange();
      edit(false);
      toggle.focus();
    } catch {
      error.hidden = false;
      error.textContent = '未能保存，请检查浏览器存储权限和空间。';
    } finally { $('save-plan').disabled = false; }
  };
  return {
    close() {
      edit(false);
      $('forecast').open = expanded = false;
    },
    render(items,prefs,load) {
      settings = prefs;
      $('retention-label').textContent = Math.round(settings.retention*100) + '%';
      $('goal-progress').textContent = load.reviewed + ' / ' + settings.goal;
      $('new-progress').textContent = load.learned + ' / ' + settings.newLimit;
      $('time-left').textContent = load.seconds && load.seconds < 60 ? load.seconds + ' 秒' : load.minutes + ' 分钟';
      $('time-left').title = '按近期答题用时估算，包括今天稍后到期的题目';
      const note = $('load-note'), texts = [];
      if (load.quota < settings.newLimit) texts.push('复习量超出目标，今天还可学 ' + load.available + ' 条新词');
      if (load.later) texts.push('今天稍后还有 ' + load.later + ' 条到期');
      note.hidden = !texts.length;
      note.textContent = texts.join('。') + '。';
      rows = forecast(items);
      drawForecast(rows,expanded);
    }
  };
}
