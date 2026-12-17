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
  message.textContent = words;
  if (pose !== 'star') poseTimer = setTimeout(rest, 2200);
}

function dress(outfit) {
  clawd.dataset.outfit = outfit;
  greet('jump', '换上' + outfits[outfit] + '啦！');
}

function wave() {
  if (clawd.dataset.outfit === 'hanfu') greet('fan', '借你东风！');
  else greet('wave', '你好呀！');
}

const actions = [
  ['打招呼', wave],
  ['作揖', () => greet('bow', '给你作揖！')],
  ['举星星', () => greet('star', '')],
  ['换装', () => dress(clawd.dataset.outfit === 'hanfu' ? 'tang' : 'hanfu')],
];

mascot.onclick = () => {
  interacted = true;
  actions[nextPose][1]();
  nextPose = (nextPose + 1) % actions.length;
  mascot.setAttribute('aria-label', '穿' + outfits[clawd.dataset.outfit] + '的 Clawd，点一下' + actions[nextPose][0]);
};

starLink.onclick = () => greet('bow', '多谢支持！');

if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
  setTimeout(() => {
    if (!interacted && !clawd.dataset.pose && !document.hidden) greet('fan', '点点我！');
  }, 2800);
  setTimeout(() => {
    if (!interacted && !clawd.dataset.pose && !document.hidden) greet('star', '');
  }, 22000);
}
