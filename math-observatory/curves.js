"use strict";

const TAU = 2 * Math.PI;
const polar = (angle, radius) => [radius * Math.cos(angle), radius * Math.sin(angle)];

const CURVES = {
  rose: {
    name: "Polar rose",
    parameter: "Rose frequency",
    equation: n => `r = cos(${n}t)`,
    end: n => n % 2 ? Math.PI : TAU,
    point: (t, n) => polar(t, Math.cos(n * t))
  },
  lissajous: {
    name: "Lissajous figure",
    parameter: "X frequency",
    equation: n => `x = sin(${n}t + π/3), y = sin(3t)`,
    point: (t, n) => [Math.sin(n * t + Math.PI / 3), Math.sin(3 * t)]
  },
  hypo: {
    name: "Hypotrochoid",
    parameter: "Outer radius",
    equation: n => `R = ${n}, r = 1, d = 0.66`,
    point: (t, n) => {
      const k = n - 1;
      return [k * Math.cos(t) + 0.66 * Math.cos(k * t),
        k * Math.sin(t) - 0.66 * Math.sin(k * t)];
    }
  },
  epi: {
    name: "Epitrochoid",
    parameter: "Fixed radius",
    equation: n => `R = ${n}, r = 1, d = 1.6`,
    point: (t, n) => {
      const k = n + 1;
      return [k * Math.cos(t) - 1.6 * Math.cos(k * t),
        k * Math.sin(t) - 1.6 * Math.sin(k * t)];
    }
  },
  astroid: {
    name: "Astroid",
    equation: () => "x = cos³(t), y = sin³(t)",
    point: t => [Math.cos(t) ** 3, Math.sin(t) ** 3]
  },
  deltoid: {
    name: "Deltoid",
    equation: () => "x = 2 cos(t) + cos(2t), y = 2 sin(t) − sin(2t)",
    point: t => [2 * Math.cos(t) + Math.cos(2 * t), 2 * Math.sin(t) - Math.sin(2 * t)]
  },
  cardioid: {
    name: "Cardioid",
    equation: () => "r = 1 − cos(t)",
    point: t => polar(t, 1 - Math.cos(t))
  },
  limacon: {
    name: "Limaçon",
    parameter: "Offset (tenths)",
    equation: n => `r = ${n / 10} + cos(t)`,
    point: (t, n) => polar(t, n / 10 + Math.cos(t))
  },
  lemniscate: {
    name: "Bernoulli lemniscate",
    equation: () => "x = cos(t)/(1 + sin²(t)), y = x sin(t)",
    point: t => {
      const s = Math.sin(t);
      const x = Math.cos(t) / (1 + s * s);
      return [x, x * s];
    }
  },
  archimedean: {
    name: "Archimedean spiral",
    parameter: "Turns",
    equation: () => "r = t",
    end: n => TAU * n,
    point: t => polar(t, t)
  },
  logarithmic: {
    name: "Logarithmic spiral",
    parameter: "Turns",
    equation: () => "r = e^(0.12t)",
    end: n => TAU * n,
    point: t => polar(t, Math.exp(0.12 * t))
  },
  cycloid: {
    name: "Cycloid",
    parameter: "Arches",
    equation: () => "x = t − sin(t), y = 1 − cos(t)",
    end: n => TAU * n,
    point: t => [t - Math.sin(t), 1 - Math.cos(t)]
  },
  butterfly: {
    name: "Butterfly curve",
    equation: () => "r = e^cos(t) − 2 cos(4t) + sin⁵(t/12)",
    end: () => 12 * TAU,
    samples: 4096,
    point: t => polar(Math.PI / 2 - t, Math.exp(Math.cos(t)) - 2 * Math.cos(4 * t) + Math.sin(t / 12) ** 5)
  },
  ellipse: {
    name: "Ellipse",
    parameter: "Aspect ratio (tenths)",
    equation: n => `x = cos(t), y = ${n / 10} sin(t)`,
    point: (t, n) => [Math.cos(t), n / 10 * Math.sin(t)]
  },
  superellipse: {
    name: "Superellipse",
    parameter: "Exponent",
    equation: n => `|x|^${n} + |y|^${n} = 1`,
    point: (t, n) => {
      const c = Math.cos(t);
      const s = Math.sin(t);
      return [Math.sign(c) * Math.abs(c) ** (2 / n), Math.sign(s) * Math.abs(s) ** (2 / n)];
    }
  }
};

let cachedCurve;
function sampleCurve(id, n) {
  if (cachedCurve?.id === id && cachedCurve.n === n) return cachedCurve;
  const curve = CURVES[id];
  const end = curve.end?.(n) ?? TAU;
  const count = curve.samples ?? 1600;
  const points = [];
  let left = Infinity;
  let right = -Infinity;
  let bottom = Infinity;
  let top = -Infinity;
  for (let i = 0; i <= count; i++) {
    const [x, y] = curve.point(end * i / count, n);
    points.push([x, y]);
    left = Math.min(left, x);
    right = Math.max(right, x);
    bottom = Math.min(bottom, y);
    top = Math.max(top, y);
  }
  cachedCurve = { id, n, points, end, left, right, bottom, top };
  return cachedCurve;
}
