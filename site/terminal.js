const promptForm = document.querySelector('#prompt');
const input = document.querySelector('#command');
const output = document.querySelector('#output');
const choices = document.querySelector('#choices');
const keys = document.querySelector('#keys');
const welcome = output.innerHTML;
const repo = 'https://github.com/taekchef/claude-code-zh-cn';
const back = ['', '返回主菜单', home];

let selected = 0;
let pending;
let started;

const tryDemo = ['/demo', '体验中文对话', demo];
const getInstaller = ['/install', '安装中文插件', () => install(navigator.platform.startsWith('Win'))];
const menu = [
  tryDemo,
  getInstaller,
  ['/features', '查看汉化内容', features],
  ['/english', '对照英文原版', english],
];
const commands = [...menu, ['/chinese', '切回中文', home]];

function select(index) {
  const rows = choices.children;
  if (!rows.length) return;
  rows[selected]?.classList.remove('selected');
  selected = (index + rows.length) % rows.length;
  rows[selected].classList.add('selected');
}

function options(items) {
  choices.replaceChildren();
  items.forEach(([name, description, run], index) => {
    const button = document.createElement('button');
    button.className = 'choice';
    if (name) {
      const command = document.createElement('b');
      command.textContent = name;
      button.append(command);
    }
    button.append(description);
    button.onpointermove = () => {
      if (selected !== index) select(index);
    };
    button.onfocus = () => select(index);
    button.onclick = run;
    choices.append(button);
  });
  select(0);
}

function resizeInput() {
  input.style.width = Math.max(1, input.value.length) + 'ch';
}

// Only local, predefined scenes can run. Prompt text is never evaluated.
function show(command, content, items) {
  clearTimeout(pending);
  input.blur();
  input.value = command;
  resizeInput();
  output.innerHTML = content;
  options(items);
  const isHome = command === '/chinese';
  document.querySelector('.screen').classList.toggle('active', !isHome);
  keys.innerHTML = '<span><kbd>↑ ↓</kbd> 选择</span><span><kbd>Enter</kbd> 确认</span>' +
    (isHome ? '<button type="button"><kbd>/</kbd> 输入命令</button>' : '<button type="button"><kbd>Esc</kbd> 返回</button>');
  keys.querySelector('button').onclick = isHome ? edit : home;
}

function home() {
  show('/chinese', welcome, menu);
}

function features() {
  show('/features', `
    <p class="welcome">汉化内容</p>
    <ul>
      <li>界面 · 菜单、工具说明、权限确认和系统通知。</li>
      <li>对话 · 默认用中文回复，等待时会显示「光合作用中」等提示。</li>
      <li>切换 · 在会话输入 /chinese 或 /english，重启后加载对应界面。</li>
      <li>更新 · 启动时检查并尝试修复汉化，验证失败保留原程序。</li>
    </ul>`, [tryDemo, getInstaller, back]);
}

function english() {
  show('/english', `
    <p class="welcome">英文原版对照</p>
    <div class="compare">
      <p class="sample" lang="en">✳ Photosynthesizing…<br>Do you want to proceed?<br>Enter to confirm · Esc to cancel</p>
      <p class="sample">✳ 光合作用中…<br>要继续吗？<br>按 Enter 确认 · 按 Esc 取消</p>
    </div>`,
    [['/chinese', '切回中文', home], tryDemo]);
}

function install(windows) {
  const script = windows
    ? `git clone ${repo}.git\ncd claude-code-zh-cn\npowershell -NoProfile -ExecutionPolicy Bypass -File install.ps1`
    : `curl -fsSL ${repo}/releases/latest/download/install-remote.sh | bash`;
  show('/install', `
    <p class="welcome">${windows ? 'Windows · PowerShell' : 'macOS · Linux · WSL'}</p>
    <p>需安装 Claude Code、Node.js${windows ? ' 和 Git' : ''}。运行后重启 Claude Code。</p>
    <pre tabindex="0" aria-label="安装命令"><code></code></pre>
    <a href="${repo}/blob/main/docs/support-matrix.md" target="_blank" rel="noopener">查看已验证版本 ↗</a>`, [
    ['', '复制安装命令', copy],
    ['', windows ? '切换到 macOS / Linux / WSL' : '切换到 Windows', () => install(!windows)],
    back,
  ]);
  output.querySelector('code').textContent = script;
}

async function copy() {
  const code = output.querySelector('code');
  const button = choices.firstElementChild;
  button.setAttribute('aria-live', 'polite');
  try {
    await navigator.clipboard.writeText(code.textContent);
    button.textContent = '✓ 已复制安装命令';
  } catch {
    if (!code.isConnected) return;
    const range = document.createRange();
    range.selectNodeContents(code);
    window.getSelection().removeAllRanges();
    window.getSelection().addRange(range);
    button.textContent = '复制受限，请手动复制已选命令';
  }
}

function demo() {
  started = Date.now();
  show('/demo', `
    <p class="request">把首页的欢迎语改成中文</p>
    <p>● 读取文件 index.html</p>
    <p class="working">光合作用中…</p>
    <p class="detail">提示 · 使用 /theme 切换颜色主题</p>`,
    [['', '跳过等待', editFile], ['', '中断', cancel]]);
  pending = setTimeout(editFile, 2200);
}

function editFile() {
  show('/demo', `
    <p class="request">把首页的欢迎语改成中文</p>
    <p>● 编辑文件 index.html</p>
    <pre class="diff">− &lt;h1&gt;Hello, world!&lt;/h1&gt;\n+ &lt;h1&gt;你好，世界！&lt;/h1&gt;</pre>
    <p>允许 Claude 修改这个文件吗？</p>`, [
    ['', '是，允许本次编辑', runTest],
    ['', '否，取消编辑', cancel],
    back,
  ]);
}

function runTest() {
  show('/demo', `
    <p>● 已将欢迎语改为「你好，世界！」</p>
    <pre>npm test</pre>
    <p>允许运行这条命令，检查首页显示是否正常吗？</p>`, [
    ['', '是，运行测试', () => finish(true)],
    ['', '否，跳过测试', () => finish(false)],
    back,
  ]);
}

function finish(tested) {
  const seconds = Math.max(1, Math.round((Date.now() - started) / 1000));
  show('/demo', `
    <p class="request">把首页的欢迎语改成中文</p>
    <p>● 已更新 index.html，首页现在显示「你好，世界！」</p>
    <p class="detail">${tested ? '✓ 测试通过' : '已跳过测试'} · 琢磨了 ${seconds} 秒</p>
    <p class="note">演示结束。没有修改本地文件或执行命令。</p>`, [
    ['', '再体验一次', demo], getInstaller, back,
  ]);
}

function cancel() {
  show('/demo', '<p class="welcome">已取消操作，文件未修改。</p>', [
    ['', '重新开始', demo], back,
  ]);
}

function edit() {
  input.focus();
  input.value = '/';
  suggest();
}

function suggest() {
  clearTimeout(pending);
  const query = input.value.trim().toLowerCase();
  const matches = commands.filter(([name]) => name.startsWith(query));
  output.innerHTML = matches.length
    ? '<p class="welcome">选择演示命令</p>'
    : '<p class="welcome">未找到这条命令，输入 / 查看可用命令。</p>';
  options(matches.length ? matches : [back]);
  resizeInput();
}

input.addEventListener('focus', () => input.select());
input.addEventListener('input', suggest);
promptForm.addEventListener('submit', event => {
  event.preventDefault();
  const exact = commands.find(([name]) => name === input.value.trim().toLowerCase());
  if (exact) return exact[2]();
  choices.querySelector('.selected')?.click();
});

document.addEventListener('keydown', event => {
  if (event.altKey || event.metaKey || event.ctrlKey || event.isComposing) return;
  const editing = event.target === input;
  if (event.key === 'Escape') {
    home();
  } else if (event.key === '/' && !editing) {
    edit();
  } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
    select(selected + (event.key === 'ArrowDown' ? 1 : -1));
    if (!editing) choices.children[selected]?.focus();
  } else if (event.key === 'Enter' && !editing && !event.target.closest('a,.keys button')) {
    choices.children[selected]?.click();
  } else {
    return;
  }
  event.preventDefault();
});

home();
