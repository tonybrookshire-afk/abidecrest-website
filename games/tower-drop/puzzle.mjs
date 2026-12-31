export const levels = [
  { name: 'First stack', stacks: [[2, 1], [], []], drops: [], goal: [[], [], [2, 1]] },
  { name: 'Make it drop', stacks: [[3, 1], [], []], drops: [2], goal: [[], [], [3, 2, 1]] },
  { name: 'Switch sides', stacks: [[], [4, 1], [2]], drops: [3], goal: [[1], [3, 2], [4]] },
  { name: 'Room to work', stacks: [[4], [3, 2, 1], []], drops: [5], goal: [[4], [5, 1], [3, 2]] },
  { name: 'Double drop', stacks: [[4], [5, 3, 1], []], drops: [2, 6], goal: [[6, 4, 3], [5, 2, 1], []] },
];

export function dailyLevel(date) {
  const day = Date.parse(date + 'T00:00:00Z') / 86400000;
  const layouts = [
    { stacks: [[], [6], [4, 3, 2]], drops: [5, 1], goal: [[3, 2], [6, 1], [5, 4]] },
    levels[4],
  ];
  const layout = layouts[((day % layouts.length) + layouts.length) % layouts.length];
  const shift = ((Math.floor(day / layouts.length) % 3) + 3) % 3;
  const rotate = stacks => stacks.map((_, index) => stacks[(index + shift) % 3]);
  return { name: 'Daily challenge', stacks: rotate(layout.stacks), drops: layout.drops, goal: rotate(layout.goal) };
}

export function initialState(level) {
  return { stacks: [...level.stacks.map(stack => [...stack]), [], []], capacity: [3, 3, 3, 0, 0], next: 0 };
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
  return { ...state, stacks, next };
}

export function complete(level, state) {
  return state.next === level.drops.length && state.stacks.every((stack, index) => {
    const goal = level.goal[index] ?? [];
    return stack.length === goal.length && stack.every((ring, position) => ring === goal[position]);
  });
}

export function solve(level, state) {
  const key = board => board.next + ':' + board.stacks.map(stack => stack.join(',')).join('|');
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
