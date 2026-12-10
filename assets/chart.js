// 의존성 없는 작은 SVG 차트: 라인 차트(추이), 점 차트(지역 비교)
// - 계열색은 CSS 변수(--s1 등)로만 지정 → 테마를 바꿔도 다시 그릴 필요 없음
// - 이름·값 등 데이터 문자열은 모두 textContent 로 넣습니다 (innerHTML 금지)

const NS = 'http://www.w3.org/2000/svg';
const DAY = 86400000;
const WEEK = ['일', '월', '화', '수', '목', '금', '토'];

function svgEl(tag, attrs, parent) {
  const e = document.createElementNS(NS, tag);
  for (const k in attrs) e.setAttribute(k, attrs[k]);
  if (parent) parent.appendChild(e);
  return e;
}
function htmlEl(tag, cls, parent, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  if (parent) parent.appendChild(e);
  return e;
}

export const toTime = (s) => Date.UTC(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10));
export function fmtDate(s, { week = true, year = true } = {}) {
  const d = new Date(toTime(s));
  const base = `${year ? d.getUTCFullYear() + '.' : ''}${String(d.getUTCMonth() + 1).padStart(2, '0')}.${String(d.getUTCDate()).padStart(2, '0')}`;
  return week ? `${base} (${WEEK[d.getUTCDay()]})` : base;
}

export function niceScale(min, max, count = 5) {
  if (!isFinite(min) || !isFinite(max)) { min = 0; max = 1; }
  if (min === max) { const pad = Math.abs(min) * 0.02 || 1; min -= pad; max += pad; }
  const raw = (max - min) / Math.max(1, count);
  const mag = 10 ** Math.floor(Math.log10(raw));
  const n = raw / mag;
  const step = (n < 1.5 ? 1 : n < 3 ? 2 : n < 7 ? 5 : 10) * mag;
  const lo = Math.floor(min / step) * step;
  const hi = Math.ceil(max / step) * step;
  const ticks = [];
  for (let i = 0; lo + i * step <= hi + step * 1e-6; i++) ticks.push(+(lo + i * step).toFixed(6));
  return { lo, hi, step, ticks };
}

function timeTicks(t0, t1, maxTicks) {
  const spanDays = (t1 - t0) / DAY;
  if (spanDays > 120) {
    const d0 = new Date(t0);
    let y = d0.getUTCFullYear(), mo = d0.getUTCMonth() + (d0.getUTCDate() === 1 ? 0 : 1);
    const all = [];
    for (let t = Date.UTC(y, mo, 1); t <= t1; t = Date.UTC(y, ++mo, 1)) all.push(t);
    const every = Math.max(1, Math.ceil(all.length / maxTicks));
    return all.filter((_, i) => i % every === 0).map((t, i) => {
      const d = new Date(t), m = d.getUTCMonth() + 1;
      return { t, label: i === 0 || m === 1 ? `${String(d.getUTCFullYear()).slice(2)}년 ${m}월` : `${m}월` };
    });
  }
  const step = [1, 2, 3, 7, 14, 21, 28].find((s) => spanDays / s + 1 <= maxTicks) || 28;
  const out = [];
  for (let t = t1; t >= t0; t -= step * DAY) {
    const d = new Date(t);
    out.unshift({ t, label: `${d.getUTCMonth() + 1}.${d.getUTCDate()}` });
  }
  return out;
}

function clampTooltip(tip, anchorX, W, top) {
  tip.hidden = false;
  const tw = tip.offsetWidth;
  let left = anchorX + 14;
  if (left + tw > W) left = anchorX - 14 - tw;
  tip.style.left = Math.max(0, left) + 'px';
  tip.style.top = top + 'px';
}

/* ── 라인 차트 ────────────────────────────────────────────────
   series: [{key, label, short, color:'--s1'}]
   format(v): 값 표시, axisFormat(v): 눈금 표시, emptyText: 값 없는 날 표시 */
export function lineChart(host, { series, format, axisFormat = format, height = 260, label = '', emptyText = '—' }) {
  host.textContent = '';
  const legend = htmlEl('div', 'legend', host);
  for (const s of series) {
    const item = htmlEl('span', 'legend-item', legend);
    htmlEl('span', 'legend-key', item).style.background = `var(${s.color})`;
    item.append(s.label);
  }
  const plot = htmlEl('div', 'plot', host);
  plot.tabIndex = 0;
  plot.setAttribute('role', 'group');
  plot.setAttribute('aria-label', `${label} 차트. 좌우 화살표 키로 날짜별 값을 볼 수 있습니다.`);
  const svg = svgEl('svg', { 'aria-hidden': 'true' }, plot);
  const tip = htmlEl('div', 'tooltip', plot);
  tip.hidden = true;
  tip.setAttribute('role', 'status');
  tip.setAttribute('aria-live', 'polite');

  let rows = [], geo = null, active = null, lastW = 0;

  function render() {
    const W = plot.clientWidth;
    if (!W) return;
    lastW = W;
    svg.textContent = '';
    svg.setAttribute('viewBox', `0 0 ${W} ${height}`);
    svg.setAttribute('height', height);
    geo = null;
    if (!rows.length) {
      svgEl('text', { class: 'label-name', x: W / 2, y: height / 2, 'text-anchor': 'middle' }, svg).textContent = '표시할 데이터가 없습니다';
      return;
    }
    const showEnd = W >= 520;
    const m = { top: 10, right: showEnd ? 122 : 14, bottom: 26, left: 50 };
    const iw = W - m.left - m.right, ih = height - m.top - m.bottom;
    const ts = rows.map((r) => toTime(r.date));
    const t0 = ts[0], t1 = ts[ts.length - 1];
    const vals = [];
    for (const r of rows) for (const s of series) if (r[s.key] != null) vals.push(r[s.key]);
    const ys = niceScale(Math.min(...vals), Math.max(...vals), Math.max(3, Math.round(ih / 48)));
    const x = (t) => m.left + (t1 === t0 ? iw / 2 : ((t - t0) / (t1 - t0)) * iw);
    const y = (v) => m.top + (1 - (v - ys.lo) / (ys.hi - ys.lo)) * ih;

    // 격자·눈금 (가는 실선, 배경보다 한 단계 진한 회색)
    const gAxis = svgEl('g', {}, svg);
    for (const v of ys.ticks) {
      const yy = Math.round(y(v)) + 0.5;
      svgEl('line', { class: v === ys.lo ? 'baseline' : 'gridline', x1: m.left, x2: m.left + iw, y1: yy, y2: yy }, gAxis);
      svgEl('text', { class: 'axis-text', x: m.left - 8, y: yy, 'text-anchor': 'end', 'dominant-baseline': 'middle' }, gAxis).textContent = axisFormat(v);
    }
    for (const tk of timeTicks(t0, t1, Math.max(2, Math.floor(iw / 72)))) {
      const tx = x(tk.t);
      const anchor = tx > m.left + iw - 18 ? 'end' : tx < m.left + 18 ? 'start' : 'middle';
      svgEl('text', { class: 'axis-text', x: tx, y: m.top + ih + 18, 'text-anchor': anchor }, gAxis).textContent = tk.label;
    }

    // 선 (2px, 둥근 이음) — 휴장일(null)은 건너뛰고 이어 그림
    const gLines = svgEl('g', {}, svg);
    const ends = [];
    for (const s of series) {
      let d = '', last = null;
      rows.forEach((r, i) => {
        const v = r[s.key];
        if (v == null) return;
        d += `${d ? 'L' : 'M'}${x(ts[i]).toFixed(1)},${y(v).toFixed(1)}`;
        last = { i, v };
      });
      if (!last) continue;
      svgEl('path', { class: 'series-line', d }, gLines).style.stroke = `var(${s.color})`;
      ends.push({ s, v: last.v, px: x(ts[last.i]), py: y(last.v) });
    }

    // 끝점 표시 + 끝 라벨 (겹치면 지시선으로 연결)
    const gEnds = svgEl('g', {}, svg);
    for (const e of ends) svgEl('circle', { class: 'marker', cx: e.px, cy: e.py, r: 4 }, gEnds).style.fill = `var(${e.s.color})`;
    if (showEnd && ends.length) {
      const LH = 16;
      const placed = ends.map((e) => ({ e, y: e.py })).sort((a, b) => a.y - b.y);
      for (let i = 1; i < placed.length; i++) placed[i].y = Math.max(placed[i].y, placed[i - 1].y + LH);
      const over = placed[placed.length - 1].y - (m.top + ih);
      if (over > 0) placed.forEach((p) => (p.y -= over));
      const lx = m.left + iw + 16;
      for (const p of placed) {
        if (Math.abs(p.y - p.e.py) > 2) svgEl('path', { class: 'leader', d: `M${p.e.px + 6},${p.e.py}L${lx - 4},${p.y}` }, gEnds);
        const t = svgEl('text', { x: lx, y: p.y, 'dominant-baseline': 'middle' }, gEnds);
        svgEl('tspan', { class: 'label-name' }, t).textContent = p.e.s.short || p.e.s.label;
        svgEl('tspan', { class: 'label-value', dx: 5 }, t).textContent = format(p.e.v);
      }
    }

    svgEl('rect', { x: m.left, y: m.top, width: iw, height: ih, fill: 'transparent' }, svg);
    const gHover = svgEl('g', { 'pointer-events': 'none' }, svg);
    geo = { m, iw, ih, x, y, ts, gHover, W };
    if (active != null) showAt(Math.min(active, rows.length - 1));
  }

  function nearest(px) {
    const { m, iw, ts } = geo;
    const t = ts[0] + ((px - m.left) / iw) * (ts[ts.length - 1] - ts[0]);
    let lo = 0, hi = ts.length - 1;
    while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (ts[mid] < t) lo = mid; else hi = mid; }
    return t - ts[lo] <= ts[hi] - t ? lo : hi;
  }

  function showAt(i) {
    if (!geo) return;
    active = i;
    const { m, ih, x, y, ts, gHover, W } = geo;
    gHover.textContent = '';
    const cx = Math.round(x(ts[i])) + 0.5;
    svgEl('line', { class: 'crosshair', x1: cx, x2: cx, y1: m.top, y2: m.top + ih }, gHover);
    const r = rows[i];
    for (const s of series) {
      if (r[s.key] == null) continue;
      svgEl('circle', { class: 'marker', cx: x(ts[i]), cy: y(r[s.key]), r: 4.5 }, gHover).style.fill = `var(${s.color})`;
    }
    tip.textContent = '';
    htmlEl('div', 'tooltip-title', tip, fmtDate(r.date));
    const grid = htmlEl('div', 'tooltip-grid', tip);
    for (const s of series) {
      htmlEl('span', 'tooltip-key', grid).style.background = `var(${s.color})`;
      htmlEl('span', 'tooltip-val', grid, r[s.key] == null ? emptyText : format(r[s.key]));
      htmlEl('span', 'tooltip-name', grid, s.label);
    }
    clampTooltip(tip, cx, W, m.top);
  }

  function hide() {
    active = null;
    tip.hidden = true;
    if (geo) geo.gHover.textContent = '';
  }

  plot.addEventListener('pointermove', (e) => {
    if (!geo) return;
    const rect = svg.getBoundingClientRect();
    const px = (e.clientX - rect.left) * (geo.W / rect.width);
    if (px < geo.m.left - 12 || px > geo.m.left + geo.iw + 12) return hide();
    showAt(nearest(px));
  });
  plot.addEventListener('pointerleave', hide);
  plot.addEventListener('focus', () => { if (geo && active == null) showAt(rows.length - 1); });
  plot.addEventListener('blur', hide);
  plot.addEventListener('keydown', (e) => {
    if (!geo) return;
    const last = rows.length - 1;
    const cur = active ?? last;
    const next = { ArrowLeft: cur - 1, ArrowRight: cur + 1, Home: 0, End: last }[e.key];
    if (next != null) { showAt(Math.max(0, Math.min(last, next))); e.preventDefault(); }
    else if (e.key === 'Escape') hide();
  });
  new ResizeObserver(() => { if (plot.clientWidth !== lastW) render(); }).observe(plot);

  return { update(next) { rows = next; active = null; tip.hidden = true; render(); } };
}

/* ── 점 차트 (항목별 값 비교 + 기준선) ───────────────────────────
   items: [{name, value}] (정렬된 상태로 전달), ref: {label, value} */
export function dotPlot(host, { format, axisFormat = format, color = '--s1', rowH = 24, label = '', unit = '' }) {
  host.textContent = '';
  const plot = htmlEl('div', 'plot', host);
  plot.tabIndex = 0;
  plot.setAttribute('role', 'group');
  plot.setAttribute('aria-label', `${label} 차트. 위아래 화살표 키로 항목별 값을 볼 수 있습니다.`);
  const svg = svgEl('svg', { 'aria-hidden': 'true' }, plot);
  const tip = htmlEl('div', 'tooltip', plot);
  tip.hidden = true;
  tip.setAttribute('role', 'status');
  tip.setAttribute('aria-live', 'polite');

  let items = [], ref = null, geo = null, active = null, lastW = 0;

  function render() {
    const W = plot.clientWidth;
    if (!W) return;
    lastW = W;
    svg.textContent = '';
    geo = null;
    if (!items.length) {
      const h = 120;
      svg.setAttribute('viewBox', `0 0 ${W} ${h}`);
      svg.setAttribute('height', h);
      svgEl('text', { class: 'label-name', x: W / 2, y: h / 2, 'text-anchor': 'middle' }, svg).textContent = '지역별 데이터가 아직 없습니다';
      return;
    }
    const m = { top: 24, right: 76, bottom: 26, left: 44 };
    const H = m.top + items.length * rowH + m.bottom;
    const iw = W - m.left - m.right;
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
    svg.setAttribute('height', H);
    const vals = items.map((d) => d.value).concat(ref ? [ref.value] : []);
    const xs = niceScale(Math.min(...vals), Math.max(...vals), Math.max(3, Math.round(iw / 90)));
    const x = (v) => m.left + ((v - xs.lo) / (xs.hi - xs.lo)) * iw;
    const bottom = m.top + items.length * rowH;

    const gRows = svgEl('g', {}, svg);
    const gAxis = svgEl('g', {}, svg);
    for (const v of xs.ticks) {
      const xx = Math.round(x(v)) + 0.5;
      svgEl('line', { class: 'gridline', x1: xx, x2: xx, y1: m.top, y2: bottom }, gAxis);
      svgEl('text', { class: 'axis-text', x: xx, y: bottom + 18, 'text-anchor': 'middle' }, gAxis).textContent = axisFormat(v);
    }
    svgEl('line', { class: 'baseline', x1: m.left, x2: m.left + iw, y1: bottom + 0.5, y2: bottom + 0.5 }, gAxis);

    if (ref) {
      const rx = Math.round(x(ref.value)) + 0.5;
      svgEl('line', { class: 'refline', x1: rx, x2: rx, y1: m.top - 6, y2: bottom }, gAxis);
      const t = svgEl('text', { x: rx, y: m.top - 12, 'text-anchor': rx > m.left + iw - 60 ? 'end' : 'middle' }, gAxis);
      svgEl('tspan', { class: 'label-name' }, t).textContent = ref.label;
      svgEl('tspan', { class: 'label-value', dx: 5 }, t).textContent = format(ref.value);
    }

    const gMarks = svgEl('g', {}, svg);
    const iMax = items.reduce((a, d, i) => (d.value > items[a].value ? i : a), 0);
    const iMin = items.reduce((a, d, i) => (d.value < items[a].value ? i : a), 0);
    items.forEach((d, i) => {
      const cy = m.top + i * rowH + rowH / 2;
      const hit = svgEl('rect', { class: 'row-hit', x: 0, y: cy - rowH / 2, width: W, height: rowH, rx: 4, 'data-i': i }, gRows);
      hit.addEventListener('pointerenter', () => showAt(i));
      svgEl('text', { class: 'axis-text', x: m.left - 10, y: cy, 'text-anchor': 'end', 'dominant-baseline': 'middle', style: 'font-size:12px' }, gMarks).textContent = d.name;
      if (ref) {
        const stem = svgEl('line', { x1: x(ref.value), x2: x(d.value), y1: cy, y2: cy, 'stroke-width': 2, 'stroke-linecap': 'round', opacity: 0.4 }, gMarks);
        stem.style.stroke = `var(${color})`;
      }
      svgEl('circle', { class: 'marker', cx: x(d.value), cy, r: 4.5 }, gMarks).style.fill = `var(${color})`;
      if (i === iMax || i === iMin) {
        svgEl('text', { class: 'label-value', x: m.left + iw + 12, y: cy, 'dominant-baseline': 'middle' }, gMarks).textContent = format(d.value);
      }
    });
    geo = { m, x, rowH, W, gRows };
    if (active != null) showAt(Math.min(active, items.length - 1));
  }

  function showAt(i) {
    if (!geo) return;
    active = i;
    const { m, x, rowH, W, gRows } = geo;
    gRows.querySelectorAll('.row-hit').forEach((r) => r.classList.toggle('active', +r.dataset.i === i));
    const d = items[i];
    tip.textContent = '';
    htmlEl('div', 'tooltip-title', tip, `${i + 1}위 · ${d.name}`);
    const grid = htmlEl('div', 'tooltip-grid', tip);
    htmlEl('span', 'tooltip-key dot', grid).style.background = `var(${color})`;
    htmlEl('span', 'tooltip-val', grid, format(d.value));
    htmlEl('span', 'tooltip-name', grid, unit);
    if (ref) {
      const diff = d.value - ref.value;
      htmlEl('span', 'tooltip-key rule', grid);
      htmlEl('span', 'tooltip-val', grid, `${diff >= 0 ? '+' : '−'}${format(Math.abs(diff))}`);
      htmlEl('span', 'tooltip-name', grid, `${ref.label} 대비`);
    }
    const cy = m.top + i * rowH + rowH / 2;
    clampTooltip(tip, x(d.value), W, Math.max(0, cy - 20));
  }
  function hide() {
    active = null;
    tip.hidden = true;
    if (geo) geo.gRows.querySelectorAll('.row-hit.active').forEach((r) => r.classList.remove('active'));
  }

  plot.addEventListener('pointerleave', hide);
  plot.addEventListener('focus', () => { if (geo && active == null) showAt(0); });
  plot.addEventListener('blur', hide);
  plot.addEventListener('keydown', (e) => {
    if (!geo) return;
    const last = items.length - 1;
    const cur = active ?? 0;
    const next = { ArrowUp: cur - 1, ArrowDown: cur + 1, Home: 0, End: last }[e.key];
    if (next != null) { showAt(Math.max(0, Math.min(last, next))); e.preventDefault(); }
    else if (e.key === 'Escape') hide();
  });
  new ResizeObserver(() => { if (plot.clientWidth !== lastW) render(); }).observe(plot);

  return { update(nextItems, nextRef) { items = nextItems; ref = nextRef; active = null; tip.hidden = true; render(); } };
}

/* ── 스파크라인 (타일용, 상호작용 없음) ───────────────────────── */
export function sparkline(values, color, w = 104, h = 40) {
  const svg = svgEl('svg', { class: 'tile-spark', viewBox: `0 0 ${w} ${h}`, 'aria-hidden': 'true' });
  const pts = values.map((v, i) => [i, v]).filter((p) => p[1] != null);
  if (pts.length < 2) return svg;
  const lo = Math.min(...pts.map((p) => p[1])), hi = Math.max(...pts.map((p) => p[1]));
  const n = values.length - 1;
  const px = (i) => 3 + (i / n) * (w - 8);
  const py = (v) => (hi === lo ? h / 2 : 4 + (1 - (v - lo) / (hi - lo)) * (h - 8));
  const d = pts.map((p, k) => `${k ? 'L' : 'M'}${px(p[0]).toFixed(1)},${py(p[1]).toFixed(1)}`).join('');
  svgEl('path', { d, fill: 'none', 'stroke-width': 1.5, 'stroke-linejoin': 'round', 'stroke-linecap': 'round', style: 'stroke:var(--spark)' }, svg);
  const lastP = pts[pts.length - 1];
  svgEl('circle', { class: 'marker', cx: px(lastP[0]), cy: py(lastP[1]), r: 3.5, style: `fill:var(${color});stroke-width:1.5` }, svg);
  return svg;
}
