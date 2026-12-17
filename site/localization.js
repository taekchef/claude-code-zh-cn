// The three JSON assets link to the plugin's own translation files.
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

async function readCatalog(url) {
  const response = await fetch(url);
  if (!response.ok) throw new Error('翻译数据加载失败 · ' + response.status);
  return response.json();
}

const translations = readCatalog('./assets/translations.json');
const waitingWords = readCatalog('./assets/verbs.json').then(data => {
  verbs = data.verbs;
  if (verbs.length) {
    ticker.textContent = verbs[position] + '…';
    syncTicker();
  }
  return verbs;
});

const coverage = document.querySelector('.coverage');
Promise.all([translations, waitingWords, readCatalog('./assets/tips.json')])
  .then(([phrases, words, { tips }]) => {
    document.querySelector('#translation-count').textContent = phrases.length.toLocaleString('en-US');
    document.querySelector('#verb-count').textContent = words.length;
    document.querySelector('#tip-count').textContent = tips.length;
  })
  .catch(error => {
    console.error(error);
    coverage.textContent = '翻译统计加载失败';
  })
  .finally(() => { coverage.hidden = false; });

async function showExamples(list) {
  try {
    const phrases = await translations;
    const examples = ['Welcome back!', '? for shortcuts', 'Edit file'];
    list.replaceChildren();
    for (const en of examples) {
      const entry = phrases.find(pair => pair.en === en);
      if (!entry) continue;
      const original = document.createElement('dt');
      original.lang = 'en';
      original.textContent = en;
      const localized = document.createElement('dd');
      localized.textContent = entry.zh;
      list.append(original, localized);
    }
    if (!list.childElementCount) list.textContent = '暂无匹配的翻译示例。';
  } catch {
    list.textContent = '未能加载翻译示例，请刷新重试。';
  }
}
