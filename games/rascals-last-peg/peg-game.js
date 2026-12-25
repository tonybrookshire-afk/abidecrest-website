'use strict';

const puzzles = [
  {name:'Junior Triangle', label:'10 holes', shape:'triangle', size:4, openings:[1,2,3,5,7,8]},
  {name:'Classic Triangle', label:'15 holes', shape:'triangle', size:5, openings:Array.from({length:15},(_,i)=>i)},
  {name:'Grand Triangle', label:'21 holes', shape:'triangle', size:6, openings:Array.from({length:21},(_,i)=>i)},
  {name:'Diamond', label:'25 holes', shape:'diamond', size:5, openings:[2,7,10,11,13,14,17,22]},
  {name:'Cross', label:'33 holes', shape:'cross', size:7, openings:[16]},
  {name:'Square', label:'25 holes', shape:'square', size:5, openings:[2,7,10,11,13,14,17,22]}
];

const byId = id => document.getElementById(id);
const board = byId('board');
const scene = byId('scene');
const scenery = byId('scenery');
const message = byId('msg');
const hintButton = byId('hint');
const hintKey = 'rascal.hints.v1';
const sceneKey = 'rascal.scene.v1';
const styleKey = 'rascal.pegStyle.v1';
const soundKey = 'rascal.pegSound.v1';
const pegStyle = byId('peg-style');
const soundToggle = byId('peg-sound');
const undoButton = byId('undo');
const undoSeconds = byId('undo-seconds');
const undoWindow = 5000;
const motion = matchMedia('(prefers-reduced-motion: reduce)');
const finishes = ['red', 'blue', 'yellow'];
const jumpsPerHint = 5;

let mode = 1;
let opening = 0;
let state = [];
let jumps = [];
let holes = [];
let finishByHole = [];
let moveCount = 0;
let lastJump = null;
let undoUntil = 0;
let clearAnimation = () => {};
let highestMove = 0;
let selected = -1;
let shownHint = null;
let started = 0;
let elapsed = 0;
let done = false;
let hintWallet = {balance:3, progress:0};
const knownHints = new Map();

function read(key) {
  try { return localStorage.getItem(key); }
  catch { return null; }
}

function save(key,value) {
  try { localStorage.setItem(key,value); }
  catch {}
}

function restoreHints() {
  try {
    const saved = JSON.parse(read(hintKey));
    if (Number.isSafeInteger(saved?.balance) && saved.balance >= 0 &&
        Number.isInteger(saved.progress) && saved.progress >= 0 && saved.progress < jumpsPerHint) {
      hintWallet = saved;
    }
  } catch {}
}

function creditJump() {
  if (moveCount <= highestMove) return false;
  highestMove = moveCount;
  restoreHints();
  hintWallet.progress++;
  const earned = hintWallet.progress === jumpsPerHint;
  if (earned) {
    hintWallet.balance++;
    hintWallet.progress = 0;
  }
  save(hintKey,JSON.stringify(hintWallet));
  return earned;
}

function positionKey() {
  return state.map(occupied=>occupied?'1':'0').join('');
}

function legal() {
  return jumps.filter(({from,over,to})=>state[from] && state[over] && !state[to]);
}

const modes = puzzles.map(({name,label},index) => {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'mode';
  button.textContent = name;
  const description = document.createElement('span');
  description.textContent = label;
  button.append(description);
  button.onclick = () => setup(index,0);
  return button;
});
byId('modes').append(...modes);

function setup(index,openingIndex) {
  localPlay.reset();
  mode = index;
  opening = openingIndex;
  const {shape,size,openings} = puzzles[mode];
  board.dataset.shape = shape;
  clearAnimation();
  closeUndo();
  const coords = [];
  for (let y=0;y<size;y++) {
    for (let x=0;x<size;x++) {
      if (shape === 'triangle' && x>y) continue;
      if (shape === 'cross' && (x<2 || x>4) && (y<2 || y>4)) continue;
      const px = shape === 'triangle' ? x-y/2 : shape === 'diamond' ? (x-y)/Math.SQRT2 : x;
      const py = shape === 'diamond' ? (x+y)/Math.SQRT2 : y;
      coords.push({x,y,px,py});
    }
  }

  const cellAt = new Map(coords.map(({x,y},i)=>[x+','+y,i]));
  const directions = [[1,0],[-1,0],[0,1],[0,-1]];
  if (shape === 'triangle') directions.push([1,1],[-1,-1]);
  jumps = [];
  for (const [from,{x,y}] of coords.entries()) {
    for (const [dx,dy] of directions) {
      const over = cellAt.get((x+dx)+','+(y+dy));
      const to = cellAt.get((x+2*dx)+','+(y+2*dy));
      if (over !== undefined && to !== undefined) jumps.push({from,over,to});
    }
  }

  const xs = coords.map(p=>p.px);
  const ys = coords.map(p=>p.py);
  const minX = Math.min(...xs), maxX = Math.max(...xs);
  const minY = Math.min(...ys), maxY = Math.max(...ys);
  const scale = 80 / Math.max(maxX-minX,maxY-minY);
  board.style.setProperty('--size',Math.min(22,scale*.91)+'%');
  holes = coords.map(({px,py},i)=>{
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'hole';
    button.style.left = (50+(px-(minX+maxX)/2)*scale)+'%';
    button.style.top = (50+(py-(minY+maxY)/2)*scale)+'%';
    const piece = document.createElement('span');
    piece.className = 'piece';
    piece.setAttribute('aria-hidden','true');
    button.append(piece);
    button.onclick = () => pickHole(i);
    return button;
  });
  board.replaceChildren(...holes);
  state = coords.map((_,i)=>i !== openings[opening]);
  finishByHole = coords.map(({x,y})=>finishes[(x+y*2)%finishes.length]);
  moveCount = 0;
  highestMove = 0;
  selected = -1;
  shownHint = null;
  knownHints.clear();
  started = elapsed = 0;
  done = false;
  modes.forEach((button,i)=>button.setAttribute('aria-pressed',String(i===mode)));
  message.textContent = 'Choose a peg to begin.';
  render();
}

function updateHintControls() {
  hintButton.disabled = done || !legal().length || (!hintWallet.balance && !knownHints.has(positionKey()));
  byId('hint-count').textContent = '('+hintWallet.balance+')';
  const remaining = jumpsPerHint-hintWallet.progress;
  byId('hint-progress').textContent = remaining+' more '+(remaining===1?'new jump':'new jumps')+' to earn a hint.';
}

function render() {
  const choices = legal().filter(jump=>jump.from===selected);
  const targets = new Set(choices.map(jump=>jump.to));
  const crossed = new Set(choices.map(jump=>jump.over));
  holes.forEach((hole,i)=>{
    const isHint = shownHint?.from===i || shownHint?.to===i;
    hole.dataset.finish = finishByHole[i];
    hole.classList.toggle('peg',state[i]);
    hole.classList.toggle('selected',selected===i);
    hole.classList.toggle('target',targets.has(i));
    hole.classList.toggle('hint',isHint);
    hole.classList.toggle('crossed',crossed.has(i));
    const label = state[i] ? (selected === i ? 'Selected peg' : 'Peg') : (targets.has(i) ? 'Jump destination' : 'Empty hole');
    hole.setAttribute('aria-label',label+' '+(i+1)+(isHint?', suggested jump':''));
  });
  byId('left').textContent = state.filter(Boolean).length;
  byId('moves').textContent = moveCount;
  updateUndo();
  byId('new').disabled = puzzles[mode].openings.length < 2;
  byId('best').textContent = read('rascal.best.'+mode) || '—';
  updateHintControls();
}

function closeUndo() {
  lastJump = null;
  undoUntil = 0;
  updateUndo();
}

function updateUndo() {
  const remaining = lastJump ? Math.max(0, undoUntil-performance.now()) : 0;
  undoButton.disabled = remaining <= 0;
  undoSeconds.textContent = remaining ? Math.ceil(remaining/1000)+'s' : '';
  undoButton.style.setProperty('--time-left', remaining/undoWindow);
  if (!remaining) lastJump = null;
}

const sounds = {
  tees: new Audio('sound/tee.mp3'),
  sticks: new Audio('sound/stick.mp3'),
  glass: new Audio('sound/glass.mp3')
};

function playLanding() {
  if (!soundToggle.checked) return;
  const clip = sounds[pegStyle.value];
  clip.currentTime = 0;
  clip.play().catch(()=>{});
}

function animateJump(from, to, finish) {
  clearAnimation();
  if (motion.matches || !board.animate) return;
  // Let the contact shadow stay on the board while the peg rises.
  const source = holes[from];
  const destination = holes[to];
  const dx = destination.offsetLeft-source.offsetLeft;
  const dy = destination.offsetTop-source.offsetTop;
  const flyer = document.createElement('span');
  flyer.className = 'hole peg flyer';
  flyer.setAttribute('aria-hidden','true');
  flyer.dataset.finish = finish;
  flyer.style.left = source.style.left;
  flyer.style.top = source.style.top;
  const piece = document.createElement('span');
  piece.className = 'piece';
  flyer.append(piece);
  board.append(flyer);
  destination.classList.add('receiving');
  const arcHeight = Math.min(64, Math.max(27,source.offsetWidth*.55));
  const animation = flyer.animate([
    {transform:'translate(-50%, -50%)'},
    {transform:`translate(calc(-50% + ${dx*.52}px), calc(-50% + ${dy*.52-arcHeight}px)) rotate(-8deg) scale(1.1)`,offset:.52},
    {transform:`translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px))`}
  ],{duration:310,easing:'cubic-bezier(.25,.44,.34,1)'});
  clearAnimation = () => {
    animation.onfinish = null;
    animation.cancel();
    flyer.remove();
    destination.classList.remove('receiving');
    clearAnimation = () => {};
  };
  animation.onfinish = () => {
    clearAnimation();
    destination.animate([{transform:'translate(-50%, -50%) scale(.95)'},{transform:'translate(-50%, -50%) scale(1)'}],{duration:110});
  };
}

function pickHole(i) {
  if (done) return;
  if (state[i]) {
    selected = selected === i ? -1 : i;
    shownHint = null;
    message.textContent = selected < 0 ? 'Choose a peg.' : legal().some(jump=>jump.from===i)
      ? 'Now choose a glowing hole.' : 'Try a peg with an available jump.';
    render();
    return;
  }
  const jump = legal().find(({from,to})=>from===selected && to===i);
  if (!jump) return;

  localPlay.action();
  localPlay.update('jumps',1);
  if (!started) started = Date.now();
  lastJump = {...jump, previousFinish:finishByHole[jump.to]};
  undoUntil = performance.now()+undoWindow;
  moveCount++;
  finishByHole[jump.to] = finishByHole[jump.from];
  state[jump.from] = state[jump.over] = false;
  state[jump.to] = true;
  selected = -1;
  shownHint = null;

  const earned = creditJump();
  let result = 'Nice jump! Keep going.';
  if (!legal().length) {
    done = true;
    localPlay.pause();
    elapsed = Date.now()-started;
    const left = state.filter(Boolean).length;
    const key = 'rascal.best.'+mode;
    save(key,Math.min(left,Number(read(key)) || Infinity));
    result = left===1 ? 'You outsmarted Rascal! One peg remains.' : 'No more jumps. '+left+' pegs remain.';
  }
  message.textContent = result+(earned?' You earned an extra hint!':'');
  render();
  animateJump(jump.from,jump.to,finishByHole[jump.to]);
  playLanding();
}

undoButton.onclick = () => {
  if (!lastJump || performance.now() >= undoUntil) {
    closeUndo();
    return;
  }
  const {from,over,to,previousFinish} = lastJump;
  closeUndo();
  clearAnimation();
  state[from] = state[over] = true;
  state[to] = false;
  finishByHole[to] = previousFinish;
  moveCount--;
  selected = from;
  shownHint = null;
  done = false;
  message.textContent = 'Jump undone. Try a glowing hole.';
  render();
  holes[from].focus({preventScroll:true});
};

hintButton.onclick = () => {
  const key = positionKey();
  let jump = knownHints.get(key);
  if (!jump) {
    restoreHints();
    jump = legal()[0];
    if (!jump || !hintWallet.balance) {
      updateHintControls();
      return;
    }
    hintWallet.balance--;
    save(hintKey,JSON.stringify(hintWallet));
    knownHints.set(key,jump);
  }
  selected = jump.from;
  shownHint = jump;
  message.textContent = 'Jump the outlined peg into the outlined hole.';
  render();
};

byId('restart').onclick = () => setup(mode,opening);
byId('new').onclick = () => setup(mode,(opening+1)%puzzles[mode].openings.length);
setInterval(()=>{
  const t = Math.floor((done ? elapsed : started ? Date.now()-started : 0)/1000);
  byId('time').textContent = Math.floor(t/60)+':'+String(t%60).padStart(2,'0');
  updateUndo();
},100);
document.addEventListener('visibilitychange',updateUndo);

function applyScene() {
  scenery.dataset.scene = scene.value;
}

const savedScene = read(sceneKey);
if ([...scene.options].some(option=>option.value===savedScene)) scene.value = savedScene;
scene.onchange = () => {
  applyScene();
  save(sceneKey,scene.value);
};
window.addEventListener('storage',event=>{
  if (event.key === hintKey) {
    restoreHints();
    updateHintControls();
  }
});

const savedStyle = read(styleKey);
if ([...pegStyle.options].some(option=>option.value===savedStyle)) pegStyle.value = savedStyle;
function applyStyle() {
  scenery.dataset.pegStyle = pegStyle.value;
}
pegStyle.onchange = () => {
  applyStyle();
  save(styleKey,pegStyle.value);
};
soundToggle.checked = read(soundKey) !== 'off';
soundToggle.onchange = () => {
  save(soundKey,soundToggle.checked?'on':'off');
  if (!soundToggle.checked) Object.values(sounds).forEach(clip=>clip.pause());
};

restoreHints();
applyScene();
applyStyle();
setup(1,0);
