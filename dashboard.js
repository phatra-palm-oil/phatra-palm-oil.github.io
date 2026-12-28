import { h, $, api, MEASURES, SENSORS, RANGES, SLOT, STALE, compass, num, clock, stamp, ago, judge, reading, demoName, chrome, gate, trouble, loggedIn } from './app.js';
import { Chart } from './chart.js';

let data = null, loadedAt = 0, failed = '', range = '24h', day = null, shownFor = '';
const now = () => data ? data.now + (performance.now() - loadedAt) / 1000 : Date.now() / 1000;
const put = (el, ...kids) => { const t = h('div', {}, ...kids); if (t.innerHTML !== el.innerHTML) el.replaceChildren(...t.childNodes); };   // วาดใหม่เฉพาะเมื่อเปลี่ยน

// ---------- เส้นทางข้อมูล: เซนเซอร์ -> สถานีตรวจวัด -> เกตเวย์ -> เว็บ ขาดตรงไหนเห็นตรงนั้น ----------
const ICON = {
  head: ['M7 6h10M6 9.5h12M6 13h12M7 16.5h10', 'M12 16.5V22M9 22h6', 'M9 3h6'],
  board: ['M7 7h10v10H7z', 'M10 7V4M14 7V4M10 20v-3M14 20v-3M7 10H4M7 14H4M20 10h-3M20 14h-3'],
  web: ['M3 5h18v14H3z', 'M3 9h18', 'M7 16v-3M11 16v-5M15 16v-2'],
};
const icon = k => h('svg:svg', { viewBox: '0 0 24 24', 'aria-hidden': 'true' }, ICON[k].map(d => h('svg:path', { d })));
const WORD = { on: 'ปกติ', off: 'ไม่ตอบ', unknown: 'ไม่ทราบ', wait: 'รอข้อมูล', none: 'ยังไม่เคยติดต่อ' };
const boardWord = s => s.board === 'on' ? 'ออนไลน์' : s.board === 'off' ? 'ออฟไลน์' : data.ask ? 'รออนุมัติ' : WORD.none;
const when = (at, t) => `${stamp(at, t)} (${ago(t - at)})`;
const newest = () => Math.max(0, ...Object.values(data.was || {}).map(x => x[1]));                            // วัดได้จริงล่าสุดเมื่อไร

function chain(s) {
  const got = s.sensors.filter(x => x === 'on').length, known = s.sensors[0] !== 'unknown';
  const node = (cls, state, art, name, word) => h('li', { class: `node ${cls} ${state}` }, h('span', { class: 'art' }, art), h('b', {}, name), h('span', {}, word));
  const link = (state, name) => h('li', { class: 'link ' + state, 'aria-hidden': 'true' }, h('span', {}, name));
  return [
    node('sensors', !known ? 'unknown' : got === 7 ? 'on' : got ? 'part' : 'off', SENSORS.map((_, i) => h('i', { class: s.sensors[i] }, s.sensors[i] === 'off' ? '×' : '')), 'เซนเซอร์', known ? `ตอบ ${got} จาก 7` : 'ไม่ทราบ'),
    link(!known ? 'unknown' : got ? 'on' : 'off', 'สาย'),
    node('', s.head, icon('head'), 'สถานีตรวจวัด', WORD[s.head]),
    link(s.head === 'on' ? 'on' : s.head === 'off' ? 'off' : 'unknown', 'ไร้สาย'),
    node('', s.board === 'none' ? 'unknown' : s.board, icon('board'), 'เกตเวย์', boardWord(s)),
    link(s.board === 'on' ? 'on' : s.board === 'off' ? 'off' : 'unknown', 'Internet'),
    node('', failed ? 'off' : 'on', icon('web'), 'เว็บ', failed ? 'โหลดไม่ได้' : 'ปกติ'),
  ];
}

function verdict(s, t) {                         // [หัวข้อ, เวลา, คำอธิบาย]
  const last = data.last, at = newest(), old = at ? `ค่าที่แสดงเป็นค่าเก่า วัดได้ล่าสุด ${when(at, t)}` : 'ยังไม่เคยมีค่าที่วัดได้';
  const fresh = last && `วัดเมื่อ ${when(last.at, t)}`;
  switch (s.kind) {
    case 'empty': return data.ask ? ['รอผู้ดูแลระบบอนุมัติเกตเวย์', '', `เกตเวย์ขอส่งข้อมูลเมื่อ ${when(data.ask[1], t)} ข้อมูลจะแสดงหลังได้รับอนุมัติ`]
      : ['ยังไม่มีข้อมูล', '', 'ระบบยังไม่ได้รับข้อมูลจากเกตเวย์'];
    case 'board': return ['เกตเวย์ออฟไลน์', old, `เกตเวย์ติดต่อครั้งล่าสุด ${when(s.seen, t)} กรุณาตรวจสอบไฟฟ้าและอินเทอร์เน็ตที่จุดติดตั้งเกตเวย์ หรือแจ้งผู้ดูแลระบบ`];
    case 'wait': return [last ? 'เกตเวย์กลับมาแล้ว รอข้อมูล' : 'เกตเวย์เชื่อมต่อแล้ว รอข้อมูลรอบแรก', at ? old : '', `ข้อมูลรอบถัดไปเวลา ${clock(Math.ceil(t / SLOT) * SLOT)} น.`];
    case 'head': return ['สถานีตรวจวัดไม่ตอบ', old, 'เกตเวย์ทำงานอยู่ แต่ไม่ได้รับข้อมูลจากสถานีตรวจวัด อาจเกิดจากไฟฟ้า สายสัญญาณ หรือมีสิ่งบังสัญญาณ กรุณาแจ้งผู้ดูแลระบบ'];
    case 'nostatus': return ['ได้รับค่าแล้ว แต่ไม่ทราบสถานะเซนเซอร์', fresh, 'สถานะเซนเซอร์จะแสดงเมื่อได้รับข้อมูลรอบถัดไป'];
    case 'sensors': return last.mode === 0 ? ['สถานีตรวจวัดกำลังเริ่มทำงาน', fresh, 'ปกติใช้เวลาไม่กี่นาที']
      : [`เซนเซอร์ไม่ตอบ ${s.lost.length} ตัว`, fresh, `${SENSORS.filter(x => s.lost.includes(x[0])).map(x => x[1]).join(', ')} ไม่ตอบ${s.lost.length < SENSORS.length ? ' ค่าของตัวอื่นเป็นปัจจุบัน' : ''}`];
    default: return ['ทำงานปกติ', fresh, data.headBoot && t - data.headBoot < 3600 ? `สถานีตรวจวัดเพิ่งเปิดเครื่องใหม่เมื่อ ${stamp(data.headBoot, t)}` : ''];
  }
}

// ---------- ค่าล่าสุด ----------
const TAG = (text = 'ยังไม่ยืนยัน') => h('span', { class: 'tag' }, text);
function range24(key, d) {
  const s = day && day[key], v = s && s.lo ? [...s.lo, ...s.hi].filter(x => x != null) : [];
  return v.length ? `24 ชม. ${num(Math.min(...v), d)}–${num(Math.max(...v), d)}` : '';
}
const oldNote = (r, t) => r.v == null ? h('p', { class: 'old' }, r.none ? 'สถานีนี้ไม่มีเซนเซอร์' : 'ไม่มีข้อมูล')
  : r.now ? null : h('p', { class: 'old' }, `ค่าเก่า วัดได้ ${stamp(r.at, t)}`);
function cell(key, s, t) {
  const m = MEASURES[key], r = reading(data, s, key);
  return h('div', { class: 'cell' + (r.now ? '' : ' stale') }, h('h3', {}, m.name, m.guess ? TAG(m.tag) : null),
    h('p', { class: 'big' }, num(r.v, m.d), r.v == null ? null : h('small', {}, m.unit)), oldNote(r, t) || h('p', { class: 'sub' }, range24(key, m.d)));
}
function wind(s, t) {
  const v = reading(data, s, 'wind'), d = reading(data, s, 'dir'), calm = v.now && v.v === 0;
  const dial = h('svg:svg', { class: 'dial', viewBox: '-40 -40 80 80', 'aria-hidden': 'true' }, h('svg:circle', { r: 30 }),
    [0, 90, 180, 270].map(a => h('svg:line', { x1: 0, y1: -30, x2: 0, y2: -25, transform: `rotate(${a})` })), h('svg:text', { y: -33, 'text-anchor': 'middle' }, 'น'),
    d.v == null ? null : h('svg:path', { class: calm ? 'calm' : '', d: 'M0 12L-7 -24L0 -18L7 -24Z', transform: `rotate(${d.v})` }));
  return h('div', { class: 'cell wide' + (v.now || d.now ? '' : ' stale') }, h('h3', {}, 'ลม'),
    h('div', { class: 'wind' }, dial, h('div', {}, h('p', { class: 'big' + (v.now ? '' : ' dim') }, num(v.v, 1), v.v == null ? null : h('small', {}, 'm/s')),
      h('p', { class: d.now ? '' : 'dim' }, calm ? 'ลมสงบ' : d.v == null ? 'ไม่รู้ทิศ' : `พัดมาจากทิศ${compass(d.v)} ${d.v}°`), oldNote(v, t) || oldNote(d, t) || h('p', { class: 'sub' }, range24('wind', 1)))));
}
function rain(s, t) {
  const r = reading(data, s, 'rain'), until = r.now || r.v == null ? '' : ` ถึง ${stamp(r.at, t)}`;
  return h('div', { class: 'cell wide' + (r.now ? '' : ' stale') }, h('h3', {}, 'ฝนวันนี้' + until),
    h('p', { class: 'big' }, num(data.rainDay, 1), data.rainDay == null ? null : h('small', {}, 'mm')),
    h('p', {}, `1 ชั่วโมงล่าสุด ${data.rain1h == null ? 'ไม่มีข้อมูล' : num(data.rain1h, 1) + ' mm'}`),
    oldNote(r, t) || h('p', { class: 'sub' }, `ฝนสะสม ${num(r.v, 2)} mm`));
}
function gas(s, t) {
  const g = ['gas7', 'gas8', 'gas9'].map(k => [MEASURES[k], reading(data, s, k)]), old = g.map(x => x[1]).find(r => !r.now);
  return h('div', { class: 'cell gas' + (g.some(x => x[1].now) ? '' : ' stale') }, h('h3', {}, 'ก๊าซ'),
    h('dl', {}, g.map(([m, r]) => h('div', { class: r.now ? '' : 'dim' }, h('dt', {}, m.name.replace('ก๊าซ ', '')), h('dd', {}, num(r.v, m.d), r.v == null ? null : h('small', {}, m.unit))))), old ? oldNote(old, t) : null);
}

// ---------- อุปกรณ์ ----------
const row = (name, value) => value ? h('div', {}, h('dt', {}, name), h('dd', {}, value)) : null;
const strength = v => v >= -60 ? 'แรง' : v >= -70 ? 'ดี' : v >= -80 ? 'อ่อน' : 'อ่อนมาก';
function devices(s, t) {
  const l = data.last || {}, state = (k, word) => h('span', { class: 'state ' + k }, word), at = newest();
  return [
    h('section', {}, h('h3', {}, 'เกตเวย์'), h('dl', {},
      row('สถานะ', state(s.board, boardWord(s))), row('ติดต่อล่าสุด', s.seen ? when(s.seen, t) : 'ยังไม่เคย'),
      row('สัญญาณ WiFi', s.board === 'on' && l.rssi != null ? strength(l.rssi) : null))),
    h('section', {}, h('h3', {}, 'สถานีตรวจวัด'), h('dl', {},
      row('สถานะ', state(s.head, s.head === 'on' ? 'ตอบอยู่' : WORD[s.head])), row('ได้ข้อมูลล่าสุด', at ? when(at, t) : 'ยังไม่เคย'),
      row('เปิดเครื่องล่าสุด', data.headBoot ? when(data.headBoot, t) : null))),
    h('section', { class: 'seven' }, h('h3', {}, 'เซนเซอร์ 7 ตัว'), h('table', {}, h('thead', {}, h('tr', {}, ['วัด', 'สถานะ', 'ตอบล่าสุด'].map(x => h('th', { scope: 'col' }, x)))),
      h('tbody', {}, SENSORS.map(([, what], i) => {
        const k = s.sensors[i], a = l.ages && l.ages[i], at = a > STALE ? l.at - a : a != null || k === 'on' ? l.at : null;
        return h('tr', {}, h('td', {}, what), h('td', {}, state(k, k === 'on' ? 'ตอบอยู่' : WORD[k])),
          h('td', {}, !l.at ? '–' : at ? stamp(at, t) : k === 'off' ? 'ยังไม่เคยตอบ' : 'ไม่ทราบ'));
      })))),
  ];
}

// ---------- กราฟ ----------
const charts = {};
const PLAN = [
  ['temp', { d: 1, least: 2 }], ['rh', { d: 1, least: 4, cap: 100 }], ['pm', { title: 'ฝุ่น', unit: 'µg/m³', d: 0, zero: true, least: 10, keys: ['pm25', 'pm10'] }],
  ['rain', { kind: 'bars', unit: 'mm', d: 1, zero: true, least: 2 }], ['wind', { d: 1, zero: true, least: 2 }], ['dir', { kind: 'dots', unit: '' }],
  ['noise', { d: 1, least: 4 }], ['lux', { d: 0, zero: true, least: 100 }], ['kpa', { d: 1, least: 0.6 }], ['gas7', { d: 0, zero: true, least: 10 }], ['gas8', { d: 1, zero: true, least: 1 }], ['gas9', { d: 1, zero: true, least: 1 }],
];
function draw(hist, r, t) {
  const until = Math.min(t - SLOT - 60, hist.t0 + 1e9), coarse = r.step > SLOT;
  for (const [key, p] of PLAN) {
    const m = MEASURES[key] || {}, c = charts[key] ||= (() => { const x = new Chart(); $('charts').append(x.el); return x; })();
    if (key === 'rain') {
      const lost = hist.rainLost;
      c.set({ ...p, title: r.rain < 86400 ? 'ฝนรายชั่วโมง' : 'ฝนรายวัน', t0: hist.t0, step: hist.rain.step, until, sim: demoName != null, series: [{ name: 'ฝน', color: 'c1', avg: hist.rain.mm }],
        note: lost ? `มีฝนเพิ่มอีก ${num(lost, 1)} mm ช่วงที่ข้อมูลขาด ไม่รู้ว่าตกเมื่อไร จึงไม่อยู่ในกราฟ` : '' });
      continue;
    }
    const series = (p.keys || [key]).map((k, i) => ({ name: MEASURES[k].name.replace('ฝุ่น ', ''), color: 'c' + (i + 1), avg: hist[k].avg, lo: coarse ? hist[k].lo : null, hi: coarse ? hist[k].hi : null }));
    c.el.hidden = key === 'kpa' && series[0].avg.every(v => v == null);                // สถานีตรวจวัดรุ่นนี้ไม่มีเซนเซอร์ความกดอากาศ
    c.el.classList.toggle('third', key.startsWith('gas'));
    c.el.classList.toggle('full', key === 'kpa');
    c.set({ title: m.name, unit: m.unit, known: key === 'dir' ? hist.wind.avg : null, tag: m.guess ? m.tag || 'ยังไม่ยืนยัน' : '', ...p, t0: hist.t0, step: hist.step, until, series, sim: demoName != null });
  }
  $('how').textContent = coarse ? `เส้นคือค่าเฉลี่ยทุก ${r.step / 3600} ชั่วโมง แถบจางคือค่าต่ำสุดถึงสูงสุด แถบเทาคือไม่มีข้อมูล`
    : 'ค่าทุก 5 นาที แถบเทาคือไม่มีข้อมูล';
}
async function past(force) {                     // โหลดกราฟเมื่อเปลี่ยนช่วง มีข้อมูลใหม่ หรือขึ้นชั่วโมงใหม่
  const t = now(), key = `${range} ${data.last && data.last.at} ${Math.floor(t / 3600)}`;
  if (key === shownFor && !force) return;
  shownFor = key;
  const r = RANGES[range], [from, to] = r.span(t), box = $('charts');
  box.setAttribute('aria-busy', 'true');
  try {
    const hist = await api.history(from, to, r.step, r.rain);
    if (range === '24h') day = hist;
    else { const d = RANGES['24h'], [a, b] = d.span(t); day = await api.history(a, b, d.step, d.rain); }
    if (key === shownFor) { draw(hist, r, t); paint(); }
  } catch (e) { shownFor = ''; if (e.status === 401) throw e; failed = trouble(e); paint(); }
  finally { box.removeAttribute('aria-busy'); }
}

// ---------- วาดและโหลดซ้ำ ----------
function paint() {
  if (!data) { put($('verdict'), h('h2', {}, failed ? 'โหลดข้อมูลไม่ได้' : 'กำลังโหลด'), failed ? h('p', {}, failed) : null); return; }
  const t = now(), s = judge(data, t), [title, time, hint] = verdict(s, t);
  $('station').className = 'station ' + ({ ok: 'good', sensors: 'warn', nostatus: 'warn', wait: 'warn' }[s.kind] || 'bad');
  put($('verdict'), h('h2', {}, title), time ? h('p', { class: 'when' }, time) : null, hint ? h('p', {}, hint) : null,
    failed ? h('p', { class: 'fail' }, `ข้อมูลที่แสดงเป็นของเวลา ${stamp(data.now, t)} ${failed}`) : null,
    data.ask && s.kind !== 'empty' ? h('p', { class: 'fail' }, `มีเกตเวย์เครื่องใหม่รอผู้ดูแลระบบอนุมัติ ขอเมื่อ ${when(data.ask[1], t)}`) : null);
  put($('chain'), chain(s));
  put($('values'), cell('temp', s, t), cell('rh', s, t), cell('pm25', s, t), cell('pm10', s, t), wind(s, t), rain(s, t), cell('noise', s, t), cell('lux', s, t), cell('kpa', s, t), gas(s, t));
  put($('devices'), devices(s, t));
}
async function refresh() {
  try {
    const d = await api.latest();
    data = d; loadedAt = performance.now(); failed = '';
    paint();
    await past();
  } catch (e) {
    if (!loggedIn() && demoName == null) { gate(); chrome('index.html'); return; }
    failed = trouble(e);
    paint();
  }
}

chrome('index.html');
if (gate()) {
  $('ranges').append(...Object.entries(RANGES).map(([k, r]) => h('label', {}, h('input', { type: 'radio', name: 'range', value: k, checked: k === range, onchange: () => { range = k; if (data) past(); } }), h('span', {}, r.name))));
  paint();
  refresh();
  let last = Date.now();
  const again = () => { last = Date.now(); refresh(); };
  setInterval(() => { if (document.hidden) return; if (Date.now() - last > 60000) again(); else paint(); }, 10000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden && Date.now() - last > 20000) again(); });
}
