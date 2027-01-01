import { puzzleSets, dailyLevel, initialState, moveError, move, targetStacks, complete, solve } from './puzzle.mjs?v=5';

const byId = id => document.getElementById(id);
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
const today = new Date().toISOString().slice(0, 10);
const towerName = index => ['A', 'B', 'C', 'Bonus 1', 'Bonus 2'][index];
let level, state, mode, difficulty, date, par, selected, history, hint;
const bonusNames = ['Bonus 1', 'Bonus 2'];
const difficulties = { easy: 'Easy', normal: 'Normal', hard: 'Hard', daily: 'Daily challenge' };

function ring(size) {
  const piece = document.createElement('span');
  piece.className = 'ring';
  piece.dataset.size = size;
  piece.textContent = size;
  piece.setAttribute('aria-hidden', 'true');
  return piece;
}

function message(text) {
  byId('status').textContent = text;
}

function validDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value ?? '')) return false;
  const parsed = new Date(value + 'T00:00:00Z');
  return Number.isFinite(parsed.valueOf()) && parsed.toISOString().slice(0, 10) === value;
}

function challengeURL(puzzle = mode, group = difficulty, day = date) {
  const url = new URL(location.href);
  url.hash = '';
  url.search = '';
  if (puzzle === 'daily') url.searchParams.set('daily', day);
  else {
    if (group !== 'easy') url.searchParams.set('difficulty', group);
    url.searchParams.set('level', puzzle + 1);
  }
  return url.href;
}

function openPuzzle(puzzle, group, day = today) {
  mode = puzzle;
  difficulty = group;
  date = day;
  level = mode === 'daily' ? dailyLevel(date) : puzzleSets[difficulty][mode];
  par = solve(level, initialState(level)).distance;
  byId('puzzleTitle').textContent = level.name;
  byId('puzzles').hidden = mode === 'daily';
  for (const button of byId('difficulties').children) {
    if (button.dataset.difficulty === difficulty) button.setAttribute('aria-current', 'true');
    else button.removeAttribute('aria-current');
  }
  for (const button of byId('puzzles').children) {
    if (button.dataset.puzzle === String(mode)) button.setAttribute('aria-current', 'true');
    else button.removeAttribute('aria-current');
  }
  restart();
}

function openFromURL() {
  const params = new URLSearchParams(location.search);
  const day = params.get('daily');
  if (params.has('daily')) openPuzzle('daily', 'daily', validDate(day) ? day : today);
  else {
    const requested = params.get('difficulty');
    const group = Object.hasOwn(puzzleSets, requested) ? requested : 'easy';
    const entry = Number(params.get('level'));
    const puzzle = Number.isInteger(entry) && entry > 0 && entry <= puzzleSets[group].length ? entry - 1 : 0;
    openPuzzle(puzzle, group);
  }
}

function navigate(puzzle, group = difficulty) {
  const url = challengeURL(puzzle, group, today);
  if (url !== location.href) window.history.pushState(null, '', url);
  openPuzzle(puzzle, group);
}

function nextPuzzle() {
  if (mode === 'daily') return null;
  if (mode + 1 < puzzleSets[difficulty].length) {
    return { puzzle: mode + 1, group: difficulty, label: 'Next puzzle' };
  }
  const order = Object.keys(puzzleSets);
  const group = order[order.indexOf(difficulty) + 1];
  return group ? { puzzle: 0, group, label: 'Start ' + difficulties[group] }
    : { puzzle: 'daily', group: 'daily', label: 'Daily challenge' };
}

function restart() {
  if (byId('victory').open) byId('victory').close();
  selected = null;
  hint = null;
  history = [];
  state = initialState(level);
  byId('shareFallback').hidden = true;
  render();
  const instructions = [
    'Tap tower A, then an empty tower, to move the smallest ring.',
    'Try to make ring 2 drop onto the same tower as ring 3.',
  ];
  if (difficulty === 'easy' && instructions[mode]) message(instructions[mode]);
  else if (level.checkpoints) message('Match each set of target stacks in order. The next target appears when you complete this one.');
  else message('Match the target stacks. The last ring you move off a starting tower can trigger a drop.');
}

function towerColumn(index) {
  const goal = targetStacks(level, state)[index];
  const column = document.createElement('div');
  column.className = 'tower-column';
  const target = document.createElement('div');
  target.className = 'target';
  target.id = 'target-' + index;
  target.setAttribute('role', 'group');
  target.setAttribute('aria-label', 'Target for tower ' + towerName(index) + ', ' + (goal.length ? 'rings bottom to top: ' + goal.join(', ') : 'empty'));
  const caption = document.createElement('small');
  caption.textContent = 'Target';
  const stack = document.createElement('div');
  stack.className = 'target-stack';
  if (goal.length) stack.append(...goal.map(size => ring(size)));
  else stack.textContent = 'Empty';
  target.append(caption, stack);
  const button = towerButton(index);
  button.setAttribute('aria-describedby', target.id);
  column.append(button, target);
  return column;
}

function towerButton(index) {
  const stack = state.stacks[index];
  const canLand = selected !== null && !moveError(state, selected, index);
  const button = document.createElement('button');
  button.type = 'button';
  button.id = 'tower-' + index;
  button.className = 'tower';
  button.setAttribute('aria-pressed', String(selected === index));
  button.setAttribute('aria-label', towerName(index) + ', ' + stack.length + ' of ' + state.capacity[index] + ' slots filled, ' + (stack.length ? 'rings bottom to top: ' + stack.join(', ') : 'empty') + (canLand ? ', valid destination' : ''));
  if (hint?.includes(index)) button.classList.add('hinted');
  if (canLand) button.classList.add('destination');
  const pieces = document.createElement('span');
  pieces.className = 'stack';
  pieces.append(...stack.map(size => ring(size)));
  const name = document.createElement('strong');
  name.textContent = towerName(index);
  const label = document.createElement('small');
  label.textContent = canLand ? 'Move here' : stack.length + ' / ' + state.capacity[index];
  button.append(pieces, name, label);
  button.addEventListener('click', () => selectTower(index));
  return button;
}

function render() {
  const focus = document.activeElement?.id;
  const won = complete(level, state);
  byId('puzzleDetail').textContent = mode === 'daily' ? date + ' UTC'
    : level.checkpoints ? 'Target ' + (state.checkpoint + 1) + ' of ' + (level.checkpoints.length + 1) : '';
  byId('playPanel').classList.toggle('is-won', won);
  byId('moves').textContent = history.length;
  byId('best').textContent = par;
  byId('undo').disabled = history.length === 0;
  byId('hint').disabled = won;
  byId('share').textContent = won ? 'Share result' : 'Share puzzle';

  const upcoming = level.drops.slice(state.next);
  byId('incoming').replaceChildren(...upcoming.map(size => ring(size)));
  byId('incoming').setAttribute('aria-label', upcoming.length ? 'Incoming sizes in order: ' + upcoming.join(', ') : 'No incoming rings');
  if (!upcoming.length) byId('incoming').textContent = 'None';

  byId('board').replaceChildren(...[0, 1, 2].map(towerColumn));
  const bonus = [3, 4].filter(index => state.capacity[index]);
  byId('bonusBoard').hidden = bonus.length === 0;
  byId('bonusBoard').replaceChildren(...bonus.map(towerButton));

  const controls = bonusNames.map((name, offset) => {
    const index = offset + 3;
    const slots = state.capacity[index];
    const button = document.createElement('button');
    button.type = 'button';
    button.id = 'bonus-control-' + index;
    button.disabled = won || slots === 3 || (index === 4 && !state.capacity[3]);
    button.textContent = slots === 3 ? name + ' · 3 slots'
      : slots ? name + ' · Add slot ' + (slots + 1) : 'Open ' + name;
    button.addEventListener('click', () => {
      const capacity = [...state.capacity];
      capacity[index]++;
      state = { ...state, capacity };
      hint = null;
      render();
      message(name + ' now has ' + capacity[index] + (capacity[index] === 1 ? ' slot.' : ' slots.'));
    });
    return button;
  });
  byId('bonusControls').replaceChildren(...controls);
  if (focus?.startsWith('tower-') || focus?.startsWith('bonus-control-')) {
    const control = byId(focus);
    if (control && !control.disabled) control.focus({ preventScroll: true });
    else if (focus.startsWith('bonus-control-')) byId('tower-' + focus.at(-1))?.focus({ preventScroll: true });
  }
}

function animateDrop(tower, preview) {
  const piece = byId('tower-' + tower).querySelector('.stack .ring');
  if (!piece?.animate || !preview?.width || reducedMotion.matches) return;
  const target = piece.getBoundingClientRect();
  if (!target.width) return;
  const x = preview.left + (preview.width - target.width) / 2 - target.left;
  const y = preview.top + (preview.height - target.height) / 2 - target.top;
  const scale = preview.width / target.width;
  const fallHeight = Math.min(y, -48);
  piece.animate([
    { transform: `translate(${x}px, ${y}px) scale(${scale})`, offset: 0, easing: 'ease-in-out' },
    { transform: `translateY(${fallHeight}px) scale(1)`, offset: .42, easing: 'ease-in' },
    { transform: 'translateY(2px) scaleY(.9)', offset: .77, easing: 'ease-out' },
    { transform: 'translateY(-5px)', offset: .89, easing: 'ease-in' },
    { transform: 'none', offset: 1 },
  ], { duration: 540 });
}

function destinationMessage() {
  const destinations = state.stacks.flatMap((_, index) =>
    moveError(state, selected, index) ? [] : [towerName(index)]
  );
  return destinations.length ? 'Tap ' + destinations.join(' or ') + ' to move it.'
    : 'This ring has no legal destination. Tap its tower again to deselect it.';
}

function celebrate() {
  const count = state.capacity.filter(Boolean).length;
  const moves = history.length + (history.length === 1 ? ' move' : ' moves');
  const score = moves + ' with ' + count + ' towers';
  const matchedPar = count === 3 && history.length === par;
  message('Solved in ' + score + '.' + (matchedPar ? ' You matched par!' : ''));
  byId('victoryScore').textContent = score;
  byId('victoryPar').textContent = matchedPar ? 'You matched the three-tower par!'
    : 'Three-tower par · ' + par + ' moves';
  const next = nextPuzzle();
  byId('victoryNext').hidden = !next;
  byId('victoryNext').textContent = next?.label ?? '';
  byId('victoryStatus').textContent = '';
  byId('victoryFallback').hidden = true;
  const solved = state;
  const open = () => {
    if (state !== solved) return;
    byId('victory').showModal();
    if (mode === 'daily') byId('victoryReplay').focus();
  };
  if (reducedMotion.matches) open();
  else window.setTimeout(open, 620);
}

function selectTower(index) {
  if (complete(level, state)) return;
  hint = null;
  if (selected === null || selected === index) {
    selected = state.stacks[index].length && selected !== index ? index : null;
    render();
    message(selected === null ? 'Choose a tower with a ring.' : 'Ring ' + state.stacks[index].at(-1) + ' selected. ' + destinationMessage());
    return;
  }
  const from = selected;
  const error = moveError(state, from, index);
  if (error) {
    message(error + ' ' + destinationMessage());
    return;
  }
  const before = state;
  state = move(level, state, from, index);
  const dropped = state.next > before.next;
  const preview = dropped ? byId('incoming').firstElementChild?.getBoundingClientRect() : null;
  history.push(before);
  selected = null;
  render();
  if (dropped) animateDrop(from, preview);
  if (complete(level, state)) {
    celebrate();
  } else if (state.checkpoint > before.checkpoint) {
    message('Target ' + state.checkpoint + ' matched. The board now shows target ' + (state.checkpoint + 1) + '.');
  } else if (dropped) {
    message('Ring ' + level.drops[before.next] + ' dropped onto tower ' + towerName(from) + '.');
  } else message('Ring ' + state.stacks[index].at(-1) + ' moved to tower ' + towerName(index) + '.');
}

byId('undo').addEventListener('click', () => {
  const previous = history.pop();
  if (!previous) return;
  state = { ...previous, capacity: state.capacity };
  selected = null;
  hint = null;
  render();
  message('Last move undone.');
});
byId('restart').addEventListener('click', restart);
byId('hint').addEventListener('click', () => {
  const result = solve(level, state);
  hint = result?.first ?? null;
  selected = hint?.[0] ?? null;
  render();
  message(hint ? 'Try ' + towerName(hint[0]) + ' → ' + towerName(hint[1]) + '.'
    : 'This board cannot reach the target. Undo a move or open a bonus slot.');
});
async function sharePuzzle(fromVictory) {
  const fallback = byId(fromVictory ? 'victoryFallback' : 'shareFallback');
  const input = byId(fromVictory ? 'victoryShareText' : 'shareText');
  const url = challengeURL();
  const count = state.capacity.filter(Boolean).length;
  const puzzleName = level.name + (mode === 'daily' ? '' : ' (' + difficulties[difficulty] + ')');
  const text = complete(level, state)
    ? 'I solved Tower Drop: ' + puzzleName + ' in ' + history.length + ' moves with ' + count + ' towers. Can you beat me?'
    : 'Can you solve ' + puzzleName + ' in Tower Drop?';
  const shareText = text + ' ' + url;
  if (navigator.share) {
    try {
      await navigator.share({ title: 'Tower Drop', text, url });
      return;
    } catch (error) {
      if (error.name === 'AbortError') return;
    }
  }
  try {
    await navigator.clipboard.writeText(shareText);
    fallback.hidden = true;
    if (fromVictory) byId('victoryStatus').textContent = 'Challenge copied.';
    else message('Challenge copied.');
  } catch {
    fallback.hidden = false;
    input.value = shareText;
    input.focus();
    input.select();
  }
}
byId('share').addEventListener('click', () => sharePuzzle(false));
byId('victoryShare').addEventListener('click', () => sharePuzzle(true));
byId('closeVictory').addEventListener('click', () => byId('victory').close());
byId('victoryReplay').addEventListener('click', restart);
byId('victoryNext').addEventListener('click', () => {
  const next = nextPuzzle();
  if (next) navigate(next.puzzle, next.group);
});

for (const [group, title] of Object.entries(difficulties)) {
  const button = document.createElement('button');
  button.type = 'button';
  button.dataset.difficulty = group;
  button.textContent = title;
  button.addEventListener('click', () => {
    if (difficulty !== group) navigate(group === 'daily' ? 'daily' : 0, group);
  });
  byId('difficulties').append(button);
}
for (let index = 0; index < puzzleSets.easy.length; index++) {
  const button = document.createElement('button');
  button.type = 'button';
  button.dataset.puzzle = index;
  button.textContent = 'Puzzle ' + (index + 1);
  button.addEventListener('click', () => {
    if (mode !== index) navigate(index);
  });
  byId('puzzles').append(button);
}
window.addEventListener('popstate', openFromURL);
openFromURL();
