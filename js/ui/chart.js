// Chickens / goats / sheep profit chart: grouped bars around a zero line, drawn as SVG (no chart library).
import { esc, naira, fmtPeriod, fmtMonthShort, fmtDayShort, plWord } from '../core/format.js';

const pl = (v) => `${plWord(v).slice(2)} ${naira(Math.abs(v))}`;

/** series: [{ k: period key, c: chicken profit, g: goat profit, s: sheep profit, t: farm total }] */
export function trendChart(series, unit) {
  const W = Math.min(600, Math.max(320, ((document.querySelector('main') || {}).clientWidth || 600) - 40)), H = 240, padL = 6, padR = 6, top = 16, bottom = 30;
  const vals = series.flatMap((s) => [s.c, s.g, s.s || 0]);
  const max = Math.max(...vals), min = Math.min(...vals), maxAbs = Math.max(1, ...vals.map(Math.abs));
  const hasNeg = min < 0, hasPos = max > 0, plotH = H - top - bottom;
  const zeroY = hasNeg && hasPos ? top + plotH * (max / (max - min)) : hasNeg ? top : top + plotH;
  const scale = hasNeg && hasPos ? plotH / (max - min) : plotH / maxAbs;
  const gw = (W - padL - padR) / series.length, bw = Math.min(18, gw * 0.26);
  const bar = (v, x, cls) => {
    if (!v) return '';
    const h = Math.max(2, Math.abs(v) * scale), y = v >= 0 ? zeroY - h : zeroY, r = Math.min(4, bw / 2, h / 2);
    const d = v >= 0 ? `M${x},${zeroY} V${y + r} Q${x},${y} ${x + r},${y} H${x + bw - r} Q${x + bw},${y} ${x + bw},${y + r} V${zeroY} Z`
      : `M${x},${zeroY} V${y + h - r} Q${x},${y + h} ${x + r},${y + h} H${x + bw - r} Q${x + bw},${y + h} ${x + bw},${y + h - r} V${zeroY} Z`;
    return `<path d="${d}" class="${cls}"/>`;
  };
  const label = (k) => (k.startsWith('W:') ? fmtDayShort(k.slice(2)) : fmtMonthShort(k));
  const groups = series.map((s, i) => {
    const cx = padL + i * gw + gw / 2;
    const tip = `${fmtPeriod(s.k)} · Chickens ${pl(s.c)} · Goats ${pl(s.g)} · Sheep ${pl(s.s || 0)} · Farm ${pl(s.t)}`;
    return `<g class="bar" data-tip="${esc(tip)}"><rect x="${padL + i * gw}" y="0" width="${gw}" height="${H - 14}" fill="transparent"/>
      ${bar(s.c, cx - bw * 1.5 - 2, 'b-chicken')}${bar(s.g, cx - bw / 2, 'b-goat')}${bar(s.s || 0, cx + bw / 2 + 2, 'b-sheep')}
      <text x="${cx}" y="${H - 9}" class="axis" text-anchor="middle">${label(s.k)}</text></g>`;
  }).join('');
  return `<div class="chart"><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Profit or loss for chickens, goats and sheep by ${unit}">
    <line x1="${padL}" x2="${W - padR}" y1="${zeroY}" y2="${zeroY}" class="zero"/>${groups}</svg>
    <div class="legend"><span><i class="sw b-chicken"></i>Chickens</span><span><i class="sw b-goat"></i>Goats</span><span><i class="sw b-sheep"></i>Sheep</span><span class="muted">Bars below the line are losses. Tap a bar for figures.</span></div><div class="tip" hidden></div>
    <table class="sr-only"><tr><th>Period</th><th>Chickens</th><th>Goats</th><th>Sheep</th><th>Farm total</th></tr>${series.map((s) => `<tr><td>${fmtPeriod(s.k)}</td><td>${naira(s.c)}</td><td>${naira(s.g)}</td><td>${naira(s.s || 0)}</td><td>${naira(s.t)}</td></tr>`).join('')}</table></div>`;
}

/** Tap or hover a bar group to see its figures. Call after the chart is on the page. */
export function bindChartTips(root = document) {
  root.querySelectorAll('.chart').forEach((ch) => {
    const tip = ch.querySelector('.tip'), bars = [...ch.querySelectorAll('.bar')];
    bars.forEach((g) => {
      const show = (e) => {
        const r = ch.getBoundingClientRect(), p = e.touches ? e.touches[0] : e;
        tip.textContent = g.dataset.tip; tip.hidden = false;
        tip.style.left = Math.min(r.width - 170, Math.max(0, p.clientX - r.left - 80)) + 'px';
        tip.style.top = Math.max(0, p.clientY - r.top - 48) + 'px';
        bars.forEach((o) => o.classList.toggle('dim', o !== g));
      };
      g.addEventListener('mousemove', show); g.addEventListener('click', show);
      g.addEventListener('mouseleave', () => { tip.hidden = true; bars.forEach((o) => o.classList.remove('dim')); });
    });
  });
}
