const repo = 'https://github.com/taekchef/claude-code-zh-cn';
const promptForm = document.querySelector('#prompt');
const main = document.querySelector('main');
const input = document.querySelector('#command');
const output = document.querySelector('#output');
const choices = document.querySelector('#choices');
const keys = document.querySelector('#keys');
const installer = document.querySelector('#installer');
const copyCommand = document.querySelector('#copy-command');
const back = ['', '返回主菜单', home];
const all = ['', '查看全部命令', () => edit('/')];
const question = '把服务端口改成 8080';
const editSummary = '已将示例文件 config.json 的端口从 3000 改为 8080。';
const tryDemo = ['', question, () => demo()];
const toInstall = ['', '查看安装命令', () => document.querySelector('a[href="#installer"]').click()];
const byName = new Map(commandList.map(row => [row[0].split(' ')[0], row]));
const exactOnly = new Set(['heapdump', 'setup-bedrock', 'setup-vertex']);
let selected = 0;
let pending;
let searchTimer;
let searchTopic;
let composing = false;
let listing = false;
let started;
let demoLanguage;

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
  if (!main.classList.contains('active') && !composing) {
    input.value = row.querySelector('b').textContent;
    resizeInput();
  }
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
  clearTimeout(searchTimer);
  searchTopic = null;
  input.blur();
  input.value = command;
  resizeInput();
  listing = false;
  choices.classList.toggle('catalog', items.length > 5);
  main.classList.toggle('active', !isHome);
  output.innerHTML = content;
  options(items);
  keys.innerHTML = '<span><kbd>↑ ↓</kbd> 选择</span><span><kbd>Enter</kbd> 确认</span>' +
    '<button type="button"><kbd>/</kbd> 全部命令</button>' +
    (isHome ? '<button type="button"><kbd>?</kbd> 快捷键</button>' : '<button type="button"><kbd>Esc</kbd> 返回</button>');
  keys.children[2].onclick = () => edit('/');
  keys.children[3].onclick = isHome ? () => runCommand('help', '') : home;
}

function home() {
  if (main.classList.contains('active')) resumeDialogue();
  show('/chinese', '', [
    ['/chinese', '查看汉化效果', () => runCommand('chinese')],
    commandButton('help'), commandButton('model'),
    ['/english', '查看英文原版', () => runCommand('english')],
  ], true);
}

function demo(language = 'zh') {
  demoLanguage = language;
  if (session.edited) {
    show(question, '<p class="welcome">示例服务端口已经是 8080。</p>', [
      commandButton('diff'), commandButton('rewind'), back,
    ]);
    return;
  }
  started = Date.now();
  reactTo('reading');
  show(question, language === 'en' ? `
    <p lang="en">● Reading config.json</p>
    <p lang="en" class="working">Photosynthesizing…</p>
    <p lang="en" class="detail">Tip · Use /theme to change the color theme</p>` : `
    <p>● 读取示例文件 config.json</p>
    <p class="working">光合作用中…</p>
    <p class="detail">提示 · 使用 /theme 切换颜色主题</p>`,
    [['', '跳过等待', editFile], ['', '中断', cancel]]);
  pending = setTimeout(editFile, 2200);
}

const diff = '<pre class="diff">− "port": 3000\n+ "port": 8080</pre>';

function editFile() {
  if (session.permission === '允许') return runTest();
  if (session.permission === '拒绝') return cancel();
  reactTo('edit');
  showPermission();
}

function showPermission() {
  const english = demoLanguage === 'en';
  show(question, `
    <div class="preview-heading">
      <p>● <span class="file-action"></span> <span class="file-name">config.json</span></p>
      ${languageButtons}
    </div>
    ${diff}
    <p>${english ? 'Allow this file edit?' : '允许 Claude 修改这个文件吗？'}</p>`, [
    ['', english ? 'Yes, allow once' : '是，允许本次编辑', runTest],
    ['', english ? 'Allow all session edits' : '是，本次会话允许所有编辑', () => {
      session.permission = '允许';
      runTest();
    }],
    ['', english ? 'No, cancel' : '否，取消编辑', cancel],
  ]);
  output.querySelector('.file-action').textContent = examples[2][demoLanguage];
  bindLanguages(english ? 'english' : 'chinese', name => {
    demoLanguage = name === 'english' ? 'en' : 'zh';
    showPermission();
    reactTo(demoLanguage === 'en' ? 'editEnglish' : 'editChinese');
  });
}

function runTest() {
  session.edited = true;
  reactTo('test');
  const english = demoLanguage === 'en';
  show(question, `
    <p>● ${english ? 'Updated the sample port from 3000 to 8080 in config.json.' : editSummary}</p>
    <pre>npm test</pre>
    <p>${english ? 'Run this command to check the port?' : '允许运行这条命令，检查端口配置吗？'}</p>`, [
    ['', english ? 'Yes, run tests' : '是，运行测试', () => finish(true)],
    ['', english ? 'No, skip tests' : '否，跳过测试', () => finish(false)],
    back,
  ]);
}

function finish(tested) {
  reactTo(tested ? 'passed' : 'skipped');
  const seconds = Math.max(1, Math.round((Date.now() - started) / 1000));
  session.replies.push(editSummary);
  show(question, `
    <p>● ${editSummary}</p>
    <p class="detail">${tested ? '✓ 示例端口与预期一致' : '已跳过测试'} · 琢磨了 ${seconds} 秒</p>
    <p class="note">仅操作了示例，未修改本地文件或执行命令。</p>`, [
    commandButton('diff'), toInstall, back,
  ]);
}

function cancel() {
  reactTo('cancel');
  show(question, '<p class="welcome">已取消操作，未写入更改。</p>', [
    ['', '重新开始', () => demo(demoLanguage)], commandButton('permissions'), back,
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
  clearTimeout(searchTimer);
  if (!listing && input.value.trimStart().startsWith('/')) reactTo('catalog');
  listing = true;
  main.classList.add('active');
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
  output.textContent = !name ? matches.length + ' 条命令 · 试试输入「权限」' :
    matches.length ? '可用命令 · ' + matches.length : '没有匹配的命令。输入 / 重新选择。';
  const topic = !matches.length ? 'missing' : /[\u3400-\u9fff]/.test(name) ? 'found' : null;
  if (!topic) searchTopic = null;
  else if (topic !== searchTopic) {
    searchTimer = setTimeout(() => {
      searchTopic = topic;
      reactTo(topic);
    }, 450);
  }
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
  if (value.startsWith('/') && searchTopic !== 'missing') reactTo('missing');
  show('/', '', [tryDemo, all, back]);
  output.textContent = value.startsWith('/') ? hint : '请选择下方的中文对话示例。';
}

input.addEventListener('focus', () => input.select());
input.addEventListener('input', event => {
  if (!event.isComposing) suggest();
});
input.addEventListener('compositionstart', () => {
  composing = true;
  clearTimeout(searchTimer);
});
input.addEventListener('compositionend', () => {
  composing = false;
  suggest();
});
promptForm.addEventListener('submit', event => {
  event.preventDefault();
  submit();
});

document.addEventListener('keydown', event => {
  if (event.altKey || event.metaKey || event.ctrlKey || event.isComposing || composing) return;
  const editing = event.target === input;
  if (event.key === 'Escape') {
    home();
    window.scrollTo(0, 0);
  } else if (event.key === '/' && !editing) {
    edit('/');
  } else if (event.key === '?' && !editing) {
    runCommand('help', '');
  } else if (event.target.closest('#installer,#mascot,.speech,#waiting')) {
    return;
  } else if (!editing && (event.key === 'ArrowLeft' || event.key === 'ArrowRight') && output.querySelector('.languages')) {
    const side = event.key === 'ArrowLeft' ? 'chinese' : 'english';
    output.querySelector(`.languages [data-name="${side}"]`).click();
  } else if (event.target.closest('.languages') && event.key === 'Enter') {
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

const methodButtons = installer.querySelectorAll('.install-methods button');
const installMethods = {
  unix: [
    `curl -fsSL ${repo}/releases/latest/download/install-remote.sh | CCZH_INSTALL_SOURCE=web bash`,
  ],
  windows: [
    `git clone ${repo}.git`,
    'cd claude-code-zh-cn',
    'powershell -NoProfile -ExecutionPolicy Bypass -File install.ps1 -InstallSource web',
  ],
  marketplace: [
    `claude plugin marketplace add --scope user ${repo}`,
    `claude plugin install ${siteCatalog.pluginId} --scope user`,
  ],
};

function stepCopyButton(line, index) {
  const step = document.createElement('button');
  step.type = 'button';
  step.className = 'copy-step';
  step.title = `复制第 ${index + 1} 步`;
  step.setAttribute('aria-label', step.title);
  let reset;
  step.onclick = async () => {
    clearTimeout(reset);
    delete step.dataset.copied;
    step.setAttribute('aria-label', step.title);
    copyCommand.textContent = '全部复制';
    const copied = await copy(line);
    if (copied === false) copyCommand.textContent = '请手动复制';
    if (!copied) return;
    step.setAttribute('aria-label', '已复制');
    step.dataset.copied = 'true';
    reset = setTimeout(() => {
      delete step.dataset.copied;
      step.setAttribute('aria-label', step.title);
    }, 1600);
  };
  return step;
}

function setInstallMethod(id, initial = false) {
  const commands = installMethods[id];
  const multiple = commands.length > 1;
  for (const button of methodButtons) button.setAttribute('aria-pressed', button.id === id);
  const code = document.createElement('code');
  copyCommand.textContent = multiple ? '全部复制' : '复制命令';
  copyCommand.onclick = () => copy(code, copyCommand);
  for (const [index, command] of commands.entries()) {
    const line = document.createElement('span');
    // On narrow screens wrap URLs at slashes and keep --scope user together.
    // Neither the break opportunities nor the CSS step numbers change the copied text.
    for (const part of command.split(/(--scope user|[\w.-]+\/)/)) {
      if (part === '--scope user') {
        const scope = document.createElement('bdi');
        scope.textContent = part;
        line.append(scope);
      } else {
        line.append(part);
        if (part.endsWith('/')) line.append(document.createElement('wbr'));
      }
    }
    if (multiple) line.append(stepCopyButton(line, index));
    if (index) code.append('\n');
    code.append(line);
  }
  installer.querySelector('pre').replaceChildren(code);
  if (!initial) installer.scrollIntoView({ block: 'nearest' });
}

function openMarketplace() {
  setInstallMethod('marketplace');
  copyCommand.focus({ preventScroll: true });
}

setInstallMethod(navigator.platform.startsWith('Win') ? 'windows' : 'unix', true);
for (const button of methodButtons) button.onclick = () => setInstallMethod(button.id);

async function copy(code, button) {
  const command = code.textContent;
  try {
    await navigator.clipboard.writeText(command);
    if (!code.isConnected || code.textContent !== command) return;
    if (button) button.textContent = '✓ 已复制';
    return true;
  } catch {
    if (!code.isConnected || code.textContent !== command) return;
    const range = document.createRange();
    range.selectNodeContents(code);
    window.getSelection().removeAllRanges();
    window.getSelection().addRange(range);
    if (button) button.textContent = '请手动复制';
    return false;
  }
}

home();
