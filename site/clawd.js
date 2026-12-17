const clawd = document.querySelector('.clawd');
const mascot = document.querySelector('#mascot');
const speech = clawd.querySelector('.speech');
const message = speech.querySelector('span');
const starLink = speech.querySelector('a');
const outfits = { hanfu: '汉服', tang: '唐装' };
let poseTimer;
let nextPose = 0;
let interacted = false;

function rest() {
  speech.hidden = true;
  delete clawd.dataset.pose;
}

function greet(pose, words) {
  clearTimeout(poseTimer);
  clawd.dataset.pose = pose;
  speech.hidden = false;
  starLink.hidden = pose !== 'star';
  message.hidden = !starLink.hidden;
  const line = pose === 'star' ? starLink : message;
  line.textContent = words;
  if (pose !== 'star') poseTimer = setTimeout(rest, 3200);
}

function dress(outfit) {
  clawd.dataset.outfit = outfit;
  greet('jump', outfit === 'hanfu' ? '羽扇一摇，\n英文退下！' : '唐装一穿，\nAnt 靠边站！');
}

function wave() {
  if (clawd.dataset.outfit === 'hanfu') greet('fan', '借东风？行。\n求 Ant？免谈。');
  else greet('wave', 'Ant 又更新？\n抬我的补丁来！');
}

function askForStar() {
  greet('star', clawd.dataset.outfit === 'hanfu'
    ? '夜观天象，\n你欠我颗 Star。'
    : '军令如山，\n交出 Star！');
}

const actions = [
  ['打招呼', wave],
  ['作揖', () => greet('bow', clawd.dataset.outfit === 'hanfu'
    ? '这礼敬你。\nAnt，别往前凑。'
    : '阁下受礼，\nAnt 受教。')],
  ['举星星', askForStar],
  ['换装', () => dress(clawd.dataset.outfit === 'hanfu' ? 'tang' : 'hanfu')],
];

mascot.onclick = () => {
  interacted = true;
  actions[nextPose][1]();
  nextPose = (nextPose + 1) % actions.length;
  mascot.setAttribute('aria-label', '穿' + outfits[clawd.dataset.outfit] + '的 Clawd，点一下' + actions[nextPose][0]);
};

starLink.onclick = () => greet('bow', '有眼光！\n封你为上将。');

if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
  setTimeout(() => {
    if (!interacted && !clawd.dataset.pose && !document.hidden) greet('fan', 'Anthropic，\n过来学中文！');
  }, 2800);
  setTimeout(() => {
    if (!interacted && !clawd.dataset.pose && !document.hidden) askForStar();
  }, 22000);
}
