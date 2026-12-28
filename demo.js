// ข้อมูลจำลองสำหรับทดสอบหน้าเว็บ สร้างในเบราว์เซอร์ทั้งหมด ไม่อ่านและไม่เขียนฐานข้อมูลจริง
// การคำนวณ latest, history, csv, problems ทำแบบเดียวกับฟังก์ชันใน Supabase (ไฟล์ supabase_setup.sql ของโปรเจค)
const DAY = 86400, TZ = 7 * 3600, SLOT = 300;
const midnight = t => Math.floor((t + TZ) / DAY) * DAY - TZ;
const SCENES = [
  ['ok', 'ปกติ'], ['board', 'เกตเวย์ออฟไลน์'], ['head', 'สถานีตรวจวัดไม่ตอบ'], ['sensors', 'เซนเซอร์หาย 2 ตัว'],
  ['glitch', 'อ่านพลาดรอบล่าสุด'], ['nostatus', 'ไม่ได้สถานะเซนเซอร์'], ['searching', 'สถานีตรวจวัดกำลังหาเซนเซอร์'],
  ['reset', 'สถานีตรวจวัดเพิ่งรีสตาร์ท'], ['backfill', 'เน็ตหลุดแล้วส่งย้อนหลัง'], ['wait', 'เกตเวย์เพิ่งกลับมา'], ['empty', 'รอข้อมูลรอบแรก'], ['never', 'เกตเวย์ยังไม่เคยติดต่อ'],
  ['ask', 'เกตเวย์แรกรออนุมัติ'], ['swap', 'เปลี่ยนเกตเวย์ รออนุมัติ'],
];
const KEYS = ['temp', 'rh', 'kpa', 'noise', 'pm25', 'pm10', 'lux', 'wind', 'dir', 'rain', 'gas7', 'gas8', 'gas9'];
const NONE = Object.fromEntries([...KEYS, 'sensors', 'headUp', 'bus', 'mode', 'headFw', 'ages'].map(k => [k, null]));

function random(seed) {                          // สุ่มแบบซ้ำเดิมได้
  return () => { seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
}

export function makeRows(scene, now) {           // 31 วัน แถวละ 5 นาที เรียงจากเก่าไปใหม่
  const r = random(20), end = Math.floor(now / SLOT) * SLOT, rows = [];
  const n = (a, b, d = 0) => +(a + r() * (b - a)).toFixed(d);
  let rain = 31.4, wet = 0, drift = 0, boot = end - 31.3 * DAY;
  for (let at = end - 31 * DAY; at <= end; at += SLOT) {
    const hour = ((at + TZ) % DAY) / 3600, back = (end - at) / 3600, sun = Math.max(0, Math.sin((hour - 6) / 12 * Math.PI));
    drift = drift * 0.98 + (r() - 0.5) * 0.35;
    if (r() < (hour > 14 && hour < 19 ? 0.012 : 0.0015)) wet = Math.floor(n(4, 20));
    if (wet) { wet--; rain += n(0.1, 2.2, 1); }
    if (Math.abs(back - 122) < 0.01) { rain = 0; boot = at - 40; }                     // 5 วันก่อน สถานีตรวจวัดรีสตาร์ท ตัวนับฝนเริ่มใหม่
    if (scene === 'reset' && Math.abs(back - 0.75) < 0.01) { rain = 0; boot = at - 130; }
    if (back > 9 * 24 + 2 && back < 9 * 24 + 9) continue;                               // 9 วันก่อน ไฟดับ 7 ชั่วโมง
    if ((scene === 'board' || scene === 'swap') && back < 5.2 || scene === 'wait' && back < 7.1 || ['empty', 'never', 'ask'].includes(scene)) continue;
    const row = {
      at, saved: at + 1 + (at / SLOT) % 2, fw: '1.3.1', ok: true, msg: 'OK', age: Math.floor(n(1, 11)), rssi: -58 - Math.floor(n(0, 9)),
      apSsid: 'WiFi-ตัวอย่าง', apMac: '02:00:00:AA:BB:0' + (back > 20 && back < 26 ? 2 : 1), apIp: '192.168.1.1',
      temp: +(25.4 + 6.2 * Math.max(0, Math.sin((hour - 7.5) / 13 * Math.PI)) - (wet ? 1.8 : 0) + drift + n(-0.15, 0.15, 2)).toFixed(1),
      rh: +Math.min(99, 88 - 24 * sun + (wet ? 9 : 0) - drift * 4 + n(-1, 1, 1)).toFixed(1), kpa: null,
      noise: +(41 + 9 * sun + (wet ? 8 : 0) + n(-3, 4, 1) + (r() < 0.03 ? n(8, 22, 1) : 0)).toFixed(1),
      pm25: Math.max(2, Math.round(11 + 5 * Math.cos((hour - 7) / 12 * Math.PI) + drift * 6 + n(-2, 2, 1) - (wet ? 5 : 0))), pm10: 0,
      lux: Math.round(sun ** 1.4 * 98000 * (wet ? 0.18 : n(0.75, 1, 2))), wind: 0, dir: 0, rain: +rain.toFixed(2),
      gas7: n(0, 2.4), gas8: n(0.3, 0.7, 1), gas9: n(0, 0.3, 1),
      sensors: 127, headUp: Math.floor(at - boot) % 65536, bus: 4800, mode: 1, headFw: 3, ages: [1, 1, 2, 2, 3, 3, 4],
    };
    row.pm10 = row.pm25 + Math.floor(n(6, 16));
    const sea = hour > 10 && hour < 19;                                                // กลางวันลมทะเล กลางคืนลมบก
    row.wind = +Math.max(0, (sea ? 2.4 + 2.2 * sun : 0.7) + n(-0.8, 1.1, 1)).toFixed(1);
    row.dir = ((sea ? 250 : 35) + Math.round(n(-38, 38)) + 360) % 360;
    if (back > 3 * 24 && back < 3 * 24 + 3 || scene === 'head' && back < 2.2)          // สถานีตรวจวัดไม่ตอบ
      Object.assign(row, NONE, { ok: false, msg: 'No reply', age: Math.round(((scene === 'head' && back < 2.2 ? 2.25 : 75.05) - back) * 3600) + 40 });
    if (scene === 'sensors' && back < 0.9) {
      const lost = Math.round((0.9 - back) * 3600) + 70;
      Object.assign(row, { wind: null, dir: null, sensors: 127 & ~6, ages: [1, lost, lost, 2, 3, 3, 4] });
    }
    if (at === end) {
      if (scene === 'glitch') Object.assign(row, { ok: false, msg: 'Bad data 17B', age: 34 });
      if (scene === 'nostatus') Object.assign(row, { sensors: null, headUp: null, bus: null, mode: null, headFw: null, ages: null });
      if (scene === 'searching') Object.assign(row, NONE, { sensors: 0, headUp: 41, bus: null, mode: 0, headFw: 3, ages: [null, null, null, null, null, null, null] });
    }
    if (back > 50 && back < 51.6) row.rssi = -83 - (at / SLOT) % 5;                     // 2 วันก่อน WiFi อ่อน
    if (scene === 'backfill' && back > 0.4 && back < 4.3) Object.assign(row, { rssi: null, apSsid: null, apMac: null, apIp: null, saved: end - 1400 });
    rows.push(row);
  }
  return rows;
}

// ฝนของแต่ละช่วงจากผลต่างของค่าสะสม ค่าลดลง = ตัวนับเริ่มใหม่ คืน Map เวลาเริ่มช่วง -> [mm, mm ที่ไม่รู้เวลา]
// แต่ถ้าโผล่เป็น 0 แล้วกลับมาไม่ต่ำกว่าเดิม = อ่านพลาด ใช้ค่าเดิมแทน ไม่งั้นค่าทั้งก้อนถูกบวกซ้ำ
export function rainBins(rows, from, to, bin) {
  const all = rows.filter(r => r.rain != null).map(r => ({ at: r.at, rain: r.rain })), out = new Map();
  for (let i = 0, prev = 0; i < all.length; i++) {
    if (all[i].rain) { prev = all[i].rain; continue; }
    let j = i;
    while (j < all.length && !all[j].rain) j++;
    if (j < all.length && all[j].rain >= prev) for (let k = i; k < j; k++) all[k].rain = prev;
    i = j - 1;
  }
  const x = all.filter(r => r.at <= to);
  let first = x.length;
  while (first && x[first - 1].at > from) first--;
  for (let i = Math.max(1, first); i < x.length; i++) {
    const a = x[i - 1], b = x[i], mm = b.rain >= a.rain ? b.rain - a.rain : b.rain;
    const slot = t => Math.floor((t - from) / bin), k = slot(b.at - 1e-6);
    const sure = b.at - a.at <= 3600 || a.at >= from && slot(a.at) === k;
    const cell = out.get(k) || [null, 0];
    if (sure) cell[0] = (cell[0] || 0) + Math.round(mm * 100) / 100; else cell[1] += Math.round(mm * 100) / 100;
    out.set(k, cell);
  }
  return out;
}
const total = (bins, i) => { let s = null; for (const c of bins.values()) if (c[i]) s = (s || 0) + c[i]; else if (c[i] === 0 && i === 0) s = s || 0; return s == null ? null : +s.toFixed(2); };

export function latest(rows, now, seen) {
  const last = rows.at(-1) || null, was = {};
  if (last) for (const k of KEYS)
    for (let i = rows.length - 1; i >= 0 && rows[i].at > last.at - 30 * DAY; i--)
      if (rows[i][k] != null) { was[k] = [rows[i][k], rows[i].at]; break; }
  const up = rows.filter(r => r.headUp != null && last && r.at > last.at - DAY);
  let headBoot = null;
  for (let i = 1; i < up.length; i++) {
    const d = (up[i - 1].headUp + up[i].at - up[i - 1].at - up[i].headUp + 131072) % 65536;
    if (Math.min(d, 65536 - d) > 120) headBoot = Math.max(headBoot || 0, up[i].at - up[i].headUp);
  }
  return { now: Math.floor(now), seen, last, was: last ? was : null, headBoot,
    rain1h: total(rainBins(rows, now - 3600, now, 3600), 0), rainDay: total(rainBins(rows, midnight(now), now, DAY), 0) };
}

export function history(rows, from, to, step, rain) {
  const n = Math.round((to - from) / step), cells = Array.from({ length: n }, () => []);
  for (const r of rows) if (r.at >= from && r.at < to) cells[Math.floor((r.at - from) / step)].push(r);
  const out = { t0: from, step }, mean = a => a.reduce((x, y) => x + y, 0) / a.length;
  for (const k of KEYS.filter(k => k !== 'dir' && k !== 'rain')) {
    const v = cells.map(c => c.map(r => r[k]).filter(x => x != null)), d = { temp: 2, kpa: 2, wind: 2, lux: 0, gas7: 2, gas8: 3, gas9: 2 }[k] ?? 1;
    out[k] = { avg: v.map(a => a.length ? +(k === 'noise' ? 10 * Math.log10(mean(a.map(x => 10 ** (x / 10)))) : mean(a)).toFixed(d) : null),
      lo: v.map(a => a.length ? Math.min(...a) : null), hi: v.map(a => a.length ? Math.max(...a) : null) };
  }
  out.dir = { avg: cells.map(c => {
    const a = c.filter(r => r.wind != null && r.dir != null);
    if (!a.length) return null;
    const e = mean(a.map(r => r.wind * Math.sin(r.dir * Math.PI / 180))), nn = mean(a.map(r => r.wind * Math.cos(r.dir * Math.PI / 180)));
    return Math.hypot(e, nn) >= 0.05 ? (Math.round(Math.atan2(e, nn) * 180 / Math.PI) + 360) % 360 : null;
  }) };
  const bins = rainBins(rows, from, to, rain);
  out.rain = { step: rain, mm: Array.from({ length: Math.round((to - from) / rain) }, (_, i) => { const c = bins.get(i); return c && c[0] != null ? +c[0].toFixed(2) : null; }) };
  out.rainLost = total(bins, 1);
  return out;
}

// ---------- บันทึกปัญหา ----------
export function makeBoots(scene, now) {          // การเปิดเครื่องของเกตเวย์ เรียงจากเก่าไปใหม่
  const end = Math.floor(now / SLOT) * SLOT, fw = '1.3.1';
  return [{ boot: end - 31 * DAY - 3000, fw, reset: 1 }, { boot: end - 12.3 * DAY + 77, fw, reset: 3 }, { boot: end - (9 * 24 + 2) * 3600 - 130, fw, reset: 1 },
    ...(scene === 'wait' ? [{ boot: Math.floor(now) - 100, fw, reset: 1 }] : [])];
}
export const makeNotes = now => [{ at: Math.floor(now / SLOT) * SLOT - (9 * 24 + 5) * 3600, note: 'ไฟดับทั้งโรงงาน (ตัวอย่างหมายเหตุที่คนเขียนเอง)' }];

// ต้องคิดแบบเดียวกับ public.problems ในฐานข้อมูล ความหมายของแต่ละช่องอยู่ที่นั่น
const lostIds = r => r.age != null && r.age <= 60 && r.sensors != null;
const BAD = {                                    // แต่ละรอบเข้าข่ายไหม คืนบิตของเซนเซอร์ที่โดน (0 = ไม่เจาะจง) ไม่เข้าข่ายคืน null
  late: r => r.saved - r.at > 600 ? 0 : null,
  head: r => r.age == null || r.age > 60 ? 0 : null,
  sensor: r => lostIds(r) && (r.sensors & 127) !== 127 ? 127 & ~r.sensors : null,
  gas: r => lostIds(r) && ((r.gas7 == null) * 16 | (r.gas8 == null) * 32 | (r.gas9 == null) * 64) & r.sensors || null,
  wifi: r => r.rssi != null && r.rssi < -80 ? 0 : null,
};
export function problems(rows, from, to, now, boots, notes) {
  const last = rows.at(-1), off = !!last && now - last.at > 3 * SLOT + 60, ev = [], holes = [];
  const hole = (prev, next, b, n, fw) => {
    const x = boots.filter(y => y.boot > prev && y.boot <= next);
    holes.push([prev, next]);
    ev.push({ kind: 'gap', a: prev + SLOT, b, n, fw, ...(x.length && { boot: x[0].boot, reset: x[0].reset, times: x.length }) });
  };
  for (let i = 1; i < rows.length; i++) {
    const p = rows[i - 1], r = rows[i];
    if (r.at - p.at > 1.5 * SLOT) hole(p.at, r.at, r.at - SLOT, Math.round((r.at - p.at) / SLOT) - 1, r.fw !== p.fw ? r.fw : null);
  }
  if (off) hole(last.at, now, null, Math.floor((now - last.at) / SLOT), null);
  for (const [kind, test] of Object.entries(BAD)) {
    const runs = [];
    for (const r of rows) {
      const ids = test(r);
      if (ids == null) continue;
      if (!runs.length || r.at - runs.at(-1).at(-1).r.at > 3600) runs.push([]);
      runs.at(-1).push({ r, ids });
    }
    for (const run of runs.filter(x => x.length >= (kind === 'wifi' || kind === 'gas' ? 3 : 1))) {
      const b = run.at(-1).r.at;
      ev.push({ kind, a: run[0].r.at, b: b < last.at || off || kind === 'late' ? b : null, n: run.length, ids: run.reduce((x, y) => x | y.ids, 0) || null,
        ...(kind === 'wifi' && { lo: Math.min(...run.map(x => x.r.rssi)) }),
        ...(kind === 'late' && { back: Math.max(...run.map(x => x.r.saved)), nowifi: run.filter(x => x.r.rssi == null).length }) });
    }
  }
  for (const y of boots) {
    const was = rows.filter(r => r.at < y.boot).at(-1);
    if (was && was.fw === y.fw && !holes.some(([a, b]) => y.boot > a && y.boot <= b)) ev.push({ kind: 'restart', a: y.boot, b: y.boot, n: 0, boot: y.boot, reset: y.reset, times: 1 });
  }
  const up = rows.filter(r => r.headUp != null);
  for (let i = 1; i < up.length; i++) {
    const d = (up[i - 1].headUp + up[i].at - up[i - 1].at - up[i].headUp + 131072) % 65536, at = up[i].at - up[i].headUp;
    if (Math.min(d, 65536 - d) > 120) ev.push({ kind: 'headboot', a: at, b: at, n: 0 });
  }
  const till = Math.min(to, now - 60), mine = rows.filter(r => r.at >= from && r.at < till), order = (x, y) => y.a - x.a || (x.kind < y.kind ? -1 : 1);
  return { now: Math.floor(now), born: rows.length ? rows[0].at : null, since: boots.length ? boots[0].boot : null,
    slots: rows.length ? Math.max(0, Math.ceil(till / SLOT) - Math.ceil(Math.max(from, rows[0].at) / SLOT)) : 0, rows: mine.length, silent: mine.filter(r => BAD.head(r) != null).length,
    list: ev.filter(v => v.a < to && (v.b ?? now) >= from).sort(order).map(v => {
      const note = notes.filter(t => (t.kind ?? v.kind) === v.kind && t.at >= v.a - SLOT && t.at <= (v.b ?? now) + SLOT).map(t => t.note).join(' ');
      return Object.fromEntries(Object.entries({ ...v, note: note || null }).filter(([, x]) => x != null));
    }) };
}

const HEAD = ['เวลา (UTC+7)', 'สถานะ', 'อุณหภูมิ (°C)', 'ความชื้น (%RH)', 'ความกดอากาศ (kPa)', 'เสียง (dB)', 'PM2.5 (ug/m3)', 'PM10 (ug/m3)', 'แสง (lux)',
  'ความเร็วลม (m/s)', 'ทิศลม (องศา)', 'ฝนสะสม (mm)', 'ก๊าซ CO ID 7 (ppm)', 'ก๊าซ NO2 ID 8 (ppm ค่าดิบหาร 10)', 'ก๊าซ SO2 ID 9 (ppm ค่าดิบหาร 10)',
  'เซนเซอร์ที่ไม่ตอบ (ID)', 'ผลการอ่านสถานีตรวจวัด', 'อายุค่า (วินาที)', 'WiFi (dBm)', 'เฟิร์มแวร์เกตเวย์', 'สถานีตรวจวัดทำงานมา (วินาที)', 'baud สายเซนเซอร์', 'โหมดสถานีตรวจวัด', 'เฟิร์มแวร์สถานีตรวจวัด',
  ...[1, 2, 3, 4, 7, 8, 9].map(i => `อายุ ID ${i} (วินาที)`), 'SSID (access point)', 'MAC address (access point)', 'IP (เราเตอร์ที่แจก IP)'];
export function csv(rows, from, to, head, mark = '') {
  const v = x => x == null ? '' : String(x), MODE = ['กำลังหาเซนเซอร์', 'ถามเซนเซอร์เอง', 'ฟังบอร์ดเดิม'];
  return (head ? '\uFEFF' + HEAD.join(',') + '\r\n' : '') + rows.filter(r => r.at >= from && r.at < to).map(r => [
    new Date((r.at + TZ) * 1000).toISOString().slice(0, 19).replace('T', ' '),
    mark + (r.age == null || r.age > 60 ? 'สถานีตรวจวัดไม่ตอบ' : r.sensors == null ? 'ไม่รู้สถานะเซนเซอร์' : (r.sensors & 127) !== 127 ? 'เซนเซอร์ไม่ครบ' : 'ปกติ'),
    ...['temp', 'rh', 'kpa', 'noise', 'pm25', 'pm10', 'lux', 'wind', 'dir', 'rain', 'gas7', 'gas8', 'gas9'].map(k => v(r[k])),
    r.sensors == null ? '' : [1, 2, 3, 4, 7, 8, 9].filter((_, i) => !(r.sensors >> i & 1)).join(' '),
    '"' + v(r.msg).replaceAll('"', '""') + '"', v(r.age), v(r.rssi), v(r.fw), v(r.headUp), v(r.bus), r.mode == null ? '' : MODE[r.mode] ?? v(r.mode), v(r.headFw),
    ...Array.from({ length: 7 }, (_, i) => v(r.ages && r.ages[i])),
    r.apSsid == null ? '' : '"' + r.apSsid.replaceAll('"', '""') + '"', v(r.apMac), v(r.apIp),
  ].join(',') + '\r\n').join('');
}

export function makeDemo(name) {
  const scene = SCENES.some(s => s[0] === name) ? name : 'ok';
  let made = 0, rows = [];
  const get = () => { const now = Date.now() / 1000, slot = Math.floor(now / SLOT); if (slot !== made) { made = slot; rows = makeRows(scene, now); } return rows; };
  return {
    scenes: SCENES, scene,
    latest: async () => {
      const r = get(), now = Date.now() / 1000;
      const d = latest(r, now, scene === 'never' || scene === 'ask' ? null : scene === 'empty' || scene === 'wait' ? Math.floor(now) - 40 : r.at(-1).saved);
      return scene === 'ask' || scene === 'swap' ? { ...d, ask: ['Mobility-LoRa-00AA', Math.floor(now) - 25] } : d;
    },
    history: async (from, to, step, rain) => history(get(), from, to, step, rain),
    rows: async (from, to, limit) => get().filter(r => r.at >= from && r.at < to).reverse().slice(0, limit),
    csv: async (from, to, head) => csv(get(), from, to, head, 'ข้อมูลจำลอง: '),
    problems: async (from, to) => { const now = Date.now() / 1000; return problems(get(), from, to, now, ['empty', 'never', 'ask'].includes(scene) ? [] : makeBoots(scene, now), makeNotes(now)); },
  };
}
