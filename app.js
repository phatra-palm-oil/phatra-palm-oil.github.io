// ส่วนกลางของทุกหน้า: ล็อกอิน, อ่านข้อมูลจาก Supabase, เวลาไทย, การตัดสินสถานะ
// กฎของผู้ใช้ (28 ธ.ค. 2569): ข้อความบนเว็บห้ามบอกว่าใช้ระบบ ฐานข้อมูล หรือเซิร์ฟเวอร์อะไร และห้ามแสดงข้อความดิบจากเซิร์ฟเวอร์ (ดู trouble)
// ข้อความสถานะของอุปกรณ์ให้ใช้ตามเวอร์ชันของ 28 ธ.ค. 07:50 น. (commit 2f91eb2) รวมคำแนะนำให้ตรวจไฟเลี้ยง WiFi, DTU และเสาอากาศ ห้ามตัดหรือเปลี่ยนคำเอง
import { SUPABASE_URL, SUPABASE_KEY } from './config.js';

// ---------- สร้างองค์ประกอบหน้าเว็บ (ข้อความใส่เป็นตัวอักษรล้วนเสมอ ไม่แปลเป็น HTML) ----------
const SVG = 'http://www.w3.org/2000/svg';
export function h(tag, attrs = {}, ...kids) {
  const svg = tag.startsWith('svg:');
  const el = svg ? document.createElementNS(SVG, tag.slice(4)) : document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'class' && !svg) el.className = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  el.append(...kids.flat().filter(x => x != null && x !== false));
  return el;
}
export const $ = id => document.getElementById(id);

// ---------- ค่าที่วัดได้ ----------
// d = ทศนิยม, id = เซนเซอร์ที่วัด, guess = หน่วยหรือชนิดยังไม่ยืนยันกับเซนเซอร์จริง, tag = ข้อความบนป้าย (ไม่ใส่ = ยังไม่ยืนยัน)
// ชื่อและหน่วยต้องตรงกับหัวตาราง CSV ใน public.log_csv และ demo.js หน่วยใช้ตามคู่มือของเซนเซอร์ ไม่ใช่ตามเว็บเก่า
// ฝุ่นเป็น µg/m³ (SN-300BYH-M) ก๊าซเป็น ppm
// div = ตัวหารตอนแสดงผล ฐานข้อมูลเก็บค่าดิบ ต้องตรงกับ public.log_csv   CO ไม่หาร (27 ธ.ค. 2569) เพราะเกตเวย์ 1.3.4 อ่านตรงตอน DTU เงียบแล้ว และคู่มือตระกูล VMS-3002 ไม่ให้หาร
// NO2 กับ SO2 หาร 10 ตามที่ผู้ใช้กำหนด 27 ธ.ค. 2569 โดยคาดว่าเป็นรุ่น 20P ยังไม่เห็นป้าย (คู่มือ: 20P หาร 10, 2000P ไม่หาร)
export const MEASURES = {
  temp:  { name: 'อุณหภูมิ', unit: '°C', d: 1, id: 1 },
  rh:    { name: 'ความชื้น', unit: '%RH', d: 1, id: 1 },
  pm25:  { name: 'ฝุ่น PM2.5', unit: 'µg/m³', d: 0, id: 1 },
  pm10:  { name: 'ฝุ่น PM10', unit: 'µg/m³', d: 0, id: 1 },
  noise: { name: 'เสียง', unit: 'dB', d: 1, id: 1 },
  lux:   { name: 'แสง', unit: 'lux', d: 0, id: 1 },
  kpa:   { name: 'ความกดอากาศ', unit: 'kPa', d: 1, id: 1 },
  wind:  { name: 'ความเร็วลม', unit: 'm/s', d: 1, id: 2 },
  dir:   { name: 'ทิศลม', unit: '°', d: 0, id: 3 },
  rain:  { name: 'ฝนสะสม', unit: 'mm', d: 2, id: 4 },
  gas7:  { name: 'ก๊าซ CO', unit: 'ppm', d: 0, id: 7 },
  gas8:  { name: 'ก๊าซ NO2', unit: 'ppm', d: 1, id: 8, div: 10 },
  gas9:  { name: 'ก๊าซ SO2', unit: 'ppm', d: 1, id: 9, div: 10 },
};
export const SENSORS = [   // เรียงตามบิตของ sensors และลำดับใน ages
  [1, 'อากาศ ฝุ่น เสียง แสง'], [2, 'ความเร็วลม'], [3, 'ทิศลม'], [4, 'ฝน'], [7, 'ก๊าซ CO'], [8, 'ก๊าซ NO2'], [9, 'ก๊าซ SO2'],
];
export const HEAD_MODE = ['กำลังหาเซนเซอร์', 'ถามเซนเซอร์เอง', 'ฟังบอร์ดเดิมอย่างเดียว'];
const COMPASS = ['เหนือ', 'ตะวันออกเฉียงเหนือ', 'ตะวันออก', 'ตะวันออกเฉียงใต้', 'ใต้', 'ตะวันตกเฉียงใต้', 'ตะวันตก', 'ตะวันตกเฉียงเหนือ'];
export const compass = deg => COMPASS[Math.round(deg / 45) % 8];
export const num = (v, d = 0) => v == null ? '–' : (+v).toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });

export function headMessage(msg) {
  if (!msg) return 'ไม่มีข้อความ';
  if (msg === 'OK') return 'อ่านได้ปกติ';
  if (msg === 'No reply') return 'ไม่มีคำตอบจากสถานีตรวจวัด';
  if (msg === 'Reading...') return 'กำลังอ่านครั้งแรก';
  if (msg === 'DTU 9600 OK') return 'DTU อยู่ในโหมดตั้งค่า กดปุ่ม Mode ที่ DTU จนไฟ M1/M0 ดับทั้งคู่';
  if (msg === 'DTU set failed') return 'ตั้งค่า DTU ไม่สำเร็จ เกตเวย์จะลองใหม่เอง';
  if (msg.startsWith('Bad data')) return `ได้ข้อมูลแต่อ่านไม่ออก (${msg.slice(9)}) ตรวจ baud rate และสาย A/B`;
  if (msg.startsWith('Exception')) return `สถานีตรวจวัดตอบว่าคำสั่งผิด (${msg})`;
  return msg;
}

// ---------- เวลาไทย (UTC+7) ไม่ขึ้นกับเขตเวลาของเครื่องที่เปิดดู หน่วยเป็นวินาทีตั้งแต่ 1970 ----------
const MONTH = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
export const TZ = 7 * 3600, DAY = 86400;
const two = n => String(n).padStart(2, '0');
const th = t => new Date((t + TZ) * 1000);
export const clock = t => { const d = th(t); return `${two(d.getUTCHours())}:${two(d.getUTCMinutes())}`; };
export const dayMonth = t => { const d = th(t); return `${d.getUTCDate()} ${MONTH[d.getUTCMonth()]}`; };
export const fullDay = t => `${dayMonth(t)} ${th(t).getUTCFullYear() + 543}`;
const WEEK = ['อาทิตย์', 'จันทร์', 'อังคาร', 'พุธ', 'พฤหัสบดี', 'ศุกร์', 'เสาร์'];
export const longDay = t => `${WEEK[th(t).getUTCDay()]} ${fullDay(t)}`;
export const isoDay = t => th(t).toISOString().slice(0, 10);
export const midnight = t => Math.floor((t + TZ) / DAY) * DAY - TZ;
export const fromIsoDay = s => Date.parse(s + 'T00:00:00+07:00') / 1000;
export const epoch = v => typeof v === 'number' ? v : Date.parse(v) / 1000;
export const stamp = (t, now) => midnight(t) === midnight(now) ? `${clock(t)} น.` : `${dayMonth(t)} ${clock(t)} น.`;
export function ago(s) {
  if (s < 45) return 'เมื่อสักครู่';
  if (s < 3600) return `${Math.max(1, Math.round(s / 60))} นาทีที่แล้ว`;
  if (s < DAY) return `${Math.floor(s / 3600)} ชั่วโมงที่แล้ว`;
  return `${Math.floor(s / DAY)} วันที่แล้ว`;
}

// ---------- ตัดสินสถานะ ----------
export const SLOT = 300;                         // เกตเวย์ส่งทุก 5 นาที
const LATE = 3 * SLOT + 60;                      // ขาด 3 รอบ = ออฟไลน์
export const STALE = 60;                         // ค่าอายุเกิน 60 วินาทีตอนเกตเวย์เก็บ = สถานีตรวจวัดไม่ตอบ
export function judge(d, now) {
  const last = d.last, seen = Math.max(d.seen || 0, last ? last.saved || last.at : 0);
  const s = { seen, board: 'none', head: 'unknown', sensors: SENSORS.map(() => 'unknown'), fresh: false, lost: [] };
  if (!seen) return { ...s, kind: 'empty' };
  if (now - seen > LATE) return { ...s, board: 'off', kind: 'board' };
  s.board = 'on';
  if (!last || now - last.at > LATE) return { ...s, head: 'wait', kind: 'wait' };
  if (last.age == null || last.age > STALE) return { ...s, head: 'off', kind: 'head' };
  s.fresh = true;
  s.head = 'on';
  if (last.sensors == null) return { ...s, kind: 'nostatus' };
  s.sensors = SENSORS.map((_, i) => last.sensors >> i & 1 ? 'on' : 'off');
  s.lost = SENSORS.filter((_, i) => s.sensors[i] === 'off').map(x => x[0]);
  return { ...s, kind: s.lost.length ? 'sensors' : 'ok' };
}
// ค่าหนึ่งตัว: ปัจจุบัน / ค่าเก่าพร้อมเวลาที่วัดได้ / ไม่มีข้อมูล
export function reading(d, state, key) {
  const last = d.last, was = d.was && d.was[key];
  if (state.fresh && last[key] != null) return { v: last[key], at: last.at, now: true };
  if (was) return { v: was[0], at: was[1], now: false };
  return { v: null, none: key === 'kpa' && state.fresh && last.temp != null };       // สถานีตรวจวัดรุ่นนี้ไม่มีเซนเซอร์
}

// ---------- ล็อกอิน (Supabase Auth) ----------
export const demoName = new URLSearchParams(location.search).get('demo');
export const configured = !!(SUPABASE_URL && SUPABASE_KEY);
const STORE = 'krabi-lora-session';
const load = () => { try { return JSON.parse(localStorage.getItem(STORE)); } catch { return null; } };
let session = load();
function save(s) {
  session = s;
  try { s ? localStorage.setItem(STORE, JSON.stringify(s)) : localStorage.removeItem(STORE); } catch { /* โหมดส่วนตัว: จำเฉพาะหน้านี้ */ }
}
export const loggedIn = () => !!session;
export const who = () => session && session.email;

export class ApiError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}
async function request(path, options = {}, bearer) {
  if (demoName != null) throw new Error('โหมดข้อมูลจำลองห้ามติดต่อฐานข้อมูลจริง');
  let r;
  try {
    r = await fetch(SUPABASE_URL + path, {
      ...options, cache: 'no-store', signal: AbortSignal.timeout(25000),
      headers: { apikey: SUPABASE_KEY, 'Content-Type': 'application/json', ...(bearer && { Authorization: 'Bearer ' + bearer }) },
    });
  } catch { throw new ApiError(0, 'ติดต่อฐานข้อมูลไม่ได้'); }
  const text = await r.text();
  let body = null;
  try { body = text ? JSON.parse(text) : null; } catch { /* ไม่ใช่ JSON */ }
  if (!r.ok) throw new ApiError(r.status, 'HTTP ' + r.status);
  return body;
}
const keep = (s, email) => save({ access: s.access_token, refresh: s.refresh_token, until: Date.now() / 1000 + s.expires_in, email,
  viewer: !!(s.user && s.user.app_metadata && s.user.app_metadata.viewer) });          // ฐานข้อมูลตรวจสิทธิ์เองอีกชั้น ตรงนี้ใช้เลือกข้อความเท่านั้น

// ตำแหน่งของคนที่ล็อกอิน: มือถือและแท็บเล็ตต้องเปิด GPS ไม่งั้นเข้าสู่ระบบไม่ได้ คอมพิวเตอร์และทีวีใช้เท่าที่เบราว์เซอร์ให้ ถ้าไม่ให้ เซิร์ฟเวอร์หาพื้นที่จาก IP
// เบราว์เซอร์บอกแค่พิกัดกับความคลาดเคลื่อน ไม่บอกว่ามาจากชิป GPS หรือ Wi-Fi จึงตัดสินที่ความคลาดเคลื่อน ปิดตำแหน่งแบบแม่นยำไว้จะคลาดเคลื่อนเป็นกิโลเมตร
const UA = navigator.userAgent, TOUCH = navigator.maxTouchPoints > 0;
const IOS = /iPhone|iPad|iPod/.test(UA) || (/Macintosh/.test(UA) && TOUCH);                                   // iPad แจ้งตัวเองว่าเป็น Mac
const HANDHELD = IOS || (/Android/.test(UA) ? TOUCH && !/\bTV\b/.test(UA) : /X11; Linux/.test(UA) && matchMedia('(pointer: coarse)').matches);      // Android ที่เปิดแบบเว็บเดสก์ท็อปแจ้งว่าเป็น Linux
const IN_APP = /\bLine\//.test(UA) ? 'LINE' : /FBA[NV]/.test(UA) ? 'Facebook' : /Instagram/.test(UA) ? 'Instagram' : '';      // เบราว์เซอร์ในแอปแชตมักไม่ให้ตำแหน่งกับเว็บ
const NEAR = 500;                                // เมตร ต้องตรงกับ public.web_checkin
class NoSpot extends Error {
  constructor(why, acc) { super(why); this.why = why; this.acc = acc; }      // why: denied = ไม่อนุญาต, rough = หยาบเกิน, lost = หาไม่ได้
}
let spot = null;                                 // ใช้ซ้ำใน 2 นาที เผื่อพิมพ์รหัสผ่านผิด จะได้ไม่ต้องรอหาตำแหน่งใหม่
async function locate() {
  if (spot && Date.now() - spot.when < 120000) return spot.at;
  const at = await new Promise((done, fail) => {
    const geo = navigator.geolocation;
    let best = null, good = false, off = false, timer, id;
    const stop = why => {
      clearTimeout(timer);
      if (geo) geo.clearWatch(id);
      if (best && (best.accuracy <= NEAR || !HANDHELD)) done({ p_lat: best.latitude, p_lon: best.longitude, p_acc: best.accuracy });
      else if (!HANDHELD) done({});
      else fail(new NoSpot(best ? 'rough' : why, best && best.accuracy));
    };
    const within = seconds => { clearTimeout(timer); timer = setTimeout(stop, seconds * 1000, 'lost'); };
    if (!geo) return stop('lost');
    within(!HANDHELD ? 15 : IN_APP ? 20 : 60);   // รวมเวลาที่รอคนกดอนุญาต
    id = geo.watchPosition(p => {
      const first = !best;
      if (first || p.coords.accuracy < best.accuracy) best = p.coords;
      if (!HANDHELD || best.accuracy <= 50) stop();
      else if (best.accuracy <= NEAR) { if (!good) { good = true; within(4); } }                              // ใช้ได้แล้ว รออีกนิดเผื่อแม่นขึ้น
      else if (first) within(25);
    }, e => {
      if (e.code === 1) stop('denied');
      else if (!best && !off) { off = true; within(8); }                                                      // GPS ปิดอยู่หรือยังจับสัญญาณไม่ได้
    }, { enableHighAccuracy: true, maximumAge: 30000 });
  });
  spot = { at, when: Date.now() };
  return at;
}

// ล็อกอินแล้วแจ้งตำแหน่งทันที ฐานข้อมูลให้ดูข้อมูลเฉพาะการล็อกอินที่แจ้งตำแหน่งแล้ว แจ้งไม่สำเร็จจึงไม่นับว่าล็อกอิน
async function enter(email, password, at) {
  const s = await request('/auth/v1/token?grant_type=password', { method: 'POST', body: JSON.stringify({ email, password }) });
  try { await request('/rest/v1/rpc/web_checkin', { method: 'POST', body: JSON.stringify({ p_page: PAGE, p_gps: HANDHELD, ...at }) }, s.access_token); }
  catch (e) {
    await request('/auth/v1/logout?scope=local', { method: 'POST' }, s.access_token).catch(() => {});
    throw e.status === 422 ? new NoSpot('denied') : e;
  }
  mark();
  keep(s, email);
  navigator.sendBeacon(SUPABASE_URL + '/functions/v1/place');                                                  // ให้เซิร์ฟเวอร์เติมชื่อตำบลในประวัติ ไม่ต้องรอผล
}
export async function logout() {
  const s = session;
  save(null);
  if (s) await request('/auth/v1/logout?scope=local', { method: 'POST' }, s.access).catch(() => {});
}
let renewing = null;
async function token(force) {
  if (!session) throw new ApiError(401, 'ยังไม่ได้ล็อกอิน');
  if (!force && session.until - Date.now() / 1000 > 60) return session.access;
  const used = session.refresh, other = load();
  if (other && other.refresh !== used) { session = other; return token(); }           // แท็บอื่นต่ออายุให้แล้ว
  renewing ||= request('/auth/v1/token?grant_type=refresh_token', { method: 'POST', body: JSON.stringify({ refresh_token: used }) })
    .then(s => keep(s, session.email))
    .catch(e => { if (e.status >= 400 && e.status < 500) save(null); throw e.status ? new ApiError(401, 'ต้องเข้าสู่ระบบอีกครั้ง') : e; })
    .finally(() => { renewing = null; });
  await renewing;
  return session.access;
}
async function send(path, options) {
  try { return await request(path, options, await token()); }
  catch (e) { if (e.status !== 401 || !session) throw e; }
  return request(path, options, await token(true));
}

// ---------- ไม่ได้เปิดหน้าเว็บเกิน 30 นาที ต้องล็อกอินใหม่ ----------
// ปิดหน้า สลับไปแอปอื่น หรือจอดับ = ไม่ได้เปิด   จอที่เปิดหน้านี้ค้างไว้ไม่หลุด
const IDLE = 30 * 60;                            // วินาที ฐานข้อมูลตรวจอีกชั้น (private.web_idle) จะเปลี่ยนต้องแก้ทั้งสองที่
const PAGE = crypto.randomUUID();                // หน้านี้ตั้งแต่เปิดจนปิด ให้ฐานข้อมูลรู้ว่าเน็ตหลุดแต่ไม่ได้ปิดหน้า
const SEEN = 'krabi-lora-seen';
let seenAt = 0, beat = 0, beating = null, here = 'index.html';
function mark() { seenAt = Date.now() / 1000; try { localStorage.setItem(SEEN, seenAt); } catch { /* จำเฉพาะหน้านี้ */ } }
function idle() {
  let t = 0;
  try { t = +localStorage.getItem(SEEN) || 0; } catch { /* จำเฉพาะหน้านี้ */ }
  t = Math.max(t, seenAt);
  return !!session && t > 0 && Date.now() / 1000 - t > IDLE;
}
function follow() {                              // แท็บอื่นล็อกอินใหม่หรือต่ออายุแล้ว ใช้ของแท็บนั้น
  const s = load();
  if (session && s && s.refresh !== session.refresh) session = s;
}
function expire() {                              // พาไปหน้าเข้าสู่ระบบโดยไม่บอกเหตุผล (ผู้ใช้กำหนด) วาดฟอร์มทับเลย ไม่โหลดหน้าใหม่ เพราะตอนเพิ่งเปิดจอเน็ตอาจยังไม่มา
  logout();
  gate();
  chrome(here);
}
async function alive() {                         // บอกฐานข้อมูลทุก 1 นาทีว่ายังเปิดหน้าอยู่ ต้องเรียกก่อนอ่านข้อมูล
  if (Date.now() / 1000 - beat < 55) return;
  beating ||= send('/rest/v1/rpc/web_beat', { method: 'POST', body: JSON.stringify({ p_page: PAGE }) }).then(state => {
    if (state === 'open') { beat = Date.now() / 1000; return; }
    if (session) expire();
    throw new ApiError(401, 'ต้องเข้าสู่ระบบอีกครั้ง');
  }).finally(() => { beating = null; });
  await beating;
}
function tick() {
  if (document.hidden || !session || invite || demoName != null) return;
  follow();
  if (idle()) return expire();
  mark();
  alive().catch(() => {                          // เน็ตหลุด รอบหน้าลองใหม่ ถ้าการล็อกอินใช้ไม่ได้แล้ว ให้ล็อกอินใหม่
    if (!session && !$('main').hidden) { gate(); chrome(here); }
  });
}
async function call(path, options) { await alive(); return send(path, options); }
const rpc = (name, args = {}) => call('/rest/v1/rpc/' + name, { method: 'POST', body: JSON.stringify(args) });
const iso = t => new Date(t * 1000).toISOString();

// ---------- อ่านข้อมูล ----------
const DIV = Object.entries(MEASURES).filter(([, m]) => m.div).map(([k, m]) => [k, v => v == null ? null : +(v / m.div).toFixed(4)]);
const live = {
  latest: async () => {
    const d = await rpc('latest');
    for (const [k, f] of DIV) {
      if (d.last) d.last[k] = f(d.last[k]);
      if (d.was && d.was[k]) d.was[k][0] = f(d.was[k][0]);
    }
    return d;
  },
  history: async (from, to, step, rain) => {
    const d = await rpc('history', { p_from: iso(from), p_to: iso(to), p_step: step + ' seconds', p_rain: rain + ' seconds' });
    for (const [k, f] of DIV) for (const s in d[k]) d[k][s] = d[k][s].map(f);
    return d;
  },
  rows: async (from, to, limit) => (await call(`/rest/v1/readings?select=*&at=gte.${iso(from)}&at=lt.${iso(to)}&order=at.desc&limit=${limit}`))
    .map(r => ({ ...r, at: epoch(r.at), saved: epoch(r.saved), ...Object.fromEntries(DIV.map(([k, f]) => [k, f(r[k])])) })),
  csv: (from, to, head) => rpc('log_csv', { p_from: iso(from), p_to: iso(to), p_head: head }),
  problems: (from, to) => rpc('problems', { p_from: iso(from), p_to: iso(to) }),
};
export const api = demoName != null ? (await import('./demo.js?v=3')).makeDemo(demoName) : live;

// ช่วงเวลาของกราฟ: ความกว้างช่องและช่วงรวมฝน (วินาที)
export const RANGES = {
  '24h': { name: '24 ชั่วโมง', step: 300, rain: 3600, span: n => { const to = Math.floor(n / 3600) * 3600 + 3600; return [to - DAY, to]; } },
  '7d':  { name: '7 วัน', step: 3600, rain: DAY, span: n => [midnight(n) - 6 * DAY, midnight(n) + DAY] },
  '30d': { name: '30 วัน', step: 3 * 3600, rain: DAY, span: n => [midnight(n) - 29 * DAY, midnight(n) + DAY] },
};

// ---------- กรอบหน้าเว็บที่ใช้ร่วมกัน ----------
export function chrome(page) {
  here = page;
  const q = demoName != null ? '?demo=' + encodeURIComponent(demoName) : '';
  const link = (href, name) => h('a', { href: href + q, 'aria-current': page === href ? 'page' : null }, name);
  $('nav').replaceChildren(link('index.html', 'ภาพรวม'), link('log.html', 'Log'), link('problems.html', 'บันทึกปัญหา'));
  if (demoName != null) $('nav').append(h('a', { href: page }, 'ออกจากข้อมูลจำลอง'));
  else if (loggedIn()) $('nav').append(h('button', { type: 'button', onclick: async () => { await logout(); location.reload(); } }, 'ออกจากระบบ'));
  if (demoName != null) {
    const pick = h('select', { id: 'scene', onchange: e => { location.search = '?demo=' + encodeURIComponent(e.target.value); } },
      api.scenes.map(([k, name]) => h('option', { value: k, selected: k === api.scene }, name)));
    document.body.prepend(h('div', { class: 'demo', role: 'note' }, h('strong', {}, 'ข้อมูลจำลอง ไม่ใช่ค่าจริง'), h('label', { for: 'scene' }, 'สถานการณ์'), pick));
    document.title = 'ข้อมูลจำลอง: ' + document.title;
  }
}

// ---------- ฟอร์มเข้าสู่ระบบและตั้งรหัสผ่าน ----------
// ข้อความในหน้าเข้าสู่ระบบและหน้าตั้งรหัสผ่านใช้ภาษาทางการ (ผู้ใช้กำหนด)   \u2060 กันไม่ให้คำถูกตัดคนละบรรทัด
const ASK = HANDHELD ? 'กรุณาเปิดใช้งาน GPS และเลือก “อนุญาต” เมื่อเบราว์เซอร์ขอเข้าถึงตำแหน่ง มิฉะนั้นจะไม่สามารถเข้า\u2060สู่\u2060ระบบได้'
  : 'กรุณาเลือก “อนุญาต” เมื่อเบราว์เซอร์ขอเข้าถึงตำแหน่ง';
function help({ why, acc }) {                    // หาตำแหน่งไม่ได้: บอกว่าต้องเปิดอะไรตรงไหน
  const real = IOS ? 'Safari' : 'Chrome', IOS_SET = 'การตั้งค่า > ความเป็นส่วนตัวและความปลอดภัย > บริการหาตำแหน่งที่ตั้ง';
  const app = /CriOS/.test(UA) ? 'Chrome' : /EdgiOS/.test(UA) ? 'Edge' : /FxiOS/.test(UA) ? 'Firefox' : IN_APP || 'เว็บไซต์ Safari (Safari Websites)';
  const steps = (title, ...list) => [h('p', {}, title), h('ol', {}, list.map(x => h('li', {}, x)))];
  if (IN_APP && why !== 'rough') {
    const u = new URL(location.href);
    u.searchParams.set('openExternalBrowser', '1');                                                            // LINE เปิดลิงก์ที่มีตัวนี้ในเบราว์เซอร์ของเครื่อง
    return [h('p', {}, `ไม่สามารถระบุตำแหน่งผ่านเบราว์เซอร์ภายใน ${IN_APP} ได้ กรุณาเปิดเว็บไซต์นี้ด้วย ${real}`),
      h('p', {}, IN_APP === 'LINE' ? h('a', { href: u.href }, `เปิดด้วย ${real}`) : `กรุณาแตะเมนูของหน้านี้ แล้วเลือกเปิดด้วย ${real}`)];
  }
  if (why === 'rough') return steps(`ตำแหน่งที่ได้รับยังไม่แม่นยำเพียงพอ คลาดเคลื่อนประมาณ ${acc < 1000 ? num(acc) + ' เมตร' : num(acc / 1000, 1) + ' กม.'} (กำหนดไม่เกิน ${NEAR} เมตร)`,
    IOS ? `ไปที่ ${IOS_SET} > ${app} แล้วเปิดใช้งาน ตำแหน่งที่ตั้งจริง` : 'แตะไอคอนด้านหน้าช่องที่อยู่เว็บไซต์ > สิทธิ์ > ตำแหน่ง แล้วเลือกแบบแม่นยำ',
    'หากเปิดใช้งานแล้ว กรุณาเปิด Wi-Fi หรือย้ายไปยังบริเวณใกล้หน้าต่าง', 'กดปุ่มด้านล่างอีกครั้ง');
  if (why === 'denied' && IOS) return [h('p', {}, 'กรุณาอนุญาตให้เข้าถึงตำแหน่งก่อนเข้าสู่ระบบ')];
  if (why === 'denied') return steps('กรุณาอนุญาตให้เข้าถึงตำแหน่งก่อนเข้าสู่ระบบ', 'ปัดหน้าจอจากขอบบนลงมา แล้วเปิดใช้งาน ตำแหน่ง (GPS)',
    'แตะไอคอนด้านหน้าช่องที่อยู่เว็บไซต์ > สิทธิ์ > ตำแหน่ง แล้วเลือก “อนุญาต” แบบแม่นยำ', 'โหลดหน้านี้ใหม่ เข้าสู่ระบบอีกครั้ง แล้วเลือก “อนุญาต”');
  return steps('ไม่สามารถระบุตำแหน่งได้', 'เปิดใช้งาน ตำแหน่ง (GPS) และ Wi-Fi ของอุปกรณ์', 'ย้ายไปยังบริเวณใกล้หน้าต่างหรือพื้นที่เปิดโล่ง', 'กดปุ่มด้านล่างอีกครั้ง');
}
// Safari ไม่ถามตำแหน่งซ้ำจนกว่าจะโหลดหน้าใหม่ จึงโหลดให้เอง จำอีเมลที่พิมพ์ไว้ แล้วบอกสาเหตุในฟอร์มที่วาดใหม่
const AGAIN = 'krabi-lora-again';
function retried() {
  try { const email = sessionStorage.getItem(AGAIN); sessionStorage.removeItem(AGAIN); return email; } catch { return null; }
}
// กดปุ่มในฟอร์ม: หาตำแหน่งก่อน แล้วทำ work(ตำแหน่ง) ถ้าไม่สำเร็จ แสดงสาเหตุในกล่อง error
const submit = (button, error, work, reason) => async e => {
  const name = button.textContent;
  e.preventDefault();
  button.disabled = true;
  error.replaceChildren();
  try {
    button.textContent = 'กำลังระบุตำแหน่ง';
    const at = await locate();
    button.textContent = 'กำลังเข้าสู่ระบบ';
    await work(at);
  } catch (x) {
    if (x instanceof NoSpot && x.why === 'denied' && IOS && !IN_APP) {
      try { sessionStorage.setItem(AGAIN, $('email').value); return location.reload(); } catch { /* จำไม่ได้ก็บอกในหน้าเดิม */ }
    }
    button.disabled = false;
    button.textContent = name;
    error.replaceChildren(...(x instanceof NoSpot ? help(x) : [reason(x)]));
  }
};

// ลิงก์เชิญ (#invite=...): คนดูตั้งรหัสผ่านเอง ผ่าน Edge Function ชื่อ join
const invite = demoName == null && new URLSearchParams(location.hash.slice(1)).get('invite');
addEventListener('hashchange', () => { if (location.hash.startsWith('#invite=')) location.reload(); });      // เปิดลิงก์เชิญทับหน้าที่เปิดอยู่
const join = body => request('/functions/v1/join', { method: 'POST', body: JSON.stringify({ token: invite, ...body }) });
const leaveInvite = () => { history.replaceState(null, '', location.pathname); location.reload(); };
async function openInvite() {
  const dead = 'ลิงก์นี้ถูกใช้งานแล้วหรือเกินกำหนด 7 วัน หากตั้งรหัสผ่านแล้ว กรุณาเข้าสู่ระบบ หากยังไม่ได้ตั้งหรือลืมรหัสผ่าน กรุณาติดต่อผู้ดูแลระบบเพื่อขอลิงก์ใหม่';
  const say = (title, text) => $('gate').replaceChildren(h('h2', {}, title), h('p', {}, text),
    h('p', {}, h('a', { href: location.pathname, onclick: e => { e.preventDefault(); leaveInvite(); } }, 'ไปหน้าเข้าสู่ระบบ')));
  $('gate').replaceChildren(h('h2', {}, 'กำลังตรวจสอบลิงก์'));
  let who;
  try { who = await join(); }
  catch (e) {
    if (e.status !== 410) return say('ไม่สามารถเปิดลิงก์ได้', trouble(e));
    if (loggedIn() && session.viewer) return leaveInvite();      // ลิงก์ใช้ไปแล้ว แต่เครื่องนี้ล็อกอินอยู่: เข้าหน้าเว็บเลย
    return say('ลิงก์นี้ไม่สามารถใช้งานได้แล้ว', dead);
  }
  const email = h('input', { type: 'email', id: 'email', autocomplete: 'username', value: who.email, readonly: true });
  const password = h('input', { type: 'password', id: 'password', autocomplete: 'new-password', required: true, minlength: 8 });
  const show = h('input', { type: 'checkbox', onchange: () => { password.type = show.checked ? 'text' : 'password'; } });
  const error = h('div', { class: 'error', role: 'alert' }, retried() != null && help({ why: 'denied' })), button = h('button', { class: 'main' }, 'บันทึกรหัสผ่านและเข้าสู่ระบบ');
  $('gate').replaceChildren(h('h2', {}, 'ตั้งรหัสผ่านเพื่อเข้าใช้งานระบบ'),
    h('form', { onsubmit: submit(button, error, async at => { await join({ password: password.value }); await enter(who.email, password.value, at); leaveInvite(); },
      x => x.status === 410 ? dead : x.status === 422 ? 'รหัสผ่านต้องมีความยาว 8 ถึง 72 ตัวอักษร (อักษรไทยไม่เกิน 24 ตัว)' : trouble(x)) },
    h('label', { for: 'email' }, 'อีเมล'), email, h('label', { for: 'password' }, 'รหัสผ่านใหม่ (อย่างน้อย 8 ตัวอักษร)'), password,
    h('label', { class: 'check' }, show, 'แสดงรหัสผ่าน'), h('p', {}, ASK), error, button));
}

// ยังไม่ล็อกอิน: แสดงหน้าล็อกอินแทนเนื้อหา คืน true ถ้าดูข้อมูลได้แล้ว
export function gate() {
  const open = demoName != null || (configured && !invite && loggedIn() && session.viewer);
  $('main').hidden = !open;
  $('gate').hidden = open;
  if (open) return true;
  if (!invite && !loggedIn() && $('password')) return false;                                                   // ฟอร์มขึ้นอยู่แล้ว ไม่วาดทับสิ่งที่กำลังพิมพ์
  const demo = h('a', { href: '?demo=ok' }, 'ดูตัวอย่างด้วยข้อมูลจำลอง');
  if (!configured) {
    $('gate').replaceChildren(h('h2', {}, 'ระบบยังไม่พร้อมใช้งาน'), h('p', {}, 'กรุณาติดต่อผู้ดูแลระบบ'), h('p', {}, demo));
    return false;
  }
  if (invite) { openInvite(); return false; }
  if (loggedIn()) {
    $('gate').replaceChildren(h('h2', {}, 'บัญชีนี้ยังไม่ได้รับสิทธิ์เข้าถึงข้อมูล'), h('p', {}, `บัญชี ${who()} ยังไม่ได้รับสิทธิ์ กรุณาติดต่อผู้ดูแลระบบ`), h('p', {}, demo));
    return false;
  }
  const typed = retried();
  const error = h('div', { class: 'error', role: 'alert' }, typed != null && help({ why: 'denied' }));
  const email = h('input', { type: 'email', name: 'email', id: 'email', autocomplete: 'username', required: true, value: typed });
  const password = h('input', { type: 'password', name: 'password', id: 'password', autocomplete: 'current-password', required: true });
  const button = h('button', { class: 'main' }, 'เข้าสู่ระบบ');
  $('gate').replaceChildren(h('h2', {}, 'เข้าสู่ระบบเพื่อดูข้อมูล'),
    h('form', { onsubmit: submit(button, error, async at => { await enter(email.value.trim(), password.value, at); location.reload(); },
      x => x.status === 400 ? 'อีเมลหรือรหัสผ่านไม่ถูกต้อง' : x.status === 429 ? 'มีการพยายามเข้าสู่ระบบบ่อยเกินไป กรุณารอสักครู่แล้วลองอีกครั้ง' : trouble(x)) },
    h('label', { for: 'email' }, 'อีเมล'), email, h('label', { for: 'password' }, 'รหัสผ่าน'), password, h('p', {}, ASK), error, button),
    h('p', {}, 'หากยังไม่มีบัญชีหรือลืมรหัสผ่าน กรุณาติดต่อผู้ดูแลระบบ'), h('p', {}, demo));
  return false;
}
export const trouble = e => e.status === 0
  ? 'ไม่สามารถติดต่อระบบได้ กรุณาตรวจสอบการเชื่อมต่ออินเทอร์เน็ตของอุปกรณ์ หากใช้งานเว็บไซต์อื่นได้ตามปกติ กรุณาแจ้งผู้ดูแลระบบ'
  : e.status === 540 ? 'ระบบถูกพักการทำงาน กรุณาแจ้งผู้ดูแลระบบให้เปิดใช้งาน' : 'เกิดข้อผิดพลาดจากระบบ';

// ---------- เริ่มนับเวลาที่เปิดหน้า ----------
if (demoName == null) {
  if (idle()) logout();                               // เพิ่งเปิดหน้าขึ้นมาหลังปิดไปนาน
  tick();
  setInterval(tick, 10000);
  document.addEventListener('visibilitychange', tick);
  addEventListener('pageshow', tick);
  addEventListener('storage', e => {             // แท็บอื่นออกจากระบบ ล็อกอินใหม่ หรือต่ออายุ
    if (e.key !== STORE || invite) return;
    const s = load();
    if (s && !session) location.reload();
    else if (s) follow();
    else if (session) { session = null; gate(); chrome(here); }
  });
}
