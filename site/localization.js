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

function showExamples(list) {
  for (const { en, zh } of examples) {
    const original = document.createElement('dt');
    original.lang = 'en';
    original.textContent = en;
    const localized = document.createElement('dd');
    localized.textContent = zh;
    list.append(original, localized);
  }
}
