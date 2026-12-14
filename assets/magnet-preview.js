(() => {
  const demo = document.querySelector('.flash-demo');
  const play = demo.querySelector('button');
  const canvas = demo.querySelector('canvas');
  const ctx = canvas.getContext('2d');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const {width, height} = canvas;
  const durationMs = 2060;
  const gateCount = 15;
  const ballY = 158;
  const gap = 190;
  const spacing = 120;
  let frame;
  const center = index => width / 2 + 146 * Math.sin(index * 1.65);

  function draw(time) {
    const distance = time * gateCount;
    const passed = Math.floor(distance);
    const fraction = distance - passed;
    const x = center(passed) + (center(passed + 1) - center(passed)) *
      fraction * fraction * (3 - 2 * fraction);
    const glow = ctx.createRadialGradient(x, ballY, 6, x, ballY, 370);
    glow.addColorStop(0, '#127752');
    glow.addColorStop(1, '#04101c');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, width, height);
    ctx.save();
    for (let i = 1; i <= gateCount; i++) {
      const y = ballY + (i - distance) * spacing;
      if (y < -25 || y > height + 25) continue;
      for (const left of [true, false]) {
        ctx.shadowColor = left ? '#ff2644' : '#24ff96';
        ctx.shadowBlur = 20;
        ctx.fillStyle = ctx.shadowColor;
        const start = left ? 0 : center(i) + gap / 2;
        const length = left ? center(i) - gap / 2 : width - start;
        ctx.fillRect(start, y - 9, length, 18);
        ctx.fillStyle = '#f5fffb';
        ctx.fillRect(start, y - 4, length, 8);
      }
    }
    ctx.shadowColor = '#37ffb1';
    ctx.shadowBlur = 30;
    const trail = ctx.createLinearGradient(0, 0, 0, ballY);
    trail.addColorStop(0, 'transparent');
    trail.addColorStop(1, '#96ffdb');
    ctx.fillStyle = trail;
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x - 25, ballY);
    ctx.lineTo(x + 25, ballY);
    ctx.fill();
    ctx.fillStyle = '#f5fffb';
    ctx.beginPath();
    ctx.arc(x, ballY, 30, 0, 2 * Math.PI);
    ctx.fill();
    ctx.restore();
    ctx.fillStyle = '#07121e';
    ctx.fillRect(16, 14, 210, 52);
    ctx.fillStyle = '#a1ffdb';
    ctx.font = 'bold 28px system-ui';
    ctx.fillText('GATES  ' + passed + ' / 15', 28, 50);
  }

  function reset() {
    cancelAnimationFrame(frame);
    play.hidden = reduced.matches;
    play.textContent = 'Play Flash Forward';
    draw(reduced.matches ? 1 : 0);
  }

  play.addEventListener('click', () => {
    cancelAnimationFrame(frame);
    const start = performance.now();
    play.textContent = 'Replay Flash Forward';
    function animate(now) {
      const progress = Math.min(1, Math.max(0, (now - start) / durationMs));
      draw(progress);
      if (progress < 1) frame = requestAnimationFrame(animate);
    }
    animate(start);
  });
  reduced.addEventListener('change', reset);
  reset();
})();
