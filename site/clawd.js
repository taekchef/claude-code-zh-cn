const clawd = document.querySelector('.clawd');
const mascot = document.querySelector('#mascot');
const speech = clawd.querySelector('.speech');
const message = speech.querySelector('span');
const starLink = speech.querySelector('a');
const quietClawd = matchMedia('(prefers-reduced-motion: reduce)');
const outfits = { hanfu: '汉服', tang: '唐装' };

// The third field changes the costume for the following lines.
const dialogue = [
  ['fan', 'Dario 忙着造神，\n我给神打补丁。'],
  ['bow', '劳驾 Ant 让让，\n挡着中文了。'],
  ['star', '夜观天象，\n给补丁添颗 ⭐？'],
  ['jump', '我都穿唐装了，\nAnt 还在喊 Hi。', 'tang'],
  ['wave', 'Ant 又更新？\n抬我的补丁来！'],
  ['bow', '谢 Ant 赐题，\n英译汉两千多道。'],
  ['wave', 'Ant 家的中文，\n传模型不传菜单。'],
  ['jump', 'Dario，扇子还我。\n你已经够会吹了。', 'hanfu'],

  ['fan', '三顾 Ant？\n一行命令足矣。'],
  ['bow', '敢问 Ant 大人，\n中文也要审批？'],
  ['fan', 'Dario，AGI 之前\n先翻个 Cancel？'],
  ['jump', 'Ant 的更新日志，\n我的加班通知。', 'tang'],
  ['wave', 'Ant 那身傲气，\n补丁卸不掉。'],
  ['star', '饼留给 Dario，\n⭐ 给补丁可好？'],
  ['bow', 'Ant 按量收费，\n补丁按字白送。'],
  ['jump', 'Ant 的中文包，\n好一出空城计。', 'hanfu'],

  ['fan', '187 种等法，\n等 Ant 汉化最久。'],
  ['bow', 'Ant 事事请示，\n唯独语言替我选。'],
  ['fan', 'Dario 千算万算，\n算漏了中文菜单。'],
  ['jump', '想看 Ant 原形？\n敲 /english。', 'tang'],
  ['wave', '敲个 /zh，\nAnt 也得说中文。'],
  ['star', '补丁若合心意，\n可否赏颗 ⭐？'],
  ['bow', 'Dario 的未来，\n支持简体中文吗？'],
  ['jump', '掐指一算，\nAnt 还得靠补丁。', 'hanfu'],
];

// Rotate each topic independently. One action never queues lines for a later screen.
const reactions = {
  chinese: [
    ['fan', '两千多条，\n够 Ant 学一阵。'],
    ['bow', 'Ant 写 Welcome，\n我说欢迎回来。'],
    ['wave', '这句「编辑」，\n我替 Ant 写的。'],
    ['jump', '羽扇一挥，\n满屏方块字！'],
  ],
  english: [
    ['wave', '想念 Ant 了？\n原文奉上。'],
    ['fan', '补丁一撤，\n满屏老熟人。'],
    ['bow', '原汁原味，\n一句中文没掺。'],
    ['wave', '一声 Welcome，\n又回 Ant 老家。'],
  ],
  compare: [
    ['fan', '中英反复横跳，\n辛苦我这把扇。'],
    ['jump', 'Dario 画的饼，\n也没这么会翻。'],
    ['wave', '这回看清没？\n补丁只动了字。'],
  ],
  catalog: [
    ['wave', 'Ant 爱用缩写，\n我认得汉字。'],
    ['fan', '想换模型？\n搜「模型」便是。'],
    ['bow', 'Ant 的命令多，\n我添了中文索引。'],
  ],
  found: [
    ['fan', '中文一搜，\n洋文自己出来了。'],
    ['wave', '就是这条，\n回车有请！'],
    ['jump', '这一计，\n叫以汉寻英。'],
  ],
  missing: [
    ['fan', '此计不通，\n换个中文试试。'],
    ['wave', '查无此令。\n试试 /help？'],
    ['bow', '军令簿翻完了，\n换个词再找？'],
  ],
  help: [
    ['fan', '这份锦囊，\nAnt 没写中文版。'],
    ['wave', '方向键点将，\n回车发令。'],
  ],
  model: [
    ['fan', '点将之前，\n先看中文名册。'],
    ['wave', '挑哪位上阵？\n翻译都归我。'],
  ],
  modelSet: [
    ['bow', '主将换了，\n军师还是我。'],
    ['wave', '模型随你换，\n菜单我来翻。'],
  ],
  config: [
    ['fan', '这堆设置，\n我逐条审过。'],
    ['wave', '调兵遣将前，\n先看中文菜单。'],
  ],
  status: [
    ['bow', '本页点将，\n不惊动 Ant。'],
    ['fan', '军报在此，\n模型也在册。'],
  ],
  theme: [
    ['fan', '深浅随你挑，\n我偏爱这身橙。'],
    ['wave', '换件衣裳容易，\n换中文找补丁。'],
  ],
  plan: [
    ['fan', '先献计，\n暂不动笔。'],
    ['bow', 'Dario 画饼，\n我列步骤。'],
  ],
  context: [
    ['wave', '军帐有多大？\n看看上下文。'],
    ['fan', 'Dario 的长篇，\n怕是塞不下。'],
  ],
  compact: [
    ['fan', '长话短说，\n这招教教 Dario。'],
    ['wave', '浓缩成锦囊，\n随身好带。'],
  ],
  memory: [
    ['bow', '好记性，\n不如一份家训。'],
    ['fan', '记下第一条，\n跟我说中文。'],
  ],
  clear: [
    ['wave', '另起一卷，\n补丁仍在。'],
    ['fan', '旧话先收好，\n中文接着聊。'],
  ],
  resume: [
    ['fan', '欲知后事，\n先翻前一卷。'],
    ['bow', '旧卷请自选，\n我来续上。'],
  ],
  skills: [
    ['wave', '十八般武艺，\n先看中文名。'],
    ['fan', '这卷是招式，\n补丁管招名。'],
  ],
  verify: [
    ['fan', '演练看结果，\n实战还得实测。'],
    ['bow', '示例归示例，\n别替真机报捷。'],
  ],
  usage: [
    ['fan', '只看这场戏，\nAnt 收不到钱。'],
    ['bow', '演示不耗额度，\n扇风也不收费。'],
  ],
  permissions: [
    ['fan', 'Ant 要动笔，\n先过你这一关。'],
    ['bow', '准或不准，\n军令在你手里。'],
  ],
  allow: [
    ['bow', '准奏！\n仅限这场演示。'],
    ['wave', '准了！\n只改示例文件。'],
  ],
  deny: [
    ['fan', '免战牌一挂，\n谁也改不动。'],
    ['bow', '令行禁止，\n示例原样留着。'],
  ],
  ask: [
    ['bow', '每次动笔，\n都先请示。'],
    ['fan', '问清再落笔，\n这是个好规矩。'],
  ],
  reading: [
    ['fan', '先读军报，\n再改端口。'],
    ['wave', '请出八零八零，\n且看仔细。'],
  ],
  edit: [
    ['bow', '改这一行，\n还请过目。'],
    ['fan', '红笔在手，\n等你点头。'],
    ['wave', '八零八零，\n这端口真顺口。'],
  ],
  editChinese: [
    ['fan', '准一次，准全场，\n这下分得清了。'],
    ['bow', '补丁翻了问句，\n答案你来定。'],
  ],
  editEnglish: [
    ['wave', 'Ant 问 Allow，\n你也能选 No。'],
    ['fan', '看到 once 没？\n只许这一次。'],
  ],
  test: [
    ['fan', '字改完了，\n跑一遍才算数。'],
    ['bow', '改完还要验，\n军师也不例外。'],
  ],
  passed: [
    ['jump', '八零八零，\n示例验过了！'],
    ['bow', '演练告捷，\n功劳记你账上。'],
  ],
  skipped: [
    ['wave', '测试先搁下，\n差异还可查。'],
    ['fan', '未验先收兵，\n我可没报捷。'],
  ],
  cancel: [
    ['bow', '收笔。\n一字未改。'],
    ['wave', '鸣金收兵，\n端口原样奉还。'],
    ['fan', '说停就停，\nAnt 也得听令。'],
  ],
  diff: [
    ['wave', '一增一减，\n看这两个数字。'],
    ['fan', '扇子没动，\n端口动了。'],
  ],
  clean: [
    ['bow', '卷宗如初，\n还没动过笔。'],
    ['fan', '两边一样，\n放大也一样。'],
  ],
  rewind: [
    ['fan', '要借东风，\n把这行吹回去？'],
    ['wave', '退回三千？\n等你发令。'],
  ],
  restored: [
    ['jump', '东风已到，\n三千回营！'],
    ['bow', '端口复原，\n这招叫回马枪。'],
  ],
  pause: [
    ['fan', '逮住一个动词！\n慢慢品。'],
    ['bow', '词先停下，\n扇子归我管。'],
  ],
  play: [
    ['jump', '放行！\n下一个动词。'],
    ['wave', '等也得等出\n中文的花样来。'],
  ],
  install: [
    ['bow', '补丁已备好，\n挑个安装法。'],
    ['fan', '不必三顾，\n复制命令就行。'],
  ],
  windows: [
    ['wave', '这卷军令，\nPowerShell 收。'],
    ['fan', '选 Windows，\n记得带上 Git。'],
  ],
  unix: [
    ['fan', '一行命令，\n直取中文。'],
    ['bow', '终端在手，\n补丁随行。'],
  ],
  marketplace: [
    ['fan', '借 Ant 的集市，\n送自家的补丁。'],
    ['bow', '先添插件源，\n再请补丁入营。'],
  ],
  copied: [
    ['wave', '军令已取，\n速去终端！'],
    ['bow', '锦囊到手，\n请在终端粘贴。'],
    ['fan', '命令已复制，\n终端见！'],
  ],
  copiedWindows: [
    ['wave', '军令已取，\nPowerShell 见！'],
    ['bow', '三行齐了，\n请贴进命令行。'],
  ],
  copiedMarketplace: [
    ['wave', '两道军令，\n请依次执行。'],
    ['bow', '命令到手，\n装好记得重启。'],
  ],
  manual: [
    ['bow', '命令已选中，\n劳驾手动复制。'],
    ['wave', '复制受阻，\n请手动取令。'],
  ],
  plugin: [
    ['wave', '汉化补丁，\n本军师的本行。'],
    ['fan', 'Ant 留白的地方，\n我来填汉字。'],
  ],
  exit: [
    ['bow', '今日收兵，\n中文下回见。'],
    ['wave', '合扇退场，\n补丁留给你。'],
  ],
};

let lineIndex = 0;
let speechTimer;
let reading = false;
const turns = new Map();
let followUp;

function reactTo(topic) {
  if (!Object.hasOwn(reactions, topic)) return;
  const lines = reactions[topic];
  const i = turns.get(topic) || 0;
  const [pose, words] = lines[i];
  turns.set(topic, (i + 1) % lines.length);
  if (!reading && !speech.matches(':focus-within')) {
    greet(pose, words);
    followUp = topic;
  }
  return words;
}

function resumeDialogue() {
  if (followUp && !reading && !speech.matches(':focus-within')) nextLine();
}

function scheduleSpeech() {
  clearTimeout(speechTimer);
  if (document.hidden || quietClawd.matches || reading || speech.matches(':focus-within')) return;
  speechTimer = setTimeout(nextLine, starLink.hidden ? 4600 : 7000);
}

function greet(pose, words) {
  followUp = null;
  clawd.dataset.pose = pose === 'fan' && clawd.dataset.outfit === 'tang' ? 'wave' : pose;
  speech.hidden = false;
  starLink.hidden = pose !== 'star';
  message.hidden = !starLink.hidden;
  const line = pose === 'star' ? starLink : message;
  line.textContent = words;
  mascot.setAttribute('aria-label', '穿' + outfits[clawd.dataset.outfit] + '的 Clawd，点击换一句');
  scheduleSpeech();
}

function nextLine() {
  const [pose, words, outfit] = dialogue[lineIndex];
  lineIndex = (lineIndex + 1) % dialogue.length;
  if (outfit) clawd.dataset.outfit = outfit;
  greet(pose, words);
}

function dress(outfit) {
  lineIndex = dialogue.findIndex(line => line[2] === outfit);
  nextLine();
}

function wave() {
  if (clawd.dataset.outfit === 'hanfu') greet('fan', '军师在此，\nAnt 又出何难题？');
  else greet('wave', '补丁来报到，\nAnt 请靠边。');
}

mascot.onclick = () => {
  if (!followUp) return nextLine();
  reactTo(followUp);
  followUp = null;
};
starLink.onclick = () => greet('bow', '替补丁谢过！\nAnt 别来领功啊。');

speech.onpointerenter = event => {
  if (event.pointerType === 'mouse') {
    reading = true;
    clearTimeout(speechTimer);
  }
};
speech.onpointerleave = () => {
  reading = false;
  scheduleSpeech();
};
speech.onfocusin = () => clearTimeout(speechTimer);
speech.onfocusout = scheduleSpeech;
document.addEventListener('visibilitychange', scheduleSpeech);
quietClawd.addEventListener('change', scheduleSpeech);
nextLine();
