import { lineChart, dotPlot, sparkline, fmtDate, toTime } from './chart.js?v=__BUILD__';

// 계열 정의 — 색은 차트마다 1·2·3번 슬롯을 같은 순서로 씁니다.
const SERIES = [
  { key: 'dubai', label: '두바이유', short: '두바이', group: 'crude', color: '--s1' },
  { key: 'brent', label: '브렌트유', short: '브렌트', group: 'crude', color: '--s2' },
  { key: 'wti', label: 'WTI', short: 'WTI', group: 'crude', color: '--s3' },
  { key: 'gasoline', label: '보통휘발유', short: '휘발유', group: 'domestic', color: '--s1' },
  { key: 'diesel', label: '자동차용경유', short: '경유', group: 'domestic', color: '--s2' },
  { key: 'kerosene', label: '실내등유', short: '등유', group: 'domestic', color: '--s3' },
];
const GROUPS = {
  crude: { label: '국제 원유', unit: 'USD/배럴', short: '달러' },
  domestic: { label: '국내 주유소 평균', unit: '원/리터', short: '원' },
};
const DAY = 86400000;
const RANGE_NAME = { 7: '1주', 30: '1개월', 90: '3개월', 365: '1년' };

const nf2 = new Intl.NumberFormat('ko-KR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const nf0 = new Intl.NumberFormat('ko-KR', { maximumFractionDigits: 0 });
const fmt = (v) => (v == null ? '—' : nf2.format(v));
const fmtAxis = (v) => (Math.abs(v) >= 1000 || Number.isInteger(v) ? nf0.format(v) : nf2.format(v).replace(/0$/, ''));
const pct = (v) => `${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(v).toFixed(2)}%`;
const $ = (id) => document.getElementById(id);

const state = { data: null, days: 90 };
let charts = {};

// ── 데이터 불러오기: 수집 데이터 → 없으면 샘플 ───────────────────
async function loadData() {
  for (const url of ['data/prices.json', 'sample/prices.json']) {
    try {
      const res = await fetch(`${url}?v=${Date.now()}`, { cache: 'no-store' });
      if (res.ok) return await res.json();
    } catch (e) { /* 다음 후보로 */ }
  }
  throw new Error('데이터 파일(data/prices.json)을 불러오지 못했습니다.');
}

function lastValue(rows, key, before = Infinity) {
  for (let i = Math.min(before, rows.length) - 1; i >= 0; i--) if (rows[i][key] != null) return { i, v: rows[i][key], date: rows[i].date };
  return null;
}

function rangeRows() {
  const rows = state.data.daily;
  if (!rows.length) return [];
  const end = toTime(rows[rows.length - 1].date);
  const start = end - (state.days - 1) * DAY;
  return rows.filter((r) => toTime(r.date) >= start);
}

// ── 타일 ─────────────────────────────────────────────────────────
function renderTiles(rows) {
  const all = state.data.daily;
  for (const [group, hostId] of [['crude', 'tilesCrude'], ['domestic', 'tilesDomestic']]) {
    const host = $(hostId);
    host.textContent = '';
    for (const s of SERIES.filter((x) => x.group === group)) {
      const cur = lastValue(all, s.key);
      const prev = cur && lastValue(all, s.key, cur.i);
      const first = rows.find((r) => r[s.key] != null);
      const tile = document.createElement('div');
      tile.className = 'tile';

      const label = document.createElement('div');
      label.className = 'tile-label';
      const key = document.createElement('span');
      key.className = 'tile-key';
      key.style.background = `var(${s.color})`;
      label.append(key, s.label);

      const date = document.createElement('div');
      date.className = 'tile-date';
      date.textContent = cur ? `${fmtDate(cur.date, { week: false, year: false })} 기준` : '';

      const value = document.createElement('div');
      value.className = 'tile-value';
      value.append(cur ? fmt(cur.v) : '—');
      const unit = document.createElement('span');
      unit.className = 'unit';
      unit.textContent = GROUPS[group].short;
      value.append(unit);

      const delta = document.createElement('div');
      delta.className = 'tile-delta';
      if (cur && prev) {
        const d = cur.v - prev.v;
        const dir = Math.abs(d) < 0.005 ? 'flat' : d > 0 ? 'up' : 'down';
        const chip = document.createElement('span');
        chip.className = `delta ${dir}`;
        chip.textContent = `${dir === 'up' ? '▲' : dir === 'down' ? '▼' : '–'} ${fmt(Math.abs(d))} (${pct((d / prev.v) * 100)})`;
        chip.setAttribute('aria-label', `전일 대비 ${fmt(Math.abs(d))}${GROUPS[group].short} ${dir === 'up' ? '상승' : dir === 'down' ? '하락' : '보합'}`);
        const sub = document.createElement('span');
        sub.className = 'delta-sub';
        sub.textContent = '전일 대비';
        delta.append(chip, sub);
      }
      if (cur && first) {
        const p = document.createElement('span');
        p.className = 'delta-sub';
        p.textContent = `${RANGE_NAME[state.days]} ${pct(((cur.v - first[s.key]) / first[s.key]) * 100)}`;
        delta.append(p);
      }

      tile.append(label, date, value, sparkline(rows.map((r) => r[s.key]), s.color), delta);
      host.append(tile);
    }
  }
}

// ── 표 ───────────────────────────────────────────────────────────
function table(headers, bodyRows) {
  const t = document.createElement('table');
  const tr = t.createTHead().insertRow();
  for (const h of headers) { const th = document.createElement('th'); th.scope = 'col'; th.textContent = h; tr.append(th); }
  const tb = t.createTBody();
  for (const cells of bodyRows) {
    const row = tb.insertRow();
    for (const c of cells) {
      const td = row.insertCell();
      if (c instanceof Node) td.append(c); else td.textContent = c;
    }
  }
  return t;
}

function renderDailyTable(cardId, group, rows) {
  const host = document.querySelector(`#${cardId} .table-host`);
  const ss = SERIES.filter((s) => s.group === group);
  host.textContent = '';
  host.append(table(
    ['날짜', ...ss.map((s) => `${s.label} (${GROUPS[group].unit})`)],
    rows.slice().reverse().map((r) => [fmtDate(r.date), ...ss.map((s) => (r[s.key] == null ? '— 휴장' : fmt(r[s.key])))]),
  ));
}

function renderSummary(rows) {
  const host = $('summaryTable');
  host.textContent = '';
  const body = [];
  for (const [group, g] of Object.entries(GROUPS)) {
    body.push({ group: `${g.label} (${g.unit})` });
    for (const s of SERIES.filter((x) => x.group === group)) {
      const pts = rows.filter((r) => r[s.key] != null);
      if (!pts.length) { body.push([s.label, '—', '—', '—', '—', '—']); continue; }
      const vals = pts.map((r) => r[s.key]);
      const hi = pts.reduce((a, r) => (r[s.key] > a[s.key] ? r : a));
      const lo = pts.reduce((a, r) => (r[s.key] < a[s.key] ? r : a));
      const cur = vals[vals.length - 1], first = vals[0];
      const withDate = (v, d) => { const f = document.createDocumentFragment(); f.append(fmt(v)); const sm = document.createElement('span'); sm.className = 'sub'; sm.textContent = fmtDate(d, { week: false, year: false }); f.append(sm); return f; };
      const name = document.createElement('span');
      name.className = 'summary-name';
      const k = document.createElement('span');
      k.className = 'tile-key';
      k.style.background = `var(${s.color})`;
      name.append(k, s.label);
      body.push([name, fmt(cur), fmt(vals.reduce((a, b) => a + b, 0) / vals.length), withDate(hi[s.key], hi.date), withDate(lo[s.key], lo.date), pct(((cur - first) / first) * 100)]);
    }
  }
  const t = table(['구분', '현재', '평균', '최고', '최저', '등락률'], []);
  const tb = t.tBodies[0];
  for (const r of body) {
    const row = tb.insertRow();
    if (r.group) { const td = row.insertCell(); td.colSpan = 6; td.className = 'group'; td.textContent = r.group; continue; }
    for (const c of r) { const td = row.insertCell(); if (c instanceof Node) td.append(c); else td.textContent = c; }
  }
  host.append(t);
  $('summarySub').textContent = `${RANGE_NAME[state.days]} (${fmtDate(rows[0].date, { week: false })} ~ ${fmtDate(rows[rows.length - 1].date, { week: false })}) 평균·최고·최저`;
}

function renderRegions() {
  const reg = state.data.regions;
  const items = reg?.items?.length ? reg.items.map((d) => ({ name: d.name, value: d.price })).sort((a, b) => b.value - a.value) : [];
  const ref = reg?.national != null ? { label: '전국 평균', value: reg.national } : null;
  charts.region.update(items, ref);
  $('regionSub').textContent = reg?.date ? `원/리터 · ${fmtDate(reg.date)} 기준 · 세로선은 전국 평균` : '원/리터';
  const host = document.querySelector('#cardRegion .table-host');
  host.textContent = '';
  host.append(table(['순위 · 시도', '가격 (원/리터)', '전국 평균 대비'],
    items.map((d, i) => [`${i + 1}. ${d.name}`, fmt(d.value), ref ? `${d.value - ref.value >= 0 ? '+' : '−'}${fmt(Math.abs(d.value - ref.value))}` : '—'])));
}

// ── 전체 그리기 ──────────────────────────────────────────────────
function renderAll() {
  const rows = rangeRows();
  if (!rows.length) return;
  $('rangeText').textContent = `${fmtDate(rows[0].date, { week: false })} ~ ${fmtDate(rows[rows.length - 1].date, { week: false })}`;
  renderTiles(rows);
  charts.crude.update(rows);
  charts.domestic.update(rows);
  renderDailyTable('cardCrude', 'crude', rows);
  renderDailyTable('cardDomestic', 'domestic', rows);
  renderSummary(rows);
}

function renderMeta() {
  const { meta, daily } = state.data;
  const last = daily[daily.length - 1];
  $('asof').textContent = last ? fmtDate(last.date) : '—';
  if (meta.updated_at) {
    const d = new Date(meta.updated_at);
    $('updated').textContent = `갱신 ${d.toLocaleString('ko-KR', { timeZone: 'Asia/Seoul', month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })}`;
  }
  const sample = !!meta.is_sample;
  $('sampleNotice').hidden = !sample;
  document.querySelectorAll('.tag-sample').forEach((t) => (t.hidden = !sample));

  const ul = $('sources');
  ul.textContent = '';
  for (const text of Object.values(meta.sources || {})) { const li = document.createElement('li'); li.textContent = text; ul.append(li); }
  const status = Object.entries(meta.status || {}).map(([k, v]) => `${k}: ${v}`).join(' · ');
  $('statusLine').textContent = status ? `최근 수집 결과 — ${status}` : '';
}

// ── 조작 ─────────────────────────────────────────────────────────
function setupControls() {
  const seg = $('rangeSeg');
  seg.addEventListener('click', (e) => {
    const b = e.target.closest('button[data-days]');
    if (!b) return;
    state.days = +b.dataset.days;
    seg.querySelectorAll('button').forEach((x) => x.setAttribute('aria-checked', String(x === b)));
    renderAll();
  });
  seg.addEventListener('keydown', (e) => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    const btns = [...seg.querySelectorAll('button')];
    const i = btns.findIndex((x) => x.getAttribute('aria-checked') === 'true');
    const next = btns[(i + (e.key === 'ArrowRight' ? 1 : btns.length - 1)) % btns.length];
    next.focus();
    next.click();
  });

  document.querySelectorAll('[data-toggle-table]').forEach((btn) => {
    btn.setAttribute('aria-pressed', 'false');
    btn.addEventListener('click', () => {
      const card = btn.closest('.card');
      const on = btn.getAttribute('aria-pressed') !== 'true';
      btn.setAttribute('aria-pressed', String(on));
      btn.textContent = on ? '차트로 보기' : '표로 보기';
      card.querySelector('.chart-host').hidden = on;
      card.querySelector('.table-host').hidden = !on;
    });
  });

  $('csvBtn').addEventListener('click', () => {
    const rows = rangeRows();
    const head = ['날짜', ...SERIES.map((s) => `${s.label}(${GROUPS[s.group].unit})`)];
    const lines = [head, ...rows.map((r) => [r.date, ...SERIES.map((s) => r[s.key] ?? '')])].map((l) => l.join(','));
    const blob = new Blob(['﻿' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `유가_${rows[0].date}_${rows[rows.length - 1].date}${state.data.meta.is_sample ? '_샘플' : ''}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  });

  const themeBtn = $('themeBtn');
  const isDark = () => (document.documentElement.dataset.theme || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light')) === 'dark';
  const syncThemeLabel = () => (themeBtn.textContent = isDark() ? '라이트 모드' : '다크 모드');
  themeBtn.addEventListener('click', () => {
    const next = isDark() ? 'light' : 'dark';
    document.documentElement.dataset.theme = next;
    try { localStorage.setItem('theme', next); } catch (e) { /* 저장 불가 환경 */ }
    syncThemeLabel();
  });
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', syncThemeLabel);
  syncThemeLabel();
}

async function main() {
  setupControls();
  charts = {
    crude: lineChart($('chartCrude'), { series: SERIES.filter((s) => s.group === 'crude'), format: fmt, axisFormat: fmtAxis, label: '국제 원유가격 추이', emptyText: '휴장' }),
    domestic: lineChart($('chartDomestic'), { series: SERIES.filter((s) => s.group === 'domestic'), format: fmt, axisFormat: fmtAxis, label: '국내 주유소 평균 판매가격 추이' }),
    region: dotPlot($('chartRegion'), { format: fmt, axisFormat: fmtAxis, label: '시도별 보통휘발유 평균가격', unit: '원/리터' }),
  };
  try {
    state.data = await loadData();
  } catch (e) {
    const box = $('loadError');
    box.textContent = e.message;
    box.hidden = false;
    $('updated').textContent = '';
    return;
  }
  renderMeta();
  renderAll();
  renderRegions();
}

main();
