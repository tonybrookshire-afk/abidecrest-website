"use strict";

const $ = id => document.getElementById(id);
const viewer = $("viewer");
const fractal = $("fractal");
const drawing = $("drawing");
const juliaPanel = $("julia-panel");
let juliaCanvas = $("julia-canvas");
const juliaPresets = {
  dendrite: { x: 0, y: 1 },
  rabbit: { x: -0.122561, y: 0.744862 },
  spiral: { x: -0.8, y: 0.156 }
};
let juliaPoint = { ...juliaPresets.spiral };
let juliaGesture = null;
let juliaGpu;
const juliaVisible = () => mode === "mandel" && (tour ? Boolean(tour.julia) : $("julia-toggle").checked);
const motionVisible = () => mode === "curve" && !tour && $("parameter-motion").checked;
let motionPhase = 0;
let motionHistory = 0;
const plot = drawing.getContext("2d");
const soundtrack = $("soundtrack");
const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;
const speeds = [0.25, 0.5, 1, 2, 4];
const minZoom = 0.65;
const maxZoom = 3000;
const sites = [
  { x: -0.58, y: 0, zoom: 1 },
  { x: -0.7453, y: 0.1127, zoom: 32 },
  { x: 0.292, y: 0.014, zoom: 21 },
  { x: -1.7502, y: 0, zoom: 58 }
];
const themes = [
  { field: "#07121c", stroke: "#8ff5dc", warm: "#ffe4a5", grid: "#509187" },
  { field: "#180d17", stroke: "#ff9877", warm: "#ffe1a3", grid: "#a85849" },
  { field: "#0f1229", stroke: "#cfafff", warm: "#a8e5ff", grid: "#7b75b8" }
];
const copy = {
  mandel: ["Mandelbrot set", "Explore the boundary of the set in the complex plane.", "zₙ₊₁ = zₙ² + c"],
  fib: ["Fibonacci spiral", "Follow the growing edge as quarter circles connect across Fibonacci squares.", "Fₙ = Fₙ₋₁ + Fₙ₋₂"],
  curve: ["Parametric curves", "Watch a point trace a path as the parameter t changes.", ""]
};

let mode = "mandel";
let camera = { ...sites[0] };
let progress = reduceMotion ? 1 : 0;
let paused = false;
let dirty = true;
let size = { w: 0, h: 0, dpr: 1 };
let galleryState = null;
let galleryTime = 0;
let tour = null;
let tourFinished = false;
let curveLoop = null;
let frameTime = 0;
const pointers = new Map();
const clamp = (n, min, max) => Math.max(min, Math.min(max, n));
const config = () => ({
  speed: speeds[+$("speed").value],
  detail: +$("details").value,
  count: +$("terms").value,
  n: +$("curve-n").value,
  curve: $("curve-type").value,
  lineColors: $("curve-colors").value,
  runs: +$("curve-runs").value,
  shiftX: +$("curve-shift-x").value,
  shiftY: +$("curve-shift-y").value,
  autoShift: $("curve-auto-shift").checked,
  autoOffset: $("curve-auto-offset").checked,
  angle: +$("curve-angle").value,
  motionPeriod: +$("motion-period").value,
  afterimages: $("afterimages").checked,
  clearAfter: +$("curve-clear-after").value,
  palette: +$("palette").value,
  grid: $("grid").checked
});

function createFractalRenderer(canvas) {
  const gl = canvas.getContext("webgl", { alpha: false, antialias: false, depth: false });
  if (!gl) return null;

  function compile(type, source) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(shader));
    return shader;
  }

  const program = gl.createProgram();
  gl.attachShader(program, compile(gl.VERTEX_SHADER, `
    attribute vec2 point;
    void main() { gl_Position = vec4(point, 0.0, 1.0); }
  `));
  gl.attachShader(program, compile(gl.FRAGMENT_SHADER, `
    precision highp float;
    uniform vec2 resolution, center, juliaSeed;
    uniform float span, palette;
    uniform int limit;
    uniform bool showGrid, isJulia;

    vec3 colors(float n) {
      vec3 deep = vec3(0.025, 0.14, 0.21);
      vec3 middle = vec3(0.12, 0.65, 0.57);
      vec3 bright = vec3(0.97, 0.86, 0.55);
      if (palette > 1.5) {
        deep = vec3(0.09, 0.09, 0.27);
        middle = vec3(0.53, 0.29, 0.77);
        bright = vec3(0.72, 0.91, 1.0);
      } else if (palette > 0.5) {
        deep = vec3(0.19, 0.07, 0.15);
        middle = vec3(0.78, 0.31, 0.24);
        bright = vec3(1.0, 0.85, 0.55);
      }
      float phase = 0.5 + 0.5 * cos(log(n + 1.0) * 3.1 + 2.7);
      float bands = 0.90 + 0.10 * cos(6.28318 * n);
      float glow = 1.0 - exp(-0.055 * n);
      return mix(mix(deep, middle, clamp(0.15 + glow * 0.80 + phase * 0.22, 0.0, 1.0)),
                 bright, pow(phase, 8.0) * (0.32 + 0.57 * glow)) * bands;
    }

    void main() {
      vec2 offset = (gl_FragCoord.xy - 0.5 * resolution) / min(resolution.x, resolution.y);
      vec2 pixel = center + offset * span;
      vec2 c = isJulia ? juliaSeed : pixel;
      vec2 z = isJulia ? pixel : vec2(0.0);
      float n = -1.0;
      float q = (c.x - 0.25) * (c.x - 0.25) + c.y * c.y;
      bool inside = q * (q + c.x - 0.25) < 0.25 * c.y * c.y
                 || dot(c + vec2(1.0, 0.0), c + vec2(1.0, 0.0)) < 0.0625;
      if (isJulia || !inside) {
        for (int i = 0; i < 560; i++) {
          if (i >= limit) break;
          z = vec2(z.x * z.x - z.y * z.y, 2.0 * z.x * z.y) + c;
          float d = dot(z, z);
          if (d > 16.0) {
            n = max(0.0, float(i) + 1.0 - log2(log2(d)));
            break;
          }
        }
      }
      vec3 color = n < 0.0 ? vec3(0.024, 0.046, 0.078) : colors(n);
      float vignette = 1.0 - 0.31 * smoothstep(0.32, 1.1, length(offset));
      color *= vignette;
      if (showGrid) {
        float unit = pow(10.0, floor(log(span * 0.85) / log(10.0)));
        vec2 cell = abs(fract(pixel / unit + 0.5) - 0.5) * unit;
        float pixelSize = span / min(resolution.x, resolution.y);
        float line = 1.0 - smoothstep(0.0, 1.5 * pixelSize, min(cell.x, cell.y));
        color = mix(color, vec3(0.75, 0.92, 1.0), 0.22 * line);
      }
      gl_FragColor = vec4(color, 1.0);
    }
  `));
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(program));
  gl.useProgram(program);
  const buffer = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1,-1, 3,-1, -1,3]), gl.STATIC_DRAW);
  const point = gl.getAttribLocation(program, "point");
  gl.enableVertexAttribArray(point);
  gl.vertexAttribPointer(point, 2, gl.FLOAT, false, 0, 0);
  const u = Object.fromEntries(["resolution", "center", "span", "limit", "palette", "showGrid", "juliaSeed", "isJulia"]
    .map(name => [name, gl.getUniformLocation(program, name)]));

  return (view, width, height, detail, options, seed) => {
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
    gl.viewport(0, 0, width, height);
    gl.uniform2f(u.resolution, width, height);
    gl.uniform2f(u.center, view.x, view.y);
    gl.uniform1f(u.span, 2.65 / view.zoom);
    gl.uniform1i(u.limit, detail);
    gl.uniform1f(u.palette, options.palette);
    gl.uniform1i(u.showGrid, Number(options.grid));
    gl.uniform1i(u.isJulia, Number(Boolean(seed)));
    gl.uniform2f(u.juliaSeed, seed?.x ?? 0, seed?.y ?? 0);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  };
}

let renderGpu;
let fallback;
function useFallback() {
  renderGpu = null;
  if (fallback) return;
  fallback = document.createElement("canvas");
  fallback.setAttribute("aria-label", "Live Mandelbrot rendering");
  fallback.className = "mandel-fallback";
  fractal.before(fallback);
  fractal.style.opacity = "0";
  fallback.hidden = mode !== "mandel";
  dirty = true;
}
try { renderGpu = createFractalRenderer(fractal); }
catch (error) { console.warn("WebGL renderer unavailable", error); }
if (!renderGpu) useFallback();
fractal.addEventListener("webglcontextlost", event => {
  event.preventDefault();
  useFallback();
});

const cpuColors = [
  [[6,36,54],[31,166,145],[247,219,140]],
  [[48,18,38],[199,79,61],[255,217,140]],
  [[23,23,69],[135,74,196],[184,232,255]]
];
function renderCpu(canvas, view, width, height, limit, options, seed) {
  const context = canvas.getContext("2d", { alpha: false });
  canvas.width = width;
  canvas.height = height;
  const image = context.createImageData(width, height);
  const unit = (2.65 / view.zoom) / Math.min(width, height);
  const gridUnit = 10 ** Math.floor(Math.log10(2.65 * 0.85 / view.zoom));
  const colors = cpuColors[options.palette];
  for (let row = 0; row < height; row++) {
    const cy = view.y + (height / 2 - row - 0.5) * unit;
    for (let col = 0; col < width; col++) {
      const cx = view.x + (col + 0.5 - width / 2) * unit;
      const q = (cx - 0.25) ** 2 + cy * cy;
      let n = -1;
      if (seed || q * (q + cx - 0.25) >= 0.25 * cy * cy && (cx + 1) ** 2 + cy * cy >= 0.0625) {
        let x = seed ? cx : 0;
        let y = seed ? cy : 0;
        for (let i = 0; i < limit; i++) {
          const nextX = x * x - y * y + (seed?.x ?? cx);
          y = 2 * x * y + (seed?.y ?? cy);
          x = nextX;
          const d = x * x + y * y;
          if (d > 16) {
            n = Math.max(0, i + 1 - Math.log2(Math.log2(d)));
            break;
          }
        }
      }
      const pixel = 4 * (row * width + col);
      const phase = 0.5 + 0.5 * Math.cos(Math.log(n + 1) * 3.1 + 2.7);
      const glow = 1 - Math.exp(-0.055 * n);
      const middle = clamp(0.15 + glow * 0.8 + phase * 0.22, 0, 1);
      const bright = phase ** 8 * (0.32 + 0.57 * glow);
      const gridLine = options.grid && Math.min(
        Math.abs(cx - Math.round(cx / gridUnit) * gridUnit),
        Math.abs(cy - Math.round(cy / gridUnit) * gridUnit)
      ) < unit;
      for (let channel = 0; channel < 3; channel++) {
        const band = colors[0][channel] * (1 - middle) + colors[1][channel] * middle;
        const value = n < 0 ? [6,12,20][channel] : band * (1 - bright) + colors[2][channel] * bright;
        image.data[pixel + channel] = gridLine ? value * 0.78 + 47 : value;
      }
      image.data[pixel + 3] = 255;
    }
  }
  context.putImageData(image, 0, 0);
}

function replaceJuliaCanvas() {
  const replacement = juliaCanvas.cloneNode(false);
  juliaCanvas.replaceWith(replacement);
  juliaCanvas = replacement;
  juliaGpu = null;
  dirty = true;
}

function renderJulia(detail, options) {
  if (juliaGpu === undefined) {
    try { juliaGpu = createFractalRenderer(juliaCanvas); }
    catch (error) {
      console.warn("Julia WebGL renderer unavailable", error);
      replaceJuliaCanvas();
    }
    juliaCanvas.addEventListener("webglcontextlost", event => {
      event.preventDefault();
      replaceJuliaCanvas();
    }, { once: true });
  }
  const w = juliaPanel.clientWidth;
  const h = juliaPanel.clientHeight;
  if (!w || !h) return;
  const seed = tour?.julia ? juliaPresets[tour.julia] : juliaPoint;
  const dragging = juliaGesture?.marker;
  const budget = juliaGpu ? (dragging ? 165000 : 520000) : (dragging ? 52000 : 110000);
  const scale = Math.min(size.dpr, Math.sqrt(budget / (w * h)));
  const args = [{ x: 0, y: 0, zoom: 0.76 }, Math.max(1, Math.round(w * scale)),
    Math.max(1, Math.round(h * scale)), dragging ? Math.min(detail, 140) : detail, options, seed];
  if (juliaGpu) juliaGpu(...args);
  else renderCpu(juliaCanvas, ...args);

  const marker = $("julia-marker");
  const unit = 2.65 / (camera.zoom * Math.min(fractal.clientWidth, fractal.clientHeight));
  const x = fractal.clientWidth / 2 + (seed.x - camera.x) / unit;
  const y = fractal.clientHeight / 2 - (seed.y - camera.y) / unit;
  marker.hidden = x < 8 || x > fractal.clientWidth - 8 || y < 8 || y > fractal.clientHeight - 8;
  marker.style.left = `${x}px`;
  marker.style.top = `${y}px`;
  $("julia-caption").textContent = `Julia · c = ${seed.x.toFixed(4)} ${seed.y < 0 ? "−" : "+"} ${Math.abs(seed.y).toFixed(4)}i`;
}

function setJuliaPoint(x, y, preset = "custom") {
  juliaPoint = { x: clamp(x, -4, 4), y: clamp(y, -4, 4) };
  $("julia-real").value = Number(juliaPoint.x.toFixed(6));
  $("julia-imaginary").value = Number(juliaPoint.y.toFixed(6));
  $("julia-preset").value = preset;
  dirty = true;
}

function drawGrid(w, h, color) {
  plot.save();
  plot.strokeStyle = color;
  plot.globalAlpha = 0.24;
  plot.lineWidth = 1;
  plot.beginPath();
  for (let x = w / 2 % 28; x < w; x += 28) {
    plot.moveTo(x, 0);
    plot.lineTo(x, h);
  }
  for (let y = h / 2 % 28; y < h; y += 28) {
    plot.moveTo(0, y);
    plot.lineTo(w, y);
  }
  plot.stroke();
  plot.restore();
}

function fibonacciSquares(count) {
  const squares = [{ x: 0n, y: 0n, side: 1n, cx: 1n, cy: 1n, angle: Math.PI }];
  const bounds = { left: 0n, right: 1n, top: 0n, bottom: 1n };
  let previous = 1n;
  let side = 1n;
  for (let i = 1; i < count; i++) {
    const { left, right, top, bottom } = bounds;
    const angle = ((i + 2) % 4) * Math.PI / 2;
    const direction = (i - 1) % 4;
    if (direction === 0) {
      squares.push({ x: right, y: top, side, cx: right, cy: bottom, angle });
      bounds.right += side;
    } else if (direction === 1) {
      squares.push({ x: left, y: bottom, side, cx: left, cy: bottom, angle });
      bounds.bottom += side;
    } else if (direction === 2) {
      squares.push({ x: left - side, y: top, side, cx: left, cy: top, angle });
      bounds.left -= side;
    } else {
      squares.push({ x: left, y: top - side, side, cx: right, cy: top, angle });
      bounds.top -= side;
    }
    [previous, side] = [side, previous + side];
  }
  return squares.map(square => ({ ...square, label: square.side.toLocaleString("en-US") }));
}

const fibonacciGeometry = fibonacciSquares(Number($("terms").max));

function drawFibonacci(w, h, options, theme) {
  const step = Math.min(options.count - 1, Math.floor(progress * options.count));
  const current = fibonacciGeometry[step];
  const drawn = progress === 1 ? 1 : progress * options.count - step;
  const pad = Math.min(w, h) * 0.14;

  // Subtract the local origin before converting exact coordinates into canvas numbers.
  const localX = x => Number(x - current.cx);
  const localY = y => Number(y - current.cy);

  function framing(last) {
    const recent = fibonacciGeometry.slice(Math.max(0, last - 4), last + 1);
    const left = Math.min(...recent.map(square => localX(square.x)));
    const right = Math.max(...recent.map(square => localX(square.x + square.side)));
    const top = Math.min(...recent.map(square => localY(square.y)));
    const bottom = Math.max(...recent.map(square => localY(square.y + square.side)));
    return {
      x: (left + right) / 2,
      y: (top + bottom) / 2,
      scale: Math.min((w - 2 * pad) / (right - left), (h - 2 * pad) / (bottom - top))
    };
  }

  const start = framing(step);
  const end = framing(Math.min(step + 1, options.count - 1));
  const focus = drawn * drawn * (3 - 2 * drawn);
  const centerX = start.x + (end.x - start.x) * focus;
  const centerY = start.y + (end.y - start.y) * focus;
  const scale = start.scale * (end.scale / start.scale) ** focus;
  const viewX = x => w / 2 + (localX(x) - centerX) * scale;
  const viewY = y => h / 2 + (localY(y) - centerY) * scale;
  const visible = fibonacciGeometry.slice(0, step + 1).filter(square => Number(square.side) * scale >= 1);

  plot.save();
  plot.lineWidth = 1;
  plot.textAlign = "center";
  plot.textBaseline = "middle";
  for (const [index, square] of visible.entries()) {
    const x = viewX(square.x);
    const y = viewY(square.y);
    const side = Number(square.side) * scale;
    plot.globalAlpha = 0.1 + (index % 3) * 0.04;
    plot.fillStyle = theme.stroke;
    plot.fillRect(x, y, side, side);
    plot.globalAlpha = 0.48;
    plot.strokeStyle = theme.grid;
    plot.strokeRect(x, y, side, side);
    if ($("labels").checked && side > 24) {
      plot.font = `${Math.min(16, side * 0.34)}px ui-monospace, monospace`;
      if (plot.measureText(square.label).width + 10 <= side) {
        plot.globalAlpha = 0.88;
        plot.fillStyle = theme.stroke;
        plot.fillText(square.label, x + side / 2, y + side / 2);
      }
    }
  }

  plot.globalAlpha = 1;
  plot.strokeStyle = theme.warm;
  plot.lineWidth = 2.4;
  plot.lineCap = "round";
  plot.beginPath();
  for (const square of visible) {
    const sweep = square === current ? drawn : 1;
    plot.arc(viewX(square.cx), viewY(square.cy), Number(square.side) * scale,
      square.angle, square.angle + Math.PI / 2 * sweep);
  }
  plot.stroke();
  const tip = current.angle + Math.PI / 2 * drawn;
  const radius = Number(current.side) * scale;
  plot.beginPath();
  plot.fillStyle = theme.warm;
  plot.arc(viewX(current.cx) + radius * Math.cos(tip),
    viewY(current.cy) + radius * Math.sin(tip), 3.1, 0, 2 * Math.PI);
  plot.fill();
  plot.restore();
  return step;
}

const curveHues = [160, 24, 265];

function drawCurve(w, h, options, theme) {
  const { points, left, right, bottom, top } = sampleCurve(options.curve, options.n);
  const curveWidth = right - left;
  const curveHeight = top - bottom;
  const runs = curveLoop ? options.clearAfter : options.runs;
  const shift = !curveLoop || options.autoShift;
  const stepX = shift ? curveWidth * options.shiftX / 100 : 0;
  const stepY = shift ? curveHeight * options.shiftY / 100 : 0;
  const rotating = curveLoop && options.autoOffset;
  const diameter = Math.hypot(curveWidth, curveHeight);
  const width = (rotating ? diameter : curveWidth) + Math.abs(stepX) * (runs - 1);
  const height = (rotating ? diameter : curveHeight) + Math.abs(stepY) * (runs - 1);
  const scale = 0.79 * Math.min(w / width, h / height);
  const centerX = (left + right) / 2;
  const centerY = (bottom + top) / 2;
  const active = curveLoop
    ? Math.min(curveLoop.completed, runs - 1)
    : Math.min(runs - 1, Math.floor(progress * runs));
  const trace = curveLoop || progress === 1 ? progress : progress * runs - active;
  const sampleCount = points.length - 1;
  const colorChunk = Math.ceil(sampleCount / 52);
  const hue = curveHues[options.palette];

  plot.save();
  plot.lineWidth = 1.65;
  plot.lineCap = "round";
  plot.lineJoin = "round";
  for (let run = 0; run <= active; run++) {
    const offset = run - (runs - 1) / 2;
    const radians = rotating ? run * options.angle * Math.PI / 180 : 0;
    const cos = Math.cos(radians);
    const sin = Math.sin(radians);
    const viewX = w / 2 + offset * stepX * scale;
    const viewY = h / 2 - offset * stepY * scale;
    const project = ([x, y]) => [
      viewX + ((x - centerX) * cos - (y - centerY) * sin) * scale,
      viewY - ((x - centerX) * sin + (y - centerY) * cos) * scale
    ];
    const position = (run === active ? trace : 1) * sampleCount;
    const last = Math.floor(position);
    const [x, y] = points[last];
    const [nextX, nextY] = points[Math.min(last + 1, sampleCount)];
    const tipX = x + (nextX - x) * (position - last);
    const tipY = y + (nextY - y) * (position - last);
    const runHue = hue + run * 55;
    const solid = options.lineColors === "runs" ? `hsl(${runHue} 86% 72%)` : theme.stroke;
    const spectrum = options.lineColors === "spectrum";
    const chunkSize = spectrum ? colorChunk : sampleCount;

    plot.globalAlpha = run === active ? 1 : 0.76;
    plot.shadowColor = solid;
    plot.shadowBlur = runs === 1 && !spectrum ? 11 : 0;
    for (let first = 0; first < position; first += chunkSize) {
      const end = Math.min(last, first + chunkSize);
      plot.beginPath();
      plot.moveTo(...project(points[first]));
      for (let i = first + 1; i <= end; i++) plot.lineTo(...project(points[i]));
      if (end === last && position < first + chunkSize) plot.lineTo(...project([tipX, tipY]));
      plot.strokeStyle = spectrum
        ? `hsl(${runHue + 360 * first / sampleCount} 88% 72%)`
        : solid;
      plot.stroke();
    }

    if (run === active) {
      plot.shadowBlur = 0;
      plot.beginPath();
      plot.arc(...project([tipX, tipY]), 3.1, 0, TAU);
      plot.fillStyle = theme.warm;
      plot.fill();
    }
  }
  plot.restore();
  return { active, trace, runs };
}

function resize() {
  const rect = viewer.getBoundingClientRect();
  size = { w: Math.round(rect.width), h: Math.round(rect.height), dpr: Math.min(devicePixelRatio || 1, 1.65) };
  dirty = true;
}
new ResizeObserver(resize).observe(viewer);

function formatCoordinate(number) {
  return number.toFixed(camera.zoom > 100 ? 7 : 5);
}

function updateLabels() {
  const [title, description, formula] = copy[mode];
  const { curve, n } = config();
  const definition = CURVES[curve];
  $("plot-title").textContent = mode === "curve" ? definition.name : juliaVisible() ? "Mandelbrot and Julia" : title;
  $("plot-description").textContent = juliaVisible() ? "Choose a point in the Mandelbrot plane to see its Julia set." : description;
  $("equation").textContent = motionVisible() ? MOTION_FORMULAS[curve](n)
    : mode === "curve" ? definition.equation(n) : formula;
  $("curve-parameter").hidden = !definition.parameter || (motionVisible() && ["limacon", "ellipse", "superellipse"].includes(curve));
  $("curve-n-label").textContent = definition.parameter ?? "";
  $("zoom-tools").hidden = mode !== "mandel";
  $("zoom-readout").hidden = mode !== "mandel";
  $("measure").hidden = mode === "mandel";
  $("reset").hidden = mode !== "mandel";
  $("hint").hidden = mode !== "mandel" || Boolean(tour);
  $("hint").textContent = juliaVisible() ? "Tap the plane or drag the marker to change c" : "Drag to pan · Scroll or pinch to zoom";
  viewer.classList.toggle("julia-pair", juliaVisible());
  juliaPanel.hidden = !juliaVisible();
  $("mandel-caption").hidden = !juliaVisible();
  $("julia-marker").hidden = !juliaVisible();
  $("julia-toggle").disabled = Boolean(tour);
  $("julia-settings").hidden = !$("julia-toggle").checked || Boolean(tour);
  $("fractal-options").hidden = mode !== "mandel";
  $("fib-options").hidden = mode !== "fib";
  $("curve-options").hidden = mode !== "curve";
  fractal.hidden = mode !== "mandel";
  if (fallback) fallback.hidden = mode !== "mandel";
  drawing.hidden = mode === "mandel";
  drawing.setAttribute("aria-label", $("plot-title").textContent);
  for (const button of document.querySelectorAll(".mode")) {
    const selected = button.dataset.mode === mode;
    button.classList.toggle("active", selected);
    button.setAttribute("aria-pressed", selected);
  }
}

function render(options) {
  if (size.w < 2 || size.h < 2) return;
  const { w, h, dpr } = size;
  if (mode === "mandel") {
    const detail = Math.min(options.detail, 18 + Math.round((options.detail - 18) * progress));
    const fw = fractal.clientWidth;
    const fh = fractal.clientHeight;
    const quality = pointers.size || galleryState ? 0.54 : 0.36 + 0.64 * progress;
    const ratio = Math.min(dpr, Math.sqrt(1650000 / (fw * fh))) * quality;
    if (renderGpu) {
      renderGpu(camera, Math.max(1, Math.round(fw * ratio)), Math.max(1, Math.round(fh * ratio)), detail, options);
    } else {
      const cpuRatio = Math.min(ratio, Math.sqrt((galleryState ? 85000 : 220000) / (fw * fh)));
      renderCpu(fallback, camera, Math.max(1, Math.round(fw * cpuRatio)), Math.max(1, Math.round(fh * cpuRatio)), detail, options);
    }
    if (juliaVisible()) renderJulia(detail, options);
    const atMaxZoom = camera.zoom >= maxZoom;
    const zoom = camera.zoom.toLocaleString("en-US", {
      minimumFractionDigits: camera.zoom < 100 ? 2 : 0,
      maximumFractionDigits: 2
    });
    $("zoom-readout").textContent = atMaxZoom ? `${zoom}× · max zoom` : `${zoom}× zoom`;
    $("coordinates").textContent = `Center ${formatCoordinate(camera.x)} ${camera.y < 0 ? "−" : "+"} ${formatCoordinate(Math.abs(camera.y))}i · ${detail} iterations · ${renderGpu ? "GPU" : "CPU"}`;
    $("zoom-in").disabled = atMaxZoom;
    $("zoom-out").disabled = camera.zoom <= minZoom;
  } else {
    const width = Math.round(w * dpr);
    const height = Math.round(h * dpr);
    if (drawing.width !== width || drawing.height !== height) {
      drawing.width = width;
      drawing.height = height;
    }
    plot.setTransform(dpr, 0, 0, dpr, 0, 0);
    const theme = themes[options.palette];
    plot.fillStyle = theme.field;
    plot.fillRect(0, 0, w, h);
    if (options.grid) drawGrid(w, h, theme.grid);
    if (mode === "fib") {
      const step = drawFibonacci(w, h, options, theme);
      const current = fibonacciGeometry[step];
      const ratio = step > 0
        ? ` · Side ratio ${(Number(current.side) / Number(fibonacciGeometry[step - 1].side)).toFixed(5)}`
        : "";
      $("measure").textContent = `${step + 1} / ${options.count} squares`;
      $("coordinates").textContent = `F(${step + 1}) = ${current.label}${ratio}`;
    } else if (motionVisible()) {
      const label = drawParameterMotion(plot, w, h, options, theme, motionPhase, motionHistory, progress);
      $("measure").textContent = label;
      $("coordinates").textContent = `${label} · ${options.motionPeriod}-second sweep`;
    } else {
      const { active, trace, runs } = drawCurve(w, h, options, theme);
      const runLabel = runs > 1 ? `Run ${active + 1}/${runs} · ` : "";
      $("measure").textContent = `${runLabel}${Math.round(trace * 100)}% traced`;
      const pi = Math.round(sampleCurve(options.curve, options.n).end / Math.PI);
      $("coordinates").textContent = `t from 0 to ${pi === 1 ? "" : pi}π radians`;
    }
  }
  if (curveLoop && progress >= 1) curveLoop.ready = true;
  $("pause").disabled = curveLoop?.stopped || (progress >= 1 && !paused && !tour && !curveLoop && !motionVisible());
  $("progress").value = progress;
  $("progress-label").value = curveLoop?.stopped ? "Stopped"
    : paused ? "Paused" : curveLoop ? "Continuous" : motionVisible() ? "Animating" : progress >= 1 ? "Complete" : "Building";
  if (tour && progress >= 1) tour.ready = true;
  updateTourStatus();
}

function setPause(value) {
  paused = value;
  $("pause").setAttribute("aria-pressed", String(value));
  updateGalleryPause();
  $("pause").innerHTML = value ? '<span aria-hidden="true">▶</span> Resume' : '<span aria-hidden="true">Ⅱ</span> Pause';
  dirty = true;
}
function restart(animate = true) {
  motionPhase = 0;
  motionHistory = 0;
  if (curveLoop?.stopped) curveLoop = null;
  if (curveLoop) {
    resetCurveLoop();
    return;
  }
  if (tour) {
    tour.elapsed = 0;
    tour.ready = false;
  }
  progress = animate ? 0 : 1;
  setPause(false);
}
function resetMandel(index) {
  camera = { ...sites[index] };
  $("location").value = String(index);
  restart(!reduceMotion);
}
function updateControls() {
  const { speed, detail, count, n, runs, shiftX, shiftY } = config();
  $("speed-value").value = `${speed}×`;
  $("details-value").value = detail;
  $("terms-value").value = count;
  $("curve-value").value = n;
  $("curve-runs-value").value = runs;
  const looping = $("curve-loop").checked;
  const motion = motionVisible();
  $("motion-options").hidden = !motion;
  $("motion-period-value").value = `${$("motion-period").value} s`;
  $("curve-loop-label").hidden = motion;
  viewer.classList.toggle("motion-view", motion);
  $("curve-runs-field").hidden = looping || motion;
  $("curve-loop-options").hidden = !looping;
  $("curve-angle-field").hidden = !$("curve-auto-offset").checked;
  $("curve-shifts").hidden = motion || (looping ? !$("curve-auto-shift").checked : runs === 1);
  $("curve-angle-value").value = `${$("curve-angle").value}°`;
  $("curve-clear-after-value").value = $("curve-clear-after").value;
  updateCurveLoopControls();
  const signedPercent = new Intl.NumberFormat("en-US", { style: "percent", signDisplay: "exceptZero" });
  $("curve-shift-x-value").value = signedPercent.format(shiftX / 100);
  $("curve-shift-y-value").value = signedPercent.format(shiftY / 100);
  updateLabels();
  dirty = true;
}

for (const button of document.querySelectorAll(".mode")) {
  button.addEventListener("click", () => {
    stopTour();
    mode = button.dataset.mode;
    if (mode !== "curve") discardCurveLoop();
    updateControls();
    restart(!reduceMotion);
  });
}
for (const id of [
  "speed", "details", "terms", "curve-n", "curve-type", "curve-colors", "curve-runs",
  "curve-shift-x", "curve-shift-y", "curve-auto-shift", "curve-auto-offset", "curve-angle",
  "curve-clear-after", "julia-toggle", "motion-period", "afterimages", "palette", "grid", "labels"
]) {
  $(id).addEventListener("input", () => {
    if (id === "curve-type") stopTour();
    updateControls();
    if (id === "curve-clear-after" && curveLoop?.completed >= +$("curve-clear-after").value) resetCurveLoop();
    if (["terms", "curve-n", "curve-type"].includes(id)) restart(!reduceMotion);
  });
}
$("julia-preset").addEventListener("change", () => {
  const name = $("julia-preset").value;
  const point = juliaPresets[name];
  if (point) setJuliaPoint(point.x, point.y, name);
});
for (const id of ["julia-real", "julia-imaginary"]) {
  $(id).addEventListener("change", () => {
    const x = $("julia-real").valueAsNumber;
    const y = $("julia-imaginary").valueAsNumber;
    setJuliaPoint(Number.isFinite(x) ? x : juliaPoint.x, Number.isFinite(y) ? y : juliaPoint.y);
  });
}
$("parameter-motion").addEventListener("change", () => {
  if ($("parameter-motion").checked) {
    stopTour();
    discardCurveLoop();
  }
  updateControls();
  restart(!reduceMotion);
});
$("location").addEventListener("change", () => {
  stopTour();
  resetMandel(+$("location").value);
});
$("reset").addEventListener("click", () => {
  stopTour();
  resetMandel(0);
});
$("replay").addEventListener("click", () => {
  tourFinished = false;
  restart();
});
$("pause").addEventListener("click", () => {
  setPause(!paused);
});

const allCurves = Object.keys(CURVES).map(curve => ({ mode: "curve", curve, title: CURVES[curve].name }));
for (const entry of allCurves) $("curve-type").add(new Option(entry.title, entry.curve));

function tourEntries(scope) {
  if (scope === "curves") return allCurves;
  const fractals = Array.from($("location").options, (option, location) => ({
    mode: "mandel", location, title: option.textContent
  }));
  const julias = [...$("julia-preset").options]
    .filter(option => option.value in juliaPresets)
    .map(option => ({ mode: "mandel", location: 0, julia: option.value, title: `Julia · ${option.textContent}` }));
  return [...fractals, ...julias, { mode: "fib", title: "Fibonacci spiral" }, ...allCurves];
}

function showTourEntry() {
  const entry = tour.entries[tour.index % tour.entries.length];
  mode = entry.mode;
  tour.julia = entry.julia;
  if (mode === "mandel") {
    camera = { ...sites[entry.location] };
    $("location").value = String(entry.location);
  }
  if (mode === "curve") $("curve-type").value = entry.curve;
  updateControls();
  restart(!reduceMotion);
}

function updateTourStatus() {
  const action = tour ? "Stop tour" : "Start tour";
  if ($("tour-toggle").textContent !== action) $("tour-toggle").textContent = action;
  $("tour-scope").disabled = Boolean(tour);
  $("tour-passes").disabled = Boolean(tour);
  $("tour-status").hidden = !tour && !tourFinished;
  $("gallery-tour").hidden = !galleryState?.continuesTour || (!tour && !tourFinished);
  updateGalleryPause();
  if (!tour) {
    if (tourFinished) {
      $("tour-status").textContent = "Tour complete";
      $("gallery-tour-status").textContent = "Tour complete";
    }
    return;
  }
  const total = tour.entries.length;
  const index = tour.index % total;
  const pass = Math.floor(tour.index / total) + 1;
  const remaining = Math.ceil(Math.max(0, +$("tour-hold").value - tour.elapsed));
  const stage = paused ? "Paused" : progress < 1 ? "Drawing" : `Holding · ${remaining} s`;
  const status = `Pass ${pass} of ${tour.passes} · Graphic ${index + 1} of ${total} · ${stage}`;
  if ($("tour-status").textContent !== status) $("tour-status").textContent = status;
  const title = tour.entries[index].title;
  if ($("gallery-tour-title").textContent !== title) $("gallery-tour-title").textContent = title;
  if ($("gallery-tour-status").textContent !== status) $("gallery-tour-status").textContent = status;
}

function stopTour(finished = false) {
  tour = null;
  tourFinished = finished;
  updateLabels();
  setPause(false);
  updateTourStatus();
}

function advanceTour(seconds) {
  if (!tour?.ready || paused) return;
  tour.elapsed += seconds;
  if (tour.elapsed >= +$("tour-hold").value) {
    tour.index++;
    if (tour.index >= tour.entries.length * tour.passes) stopTour(true);
    else showTourEntry();
  }
  updateTourStatus();
}

$("tour-toggle").addEventListener("click", () => {
  if (tour) {
    stopTour();
    return;
  }
  tourFinished = false;
  discardCurveLoop();
  $("parameter-motion").checked = false;
  tour = {
    entries: tourEntries($("tour-scope").value),
    passes: +$("tour-passes").value,
    index: 0,
    elapsed: 0,
    ready: false
  };
  showTourEntry();
  updateTourStatus();
});
$("tour-hold").addEventListener("input", () => {
  $("tour-hold-value").value = `${$("tour-hold").value} s`;
  updateTourStatus();
});
$("tour-passes").addEventListener("input", () => {
  $("tour-passes-value").value = $("tour-passes").value;
});
$("gallery-pause").addEventListener("click", () => setPause(!paused));

function updateGalleryPause() {
  const continuous = Boolean(galleryState?.continuesLoop && curveLoop && !curveLoop.stopped);
  const action = paused ? "Resume" : "Pause";
  const control = $("gallery-pause");
  const motion = galleryState?.continuesMotion;
  const label = continuous || motion ? `${action} graphing` : `${action} tour`;
  if (control.textContent !== label) control.textContent = label;
  control.hidden = !continuous && !motion && (!galleryState?.continuesTour || !tour);
}

function updateCurveLoopControls() {
  const running = Boolean(curveLoop && !curveLoop.stopped);
  $("curve-clear").hidden = !running;
  $("curve-stop").hidden = !running;
  $("gallery-clear").hidden = !running || !galleryState?.continuesLoop;
  $("gallery-stop").hidden = !running || !galleryState?.continuesLoop;
  viewer.classList.toggle("continuous-view", Boolean(galleryState?.continuesLoop && curveLoop));
  updateGalleryPause();
}

function discardCurveLoop() {
  curveLoop = null;
  $("curve-loop").checked = false;
  updateCurveLoopControls();
}

function resetCurveLoop() {
  curveLoop = { completed: 0, ready: false, hold: 0, stopped: false };
  progress = 0;
  frameTime = 0;
  setPause(false);
}

function stopCurveLoop() {
  curveLoop.stopped = true;
  $("curve-loop").checked = false;
  setPause(false);
  updateControls();
  if (galleryState?.continuesLoop) $("gallery-exit").focus();
  else $("curve-loop").focus();
}

function advanceCurveLoop(delta, clearAfter) {
  if (!curveLoop?.ready || curveLoop.stopped || paused) return;
  const clear = curveLoop.completed + 1 >= clearAfter;
  curveLoop.hold += delta;
  if (curveLoop.hold < (clear ? 0.8 : 0.12)) return;
  curveLoop.completed = clear ? 0 : curveLoop.completed + 1;
  curveLoop.ready = false;
  curveLoop.hold = 0;
  progress = 0;
  dirty = true;
}

$("curve-loop").addEventListener("change", () => {
  if ($("curve-loop").checked) {
    stopTour();
    resetCurveLoop();
    updateControls();
  } else {
    stopCurveLoop();
  }
});
for (const id of ["curve-clear", "gallery-clear"]) $(id).addEventListener("click", resetCurveLoop);
for (const id of ["curve-stop", "gallery-stop"]) $(id).addEventListener("click", stopCurveLoop);

function offset(clientX, clientY) {
  const rect = fractal.getBoundingClientRect();
  return { x: clientX - rect.left - rect.width / 2, y: clientY - rect.top - rect.height / 2 };
}
function zoomAt(factor, anchor = { x: 0, y: 0 }, moved = anchor) {
  const next = clamp(camera.zoom * factor, minZoom, maxZoom);
  const base = 2.65 / Math.min(fractal.clientWidth, fractal.clientHeight);
  camera.x += (anchor.x / camera.zoom - moved.x / next) * base;
  camera.y -= (anchor.y / camera.zoom - moved.y / next) * base;
  camera.zoom = next;
  dirty = true;
}
$("zoom-out").addEventListener("click", () => zoomAt(1 / 1.6));
$("zoom-in").addEventListener("click", () => zoomAt(1.6));
fractal.addEventListener("wheel", event => {
  if (galleryState) return;
  event.preventDefault();
  const delta = event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? size.h : 1);
  zoomAt(Math.exp(clamp(-delta * 0.002, -1, 1)), offset(event.clientX, event.clientY));
}, { passive: false });
fractal.addEventListener("dblclick", event => {
  if (!galleryState && !juliaVisible()) zoomAt(2, offset(event.clientX, event.clientY));
});
fractal.addEventListener("pointerdown", event => {
  if ((galleryState && !juliaVisible()) || event.button !== 0 || pointers.size >= 2) return;
  const start = offset(event.clientX, event.clientY);
  fractal.setPointerCapture(event.pointerId);
  if (juliaVisible() && !tour && !pointers.size) {
    const unit = 2.65 / (camera.zoom * Math.min(fractal.clientWidth, fractal.clientHeight));
    const distance = Math.hypot(start.x - (juliaPoint.x - camera.x) / unit, start.y + (juliaPoint.y - camera.y) / unit);
    juliaGesture = { id: event.pointerId, start, marker: distance <= 20, moved: false };
  } else {
    juliaGesture = null;
  }
  pointers.set(event.pointerId, start);
});
fractal.addEventListener("pointermove", event => {
  const before = pointers.get(event.pointerId);
  if (!before) return;
  const after = offset(event.clientX, event.clientY);
  pointers.set(event.pointerId, after);
  if (juliaGesture?.id === event.pointerId) {
    const start = juliaGesture.start;
    juliaGesture.moved ||= Math.hypot(after.x - start.x, after.y - start.y) > 5;
    if (juliaGesture.marker) {
      selectJuliaAt(after);
      return;
    }
    if (!juliaGesture.moved) return;
  }
  if (pointers.size === 1) {
    zoomAt(1, before, after);
  } else {
    const other = [...pointers.entries()].find(([id]) => id !== event.pointerId)[1];
    const distance = p => Math.hypot(p.x - other.x, p.y - other.y);
    const center = p => ({ x: (p.x + other.x) / 2, y: (p.y + other.y) / 2 });
    zoomAt(Math.max(1, distance(after)) / Math.max(1, distance(before)), center(before), center(after));
  }
});
function selectJuliaAt(point) {
  const unit = 2.65 / (camera.zoom * Math.min(fractal.clientWidth, fractal.clientHeight));
  setJuliaPoint(camera.x + point.x * unit, camera.y - point.y * unit);
}
for (const type of ["pointerup", "pointercancel", "lostpointercapture"]) {
  fractal.addEventListener(type, event => {
    if (juliaGesture?.id === event.pointerId) {
      if (type === "pointerup" && !juliaGesture.moved && !juliaGesture.marker) selectJuliaAt(juliaGesture.start);
      juliaGesture = null;
    }
    if (pointers.delete(event.pointerId)) dirty = true;
  });
}

const galleryInert = [...document.querySelectorAll(".masthead, .sidebar, .plot-heading, .transport, .tour-status, .plot-footer")];
$("gallery").addEventListener("click", () => {
  galleryState = { camera: { ...camera }, progress, paused, continuesTour: Boolean(tour), continuesLoop: Boolean(curveLoop), continuesMotion: motionVisible() };
  galleryTime = 0;
  document.body.classList.add("gallery");
  for (const element of galleryInert) element.inert = true;
  $("gallery-exit").hidden = false;
  $("gallery-exit").focus();
  if (viewer.requestFullscreen) viewer.requestFullscreen().catch(() => {});
  if (!tour && !curveLoop && !motionVisible()) restart(!reduceMotion);
  updateCurveLoopControls();
  updateTourStatus();
});
function exitGallery() {
  if (!galleryState) return;
  if (!galleryState.continuesTour && !galleryState.continuesLoop && !galleryState.continuesMotion) ({ camera, progress, paused } = galleryState);
  galleryState = null;
  document.body.classList.remove("gallery");
  for (const element of galleryInert) element.inert = false;
  $("gallery-exit").hidden = true;
  if (document.fullscreenElement === viewer) document.exitFullscreen().catch(() => {});
  $("gallery").focus();
  updateCurveLoopControls();
  setPause(paused);
  updateTourStatus();
}
$("gallery-exit").addEventListener("click", exitGallery);
document.addEventListener("fullscreenchange", () => {
  if (!document.fullscreenElement) exitGallery();
});
document.addEventListener("keydown", event => {
  if (event.key === "Escape" && galleryState) exitGallery();
});
$("music").addEventListener("click", async () => {
  if (!soundtrack.paused) {
    soundtrack.pause();
    return;
  }
  try {
    soundtrack.volume = 0.7;
    await soundtrack.play();
  } catch {
    $("music").lastElementChild.textContent = "Audio unavailable";
  }
});
for (const event of ["play", "pause"]) {
  soundtrack.addEventListener(event, () => {
    $("music").setAttribute("aria-pressed", String(!soundtrack.paused));
    $("music").lastElementChild.textContent = soundtrack.paused ? "Music" : "Music on";
  });
}

let lastRender = 0;
function animate(now) {
  const delta = frameTime ? Math.max(0, (now - frameTime) / 1000) : 0;
  frameTime = now;
  advanceTour(delta);
  const options = config();
  advanceCurveLoop(delta, options.clearAfter);
  const duration = { mandel: 3.4, fib: Math.max(8, options.count * 0.66), curve: motionVisible() ? 3 : curveLoop ? 8 : 8 + (options.runs - 1) * 2 }[mode];
  if (galleryState && !galleryState.continuesTour && !galleryState.continuesLoop && !galleryState.continuesMotion && !juliaVisible() && !reduceMotion) {
    galleryTime += delta;
    if (mode === "mandel") {
      const segment = 20;
      const target = sites[1 + Math.floor(galleryTime / segment) % (sites.length - 1)];
      const phase = galleryTime % segment / segment;
      const blend = 0.5 - 0.5 * Math.cos(2 * Math.PI * phase);
      camera = {
        x: sites[0].x + (target.x - sites[0].x) * blend,
        y: sites[0].y + (target.y - sites[0].y) * blend,
        zoom: Math.exp(Math.log(target.zoom) * blend)
      };
      dirty = true;
    } else if (galleryTime >= duration / options.speed + 6) {
      galleryTime = 0;
      progress = 0;
    }
  }
  if (!paused && !curveLoop?.stopped && progress < 1) {
    progress = Math.min(1, progress + delta * options.speed / duration);
    dirty = true;
  }
  if (motionVisible() && !paused) {
    const phaseStep = delta / options.motionPeriod;
    motionPhase = (motionPhase + phaseStep) % 1;
    motionHistory = Math.min(0.12, motionHistory + phaseStep);
    dirty = true;
  }
  const interval = motionVisible() ? 32 : mode !== "mandel" ? 16 : (renderGpu && (!juliaVisible() || juliaGpu !== null)) ? 32 : 105;
  if (dirty && now - lastRender >= interval) {
    render(options);
    lastRender = now;
    dirty = false;
  }
  requestAnimationFrame(animate);
}

document.addEventListener("visibilitychange", () => { frameTime = 0; });
updateControls();
resize();
requestAnimationFrame(animate);
