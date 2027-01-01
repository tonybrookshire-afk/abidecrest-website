"use strict";

const signedPower = (x, p) => Math.sign(x) * Math.abs(x) ** p;
const MOTION = {
  rose: ["Harmonic mix", 0, 1, (t, n, a) => polar(t, (1 - a) * Math.cos(n * t) + a * Math.cos(3 * n * t))],
  lissajous: ["Phase (rad)", 0, Math.PI, (t, n, a) => [Math.sin(n * t + a), Math.sin(3 * t)]],
  hypo: ["Pen distance", 0.18, 1.45, (t, n, d) => [(n - 1) * Math.cos(t) + d * Math.cos((n - 1) * t), (n - 1) * Math.sin(t) - d * Math.sin((n - 1) * t)]],
  epi: ["Pen distance", 0.5, 2.5, (t, n, d) => [(n + 1) * Math.cos(t) - d * Math.cos((n + 1) * t), (n + 1) * Math.sin(t) - d * Math.sin((n + 1) * t)]],
  astroid: ["Power", 1.6, 4.4, (t, _, a) => [signedPower(Math.cos(t), a), signedPower(Math.sin(t), a)]],
  deltoid: ["Harmonic amplitude", 0.35, 1.2, (t, _, a) => [2 * Math.cos(t) + a * Math.cos(2 * t), 2 * Math.sin(t) - a * Math.sin(2 * t)]],
  cardioid: ["Radial bias", 0.55, 1.45, (t, _, a) => polar(t, a - Math.cos(t))],
  limacon: ["Radial bias", 0.2, 1.35, (t, _, a) => polar(t, a + Math.cos(t))],
  lemniscate: ["Vertical scale", 0.45, 1.8, (t, n, a) => {
    const [x, y] = CURVES.lemniscate.point(t, n);
    return [x, y * a];
  }],
  archimedean: ["Growth power", 0.55, 1.75, (t, n, a) => polar(t, TAU * n * (t / (TAU * n)) ** a)],
  logarithmic: ["Growth rate", 0.05, 0.17, (t, n, a) => polar(t, Math.exp(a * (t - TAU * n)))],
  cycloid: ["Pen radius", 0.45, 1.55, (t, _, a) => [t - a * Math.sin(t), 1 - a * Math.cos(t)]],
  butterfly: ["Wing amplitude", 1.25, 2.8, (t, _, a) => polar(Math.PI / 2 - t, Math.exp(Math.cos(t)) - a * Math.cos(4 * t) + Math.sin(t / 12) ** 5)],
  ellipse: ["Aspect ratio", 0.2, 1, (t, _, a) => [Math.cos(t), a * Math.sin(t)]],
  superellipse: ["Exponent", 1.4, 8, (t, _, a) => [signedPower(Math.cos(t), 2 / a), signedPower(Math.sin(t), 2 / a)]]
};

const MOTION_FORMULAS = {
  rose: n => `r = (1 − a)cos(${n}t) + a cos(${3 * n}t)`,
  lissajous: n => `x = sin(${n}t + a), y = sin(3t)`,
  hypo: n => `R = ${n}, r = 1, pen distance = a`,
  epi: n => `R = ${n}, r = 1, pen distance = a`,
  astroid: () => "x = sgn(cos t)|cos t|^a, y = sgn(sin t)|sin t|^a",
  deltoid: () => "x = 2 cos(t) + a cos(2t), y = 2 sin(t) − a sin(2t)",
  cardioid: () => "r = a − cos(t)",
  limacon: () => "r = a + cos(t)",
  lemniscate: () => "x = cos(t)/(1 + sin²(t)), y = a x sin(t)",
  archimedean: n => `r = L(t/L)^a, L = ${2 * n}π`,
  logarithmic: n => `r = e^{a(t − ${2 * n}π)}`,
  cycloid: () => "x = t − a sin(t), y = 1 − a cos(t)",
  butterfly: () => "r = e^cos(t) − a cos(4t) + sin⁵(t/12)",
  ellipse: () => "x = cos(t), y = a sin(t)",
  superellipse: () => "|x|^a + |y|^a = 1"
};

function motionValue(min, max, phase) {
  return min + (max - min) * (1 - Math.cos(TAU * phase)) / 2;
}

let motionBounds;
function getMotionBounds(id, n, end) {
  if (motionBounds?.id === id && motionBounds.n === n) return motionBounds;
  const [, min, max, point] = MOTION[id];
  let left = Infinity, right = -Infinity, top = -Infinity, bottom = Infinity;
  for (let p = 0; p <= 8; p++) {
    const a = min + (max - min) * p / 8;
    for (let i = 0; i <= 512; i++) {
      const [x, y] = point(end * i / 512, n, a);
      left = Math.min(left, x);
      right = Math.max(right, x);
      bottom = Math.min(bottom, y);
      top = Math.max(top, y);
    }
  }
  motionBounds = { id, n, left, right, top, bottom };
  return motionBounds;
}

function drawParameterMotion(plot, w, h, options, theme, phase, history, progress) {
  const { curve: id, n } = options;
  const [label, min, max, point] = MOTION[id];
  const end = CURVES[id].end?.(n) ?? TAU;
  const { left, right, top, bottom } = getMotionBounds(id, n, end);
  const scale = 0.76 * Math.min(w / (right - left), h / (top - bottom));
  const centerX = (left + right) / 2;
  const centerY = (top + bottom) / 2;
  const samples = id === "butterfly" ? 1500 : 640;
  const steps = Math.max(1, Math.ceil(samples * progress));
  const traces = options.afterimages ? Math.min(3, Math.floor(history / 0.035)) : 0;
  const hue = [160, 24, 265][options.palette];
  plot.save();
  plot.lineCap = "round";
  plot.lineJoin = "round";
  for (let trail = traces; trail >= 0; trail--) {
    const a = motionValue(min, max, phase - trail * 0.035);
    const chunk = !trail && options.lineColors === "spectrum" ? 18 : steps;
    plot.globalAlpha = trail ? 0.2 / trail : 1;
    plot.lineWidth = trail ? 1.2 : 1.8;
    for (let first = 0; first < steps; first += chunk) {
      plot.beginPath();
      const last = Math.min(steps, first + chunk);
      for (let i = first; i <= last; i++) {
        const [x, y] = point(end * progress * i / steps, n, a);
        const sx = w / 2 + (x - centerX) * scale;
        const sy = h / 2 - (y - centerY) * scale;
        if (i === first) plot.moveTo(sx, sy);
        else plot.lineTo(sx, sy);
      }
      plot.strokeStyle = chunk === steps ? theme.stroke : `hsl(${hue + 360 * progress * first / steps} 88% 72%)`;
      plot.stroke();
    }
  }
  plot.restore();
  return `a = ${motionValue(min, max, phase).toFixed(2)} · ${label}`;
}
