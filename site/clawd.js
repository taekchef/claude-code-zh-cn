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
  if (clawd.dataset.outfit === 'hanfu') greet('fan', '军师在此，\nAnt 又出何难题？');
  else greet('wave', '补丁来报到，\nAnt 请靠边。');
}

mascot.onclick = nextLine;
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
