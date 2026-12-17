const repo = 'https://github.com/taekchef/claude-code-zh-cn';
const promptForm = document.querySelector('#prompt');
const input = document.querySelector('#command');
const output = document.querySelector('#output');
const choices = document.querySelector('#choices');
const keys = document.querySelector('#keys');
const homeSummary = output.innerHTML;
const installer = document.querySelector('#installer');
const copyCommand = document.querySelector('#copy-command');
const unix = document.querySelector('#unix');
const windows = document.querySelector('#windows');
const back = ['', '返回主菜单', home];
const all = ['', '查看全部命令', () => edit('/')];
const question = '把首页的欢迎语改成中文';
const tryDemo = ['', question, demo];
const toInstall = ['', '查看安装命令', () => document.querySelector('a[href="#installer"]').click()];
const byName = new Map(commandList.map(row => [row[0].split(' ')[0], row]));
const exactOnly = new Set(['heapdump', 'setup-bedrock', 'setup-vertex']);
let selected = 0;
let pending;
let listing = false;
let started;

function commandButton(name) {
  return ['/' + name, byName.get(name)[1], () => runCommand(name, '')];
}

function select(index, scroll = false) {
  const rows = choices.children;
  rows[selected]?.classList.remove('selected');
  if (!rows.length || index === null) {
    selected = -1;
    return;
  }
  selected = (index + rows.length) % rows.length;
  const row = rows[selected];
  row.classList.add('selected');
  if (scroll) row.scrollIntoView({ block: 'nearest' });
}

function options(items) {
  choices.replaceChildren();
  choices.scrollTop = 0;
  items.forEach(([name, description, run], index) => {
    const button = document.createElement('button');
    button.className = 'choice';
    if (name) {
      const command = document.createElement('b');
      command.textContent = name;
      button.append(command);
    }
    button.append(description);
    button.onpointermove = event => {
      if (event.pointerType === 'mouse' && selected !== index) select(index);
    };
    button.onfocus = () => select(index);
    button.onclick = run;
    choices.append(button);
  });
  select(0);
}

function resizeInput() {
  const chars = Array.from(input.value);
  const narrow = chars.filter(c => c.charCodeAt(0) < 128).length;
  const wide = chars.length - narrow;
  input.style.width = chars.length ? `calc(${wide}em + ${narrow}ch + 2px)` : '1ch';
  input.classList.toggle('long', narrow + 2 * wide > 12);
}

// Menu text comes from this site. Arguments are inserted as text, never interpreted as HTML.
function show(command, content, items, isHome = false) {
  clearTimeout(pending);
  input.blur();
  input.value = command;
  resizeInput();
  listing = false;
  choices.classList.toggle('catalog', items.length > 5);
  output.innerHTML = content;
  options(items);
  document.querySelector('main').classList.toggle('active', !isHome);
  keys.innerHTML = '<span><kbd>↑ ↓</kbd> 选择</span><span><kbd>Enter</kbd> 确认</span>' +
    '<button type="button"><kbd>/</kbd> 全部命令</button>' +
    (isHome ? '<button type="button"><kbd>?</kbd> 快捷键</button>' : '<button type="button"><kbd>Esc</kbd> 返回</button>');
  keys.children[2].onclick = () => edit('/');
  keys.children[3].onclick = isHome ? () => runCommand('help', '') : home;
}

function home() {
  show('/chinese', homeSummary, [tryDemo, commandButton('help'), commandButton('model'), commandButton('english')], true);
}

function demo() {
  if (session.edited) {
    show(question, '<p class="welcome">示例首页已经显示「你好，世界！」</p>', [
      commandButton('diff'), commandButton('rewind'), back,
    ]);
    return;
  }
  started = Date.now();
  show(question, `
    <p>● 读取文件 index.html</p>
    <p class="working">光合作用中…</p>
    <p class="detail">提示 · 使用 /theme 切换颜色主题</p>`,
    [['', '跳过等待', editFile], ['', '中断', cancel]]);
  pending = setTimeout(editFile, 2200);
}

const diff = '<pre class="diff">− &lt;h1&gt;Hello, world!&lt;/h1&gt;\n+ &lt;h1&gt;你好，世界！&lt;/h1&gt;</pre>';

function editFile() {
  if (session.permission === '允许') return runTest();
  if (session.permission === '拒绝') return cancel();
  show(question, `
    <p>● 编辑文件 index.html</p>
    ${diff}
    <p>允许 Claude 修改这个文件吗？</p>`, [
    ['', '是，允许本次编辑', runTest],
    ['', '是，本次会话允许所有编辑', () => {
      session.permission = '允许';
      runTest();
    }],
    ['', '否，取消编辑', cancel],
  ]);
}

function runTest() {
  session.edited = true;
  show(question, `
    <p>● 已将示例欢迎语改为「你好，世界！」</p>
    <pre>npm test</pre>
    <p>允许运行这条命令，检查首页显示是否正常吗？</p>`, [
    ['', '是，运行测试', () => finish(true)],
    ['', '否，跳过测试', () => finish(false)],
    back,
  ]);
}

function finish(tested) {
  const seconds = Math.max(1, Math.round((Date.now() - started) / 1000));
  session.replies.push('已更新 index.html，首页现在显示「你好，世界！」');
  show(question, `
    <p>● 已更新 index.html，首页现在显示「你好，世界！」</p>
    <p class="detail">${tested ? '✓ 示例标题与预期一致' : '已跳过测试'} · 琢磨了 ${seconds} 秒</p>
    <p class="note">仅操作了示例，未修改本地文件或执行命令。</p>`, [
    commandButton('diff'), toInstall, back,
  ]);
}

function cancel() {
  show(question, '<p class="welcome">已取消操作，未写入更改。</p>', [
    ['', '重新开始', demo], commandButton('permissions'), back,
  ]);
}

function edit(value) {
  input.focus();
  input.value = value;
  input.setSelectionRange(value.length, value.length);
  suggest();
}

function parseCommand(value) {
  const [token, ...args] = value.trim().split(/\s+/);
  const name = token.slice(1).toLowerCase();
  return { name, args: args.join(' '), canonical: Object.hasOwn(aliases, name) ? aliases[name] : name };
}

function matchesFor(name) {
  const simple = s => s.replace(/[-_:]/g, '');
  const term = simple(name);
  const results = new Map();
  for (const entry of [...byName.keys(), ...Object.keys(aliases)]) {
    if (exactOnly.has(entry) && name !== entry) continue;
    const canonical = Object.hasOwn(aliases, entry) ? aliases[entry] : entry;
    const label = byName.get(canonical)[1];
    let rank;
    if (name && name === entry) rank = 0;
    else if (simple(entry).startsWith(term)) rank = 1;
    else if (entry.split(/[-_:]/).some(part => part.startsWith(term)) || label.toLowerCase().includes(name)) rank = 2;
    else if (simple(entry).includes(term)) rank = 3;
    else continue;
    if (!results.has(canonical) || results.get(canonical).rank > rank) {
      results.set(canonical, { rank, canonical, entry, label });
    }
  }
  return Array.from(results.values()).sort((a, b) => a.rank - b.rank);
}

function suggest() {
  clearTimeout(pending);
  listing = true;
  document.querySelector('main').classList.add('active');
  choices.classList.add('catalog');
  resizeInput();
  keys.innerHTML = '<span><kbd>↑ ↓</kbd> 选择</span><span><kbd>Tab</kbd> 补全</span><button type="button"><kbd>Esc</kbd> 返回</button>';
  keys.querySelector('button').onclick = home;
  const value = input.value.trimStart();
  if (value && !value.startsWith('/')) {
    output.textContent = '试试这条中文对话，或输入 / 选择命令。';
    options([tryDemo, all]);
    if (value !== question) select(null);
    return;
  }
  const { name, args } = parseCommand(value);
  const matches = matchesFor(name);
  output.textContent = matches.length ? '可用命令 · ' + matches.length : '没有匹配的命令。输入 / 重新选择。';
  options(matches.map(({ entry, canonical, label }) => [
    '/' + entry, label, () => runCommand(canonical, args),
  ]));
  if (matches[0]?.rank === 3) select(null);
}

function submit() {
  if (listing && selected >= 0) return choices.children[selected].click();
  const { name, canonical, args } = parseCommand(input.value);
  const value = input.value.trim();
  if (value === question) return demo();
  if (value.startsWith('/') && byName.has(canonical)) return runCommand(canonical, args);
  const removed = {
    vim: '请在 /config 中更改编辑模式。',
    'pr-comments': '请直接让 Claude 查看 PR 评论。',
    ultraplan: '请改用 /plan。',
    'design-login': '新版 /design-sync 无需单独登录。',
  };
  const hint = Object.hasOwn(removed, name) ? '此命令已移除。' + removed[name] : '未知命令。输入 / 查看可用命令。';
  show('/', '', [tryDemo, all, back]);
  output.textContent = value.startsWith('/') ? hint : '请选择下方的中文对话示例。';
}

input.addEventListener('focus', () => input.select());
input.addEventListener('input', suggest);
promptForm.addEventListener('submit', event => {
  event.preventDefault();
  submit();
});

document.addEventListener('keydown', event => {
  if (event.altKey || event.metaKey || event.ctrlKey || event.isComposing) return;
  const editing = event.target === input;
  if (event.key === 'Escape') {
    home();
  } else if (event.key === '/' && !editing) {
    edit('/');
  } else if (event.key === '?' && !editing) {
    runCommand('help', '');
  } else if (event.target.closest('#installer,#mascot,.speech,#waiting')) {
    return;
  } else if (event.key === 'Tab' && editing && listing && !event.shiftKey) {
    const name = choices.children[Math.max(0, selected)]?.querySelector('b')?.textContent;
    if (!name || input.value === name + ' ') return;
    edit(name + ' ');
  } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
    select(selected < 0 ? 0 : selected + (event.key === 'ArrowDown' ? 1 : -1), true);
    if (!editing) choices.children[selected]?.focus({ preventScroll: true });
  } else if (event.key === 'Enter' && !editing && !event.target.closest('a,.keys button')) {
    choices.children[selected]?.click();
  } else {
    return;
  }
  event.preventDefault();
});

let useWindows = navigator.platform.startsWith('Win');

function setPlatform(isWindows) {
  useWindows = isWindows;
  unix.setAttribute('aria-pressed', !useWindows);
  windows.setAttribute('aria-pressed', useWindows);
  copyCommand.textContent = '复制命令';
  installer.querySelector('code').textContent = useWindows
    ? `git clone ${repo}.git\ncd claude-code-zh-cn\npowershell -NoProfile -ExecutionPolicy Bypass -File install.ps1`
    : `curl -fsSL ${repo}/releases/latest/download/install-remote.sh | bash`;
  document.querySelector('#install-hint').textContent =
    useWindows ? '请先安装 Claude Code、Node.js 和 Git。在 PowerShell 运行以上命令，再重启 Claude Code。' : '请先安装 Claude Code 和 Node.js。在终端运行以上命令，再重启 Claude Code。';
}

setPlatform(useWindows);
unix.onclick = () => setPlatform(false);
windows.onclick = () => setPlatform(true);
copyCommand.onclick = () => copy(installer.querySelector('code'), copyCommand);

async function copy(code, button) {
  const command = code.textContent;
  try {
    await navigator.clipboard.writeText(command);
    if (code.textContent === command) button.textContent = '✓ 已复制';
  } catch {
    if (!code.isConnected || code.textContent !== command) return;
    const range = document.createRange();
    range.selectNodeContents(code);
    window.getSelection().removeAllRanges();
    window.getSelection().addRange(range);
    button.textContent = '请手动复制';
  }
}

home();
