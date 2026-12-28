"use strict";

const get = id => document.getElementById(id);
const board = get("board");
const context = board.getContext("2d");
const tray = get("tray");
const count = get("count");
const defaultSample = "alpine-lake.webp";
const samples = new Map([...get("sample").options].filter(option => option.value)
  .map(option => [option.value, option.textContent]));
const limits = { easy: 50, normal: 250, hard: 1000 };
const themePreference = matchMedia("(prefers-color-scheme: dark)");
const camera = { zoom: 1, x: 0, y: 0 };
let pan;
let trayPage = 0;
let trayCapacity = 0;
let palette;

let photo;
let photoUrl;
let photoLabel;
let photoFile;
let photoSample;
let database;
let revision = 0;
let pendingSave = Promise.resolve();
let loadVersion = 0;
let puzzle;
let size;
let selected;
let drag;
let peek = false;
let edges = false;
let cursor;
let audio;

function balancedLayout(total, aspect) {
  const rows = Math.max(1, Math.min(total, Math.round(Math.sqrt(total / Math.max(.35, Math.min(3, aspect))))));
  const base = Math.floor(total / rows);
  return Array.from({ length: rows }, (_, row) =>
    base + Math.floor((row + 1) * (total % rows) / rows) - Math.floor(row * (total % rows) / rows));
}

function makeBalancedPieces(rowCounts, columns, seed) {
  const pieces = [];
  const rowPieces = rowCounts.map((count, y) => Array.from({ length: count }, (_, column) => {
    const piece = {
      index: pieces.length, column, x: column * columns / count, y, w: columns / count,
      border: !y || y === rowCounts.length - 1 || !column || column === count - 1,
      path: new Path2D(), neighbors: []
    };
    piece.group = { pieces: [piece], inTray: true, placed: false, x: 0, y: 0 };
    pieces.push(piece);
    return piece;
  }));

  function sign(row, joint, salt) {
    const hash = Math.imul(seed ^ ((row + 1) * 131 + joint), 0x45d9f3b) ^ salt;
    return (hash ^ (hash >>> 16)) & 1 ? 1 : -1;
  }

  function horizontal(path, piece, otherRow, top) {
    const y = top ? piece.y : piece.y + 1;
    const left = piece.x;
    const right = left + piece.w;
    const other = rowPieces[otherRow];
    if (!other) {
      path.lineTo(top ? right : left, y);
      return;
    }
    const width = columns / other.length;
    const boundaries = [left];
    for (let joint = 1; joint < other.length; joint++) {
      const cut = joint * width;
      if (cut > left + 1e-8 && cut < right - 1e-8) boundaries.push(cut);
    }
    boundaries.push(right);
    if (!top) boundaries.reverse();
    for (let index = 0; index < boundaries.length - 1; index++) {
      const start = boundaries[index];
      const end = boundaries[index + 1];
      const neighbor = other[Math.min(other.length - 1, Math.floor((start + end) / (2 * width)))];
      piece.neighbors.push(neighbor);
      const upper = top ? neighbor.column : piece.column;
      const lower = top ? piece.column : neighbor.column;
      const tab = Math.abs(end - start) >= Math.min(piece.w, width) * .46
        ? sign(y, upper * 101 + lower, 0x57) * (top ? 1 : -1)
        : 0;
      edge(path, start, y, end - start, 0, tab);
    }
  }

  for (const piece of pieces) {
    const { path, x, y, w, column } = piece;
    const row = rowPieces[y];
    path.moveTo(x, y);
    horizontal(path, piece, y - 1, true);
    edge(path, x + w, y, 0, 1, row[column + 1] ? sign(y, column + 1, 0x32) : 0);
    horizontal(path, piece, y + 1, false);
    edge(path, x, y + 1, 0, -1, row[column - 1] ? -sign(y, column, 0x32) : 0);
    path.closePath();
    if (row[column - 1]) piece.neighbors.push(row[column - 1]);
    if (row[column + 1]) piece.neighbors.push(row[column + 1]);
  }
  return pieces;
}

function edge(path, x, y, dx, dy, direction) {
  if (!direction) {
    path.lineTo(x + dx, y + dy);
    return;
  }
  const point = ([along, out]) => [x + dx * along + dy * out * direction, y + dy * along - dx * out * direction];
  path.lineTo(...point([.32, 0]));
  path.bezierCurveTo(...point([.49, 0]), ...point([.31, .29]), ...point([.50, .29]));
  path.bezierCurveTo(...point([.69, .29]), ...point([.51, 0]), ...point([.68, 0]));
  path.lineTo(x + dx, y + dy);
}

function makePieces(columns, rows, savedEdges) {
  const sign = () => Math.random() < .5 ? -1 : 1;
  const pieces = [];
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < columns; x++) {
      const top = y ? -pieces[(y - 1) * columns + x].bottom : 0;
      const index = pieces.length;
      const right = savedEdges ? savedEdges[index][0] : (x < columns - 1 ? sign() : 0);
      const bottom = savedEdges ? savedEdges[index][1] : (y < rows - 1 ? sign() : 0);
      const left = x ? -pieces[pieces.length - 1].right : 0;
      const path = new Path2D();
      path.moveTo(x, y);
      edge(path, x, y, 1, 0, top);
      edge(path, x + 1, y, 0, 1, right);
      edge(path, x + 1, y + 1, -1, 0, bottom);
      edge(path, x, y + 1, 0, -1, left);
      path.closePath();
      const piece = { index, x, y, w: 1, path, right, bottom, border: !top || !right || !bottom || !left, neighbors: [] };
      piece.group = { pieces: [piece], inTray: true, placed: false, x: 0, y: 0 };
      pieces.push(piece);
    }
  }
  for (const piece of pieces) {
    const { x, y } = piece;
    if (x > 0) piece.neighbors.push(pieces[y * columns + x - 1]);
    if (x < columns - 1) piece.neighbors.push(pieces[y * columns + x + 1]);
    if (y > 0) piece.neighbors.push(pieces[(y - 1) * columns + x]);
    if (y < rows - 1) piece.neighbors.push(pieces[(y + 1) * columns + x]);
  }
  return pieces;
}

function drawPiece(ctx, piece, tx, ty, sx, sy, outline = true) {
  ctx.save();
  ctx.translate(tx, ty);
  ctx.scale(sx, sy);
  ctx.save();
  ctx.clip(piece.path);
  ctx.drawImage(puzzle.image, 0, 0, puzzle.columns, puzzle.rows);
  ctx.restore();
  if (outline) {
    ctx.strokeStyle = "#18362aa0";
    ctx.lineWidth = 1 / Math.max(sx, sy);
    ctx.stroke(piece.path);
  }
  ctx.restore();
}

function fitBoard() {
  const { width, height } = board.getBoundingClientRect();
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  board.width = Math.round(width * dpr);
  board.height = Math.round(height * dpr);
  if (!puzzle || !width || !height) return;
  const bw = Math.min(width * .89, height * .86 * puzzle.aspect);
  const bh = bw / puzzle.aspect;
  size = { width, height, dpr, bw, bh, x: (width - bw) / 2, y: (height - bh) / 2, sx: bw / puzzle.columns, sy: bh / puzzle.rows };
  for (const group of puzzle.groups) {
    if (!group.inTray && !group.placed) keepInView(group);
  }
  clampCamera();
  render();
}

function view() {
  const { width, height, bw, bh, sx, sy, dpr } = size;
  return {
    width, height, dpr,
    bw: bw * camera.zoom, bh: bh * camera.zoom,
    sx: sx * camera.zoom, sy: sy * camera.zoom,
    x: (width - bw * camera.zoom) / 2 + camera.x,
    y: (height - bh * camera.zoom) / 2 + camera.y
  };
}

function clampCamera() {
  const maxX = Math.max(0, (size.bw * camera.zoom - size.width) / 2 + 55) * Number(camera.zoom > 1);
  const maxY = Math.max(0, (size.bh * camera.zoom - size.height) / 2 + 55) * Number(camera.zoom > 1);
  camera.x = Math.max(-maxX, Math.min(maxX, camera.x));
  camera.y = Math.max(-maxY, Math.min(maxY, camera.y));
}

function resetCamera() {
  Object.assign(camera, { zoom: 1, x: 0, y: 0 });
  pan = null;
  updateZoomControls();
  render();
}

function updateZoomControls() {
  get("zoomOut").disabled = camera.zoom <= 1;
  get("fit").disabled = camera.zoom <= 1;
  get("zoomIn").disabled = camera.zoom >= 4;
  board.classList.toggle("zoomed", camera.zoom > 1);
  get("instructions").textContent = camera.zoom > 1
    ? "Drag an empty area to pan. Drag pieces or tap to place them."
    : "Drag a piece onto the board, or tap a piece and tap where it goes.";
}

function zoomBy(factor) {
  if (!puzzle) return;
  const zoom = Math.max(1, Math.min(4, camera.zoom * factor));
  camera.x *= zoom / camera.zoom;
  camera.y *= zoom / camera.zoom;
  camera.zoom = zoom;
  clampCamera();
  updateZoomControls();
  render();
}

function render() {
  if (!puzzle || !size || !palette || !puzzle.placedPath) return;
  const region = view();
  const { width, height, dpr, bw, bh, x, y, sx, sy } = region;
  context.setTransform(dpr, 0, 0, dpr, 0, 0);
  context.clearRect(0, 0, width, height);
  context.fillStyle = palette.fill;
  context.strokeStyle = palette.line;
  context.lineWidth = 2;
  context.fillRect(x, y, bw, bh);
  context.strokeRect(x, y, bw, bh);
  if (peek || puzzle.won) {
    context.globalAlpha = puzzle.won ? 1 : .45;
    context.drawImage(puzzle.image, x, y, bw, bh);
    context.globalAlpha = 1;
  }
  if (puzzle.won) return;
  drawPiece(context, { path: puzzle.placedPath }, x, y, sx, sy);
  for (const group of puzzle.groups) {
    if (group !== drag?.group && !group.inTray && !group.placed) drawGroup(group, group.x, group.y, region);
  }
  if (drag?.moved) drawGroup(drag.group, drag.x, drag.y, region);
  if (cursor && selected && document.activeElement === board) {
    const target = puzzle.keyboardRows[cursor.y][cursor.x];
    const cx = x + (target.x + target.w / 2) * sx;
    const cy = y + (cursor.y + .5) * sy;
    context.strokeStyle = "#ba6a2d";
    context.lineWidth = 3;
    context.beginPath();
    context.arc(cx, cy, 7, 0, Math.PI * 2);
    context.stroke();
  }
}

function drawGroup(group, gx, gy, region) {
  for (const piece of group.pieces) {
    const left = region.x + (gx + piece.x) * region.sx;
    const top = region.y + (gy + piece.y) * region.sy;
    if (left > region.width + region.sx || top > region.height + region.sy ||
        left + (piece.w + 1) * region.sx < 0 || top + 2 * region.sy < 0) continue;
    drawPiece(context, piece, region.x + gx * region.sx, region.y + gy * region.sy, region.sx, region.sy);
  }
}

function repaintTray() {
  if (!puzzle) return;
  const tileWidth = window.innerWidth <= 550 ? 76 : 92;
  trayCapacity = Math.max(1, Math.floor((tray.clientWidth - 20) / tileWidth));
  const available = puzzle.order.map(index => puzzle.pieces[index])
    .filter(piece => piece.group.inTray && (!edges || piece.border));
  const pageCount = Math.max(1, Math.ceil(available.length / trayCapacity));
  trayPage = Math.min(trayPage, pageCount - 1);
  const start = trayPage * trayCapacity;
  const slice = available.slice(start, start + trayCapacity);
  for (const piece of slice) {
    if (!piece.button) makeTile(piece);
    piece.button.setAttribute("aria-pressed", String(selected === piece));
  }
  // Keep a focused tray button mounted when selection styling is the only change.
  if (slice.length !== tray.children.length || slice.some((piece, index) => piece.button !== tray.children[index])) {
    tray.replaceChildren(...slice.map(piece => piece.button));
    for (const piece of puzzle.pieces) {
      if (piece.button && !piece.button.isConnected) delete piece.button;
    }
  }
  get("tray-page").textContent = pageCount > 1 ? `${trayPage + 1} / ${pageCount}` : "";
  get("prev").disabled = trayPage === 0;
  get("next").disabled = trayPage + 1 >= pageCount;
}

function makeTile(piece) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "piece";
  button.setAttribute("aria-label", `${piece.border ? "Edge piece" : "Piece"} ${puzzle.rank[piece.index] + 1}`);
  const tile = document.createElement("canvas");
  tile.width = tile.height = 144;
  tile.setAttribute("aria-hidden", "true");
  const ratio = puzzle.aspect * puzzle.rows / puzzle.columns;
  const sx = 78 * Math.min(1 / piece.w, ratio);
  const sy = sx / ratio;
  drawPiece(tile.getContext("2d"), piece, 72 - (piece.x + piece.w / 2) * sx, 72 - (piece.y + .5) * sy, sx, sy);
  button.append(tile);
  button.addEventListener("pointerdown", event => begin(event, piece.group, piece));
  button.addEventListener("click", event => {
    if (event.detail === 0) select(piece);
  });
  piece.button = button;
}

function makeTray(savedOrder) {
  tray.replaceChildren();
  trayPage = 0;
  const order = savedOrder ?? puzzle.pieces.map(piece => piece.index);
  if (!savedOrder) {
    for (let i = order.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [order[i], order[j]] = [order[j], order[i]];
    }
  }
  puzzle.order = order;
  puzzle.rank = [];
  order.forEach((pieceIndex, rank) => { puzzle.rank[pieceIndex] = rank; });
  repaintTray();
}

function updateProgress() {
  const placedPieces = puzzle.pieces.filter(piece => piece.group.placed);
  const placed = placedPieces.length;
  puzzle.placedPath = new Path2D();
  for (const piece of placedPieces) puzzle.placedPath.addPath(piece.path);
  const total = puzzle.pieces.length;
  get("progress").textContent = `${placed.toLocaleString()} / ${total.toLocaleString()} placed`;
  get("meter").max = total;
  get("meter").value = placed;
  puzzle.won = placed === total;
  get("complete").hidden = !puzzle.won;
  get("finished").textContent = puzzle.won ? `All ${total} pieces are together.` : "";
}

function start(saved) {
  if (!photo) return;
  const aspect = photo.width / photo.height;
  const rowCounts = saved ? saved.rowCounts : balancedLayout(Number(count.value), aspect);
  const columns = saved?.columns ?? Math.max(...rowCounts);
  const rows = saved?.rows ?? rowCounts.length;
  const seed = saved?.seed ?? Math.floor(Math.random() * 0x7fffffff);
  const pieces = rowCounts ? makeBalancedPieces(rowCounts, columns, seed) : makePieces(columns, rows, saved.shape);
  let groups = pieces.map(piece => piece.group);
  if (saved) {
    groups = saved.groups.map(entry => {
      const group = { ...entry, pieces: entry.pieces.map(index => pieces[index]) };
      for (const piece of group.pieces) piece.group = group;
      return group;
    });
    count.value = String(pieces.length);
    get("difficulty").value = saved.difficulty ?? (pieces.length <= 50 ? "easy" : pieces.length <= 250 ? "normal" : "hard");
    count.max = limits[get("difficulty").value];
  }
  puzzle = { image: photo, aspect, columns, rows, rowCounts, seed, pieces, groups, won: false,
    difficulty: get("difficulty").value, keyboardRows: Array.from({ length: rows }, () => []) };
  for (const piece of pieces) puzzle.keyboardRows[piece.y].push(piece);
  resetCamera();
  drag = selected = cursor = null;
  peek = saved?.peek ?? false;
  edges = saved?.edges ?? false;
  get("peek").setAttribute("aria-pressed", String(peek));
  get("edges").setAttribute("aria-pressed", String(edges));
  get("notice").textContent = "";
  makeTray(saved?.order);
  updateProgress();
  fitBoard();
}

async function loadPhoto(label, file = null, saved, sample = defaultSample) {
  const version = ++loadVersion;
  const url = file ? URL.createObjectURL(file) : sample;
  const image = new Image();
  image.src = url;
  get("notice").textContent = "Loading photo…";
  try {
    await image.decode();
    if (version !== loadVersion) {
      if (file) URL.revokeObjectURL(url);
      return false;
    }
    get("photo").src = url;
    if (photoUrl) URL.revokeObjectURL(photoUrl);
    photoUrl = file ? url : null;
    photo = image;
    photoFile = file;
    photoSample = file ? null : sample;
    photoLabel = label;
    get("photoName").textContent = label;
    get("preview").hidden = false;
    start(saved);
    return true;
  } catch {
    if (file) URL.revokeObjectURL(url);
    if (version === loadVersion) get("notice").textContent = "This photo could not be opened. Try a JPG, PNG, or WebP.";
    return false;
  }
}

function openSaves() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open("photo-jigsaw", 1);
    request.onupgradeneeded = () => request.result.createObjectStore("puzzles");
    request.onsuccess = () => resolve(request.result);
    request.onerror = request.onblocked = () => reject(request.error);
  });
}

function readSave() {
  return new Promise((resolve, reject) => {
    const request = database.transaction("puzzles").objectStore("puzzles").get("current");
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function writeSave(state) {
  return new Promise((resolve, reject) => {
    const transaction = database.transaction("puzzles", "readwrite");
    const store = transaction.objectStore("puzzles");
    const request = store.get("current");
    let nextRevision = null;
    request.onsuccess = () => {
      const currentRevision = request.result?.revision ?? 0;
      if (currentRevision !== revision) return;
      nextRevision = currentRevision + 1;
      store.put({ ...state, revision: nextRevision }, "current");
    };
    transaction.oncomplete = () => resolve(nextRevision);
    transaction.onabort = () => reject(transaction.error);
  });
}

function saveProgress() {
  if (!database || !puzzle) return;
  const state = {
    label: photoLabel, file: photoFile, sample: photoSample, columns: puzzle.columns, rows: puzzle.rows,
    rowCounts: puzzle.rowCounts, seed: puzzle.seed, difficulty: puzzle.difficulty,
    shape: puzzle.rowCounts ? null : puzzle.pieces.map(piece => [piece.right, piece.bottom]), order: puzzle.order,
    groups: puzzle.groups.map(group => ({
      x: group.x, y: group.y, inTray: group.inTray, placed: group.placed,
      pieces: group.pieces.map(piece => piece.index)
    })),
    peek, edges
  };
  pendingSave = pendingSave.then(async () => {
    try {
      const nextRevision = await writeSave(state);
      if (nextRevision === null) {
        get("save-status").textContent = "A newer save is open in another tab. Reload to resume it.";
        return;
      }
      revision = nextRevision;
      get("save-status").textContent = "Progress saved on this device.";
    } catch {
      get("save-status").textContent = "Progress could not be saved. Keep this tab open to continue.";
    }
  });
}

function canReplacePuzzle() {
  const inProgress = puzzle && !puzzle.won && puzzle.groups.some(group => !group.inTray);
  if (!inProgress) return true;
  const dialog = get("replace-puzzle");
  if (dialog.open) return false;
  return new Promise(resolve => {
    const listeners = new AbortController();
    const options = { signal: listeners.signal };
    const finish = replace => {
      listeners.abort();
      dialog.close();
      resolve(replace);
    };
    dialog.addEventListener("submit", event => {
      event.preventDefault();
      finish(event.submitter?.value === "replace");
    }, options);
    dialog.addEventListener("cancel", event => {
      event.preventDefault();
      finish(false);
    }, options);
    dialog.showModal();
  });
}

async function initialize() {
  const controls = ["sample", "file", "difficulty", "count", "start"].map(get);
  controls.forEach(control => { control.disabled = true; });
  let saved;
  try {
    database = await openSaves();
    saved = await readSave();
    revision = saved?.revision ?? 0;
  } catch {
    database = null;
  }
  try {
    if (saved && await loadPhoto(saved.label, saved.file, saved, saved.sample ?? defaultSample)) {
      get("save-status").textContent = "Resumed your saved puzzle.";
    } else {
      await loadPhoto("Alpine Lake");
      get("save-status").textContent = database ? "Progress saves automatically." : "Saving is unavailable in this browser.";
    }
  } finally {
    controls.forEach(control => { control.disabled = false; });
  }
}

function position(event) {
  const rect = board.getBoundingClientRect();
  const region = view();
  return { x: (event.clientX - rect.left - region.x) / region.sx, y: (event.clientY - rect.top - region.y) / region.sy };
}

function onBoard(event) {
  const rect = board.getBoundingClientRect();
  return event.clientX >= rect.left && event.clientX < rect.right &&
    event.clientY >= rect.top && event.clientY < rect.bottom;
}

function select(piece) {
  selected = selected === piece ? null : piece;
  cursor = selected ? { x: 0, y: 0 } : null;
  repaintTray();
  render();
}

function begin(event, group, piece) {
  if (drag || event.button !== 0 || puzzle.won) return;
  const point = position(event);
  drag = {
    id: event.pointerId, group, piece, moved: false,
    startX: event.clientX, startY: event.clientY,
    offsetX: group.inTray ? piece.x + piece.w / 2 : point.x - group.x,
    offsetY: group.inTray ? piece.y + .5 : point.y - group.y
  };
  event.currentTarget.setPointerCapture(event.pointerId);
}

function keepInView(group) {
  const left = Math.min(...group.pieces.map(piece => piece.x));
  const right = Math.max(...group.pieces.map(piece => piece.x + piece.w));
  const top = Math.min(...group.pieces.map(piece => piece.y));
  const bottom = Math.max(...group.pieces.map(piece => piece.y)) + 1;
  const margin = 4;
  group.x = Math.max((margin - size.x) / size.sx - left, Math.min(group.x, (size.width - margin - size.x) / size.sx - right));
  group.y = Math.max((margin - size.y) / size.sy - top, Math.min(group.y, (size.height - margin - size.y) / size.sy - bottom));
}

function clickSound() {
  try {
    audio ??= new AudioContext();
    if (audio.state === "suspended") void audio.resume().catch(() => {});
    const time = audio.currentTime;
    const oscillator = audio.createOscillator();
    const gain = audio.createGain();
    oscillator.frequency.setValueAtTime(450, time);
    oscillator.frequency.exponentialRampToValueAtTime(220, time + .055);
    gain.gain.setValueAtTime(.09, time);
    gain.gain.exponentialRampToValueAtTime(.001, time + .065);
    oscillator.connect(gain).connect(audio.destination);
    oscillator.start(time);
    oscillator.stop(time + .07);
  } catch {
    // The puzzle remains playable when audio is unavailable.
  }
}

function drop(group, x, y) {
  group.inTray = false;
  group.x = x;
  group.y = y;
  keepInView(group);
  const close = (ax, ay, bx, by) => Math.hypot(ax - bx, ay - by) < .32;
  let snapped = close(group.x, group.y, 0, 0);
  if (snapped) {
    group.placed = true;
    group.x = group.y = 0;
  } else {
    const neighbors = new Set(group.pieces.flatMap(piece => piece.neighbors.map(neighbor => neighbor.group)));
    const match = [...neighbors].filter(other => other !== group && !other.inTray && close(group.x, group.y, other.x, other.y))
      .sort((a, b) => Math.hypot(group.x - a.x, group.y - a.y) - Math.hypot(group.x - b.x, group.y - b.y))[0];
    if (match) {
      for (const piece of group.pieces) {
        piece.group = match;
        match.pieces.push(piece);
      }
      puzzle.groups = puzzle.groups.filter(other => other !== group);
      group = match;
      snapped = true;
    }
  }
  if (!group.placed) puzzle.groups = [...puzzle.groups.filter(other => other !== group), group];
  if (snapped) clickSound();
  selected = cursor = null;
  repaintTray();
  updateProgress();
  render();
  saveProgress();
}

board.addEventListener("pointerdown", event => {
  if (!puzzle || event.button !== 0 || drag || pan) return;
  const point = position(event);
  if (selected) {
    drop(selected.group, point.x - selected.x - selected.w / 2, point.y - selected.y - .5);
    return;
  }
  const group = [...puzzle.groups].reverse().find(candidate => !candidate.inTray && !candidate.placed &&
    candidate.pieces.some(piece => hit(piece, point.x - candidate.x, point.y - candidate.y)));
  if (group) {
    begin(event, group, null);
  } else if (camera.zoom > 1) {
    pan = { id: event.pointerId, startX: event.clientX - camera.x, startY: event.clientY - camera.y };
    board.setPointerCapture(event.pointerId);
  }
});

function hit(piece, x, y) {
  context.save();
  context.resetTransform();
  const inside = context.isPointInPath(piece.path, x, y);
  context.restore();
  return inside;
}

document.addEventListener("pointermove", event => {
  if (event.pointerId === pan?.id) {
    camera.x = event.clientX - pan.startX;
    camera.y = event.clientY - pan.startY;
    clampCamera();
    render();
    return;
  }
  if (event.pointerId !== drag?.id) return;
  drag.moved ||= Math.hypot(event.clientX - drag.startX, event.clientY - drag.startY) > 5;
  if (!drag.moved) return;
  const point = position(event);
  drag.x = point.x - drag.offsetX;
  drag.y = point.y - drag.offsetY;
  render();
});

document.addEventListener("pointerup", event => {
  if (event.pointerId === pan?.id) pan = null;
  if (event.pointerId !== drag?.id) return;
  const active = drag;
  drag = null;
  if (active.moved && onBoard(event)) {
    const point = position(event);
    drop(active.group, point.x - active.offsetX, point.y - active.offsetY);
  } else if (!active.moved && active.piece) {
    select(active.piece);
  } else {
    render();
  }
});

document.addEventListener("pointercancel", event => {
  if (event.pointerId === pan?.id) pan = null;
  if (event.pointerId !== drag?.id) return;
  drag = null;
  render();
});

board.addEventListener("keydown", event => {
  if (!selected || !cursor) return;
  const moves = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
  if (event.key === "Enter" || event.key === " ") {
    event.preventDefault();
    const target = puzzle.keyboardRows[cursor.y][cursor.x];
    drop(selected.group, target.x + target.w / 2 - selected.x - selected.w / 2, cursor.y - selected.y);
  } else if (event.key === "Escape") {
    select(selected);
  } else if (moves[event.key]) {
    event.preventDefault();
    const [dx, dy] = moves[event.key];
    cursor.y = Math.max(0, Math.min(cursor.y + dy, puzzle.rows - 1));
    cursor.x = Math.max(0, Math.min(cursor.x + dx, puzzle.keyboardRows[cursor.y].length - 1));
    board.setAttribute("aria-label", `Puzzle board, row ${cursor.y + 1}, column ${cursor.x + 1}`);
    render();
  }
});

board.addEventListener("focus", render);
board.addEventListener("blur", render);
function validCount() {
  return count.reportValidity();
}

get("start").addEventListener("click", async () => {
  if (!validCount() || !await canReplacePuzzle()) return;
  start();
  saveProgress();
});
get("difficulty").addEventListener("change", event => {
  const limit = limits[event.target.value];
  count.max = limit;
  if (Number(count.value) > limit) count.value = limit;
  get("notice").textContent = "Select Start puzzle to use this difficulty.";
});
count.addEventListener("change", () => {
  if (count.validity.valid && puzzle && Number(count.value) !== puzzle.pieces.length) {
    get("notice").textContent = `Select Start puzzle to play with ${Number(count.value).toLocaleString()} pieces.`;
  }
});
count.addEventListener("keydown", event => {
  if (event.key === "Enter") get("start").click();
});
get("sample").addEventListener("change", async event => {
  const sample = event.target.value;
  event.target.value = "";
  if (samples.has(sample) && validCount() && await canReplacePuzzle() &&
      await loadPhoto(samples.get(sample), null, undefined, sample)) saveProgress();
});
get("file").addEventListener("change", async event => {
  const file = event.target.files[0];
  event.target.value = "";
  if (file && validCount() && await canReplacePuzzle() && await loadPhoto(file.name, file)) saveProgress();
});
get("peek").addEventListener("click", event => {
  if (!puzzle) return;
  peek = !peek;
  event.currentTarget.setAttribute("aria-pressed", String(peek));
  render();
  saveProgress();
});
get("edges").addEventListener("click", event => {
  if (!puzzle) return;
  edges = !edges;
  trayPage = 0;
  if (edges && selected && !selected.border) selected = cursor = null;
  event.currentTarget.setAttribute("aria-pressed", String(edges));
  repaintTray();
  render();
  saveProgress();
});
get("prev").addEventListener("click", () => {
  trayPage = Math.max(0, trayPage - 1);
  repaintTray();
});
get("next").addEventListener("click", () => {
  trayPage++;
  repaintTray();
});
new ResizeObserver(() => {
  fitBoard();
  repaintTray();
}).observe(board);

const game = get("game");

function updateFullscreen() {
  const active = document.fullscreenElement === game || game.classList.contains("expanded");
  get("fullscreen").setAttribute("aria-pressed", String(active));
  get("fullscreen").textContent = active ? "Exit fullscreen" : "Fullscreen";
}

function setExpanded(active) {
  game.classList.toggle("expanded", active);
  document.body.classList.toggle("board-expanded", active);
  updateFullscreen();
}

get("fullscreen").addEventListener("click", async () => {
  if (document.fullscreenElement === game) {
    await document.exitFullscreen();
  } else if (game.classList.contains("expanded")) {
    setExpanded(false);
  } else if (game.requestFullscreen) {
    try {
      await game.requestFullscreen();
    } catch {
      setExpanded(true);
    }
  } else {
    setExpanded(true);
  }
});
document.addEventListener("fullscreenchange", updateFullscreen);
document.addEventListener("keydown", event => {
  if (event.key === "Escape" && game.classList.contains("expanded")) setExpanded(false);
});

function applyTheme() {
  const preference = get("theme").value;
  document.documentElement.dataset.theme = preference === "system" ? (themePreference.matches ? "dark" : "light") : preference;
  const styles = getComputedStyle(document.documentElement);
  palette = { fill: styles.getPropertyValue("--board-fill").trim(), line: styles.getPropertyValue("--board-line").trim() };
  render();
}

try {
  const savedTheme = localStorage.getItem("puzzle-palace-theme");
  if (["system", "light", "dark"].includes(savedTheme)) get("theme").value = savedTheme;
} catch {
  // Theme switching still works when browser storage is disabled.
}
get("theme").addEventListener("change", () => {
  applyTheme();
  try { localStorage.setItem("puzzle-palace-theme", get("theme").value); } catch {}
});
themePreference.addEventListener("change", applyTheme);
applyTheme();

const soundtrack = get("soundtrack");
const music = get("music");
function updateMusic() {
  music.setAttribute("aria-pressed", String(!soundtrack.paused));
}
soundtrack.addEventListener("play", updateMusic);
soundtrack.addEventListener("pause", updateMusic);
music.addEventListener("click", async () => {
  if (!soundtrack.paused) {
    soundtrack.pause();
    return;
  }
  try {
    await soundtrack.play();
  } catch {
    get("notice").textContent = "Music could not play in this browser.";
  }
});

get("zoomIn").addEventListener("click", () => zoomBy(1.5));
get("zoomOut").addEventListener("click", () => zoomBy(1 / 1.5));
get("fit").addEventListener("click", resetCamera);

void initialize();
