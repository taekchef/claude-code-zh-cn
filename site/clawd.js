const clawd = document.querySelector('.clawd');
const mascot = document.querySelector('#mascot');
const speech = clawd.querySelector('.speech');
const message = speech.querySelector('span');
const starLink = speech.querySelector('a');
const quietClawd = matchMedia('(prefers-reduced-motion: reduce)');
const outfits = { hanfu: '汉服', tang: '唐装' };

// The third field changes the costume for the following lines.
const dialogue = [
  ['fan', '东风一吹，\n满屏英文败退！'],
  ['bow', '这礼敬你。\nAnt，别往前凑。'],
  ['star', '夜观天象，\n讨颗 ⭐ 可好？'],
  ['jump', '唐装一穿，\nAnt 靠边站！', 'tang'],
  ['wave', 'Ant 又更新？\n抬我的补丁来！'],
  ['bow', '阁下受礼，\nAnt 受教。'],
  ['wave', '长城守北疆，\n我守中文菜单。'],
  ['jump', '羽扇归位，\n军师上线！', 'hanfu'],

  ['fan', '草船借箭，\n借来一船 =>'],
  ['bow', '军机不可泄，\n密钥也一样。'],
  ['fan', 'Ant，跟我念，\n「确认」「取消」。'],
  ['jump', '收扇，换装，\n去长城巡个逻。', 'tang'],
  ['wave', '盘扣得成双，\n括号也一样。'],
  ['star', '长城上看星星，\n一起点颗 ⭐？'],
  ['bow', '您只管敲字，\n英文我来收拾。'],
  ['jump', '披上鹤氅，\n再摆个八卦阵。', 'hanfu'],

  ['fan', '空城计我会，\n空提交可不行。'],
  ['bow', '三顾茅庐？\n点我一次就来。'],
  ['fan', '烽火台急报，\n少了个分号！'],
  ['jump', '宽袖碍打字，\n换身利落的！', 'tang'],
  ['wave', 'Ant 写的提示，\n我来讲人话。'],
  ['star', '若是合你意，\n请点一颗 ⭐'],
  ['bow', '代码归你，\n排场我来撑。'],
  ['jump', '借东风去了，\n看好你的帽子！', 'hanfu'],
];

let lineIndex = 0;
let speechTimer;
let reading = false;

function scheduleSpeech() {
  clearTimeout(speechTimer);
  if (document.hidden || quietClawd.matches || reading || speech.matches(':focus-within')) return;
  speechTimer = setTimeout(nextLine, starLink.hidden ? 4600 : 7000);
}

function greet(pose, words) {
  clawd.dataset.pose = pose;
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
  if (clawd.dataset.outfit === 'hanfu') greet('fan', '军师在此，\n有何妙计？');
  else greet('wave', '少侠来啦！\n城楼上请。');
}

mascot.onclick = nextLine;
starLink.onclick = () => greet('bow', '多谢捧场！\n这颗星真亮。');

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
