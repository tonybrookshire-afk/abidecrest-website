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
const jumpsPerHint = 5;

let mode = 1;
let opening = 0;
let state = [];
let jumps = [];
let holes = [];
let history = [];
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
  if (history.length <= highestMove) return false;
  highestMove = history.length;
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
  history = [];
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
  const targets = new Set(legal().filter(jump=>jump.from===selected).map(jump=>jump.to));
  holes.forEach((hole,i)=>{
    const isHint = shownHint?.from===i || shownHint?.to===i;
    hole.className = 'hole';
    hole.classList.toggle('peg',state[i]);
    hole.classList.toggle('selected',selected===i);
    hole.classList.toggle('target',targets.has(i));
    hole.classList.toggle('hint',isHint);
    const label = state[i] ? (selected === i ? 'Selected peg' : 'Peg') : (targets.has(i) ? 'Jump destination' : 'Empty hole');
    hole.setAttribute('aria-label',label+' '+(i+1)+(isHint?', suggested jump':''));
  });
  byId('left').textContent = state.filter(Boolean).length;
  byId('moves').textContent = history.length;
  byId('undo').disabled = !history.length;
  byId('new').disabled = puzzles[mode].openings.length < 2;
  byId('best').textContent = read('rascal.best.'+mode) || '—';
  updateHintControls();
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
  history.push(state.slice());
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
}

byId('undo').onclick = () => {
  if (!history.length) return;
  state = history.pop();
  selected = -1;
  shownHint = null;
  done = false;
  message.textContent = 'Jump undone.';
  render();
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
},250);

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

restoreHints();
applyScene();
setup(1,0);
