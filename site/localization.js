const { verbs, translationCount, tipCount, examples } = siteCatalog;
const ticker = document.querySelector('#waiting');
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
let paused = reducedMotion.matches;
let position = 0;
let rotation;

function syncTicker() {
  clearInterval(rotation);
  ticker.setAttribute('aria-pressed', paused);
  ticker.title = paused ? '继续轮播等待动词' : '暂停轮播等待动词';
  ticker.setAttribute('aria-label', ticker.title);
  if (paused || document.hidden || !verbs.length) return;
  rotation = setInterval(() => {
    if (!ticker.getClientRects().length) return;
    position = (position + 1) % verbs.length;
    ticker.textContent = verbs[position] + '…';
  }, 850);
}

ticker.onclick = () => {
  ticker.focus({ preventScroll: true });
  paused = !paused;
  syncTicker();
  reactTo(paused ? 'pause' : 'play');
};
reducedMotion.onchange = () => {
  paused = reducedMotion.matches;
  syncTicker();
};
document.addEventListener('visibilitychange', syncTicker);

document.querySelector('#translation-count').textContent = translationCount.toLocaleString('en-US');
document.querySelector('#verb-count').textContent = verbs.length;
document.querySelector('#tip-count').textContent = tipCount;
document.querySelector('.coverage').hidden = false;
ticker.textContent = verbs[position] + '…';
syncTicker();

const languageButtons = `
  <div class="languages" role="group" aria-label="切换预览语言">
    <button type="button" data-name="chinese">中文补丁</button>
    <button type="button" data-name="english">英文原版</button>
  </div>`;

function bindLanguages(name, change) {
  for (const button of output.querySelectorAll('.languages button')) {
    const target = button.dataset.name;
    button.setAttribute('aria-pressed', target === name);
    button.onclick = event => {
      if (target === name) return;
      const index = selected;
      change(target);
      select(index);
      if (event.isTrusted && !event.detail) {
        output.querySelector('.languages [aria-pressed=true]').focus({ preventScroll: true });
      }
    };
  }
}

function showLanguage(name) {
  const chinese = name === 'chinese';
  const lang = chinese ? 'zh' : 'en';
  const [welcome, shortcuts, edit] = examples;
  const prior = output.querySelector('.languages');
  const swaps = prior ? Number(prior.dataset.swaps) + 1 : 0;
  show('/' + name, `
    <div class="preview-heading">
      <p class="welcome">终端预览</p>
      ${languageButtons}
    </div>
    <div class="examples" lang="${lang}">
      <div><span></span><span></span></div>
      <p>● <span></span> config.json</p>
      <p class="port-change">− "port": 3000　 + "port": 8080</p>
    </div>
    <p class="note">安装后用 ${chinese ? '/chinese 或 /zh' : '/english 或 /en'}，重启生效。</p>`,
    [['', '体验' + (chinese ? '中文' : '英文') + '权限确认', () => demo(lang)], toInstall, back]);
  const labels = output.querySelectorAll('.examples span');
  labels[0].textContent = welcome[lang];
  labels[1].textContent = shortcuts[lang];
  labels[2].textContent = edit[lang];
  output.querySelector('.languages').dataset.swaps = swaps;
  bindLanguages(name, runCommand);
  reactTo(swaps > 0 && swaps % 3 === 0 ? 'compare' : name);
}
