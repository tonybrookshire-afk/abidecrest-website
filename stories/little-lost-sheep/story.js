const start = document.querySelector('#start');
const scene = document.querySelector('#scene');
const spots = document.querySelector('#spots');
const sheep = document.querySelector('#sheep');
const reunion = document.querySelector('#reunion');
const message = document.querySelector('#message');
const repeat = document.querySelector('#repeat');
const restart = document.querySelector('#restart');
const hidingSpots = [...spots.querySelectorAll('button')];
const narrator = new Audio();
narrator.preload = 'auto';

const lines = {
  look: 'Jesus told a story about a shepherd who lost one of his sheep. Can you help him look?',
  again: 'Let’s look in another spot.',
  found: 'You found the little sheep! Tap the sheep to help the shepherd bring it home.',
  home: 'The shepherd was so happy he found his sheep! Jesus told this story to show us how much God cares about you.'
};

let hidingPlace;
let currentLine;
let gamePhase = 'start';

function narrate(line) {
  currentLine = line;
  repeat.hidden = false;
  repeat.textContent = 'Hear it again';
  message.textContent = lines[line];
  narrator.src = './audio/' + line + '.mp3';
  playCurrentLine();
}

function playCurrentLine() {
  narrator.currentTime = 0;
  const requestedLine = currentLine;
  narrator.play().catch(error => {
    if (error.name !== 'AbortError' && requestedLine === currentLine) {
      repeat.textContent = 'Tap to hear';
    }
  });
}

function begin() {
  gamePhase = 'search';
  hidingPlace = hidingSpots[Math.floor(Math.random() * hidingSpots.length)];
  hidingSpots.forEach(spot => spot.removeAttribute('aria-disabled'));
  start.hidden = true;
  reunion.hidden = true;
  restart.hidden = true;
  sheep.hidden = true;
  spots.hidden = false;
  scene.classList.remove('image-scene');
  narrate('look');
  hidingSpots[0].focus({ preventScroll: true });
}

start.addEventListener('click', begin);
restart.addEventListener('click', begin);
repeat.addEventListener('click', playCurrentLine);

hidingSpots.forEach(spot => {
  spot.addEventListener('click', () => {
    if (gamePhase !== 'search' || spot.getAttribute('aria-disabled') === 'true') return;
    if (spot === hidingPlace) {
      gamePhase = 'found';
      spots.hidden = true;
      sheep.hidden = false;
      narrate('found');
      sheep.focus({ preventScroll: true });
      return;
    }
    spot.setAttribute('aria-disabled', 'true');
    narrate('again');
  });
});

sheep.addEventListener('click', () => {
  if (gamePhase !== 'found') return;
  gamePhase = 'home';
  sheep.hidden = true;
  reunion.hidden = false;
  restart.hidden = false;
  scene.classList.add('image-scene');
  narrate('home');
  restart.focus({ preventScroll: true });
});
