const easy = [
  { name: 'First stack', stacks: [[2, 1], [], []], drops: [], goal: [[], [], [2, 1]] },
  { name: 'Make it drop', stacks: [[3, 1], [], []], drops: [2], goal: [[], [], [3, 2, 1]] },
  { name: 'Switch sides', stacks: [[], [4, 1], [2]], drops: [3], goal: [[1], [3, 2], [4]] },
  { name: 'Room to work', stacks: [[4], [3, 2, 1], []], drops: [5], goal: [[4], [5, 1], [3, 2]] },
  { name: 'Double drop', stacks: [[4], [5, 3, 1], []], drops: [2, 6], goal: [[6, 4, 3], [5, 2, 1], []] },
];

const normal = [
  { name: 'Trade Places', stacks: [[6, 4, 3], [2], []], drops: [5, 1], goal: [[6, 2], [1], [5, 4, 3]] },
  { name: 'Heavy Traffic', stacks: [[5, 3, 1], [4, 2], []], drops: [6, 7], goal: [[5, 1], [6, 4, 2], [7, 3]] },
  { name: 'The Detour', stacks: [[3, 2, 1], [5], []], drops: [4], goal: [[2], [5, 4, 3], [1]] },
  { name: 'Three Incoming', stacks: [[5, 2, 1], [6], []], drops: [3, 7, 4],
    checkpoints: [[[4, 3, 2], [6, 1], [7, 5]]], goal: [[4, 1], [6, 2], [7, 5, 3]] },
  { name: 'Second Shift', stacks: [[5, 4], [6, 3], []], drops: [2, 1],
    checkpoints: [[[5, 2], [1], [6, 4, 3]]], goal: [[5, 4, 3], [1], [6, 2]] },
];

const hard = [
  { name: 'Tight Quarters', stacks: [[4, 3, 1], [7], []], drops: [2, 6, 5],
    checkpoints: [[[6, 4, 2], [7, 1], [5, 3]], [[6, 4, 3], [7, 2], [5, 1]]],
    goal: [[6, 4], [7, 1], [5, 3, 2]] },
  { name: 'The Long Way Around', stacks: [[6, 3, 2], [4], []], drops: [1, 5],
    checkpoints: [[[6, 2], [5, 4, 3], [1]], [[6, 4, 3], [5, 2], [1]]],
    goal: [[6, 2, 1], [5, 4, 3], []] },
  { name: 'Crossing Paths', stacks: [[5, 1], [3, 2], []], drops: [4],
    checkpoints: [[[5, 4, 3], [2], [1]], [[5, 3, 2], [4, 1], []]],
    goal: [[5, 4, 3], [2, 1], []] },
  { name: 'Four Turns', stacks: [[6, 3, 1], [4], []], drops: [2, 5],
    checkpoints: [[[6, 2], [5, 4, 3], [1]], [[6, 4, 3], [5, 2], [1]], [[6, 2, 1], [5, 4, 3], []]],
    goal: [[6, 4, 3], [5, 2, 1], []] },
  { name: 'The Final Ascent', stacks: [[3, 2, 1], [4], []], drops: [5],
    checkpoints: [[[5, 4, 3], [2], [1]], [[5, 3, 2], [4, 1], []], [[5, 4, 3], [2, 1], []]],
    goal: [[5, 3], [4, 1], [2]] },
];

export const puzzleSets = { easy, normal, hard };

export function dailyLevel(date) {
  const day = Date.parse(date + 'T00:00:00Z') / 86400000;
  const layouts = [
    { stacks: [[], [6], [4, 3, 2]], drops: [5, 1], goal: [[3, 2], [6, 1], [5, 4]] },
    easy[4],
  ];
  const layout = layouts[((day % layouts.length) + layouts.length) % layouts.length];
  const shift = ((Math.floor(day / layouts.length) % 3) + 3) % 3;
  const rotate = stacks => stacks.map((_, index) => stacks[(index + shift) % 3]);
  return { name: 'Daily challenge', stacks: rotate(layout.stacks), drops: layout.drops, goal: rotate(layout.goal) };
}

export function initialState(level) {
  return { stacks: [...level.stacks.map(stack => [...stack]), [], []], capacity: [3, 3, 3, 0, 0], next: 0, checkpoint: 0 };
}

export function moveError(state, from, to) {
  const ring = state.stacks[from].at(-1);
  const target = state.stacks[to];
  if (!ring || from === to) return 'Choose another tower.';
  if (target.length >= state.capacity[to]) return 'That tower is full.';
  if (target.length && target.at(-1) < ring) return 'A larger ring cannot sit on a smaller ring.';
  return '';
}

export function move(level, state, from, to) {
  if (moveError(state, from, to)) return null;
  const stacks = state.stacks.map(stack => [...stack]);
  stacks[to].push(stacks[from].pop());
  let next = state.next;
  if (from < 3 && stacks[from].length === 0 && next < level.drops.length) {
    stacks[from].push(level.drops[next]);
    next++;
  }
  const board = { ...state, stacks, next };
  const checkpoint = level.checkpoints?.[board.checkpoint];
  if (checkpoint && matches(level, board, checkpoint)) board.checkpoint++;
  return board;
}

export function targetStacks(level, state) {
  return level.checkpoints?.[state.checkpoint] ?? level.goal;
}

function matches(level, state, targets) {
  return state.next === level.drops.length && state.stacks.every((stack, index) => {
    const goal = targets[index] ?? [];
    return stack.length === goal.length && stack.every((ring, position) => ring === goal[position]);
  });
}

export function complete(level, state) {
  return state.checkpoint === (level.checkpoints?.length ?? 0) && matches(level, state, level.goal);
}

export function solve(level, state) {
  const key = board => board.checkpoint + ':' + board.next + ':' + board.stacks.map(stack => stack.join(',')).join('|');
  const queue = [{ state, distance: 0, first: null }];
  const visited = new Set([key(state)]);
  for (let index = 0; index < queue.length; index++) {
    const current = queue[index];
    if (complete(level, current.state)) return current;
    for (let from = 0; from < state.stacks.length; from++) {
      for (let to = 0; to < state.stacks.length; to++) {
        const board = move(level, current.state, from, to);
        if (!board || visited.has(key(board))) continue;
        visited.add(key(board));
        queue.push({ state: board, distance: current.distance + 1, first: current.first ?? [from, to] });
      }
    }
  }
  return null;
}
