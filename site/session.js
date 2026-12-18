// Only the example conversation lives here. No credentials, shell or local filesystem.
const session = {
  name: '中文终端体验', replies: [], edited: false, permission: '询问', goal: '',
  model: 'default', theme: 'auto', effort: 'auto', advisor: 'off', fast: 'off',
  'output-style': 'chinese', tui: 'classic', autocompact: 'auto',
  dir: '~/project', dirs: [], project: '', sandbox: false, focus: false, memory: true,
};
const conversations = [];
const folderProjects = new Map();
const exampleProject = 'chan_Example';
const bundledSkills = [
  'artifact-capabilities', 'artifact-diagramming', 'batch', 'claude-api', 'claude-approvals',
  'claude-in-chrome', 'code-review', 'dataviz', 'debug', 'design', 'design-sync', 'doctor',
  'eval-builder', 'fewer-permission-prompts', 'loop', 'motion', 'run', 'run-skill-generator',
  'ship', 'simplify', 'slides', 'steward', 'update-config', 'verify', 'whiteboard', 'workflow-authoring',
];
const modelNames = { default: '默认模型', sonnet: 'Sonnet', opus: 'Opus', haiku: 'Haiku', fable: 'Fable' };
const settings = {
  model: modelNames,
  advisor: { off: '关闭', sonnet: 'Sonnet', opus: 'Opus', fable: 'Fable' },
  theme: { auto: '跟随系统', dark: '深色', light: '浅色', 'dark-daltonized': '深色（色盲友好）',
    'light-daltonized': '浅色（色盲友好）', 'dark-ansi': '深色（终端调色板）', 'light-ansi': '浅色（终端调色板）' },
  effort: { auto: '自动', low: '低', medium: '中', high: '高', xhigh: '更高', max: '最高' },
  fast: { on: '开启', off: '关闭' },
  'output-style': { default: '默认', chinese: '中文', concise: '简洁', explanatory: '解释型', learning: '学习型' },
  tui: { classic: '经典', fullscreen: '全屏' },
};

function snapshot(name) {
  return { name: name || session.name, replies: [...session.replies], goal: session.goal, project: session.project, dir: session.dir };
}

function runCommand(name, args = '') {
  const [usage, title, preview] = byName.get(name);
  const action = (label, fn) => ['', label, fn];
  const link = (key, value, label) => ['/' + key + ' ' + value, label, () => runCommand(key, value)];
  const again = () => runCommand(name);
  const selection = key => settings[key][session[key]];
  const last = session.replies.at(-1);
  const recap = last || '还没有对话，试试「' + question + '」。';
  const panel = (text, items = [all], heading = title) => {
    show('/' + name, '<p class="welcome"></p><p class="answer"></p>', [...items, back]);
    output.firstElementChild.textContent = heading;
    output.lastElementChild.textContent = text;
  };

  if (preview) {
    panel(preview, [all], '/' + (args ? name + ' ' + args : usage));
    return;
  }

  if (name === 'model') reactTo(Object.hasOwn(modelNames, args) ? 'modelSet' : 'model');
  if (['config', 'usage', 'help', 'permissions', 'plugin', 'exit', 'status', 'theme', 'plan',
    'context', 'compact', 'memory', 'clear', 'resume', 'skills'].includes(name)) reactTo(name);
  if (Object.hasOwn(settings, name)) {
    const values = settings[name];
    if (name === 'fast' && !args) args = session.fast === 'on' ? 'off' : 'on';
    if (name === 'tui' && args === 'default') args = 'classic';
    if (name === 'effort' && args === 'status') return panel('当前强度 · ' + selection(name));
    if (name === 'effort' && /^ultracode( on| off)?$/.test(args)) {
      session.ultracode = !args.endsWith('off');
      return panel('ultracode · ' + (session.ultracode ? '开启' : '关闭'), [commandButton('effort')]);
    }
    if (Object.hasOwn(values, args)) {
      session[name] = args;
      return panel('本页会话 · ' + selection(name) + '（' + args + '）', [commandButton('status'), commandButton('config')]);
    }
    const hint = args ? '此处可预览下列选项。' : '当前 · ' + selection(name);
    panel(hint, Object.entries(values).map(([id, label]) =>
      action((id === session[name] ? '✓ ' : '') + label, () => runCommand(name, id))));
    return;
  }

  switch (name) {
    case 'help':
      panel('↑ ↓ 选择　Enter 确认　Tab 补全　Esc 返回\n输入 / 搜命令，也可以搜中文说明。可用命令随版本、套餐和环境而异。',
        [all, commandButton('skills'), commandButton('config')], '快捷键与命令');
      break;
    case 'config': {
      if (args) {
        const updates = args.split(' ').map(pair => pair.split('='));
        if (updates.some(([key, value]) => !Object.hasOwn(settings, key) || !Object.hasOwn(settings[key], value))) {
          return panel('可预览的设置项 · ' + Object.keys(settings).join('、') + '\n示例 · /config model=sonnet theme=dark', [commandButton('config')]);
        }
        for (const [key, value] of updates) session[key] = value;
      }
      panel('模型 ' + selection('model') + '　主题 ' + selection('theme') + '　思考强度 ' + selection('effort'),
        ['model', 'theme', 'effort', 'permissions', 'output-style', 'status'].map(commandButton), '设置 · 仅本页会话');
      break;
    }
    case 'status':
      panel('示例会话 · ' + session.name + '　' + session.dir + '\n模型 ' + selection('model') +
        '　思考强度 ' + selection('effort') + '　快速模式 ' + selection('fast') + '\n未连接 Claude 账户或本机终端。',
        ['config', 'usage', 'mcp'].map(commandButton), '状态');
      break;
    case 'usage':
      panel((session.project ? '用量归属 · ' + session.project + '\n' : '') +
        '此处没有调用模型，不产生 API 费用。请在本机终端查看套餐额度和重置时间。',
        [commandButton('project'), commandButton('stats'), commandButton('status')], '用量 · 会话开销');
      break;
    case 'project': {
      const parts = args ? args.split(/\s+/) : [];
      const save = parts.includes('--save');
      const values = parts.filter(value => value !== '--save');
      const target = values[0] || '';
      const address = target.match(/^https:\/\/claude\.ai\/(?:code\/)?project\/([^/?#]+)\/?(?:[?#].*)?$/i);
      const id = address ? address[1] : target;
      const valid = /^(?:chan_[a-zA-Z0-9_-]+|[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12})$/i.test(id);
      const example = action('关联示例项目', () => runCommand(name, exampleProject));
      if (args && (values.length !== 1 || parts.length > 2 || (!valid && target !== 'clear'))) {
        return panel('请使用 claude.ai 项目地址或 ID，也可以输入 /project clear。\n加上 --save 可同步更新当前目录的设置。',
          [example, commandButton('project')], '用量归属未更改');
      }
      if (target) {
        session.project = target === 'clear' ? '' : id;
        if (save) {
          if (session.project) folderProjects.set(session.dir, id);
          else folderProjects.delete(session.dir);
        }
      }
      reactTo('project');
      const saved = folderProjects.get(session.dir);
      const option = (value, label) => [value, label, () => runCommand(name, value)];
      const actions = session.project ? [
        ...(saved === session.project ? [] : [action('保存到当前目录 · --save', () => runCommand(name, session.project + ' --save'))]),
        option('clear', '清除本次关联'),
      ] : [example];
      if (saved) actions.push(option('clear --save', '清除目录设置'));
      const status = session.project ? '本次会话 · ' + session.project : '本次会话未关联 claude.ai 项目。';
      const folder = saved ? '本目录新会话 · ' + (saved === session.project ? '沿用此项目' : saved) :
        '输入项目 ID 或地址，添加 --save 可让本目录新会话沿用。';
      panel(status + '\n' + folder + '\n企业版功能演示 · 刷新后重置。', [...actions, commandButton('usage')], '用量归属 · /project');
      break;
    }
    case 'stats':
      panel('当前页面 · ' + (conversations.length + 1) + ' 个会话　当前对话 · ' + session.replies.length + ' 次回复',
        [commandButton('usage'), commandButton('resume')], '用量 · 活动统计');
      break;
    case 'chinese':
    case 'english':
      showLanguage(name);
      break;
    case 'permissions':
      panel('Edit · 修改示例文件时' + session.permission, ['询问', '允许', '拒绝'].map(rule =>
        action((rule === session.permission ? '✓ ' : '') + rule, () => {
          session.permission = rule;
          reactTo({ '询问': 'ask', '允许': 'allow', '拒绝': 'deny' }[rule]);
          panel('Edit · ' + rule + '（仅本次示例会话）', [tryDemo, commandButton('permissions')]);
        })), '权限规则');
      break;
    case 'plan':
      panel('任务 · ' + (args && args !== 'open' ? args : question) + '\n1. 读取相关文件，确认当前行为。\n2. 确认修改范围，再编辑并验证。',
        [tryDemo, commandButton('permissions')], '计划模式 · 只读');
      break;
    case 'context':
      panel('本页对话 · ' + session.replies.length + ' 条回复　自动压缩窗口 · ' + session.autocompact +
        (args === 'all' ? '\n' + session.replies.join('\n') : '\n在终端中可查看工具、记忆和消息占用的 token。'),
        [commandButton('compact'), commandButton('autocompact')]);
      break;
    case 'autocompact':
      if (args === 'auto' || /^[1-9]\d*[kKmM]?$/.test(args)) session.autocompact = args;
      panel('当前窗口 · ' + session.autocompact, [link(name, 'auto', '自动'), link(name, '500k', '设置为 500k')]);
      break;
    case 'compact':
      if (last) session.replies = [last];
      panel(last ? '已保留摘要 · ' + last : '目前没有需要压缩的对话。', [commandButton('context'), tryDemo]);
      break;
    case 'recap':
      panel(recap, [last ? commandButton('diff') : tryDemo]);
      break;
    case 'rename':
      if (args) session.name = args;
      panel('当前名称 · ' + session.name, [action('输入新名称', () => edit('/rename ')), commandButton('resume')]);
      break;
    case 'branch':
    case 'clear':
      conversations.unshift(snapshot(name === 'clear' && args));
      if (name === 'clear') Object.assign(session, { name: '新对话', replies: [], goal: '', project: folderProjects.get(session.dir) || '' });
      else session.name = args || session.name + ' · 分支';
      panel('当前会话 · ' + session.name + '\n之前的对话可通过 /resume 恢复。', [tryDemo, commandButton('resume')]);
      break;
    case 'resume': {
      const resume = index => {
        const [saved] = conversations.splice(index, 1, snapshot());
        Object.assign(session, saved);
        panel(session.name + '\n' + (session.replies.at(-1) || '这段对话还没有消息。'), [tryDemo, commandButton('resume')]);
      };
      const index = conversations.findIndex(c => c.name === args);
      if (args && index !== -1) return resume(index);
      panel(conversations.length ? '选择要恢复的对话' : '暂无其他对话。', conversations.length ?
        conversations.map((c, i) => action(c.name, () => resume(i))) : [commandButton('branch')]);
      break;
    }
    case 'goal':
      if (args) session.goal = /^(clear|stop|off|reset|none|cancel)$/.test(args) ? '' : args;
      panel(session.goal || '未设置会话目标。', session.goal ?
        [link(name, 'clear', '清除目标')] : [action('输入目标', () => edit('/goal '))]);
      break;
    case 'rewind':
      reactTo(session.edited ? 'rewind' : 'clean');
      if (!session.edited) return panel('还没有可回退的编辑。', [tryDemo]);
      panel('修改服务端口之前 · config.json', [action('还原示例文件与对话', () => {
        session.edited = false;
        session.replies = [];
        reactTo('restored');
        panel('已回到修改前的检查点。', [commandButton('diff'), tryDemo]);
      })]);
      break;
    case 'diff': {
      reactTo(session.edited ? 'diff' : 'clean');
      const repositories = [...new Set([session.dir, ...session.dirs])];
      const current = repositories.includes(args) ? args : session.dir;
      const multiple = repositories.length > 1;
      const tabs = multiple ? repositories.map(dir =>
        action((dir === current ? '✓ ' : '') + dir, () => runCommand(name, dir))) : [];
      if (!session.edited || current !== session.dir) {
        return panel(multiple ? current + ' · 这个示例仓库没有改动。' : '示例工作区没有改动。',
          [...tabs, tryDemo, commandButton('add-dir')]);
      }
      show('/diff', '<p class="welcome"></p>' + diff,
        [...tabs, commandButton('verify'), commandButton('rewind'), back]);
      output.firstElementChild.textContent = (multiple ? current + ' · ' : '') + 'config.json　+1 −1';
      break;
    }
    case 'verify':
    case 'code-review': {
      const parts = args.split(/\s+/);
      const stacked = name === 'code-review' && parts.includes('--stack');
      const comment = parts.includes('--comment');
      const stack = ['--stack', '按分支查看示例', () => runCommand('code-review', '--stack')];
      if (stacked) {
        const options = parts.filter((arg, i) => parts[i - 1] !== '--max-findings');
        if (options.some(arg => !arg.startsWith('--') && !/^(low|medium|high|xhigh|max|ultra)$/.test(arg))) {
          return panel('指定目标时会忽略 --stack。要审查整组分支，请切换到最顶层分支并省略目标。', [stack]);
        }
        panel('示例 · 从当前分支向下审查，按所属分支列出问题。\n' +
          'feature/port　端口校验缺少上限。\nfeature/config　未提供配置文件时没有默认值。\n' +
          (comment ? '终端会把意见发到各自的 PR。本页只预览，未发送评论。' : '加上 --comment 可将意见分别发到对应 PR。'),
          comment ? [stack, commandButton('diff')] :
            [action('预览各分支评论 · --comment', () => runCommand(name, '--stack --comment')), commandButton('diff')],
          '分支审查 · --stack');
        break;
      }
      if (name === 'code-review' && args.startsWith('ultra')) return runCommand('ultrareview');
      reactTo(session.edited ? 'verify' : 'clean');
      const actions = [session.edited ? commandButton('diff') : tryDemo];
      if (name === 'code-review') actions.unshift(stack);
      panel(session.edited ? editSummary + '仅预览示例改动，未连接本地项目。' : '示例工作区还没有变更。', actions);
      break;
    }
    case 'buddy':
      panel('终端伙伴 · Clawd\n点击它听下一句，也可以在这里换装。终端宠物的种类和开放时间以 Claude Code 为准。',
        [action('纶巾、羽扇与交领汉服', () => { dress('hanfu'); again(); }),
          action('立领、盘扣与对襟唐装', () => { dress('tang'); again(); }),
          action('打个招呼', wave)]);
      break;
    case 'copy':
    case 'export': {
      const n = Number(args || 1);
      const value = name === 'copy' ? (Number.isInteger(n) && n > 0 && session.replies.at(-n)) :
        session.replies.map(reply => '❯ ' + question + '\n' + reply).join('\n\n');
      if (!value) return panel('没有可用的回复。', [tryDemo]);
      const clip = () => copy(output.lastElementChild, choices.firstElementChild);
      const save = () => {
        const file = document.createElement('a');
        file.href = URL.createObjectURL(new Blob([value], { type: 'text/plain' }));
        file.download = (args || session.name).replace(/\.txt$/, '') + '.txt';
        file.click();
        setTimeout(() => URL.revokeObjectURL(file.href), 1000);
      };
      const items = [action('复制到剪贴板', clip)];
      if (name === 'export') items.push(action('保存为文本文件', save));
      panel(value, items);
      if (name === 'copy') clip();
      break;
    }
    case 'cd':
    case 'add-dir':
      if (args && name === 'cd') session.dir = args;
      if (args && name === 'add-dir' && !session.dirs.includes(args)) session.dirs.push(args);
      panel('示例目录 · ' + [session.dir, ...session.dirs].join('、') + '\n仅预览目录变化，不会访问本机文件。',
        [action('输入目录', () => edit('/' + name + ' ')), commandButton('diff'), commandButton('status')]);
      break;
    case 'color': {
      const colors = { red: '红', blue: '蓝', green: '绿', yellow: '黄', purple: '紫', orange: '橙', pink: '粉', cyan: '青', default: '默认' };
      const keys = Object.keys(colors);
      const color = args || keys[Math.floor(Math.random() * (keys.length - 1))];
      panel(Object.hasOwn(colors, color) ? '终端提示栏颜色 · ' + colors[color] + '。本站保留橙白配色。' :
        '可用颜色 · ' + keys.join('、'), [link(name, 'default', '重置颜色'), commandButton('theme')]);
      break;
    }
    case 'focus':
    case 'sandbox':
      session[name] = !session[name];
      panel('示例设置 · ' + (session[name] ? '开启' : '关闭') + '\n' + (name === 'focus' ?
        '专注视图会留下最近的提示、工具摘要和最终回复。' : '沙箱可限制命令访问的目录和网络。此处不会运行系统命令。'),
        [action(session[name] ? '关闭' : '开启', again)]);
      break;
    case 'memory':
      panel('项目指令 · CLAUDE.md\n自动记忆 · ' + (session.memory ? '开启' : '关闭') + '（示例）',
        [action('切换自动记忆', () => { session.memory = !session.memory; again(); }), commandButton('init')]);
      break;
    case 'hooks':
      panel('中文插件 · SessionStart 检查语言设置与界面\nUserPromptSubmit 处理语言命令\nNotification 显示中文通知',
        [commandButton('plugin'), commandButton('chinese')]);
      break;
    case 'mcp':
      panel('没有连接 MCP 服务器。可用 claude mcp add 添加服务器，再到此处管理授权和连接。', [commandButton('status')]);
      break;
    case 'plugin':
      if (args === 'marketplace' || args === 'install') return openMarketplace();
      panel(siteCatalog.pluginId + '　·　简体中文本地化\n/chinese 或 /zh 切换中文　/english 或 /en 切换英文',
        [action('通过插件市场安装', openMarketplace), commandButton('hooks'), commandButton('chinese')], '插件 · 中文插件示例');
      break;
    case 'skills':
      panel('选择技能查看用法。', bundledSkills.map(commandButton), '内置技能');
      break;
    case 'powerup':
      panel('按 / 后输入 mo，用 Tab 补全 /model，再按 Enter 选择模型。', [action('试一下', () => edit('/mo')), tryDemo]);
      break;
    case 'background':
    case 'subtask':
    case 'fork': {
      const details = { background: '当前会话转到后台，终端可重新使用。', subtask: '子代理完成后会将结果返回当前会话。', fork: '在后台副本中继续，当前对话保持打开。' };
      panel(details[name] + '\n在本机终端运行后，可查看后台任务。本页未启动代理。', [commandButton('tasks'), commandButton('branch')]);
      break;
    }
    case 'stop':
    case 'tasks':
      panel('当前会话没有正在运行的后台任务。', [commandButton('background'), commandButton('subtask')]);
      break;
    case 'exit':
      show('/exit', '<p class="welcome">会话已结束。</p>', [action('重新打开终端', home)]);
      break;
  }
}
