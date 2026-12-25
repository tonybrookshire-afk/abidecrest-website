'use strict';

const story = document.querySelector('#story');
const scene = document.querySelector('#scene');
const pictures = document.querySelector('#pictures');
const target = document.querySelector('#target');
const targetArt = document.querySelector('#target-art');
const targetLabel = document.querySelector('#target-label');
const hopAction = document.querySelector('#hop-action');
const prompt = document.querySelector('#prompt');
const listen = document.querySelector('#listen');
const show = document.querySelector('#show');
const sound = document.querySelector('#sound');
const fullscreen = document.querySelector('#fullscreen');
const chapterTitle = document.querySelector('#chapter-title');
const chapterButtons = document.querySelectorAll('[data-chapter]');
const narration = document.querySelector('#narration');

const narrationLines = {
  'lily': "Who’s hiding? Tap the lily pad.",
  'frog': "Peekaboo, Frog! Let’s count three hops.",
  'hop-one': "One! Tap the next lily pad.",
  'hop-two': "Two! Tap the next lily pad.",
  'hop-three': "Three hops! Frog made it across.",
  'rascal-log': "Who’s behind the log? Give it a tap.",
  'rascal': "Peekaboo, Rascal! Let’s visit Barnaby.",
  'unwrap': "Hello, Barnaby! Tap the paper to open your lunch.",
  'share': "A honey sandwich! Tap Barnaby to share it.",
  'berries': "Thank you! Let’s pack three berries.",
  'berry-one': "One! Add another berry.",
  'berry-two': "Two! Add the last berry.",
  'garden': "Three berries packed! Let’s go to the garden.",
  'dig-tomato': "Let’s grow tomatoes. Tap to dig a little hole.",
  'dig-corn': "Now let’s grow corn. Dig a little hole.",
  'dig-pumpkin': "Let’s grow a pumpkin. Dig a little hole.",
  'plant': "Tap to plant the seed.",
  'cover': "Cover the seed with soil.",
  'barrel': "Tap the rain barrel.",
  'water-tomato': "Give the tomato plant a drink.",
  'water-corn': "Give the corn a drink.",
  'water-pumpkin': "Give the pumpkin plant a drink.",
  'pick-tomato': "Pick the tomato.",
  'pick-corn': "Pick the corn for our picnic.",
  'pick-pumpkin': "Pick the pumpkin for our picnic.",
  'picnic': "We made a picnic together. Thank you, friend!",
};

const chapters = {
  pond: { title: 'Peekaboo at the Pond', location: 'The duck pond' },
  cabin: { title: 'Lunch with Barnaby', location: 'Barnaby’s cabin' },
  garden: { title: 'Grow a Picnic', location: 'The vegetable garden' }
};
const crops = [
  { name: 'tomato', plant: 'plant-0.webp', produce: '🍅', position: 'left', x: 20 },
  { name: 'corn', plant: 'plant-1.webp', produce: '🌽', position: 'middle', x: 50 },
  { name: 'pumpkin', plant: 'plant-2.webp', art: '../pumpkin-patrol/painted/pumpkin.webp', position: 'right', x: 78 }
];
const hopPads = [
  { x: 37, y: 13 },
  { x: 62, y: 24 },
  { x: 81, y: 40 },
  { x: 52, y: 54 }
];
const berrySpots = [
  { place: 'left', x: 20 }, { place: 'middle', x: 50 }, { place: 'right', x: 78 }
];
// Frog.ogg by egomassive, adapted from a Craig Smith recording (CC0).
// https://freesound.org/people/egomassive/sounds/536759/
const croak = new Audio('frog-call.mp3');
croak.preload = 'auto';
croak.volume = .65;
let audioContext;
let soundOn = true;
let hintTimer;
let hintReset;
let currentChapter = 'pond';
let nextAction;
let currentCue;

function speak() {
  if (!soundOn || !currentCue) return;
  narration.pause();
  const file = 'voice/' + currentCue + '.mp3';
  if (narration.getAttribute('src') !== file) narration.setAttribute('src', file);
  else narration.currentTime = 0;
  narration.play().catch(() => {
    // Keep the written prompt available if playback is blocked.
  });
}

function soundEffect(effect) {
  if (!soundOn) return;
  if (effect === 'frog') {
    croak.currentTime = 0;
    croak.play().catch(() => {});
    return;
  }
  const AudioEngine = window.AudioContext || window.webkitAudioContext;
  if (!AudioEngine) return;
  audioContext ??= new AudioEngine();
  audioContext.resume().catch(() => {});
  const start = audioContext.currentTime;
  const oscillator = audioContext.createOscillator();
  const gain = audioContext.createGain();
  const [from, to, duration] = effect === 'water' ? [380, 155, .27] : [460, 710, .16];
  oscillator.frequency.setValueAtTime(from, start);
  oscillator.frequency.exponentialRampToValueAtTime(to, start + duration);
  gain.gain.setValueAtTime(.001, start);
  gain.gain.exponentialRampToValueAtTime(.05, start + .012);
  gain.gain.exponentialRampToValueAtTime(.001, start + duration);
  oscillator.connect(gain).connect(audioContext.destination);
  oscillator.start(start);
  oscillator.stop(start + duration);
}

function image(file) {
  const element = document.createElement('img');
  element.src = file;
  element.alt = '';
  element.draggable = false;
  return element;
}

function figure(file, x, y, width, height, effect = '') {
  const art = image(file);
  art.className = 'figure ' + effect;
  art.style.setProperty('--x', x + '%');
  art.style.setProperty('--y', y + '%');
  art.style.setProperty('--w', width + '%');
  art.style.setProperty('--h', height + '%');
  pictures.append(art);
}

function marker(text, className, x = 50, y = 0, width) {
  const element = document.createElement('span');
  element.className = 'figure ' + className;
  element.textContent = text;
  element.style.setProperty('--x', x + '%');
  element.style.setProperty('--y', y + '%');
  if (width !== undefined) element.style.setProperty('--w', width + '%');
  pictures.append(element);
}

function showHint() {
  clearTimeout(hintTimer);
  clearTimeout(hintReset);
  const cue = target.hidden ? hopAction : target;
  cue.classList.remove('guided');
  void cue.offsetWidth;
  cue.classList.add('guided');
  hintReset = setTimeout(() => cue.classList.remove('guided'), 2200);
}

function frame({ message, cue, label, action, art, symbol, place = 'center', style = '', y, pad, draw, welcome = false, controlsBelow = false, keepPictures = false }) {
  const moveFocus = document.activeElement === target || document.activeElement === hopAction;
  const showHopAction = Boolean(pad || controlsBelow);
  clearTimeout(hintTimer);
  clearTimeout(hintReset);
  if (!keepPictures) pictures.replaceChildren();
  targetArt.replaceChildren();
  target.classList.remove('guided');
  hopAction.classList.remove('guided');
  scene.dataset.location = currentChapter;
  scene.setAttribute('aria-label', chapters[currentChapter].location);
  chapterTitle.textContent = welcome ? 'A Picnic with Friends' : chapters[currentChapter].title;
  chapterButtons.forEach(button => {
    if (button.dataset.chapter === currentChapter) button.setAttribute('aria-current', 'step');
    else button.removeAttribute('aria-current');
  });
  target.dataset.place = place;
  target.dataset.art = style;
  scene.toggleAttribute('data-hopping', showHopAction);
  hopAction.hidden = !showHopAction;
  hopAction.textContent = showHopAction ? label : '';
  target.hidden = controlsBelow;
  target.tabIndex = pad ? -1 : 0;
  if (pad) target.setAttribute('aria-hidden', 'true');
  else target.removeAttribute('aria-hidden');
  target.style.setProperty('--x', pad ? pad.x + '%' : '');
  target.style.setProperty('--y', (pad?.y ?? y ?? 8) + '%');
  if (art) {
    const illustration = image(art);
    if (pad) illustration.className = 'lily-leaf';
    targetArt.append(illustration);
  }
  if (symbol) {
    const icon = document.createElement('span');
    icon.className = 'symbol';
    icon.textContent = symbol;
    targetArt.append(icon);
  }
  targetLabel.textContent = label;
  currentCue = cue;
  prompt.textContent = cue ? narrationLines[cue] : message;
  nextAction = action;
  listen.hidden = welcome;
  show.hidden = welcome;
  draw?.();
  if (moveFocus) {
    const control = showHopAction ? hopAction : target;
    control.focus({ preventScroll: true });
  }
  if (!welcome) {
    speak();
    hintTimer = setTimeout(showHint, 5200);
  }
}

function welcome() {
  currentChapter = 'pond';
  frame({
    message: 'Help Shell get ready for a picnic!', label: 'Start story', style: 'cover', action: findFrog, welcome: true,
    draw: () => figure('shell-point.webp', 51, 19, 67, 76)
  });
}

function findFrog() {
  currentChapter = 'pond';
  frame({
    cue: 'lily', label: 'Lift the lily pad', art: 'pad.webp', place: 'right',
    action: () => { soundEffect('frog'); hop(0); },
    draw: () => figure('shell-point.webp', 24, 9, 49, 76)
  });
}

function hop(count) {
  frame({
    cue: ['frog', 'hop-one', 'hop-two'][count],
    label: 'Hop ' + (count + 1), art: 'pad.webp', style: 'hop-pad', pad: hopPads[count + 1],
    action: () => { soundEffect('frog'); if (count === 2) finishHops(); else hop(count + 1); },
    draw: () => {
      figure('shell-look.webp', 14, 7, 25, 58);
      hopPads.forEach((spot, index) => {
        if (index !== count + 1) drawLilyPad(spot, index === count ? hopPads[count - 1] ?? spot : null, index === count);
      });
      marker(count + ' of 3 hops', 'counter');
    }
  });
}

function drawLilyPad(spot, from, occupied) {
  const perch = document.createElement('span');
  perch.className = 'pond-pad';
  perch.style.setProperty('--x', spot.x + '%');
  perch.style.setProperty('--y', spot.y + '%');
  const leaf = image('pad.webp');
  leaf.className = 'lily-leaf';
  perch.append(leaf);
  if (occupied) {
    const frog = image('frog.webp');
    frog.className = 'pond-frog';
    if (from && from !== spot) {
      frog.classList.add('hopping');
      frog.style.setProperty('--hop-x', (from.x - spot.x) + 'cqw');
      frog.style.setProperty('--hop-y', (spot.y - from.y) + 'cqh');
    }
    perch.append(frog);
  }
  pictures.append(perch);
}

function finishHops() {
  frame({
    cue: 'hop-three', label: 'Find Rascal', action: findRascal, controlsBelow: true,
    draw: () => {
      figure('shell-look.webp', 14, 7, 25, 58);
      hopPads.forEach((spot, index) => {
        drawLilyPad(spot, hopPads[2], index === 3);
      });
      marker('3 of 3 hops', 'counter');
    }
  });
}

function findRascal() {
  frame({
    cue: 'rascal-log', label: 'Tap the log', style: 'rascal-log',
    action: () => {
      soundEffect('pop');
      frame({
        cue: 'rascal', label: 'Visit Barnaby', action: openLunch, controlsBelow: true,
        keepPictures: true,
        draw: () => {
          scene.setAttribute('data-hopping', '');
          const perch = pictures.querySelector('.rascal-perch');
          perch.querySelector('.peek-paw').remove();
          const rascal = image('rascal.webp');
          rascal.className = 'rascal';
          perch.append(rascal);
        }
      });
    },
    draw: drawRascalScene
  });
}

function drawRascalScene() {
  scene.setAttribute('data-hopping', '');
  figure('shell-look.webp', 17, 4, 36, 65);
  drawLilyPad({ x: 46, y: 36 }, null, true);
  const perch = document.createElement('div');
  perch.className = 'rascal-perch';
  const log = image('log.webp');
  log.className = 'log';
  const paw = image('paw.webp');
  paw.className = 'peek-paw';
  perch.append(paw, log);
  pictures.append(perch);
}

function openLunch() {
  currentChapter = 'cabin';
  frame({
    cue: 'unwrap',
    label: 'Unwrap lunch', art: 'lunch-0.webp', action: shareLunch,
    draw: () => {
      figure('shell-point.webp', 22, 12, 42, 65);
      figure('barnaby.webp', 76, 14, 47, 70);
    }
  });
}

function shareLunch() {
  soundEffect('pop');
  frame({
    cue: 'share',
    label: 'Share with Barnaby', art: 'barnaby.webp', style: 'friend', place: 'right',
    action: () => collectBerries(0),
    draw: () => {
      figure('shell-look.webp', 21, 10, 42, 65);
      figure('lunch-1.webp', 48, 22, 32, 32, 'bob');
    }
  });
}

function collectBerries(count) {
  const spot = berrySpots[count];
  frame({
    cue: ['berries', 'berry-one', 'berry-two'][count],
    label: 'Pick berry ' + (count + 1), symbol: '🫐', place: spot.place,
    action: () => {
      soundEffect('pop');
      if (count < 2) collectBerries(count + 1);
      else frame({
        cue: 'garden',
        label: 'Go to the garden', action: openGarden,
        draw: () => { figure('barnaby.webp', 73, 16, 46, 70, 'bob'); marker('🧺', 'symbol', 26, 25, 30); }
      });
    },
    draw: () => {
      figure('barnaby.webp', 74, 29, 41, 64);
      marker('🧺', 'symbol', 48, 30, 28);
      marker(count + ' of 3 berries', 'counter');
    }
  });
}

function drawGarden(active, planted, watered, picked, dug = false) {
  figure('shell-point.webp', 19, 39, 37, 58);
  figure('barnaby.webp', 52, 41, 37, 55);
  figure('rascal.webp', 81, 39, 37, 56);
  crops.forEach((crop, index) => {
    marker('', index === active && dug ? 'soil dug' : 'soil', crop.x, 14);
    if (index < planted && index >= picked) {
      const isWatered = index < watered;
      figure(crop.plant, crop.x, 17, 24, isWatered ? 34 : 23);
      if (isWatered && index !== active) {
        if (crop.art) figure(crop.art, crop.x, 23, 16, 19);
        else marker(crop.produce, 'symbol', crop.x, 26, 15);
      }
    }
  });
}

function openGarden() {
  currentChapter = 'garden';
  plantCrop(0, 0);
}

function plantCrop(index, step) {
  const crop = crops[index];
  const cues = ['dig-' + crop.name, 'plant', 'cover'];
  const labels = ['Dig a little hole', 'Plant the seed', 'Cover the seed'];
  frame({
    cue: cues[step], label: labels[step], place: crop.position, style: 'plot', y: 6,
    action: () => {
      soundEffect('pop');
      if (step < 2) plantCrop(index, step + 1);
      else if (index < 2) plantCrop(index + 1, 0);
      else fillCan();
    },
    draw: () => {
      drawGarden(index, index, 0, 0, step > 0);
      if (step === 2) marker('🌱', 'symbol', crop.x, 18, 17);
    }
  });
}

function fillCan() {
  frame({
    cue: 'barrel',
    label: 'Fill the can', art: 'barrel.webp', place: 'left',
    action: () => { soundEffect('water'); waterCrop(0); },
    draw: () => { drawGarden(-1, 3, 0, 0); figure('can.webp', 53, 17, 23, 25); }
  });
}

function waterCrop(index) {
  const crop = crops[index];
  frame({
    cue: 'water-' + crop.name,
    label: 'Water the ' + crop.name, place: crop.position, art: 'can.webp', style: 'garden',
    action: () => {
      soundEffect('water');
      if (index < 2) waterCrop(index + 1);
      else pickCrop(0);
    },
    draw: () => drawGarden(index, 3, index, 0)
  });
}

function pickCrop(index) {
  const crop = crops[index];
  frame({
    cue: 'pick-' + crop.name,
    label: 'Pick the ' + crop.name, place: crop.position, art: crop.art, symbol: crop.produce, style: 'garden', y: 13,
    action: () => {
      soundEffect('pop');
      if (index < 2) pickCrop(index + 1);
      else picnic();
    },
    draw: () => { drawGarden(index, 3, 3, index); marker(index + ' of 3 picked', 'counter'); }
  });
}

function picnic() {
  frame({
    cue: 'picnic', label: 'Play again', action: findFrog,
    draw: () => {
      figure('shell-look.webp', 17, 24, 30, 67, 'bob');
      figure('barnaby.webp', 50, 25, 33, 68, 'bob');
      figure('rascal.webp', 83, 23, 30, 66, 'bob');
      marker('', 'picnic-blanket', 50, 20);
      figure('lunch-1.webp', 30, 25, 19, 18);
      marker('🫐', 'symbol picnic-food', 44, 28, 10);
      marker('🍅', 'symbol picnic-food', 54, 25, 10);
      marker('🌽', 'symbol picnic-food', 63, 28, 10);
      figure(crops[2].art, 72, 24, 11, 17);
      marker('Picnic ready!', 'counter');
    }
  });
  chapterTitle.textContent = 'Picnic Together';
}

const startChapter = { pond: findFrog, cabin: openLunch, garden: openGarden };
chapterButtons.forEach(button => button.addEventListener('click', () => startChapter[button.dataset.chapter]()));
target.addEventListener('click', () => nextAction());
hopAction.addEventListener('click', () => nextAction());
listen.addEventListener('click', speak);
show.addEventListener('click', showHint);
sound.addEventListener('click', () => {
  soundOn = !soundOn;
  sound.textContent = soundOn ? 'Sound on' : 'Sound off';
  sound.setAttribute('aria-pressed', String(soundOn));
  if (soundOn && !listen.hidden) speak();
  if (!soundOn) {
    croak.pause();
    audioContext?.suspend().catch(() => {});
    narration.pause();
  }
});

function setExpanded(expanded) {
  story.classList.toggle('expanded', expanded);
  document.body.classList.toggle('expanded', expanded);
  updateFullscreen();
}
function updateFullscreen() {
  const active = document.fullscreenElement === story || story.classList.contains('expanded');
  fullscreen.textContent = active ? 'Exit full screen' : 'Full screen';
  fullscreen.setAttribute('aria-pressed', String(active));
}
fullscreen.addEventListener('click', async () => {
  if (document.fullscreenElement === story) { await document.exitFullscreen(); return; }
  if (story.classList.contains('expanded')) { setExpanded(false); return; }
  try {
    if (story.requestFullscreen && document.fullscreenEnabled) { await story.requestFullscreen(); return; }
  } catch {
    // Mobile browsers can use the same layout without native fullscreen.
  }
  setExpanded(true);
});
document.addEventListener('fullscreenchange', updateFullscreen);
document.addEventListener('keydown', event => {
  if (event.key === 'Escape' && story.classList.contains('expanded')) setExpanded(false);
});
welcome();
