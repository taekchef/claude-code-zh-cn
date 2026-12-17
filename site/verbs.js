// assets/verbs.json links to the plugin's verbs/zh-CN.json.
const ticker = document.querySelector('#waiting');
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
let paused = reducedMotion.matches;
let verbs = [];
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
};
reducedMotion.onchange = () => {
  paused = reducedMotion.matches;
  syncTicker();
};
document.addEventListener('visibilitychange', syncTicker);

fetch('./assets/verbs.json')
  .then(response => {
    if (!response.ok) throw new Error('等待动词加载失败 · ' + response.status);
    return response.json();
  })
  .then(data => {
    verbs = data.verbs;
    if (!verbs.length) return;
    ticker.textContent = verbs[position] + '…';
    ticker.hidden = false;
    syncTicker();
  })
  .catch(error => console.error(error));
