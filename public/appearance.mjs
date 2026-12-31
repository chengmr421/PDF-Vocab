import {prefs} from './reading-store.mjs';

const $ = id => document.getElementById(id);
const themes = {
  day:{color:'#ffffff',brightness:100},
  warm:{color:'#f5ebd4',brightness:95},
  night:{color:'#202b31',brightness:85}
};

export function initAppearance() {
  const panel = $('appearance'), toggle = $('appearance-toggle');
  const paper = $('page-color'), original = $('page-original'), brightness = $('page-brightness');
  const choices = [...$('theme-options').children];
  let theme, settings;
  function render() {
    document.body.dataset.theme = theme;
    const current = settings[theme] || themes[theme];
    paper.value = current.color;
    brightness.value = current.brightness;
    original.checked = !!current.original;
    brightness.disabled = paper.disabled = original.checked;
    $('brightness-value').textContent = brightness.value+'%';
    for (const button of choices) button.setAttribute('aria-pressed',String(button.dataset.theme === theme));
    const holder = $('paper');
    holder.classList.toggle('adjusted',!original.checked && (paper.value !== '#ffffff' || brightness.value !== '100'));
    // Keep text legible even when a custom paper crosses from dark to light.
    const [r,g,b] = paper.value.slice(1).match(/../g).map(pair => parseInt(pair,16));
    holder.classList.toggle('reverse-ink',!original.checked && .299*r+.587*g+.114*b < 135);
    holder.style.setProperty('--paper-color',paper.value);
    holder.style.setProperty('--paper-brightness',brightness.value+'%');
  }
  function load() {
    const value = prefs.get('appearance');
    theme = Object.hasOwn(themes,value?.theme) ? value.theme : 'day';
    settings = value?.settings || {};
    render();
  }
  function apply() {
    prefs.set('appearance',{theme,settings});
    render();
  }
  for (const button of choices) button.onclick = () => { theme = button.dataset.theme; apply(); };
  paper.oninput = brightness.oninput = original.onchange = () => {
    settings[theme] = {color:paper.value,brightness:Number(brightness.value),original:original.checked};
    apply();
  };
  $('reset-appearance').onclick = () => { settings = {}; theme = 'day'; apply(); };
  function align() {
    const box = toggle.getBoundingClientRect();
    panel.style.right = Math.max(12,innerWidth-box.right)+'px';
    panel.style.top = Math.min(box.bottom+8,Math.max(12,innerHeight-340))+'px';
  }
  panel.addEventListener('beforetoggle',align);
  window.addEventListener('resize',align);
  window.addEventListener('storage',event => { if (event.key === 'pdf-vocab:reading:appearance') load(); });
  load();
}
