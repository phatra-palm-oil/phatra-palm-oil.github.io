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

// ---------- เส้นทางข้อมูล: เซนเซอร์ -> สถานีตรวจวัด -> เกตเวย์ -> เว็บ ขาดตรงไหนเห็นตรงนั้น (หน้าภาพรวมและคู่มือใช้ร่วมกัน) ----------
const ICON = {
  head: ['M7 6h10M6 9.5h12M6 13h12M7 16.5h10', 'M12 16.5V22M9 22h6', 'M9 3h6'],
  board: ['M7 7h10v10H7z', 'M10 7V4M14 7V4M10 20v-3M14 20v-3M7 10H4M7 14H4M20 10h-3M20 14h-3'],
  web: ['M3 5h18v14H3z', 'M3 9h18', 'M7 16v-3M11 16v-5M15 16v-2'],
};
const icon = k => h('svg:svg', { viewBox: '0 0 24 24', 'aria-hidden': 'true' }, ICON[k].map(d => h('svg:path', { d })));
export const WORD = { on: 'ปกติ', off: 'ไม่ตอบ', unknown: 'ไม่ทราบ', wait: 'รอข้อมูล', none: 'ยังไม่เคยติดต่อ' };
export function chain(s, board, failed) {
  const got = s.sensors.filter(x => x === 'on').length, known = s.sensors[0] !== 'unknown';
  const node = (cls, state, art, name, word) => h('li', { class: `node ${cls} ${state}` }, h('span', { class: 'art' }, art), h('b', {}, name), h('span', {}, word));
  const link = (state, name) => h('li', { class: 'link ' + state, 'aria-hidden': 'true' }, h('span', {}, name));
  return [
    node('sensors', !known ? 'unknown' : got === 7 ? 'on' : got ? 'part' : 'off', SENSORS.map(([id], i) => h('i', { class: s.sensors[i] }, String(id))), 'เซนเซอร์', known ? `ตอบ ${got} จาก 7` : 'ไม่ทราบ'),
    link(!known ? 'unknown' : got ? 'on' : 'off', 'สาย'),
    node('', s.head, icon('head'), 'สถานีตรวจวัด', WORD[s.head]),
    link(s.head === 'on' ? 'on' : s.head === 'off' ? 'off' : 'unknown', 'LoRa'),
    node('', s.board === 'none' ? 'unknown' : s.board, icon('board'), 'เกตเวย์', board),
    link(s.board === 'on' ? 'on' : s.board === 'off' ? 'off' : 'unknown', 'Internet'),
    node('', failed ? 'off' : 'on', icon('web'), 'เว็บ', failed ? 'โหลดไม่ได้' : 'ปกติ'),
  ];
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

// ---------- เข้าสู่ระบบด้วยการสแกนนิ้ว ใบหน้า หรือ Windows Hello (passkey) ----------
// กุญแจลับอยู่ในเครื่องที่ลงทะเบียนไว้และใช้ได้หลังสแกนเท่านั้น จึงไม่มีรหัสผ่านให้ยืมกัน (ผู้ใช้ขอ 28 ธ.ค. 2569)   ลายเซ็นตรวจใน Edge Function ชื่อ passkey
const UA = navigator.userAgent, TOUCH = navigator.maxTouchPoints > 0;
const IOS = /iPhone|iPad|iPod/.test(UA) || (/Macintosh/.test(UA) && TOUCH);                                   // iPad แจ้งตัวเองว่าเป็น Mac
const HANDHELD = IOS || (/Android/.test(UA) ? TOUCH && !/\bTV\b/.test(UA) : /X11; Linux/.test(UA) && matchMedia('(pointer: coarse)').matches);      // Android ที่เปิดแบบเว็บเดสก์ท็อปแจ้งว่าเป็น Linux
const IN_APP = /\bLine\//.test(UA) ? 'LINE' : /FBA[NV]/.test(UA) ? 'Facebook' : /Instagram/.test(UA) ? 'Instagram' : '';      // เบราว์เซอร์ในแอปแชตเรียกตัวสแกนของเครื่องไม่ได้
const CAN = !IN_APP && window.PublicKeyCredential ? PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable().catch(() => false) : Promise.resolve(false);
const pass = body => request('/functions/v1/passkey', { method: 'POST', body: JSON.stringify({ page: PAGE, touch: TOUCH, ...body }) });
const bytes = s => Uint8Array.from(atob(s.replaceAll('-', '+').replaceAll('_', '/')), c => c.charCodeAt(0));
const text64 = b => btoa(String.fromCharCode(...new Uint8Array(b))).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');

// ขอรหัสสุ่มไว้ก่อนแตะปุ่ม แตะแล้วตัวสแกนจะขึ้นทันที (Safari ยอมให้เรียกเฉพาะตอนที่เพิ่งแตะ)   รหัสใช้ได้ครั้งเดียวใน 5 นาที
function prepare(ask) {
  let got, when = 0;
  const fresh = () => { when = Date.now(); got = pass({ do: 'start', ...ask }); got.catch(() => { when = 0; }); return got; };
  return { info: fresh(), get: () => Date.now() - when < 240000 ? got : fresh(), fresh };
}
// เรียกตัวสแกนของเครื่อง แล้วส่งลายเซ็นไปตรวจ   รหัสสุ่มที่มี user = ลงทะเบียนเครื่อง ไม่มี = เข้าสู่ระบบหรืออนุมัติจออื่น
async function scan(job, more, signedNow) {
  const o = (await job.get()).options, make = !!o.user, publicKey = { ...o, challenge: bytes(o.challenge) };
  if (make) Object.assign(publicKey, { user: { ...o.user, id: bytes(o.user.id) }, excludeCredentials: o.excludeCredentials.map(x => ({ ...x, id: bytes(x.id) })) });
  const c = await (make ? navigator.credentials.create({ publicKey }) : navigator.credentials.get({ publicKey })), r = c.response;
  signedNow();
  const signed = make ? { attestationObject: text64(r.attestationObject), transports: r.getTransports ? r.getTransports() : [] }
    : { authenticatorData: text64(r.authenticatorData), signature: text64(r.signature), userHandle: r.userHandle ? text64(r.userHandle) : undefined };
  try { return await pass({ do: 'finish', ...more, answer: { id: c.id, rawId: c.id, type: c.type, clientExtensionResults: {}, response: { clientDataJSON: text64(r.clientDataJSON), ...signed } } }); }
  catch (e) {
    if (e.status === 404 && PublicKeyCredential.signalUnknownCredential) PublicKeyCredential.signalUnknownCredential({ rpId: o.rpId, credentialId: c.id }).catch(() => {});      // เครื่องถูกยกเลิกแล้ว ให้เลิกเสนอตอนสแกน
    throw e;
  }
}
// ตำแหน่งของคนที่ล็อกอิน: มือถือและแท็บเล็ตต้องเปิด GPS ไม่งั้นเข้าสู่ระบบไม่ได้ คอมพิวเตอร์และทีวีใช้เท่าที่เบราว์เซอร์ให้ ถ้าไม่ให้ เซิร์ฟเวอร์หาพื้นที่จาก IP
// เบราว์เซอร์บอกแค่พิกัดกับความคลาดเคลื่อน ไม่บอกว่ามาจากชิป GPS หรือ Wi-Fi จึงตัดสินที่ความคลาดเคลื่อน ปิดตำแหน่งแบบแม่นยำไว้จะคลาดเคลื่อนเป็นกิโลเมตร
const NEAR = 500;                                // เมตร ต้องตรงกับ public.web_checkin
class NoSpot extends Error {
  constructor(why, acc) { super(why); this.why = why; this.acc = acc; }      // why: denied = ไม่อนุญาต, rough = หยาบเกิน, lost = หาไม่ได้
}
const locate = () => new Promise((done, fail) => {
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
  within(HANDHELD ? 60 : 15);   // รวมเวลาที่รอคนกดอนุญาต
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
  if (document.hidden || !session || link || demoName != null) return;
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
export const api = demoName != null ? (await import('./demo.js?v=12')).makeDemo(demoName) : live;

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
  if (demoName != null) $('nav').append(h('a', { href: 'problems.html#manual' }, 'ออกจากข้อมูลจำลอง'));      // ตัวอย่างเปิดมาจากคู่มือ จึงกลับไปที่คู่มือ
  else if (loggedIn()) $('nav').append(h('button', { type: 'button', onclick: async () => { memo(sessionStorage, BYE, '1'); await logout(); location.reload(); } }, 'ออกจากระบบ'));
  if (demoName != null) {
    const pick = h('select', { id: 'scene', onchange: e => { location.search = '?demo=' + encodeURIComponent(e.target.value); } },
      api.scenes.map(([k, name]) => h('option', { value: k, selected: k === api.scene }, name)));
    document.body.prepend(h('div', { class: 'demo', role: 'note' }, h('strong', {}, 'ข้อมูลจำลอง ไม่ใช่ค่าจริง'), h('label', { for: 'scene' }, 'สถานการณ์'), pick));
    document.title = 'ข้อมูลจำลอง: ' + document.title;
  }
}

// ---------- หน้าเข้าสู่ระบบ ลงทะเบียนเครื่อง และอนุมัติจออื่น ----------
// ใช้ภาษาทางการ (ผู้ใช้กำหนด)   #invite=... ลิงก์ลงทะเบียน ใช้ได้เครื่องเดียว   #allow=... มาจาก QR บนจอที่สแกนเองไม่ได้
const hash = new URLSearchParams(location.hash.slice(1));
const link = demoName != null ? null : hash.get('invite') ? { token: hash.get('invite') } : hash.get('allow') ? { code: hash.get('allow') } : null;
addEventListener('hashchange', () => { if (/^#(invite|allow)=/.test(location.hash)) location.reload(); });      // เปิดลิงก์ทับหน้าที่เปิดอยู่
const leave = () => { history.replaceState(null, '', location.pathname); location.reload(); };
const draw = (page, ...kids) => { const g = $('gate'); g.dataset.page = page; g.replaceChildren(...kids.flat(2).filter(Boolean)); };
const home = name => h('p', {}, h('a', { href: location.pathname, onclick: e => { e.preventDefault(); leave(); } }, name));
const plain = (name, onclick) => h('button', { type: 'button', class: 'plain', onclick }, name);
const ADMIN = 'กรุณาติดต่อผู้ดูแลระบบ';

const FINGER = ['M10 34v-8a14 14 0 0 1 28 0v5', 'M15 39v-13a9 9 0 0 1 18 0v11', 'M20 41v-15a4 4 0 0 1 8 0v13', 'M24 27v15', 'M13 13a18 18 0 0 1 22 0'];
// กล่องสแกน: แตะที่กล่องหรือปุ่มก็ได้   work(ผล) ทำต่อหลังสแกนผ่าน   say(ข้อผิดพลาด) คืนข้อความที่จะแสดง
// first() = สิ่งที่ต้องได้ก่อนสแกน แล้วส่งไปพร้อมลายเซ็น (ตำแหน่งของโทรศัพท์ที่อนุมัติ) ต้องหาให้เสร็จก่อนแตะ เพราะ Safari ยอมให้เรียกตัวสแกนเฉพาะตอนที่เพิ่งแตะ
function scanner({ title, note, name, job, work, say, first }) {
  const error = h('div', { class: 'error', role: 'alert' }), button = h('button', { type: 'button', class: 'main' }, name);
  let more = first ? null : {};
  const tell = e => { error.replaceChildren(...[say(e)].flat()); button.disabled = false; button.textContent = more ? name : AGAIN; };
  const ready = async () => {
    button.disabled = true;
    button.textContent = 'กำลังระบุตำแหน่ง';
    error.replaceChildren();
    try { more = await first(); } catch (e) { return tell(e); }
    button.disabled = false;
    button.textContent = name;
  };
  const go = async quiet => {
    if (button.disabled) return;
    if (!more) return ready();
    button.disabled = true;
    button.textContent = 'กำลังรอการสแกน';
    error.replaceChildren();
    try { await work(await scan(job, more, () => { button.textContent = 'กำลังตรวจสอบ'; })); }
    catch (e) {
      if (e.status === 422) more = null;                                                                      // ระบบไม่รับตำแหน่งที่ส่งไป ต้องหาใหม่
      if (e.status != null) job.fresh();                                                                      // รหัสสุ่มถูกใช้ไปแล้ว
      if (quiet !== true || e.status != null) return tell(e);                                                 // สแกนอัตโนมัติแล้วเบราว์เซอร์ไม่ยอม หรือกดยกเลิก: รอให้แตะเอง
      button.disabled = false;
      button.textContent = name;
    }
  };
  button.addEventListener('click', go);
  const box = h('div', { class: 'scan', onclick: go }, h('svg:svg', { viewBox: '0 0 48 48', 'aria-hidden': 'true' }, FINGER.map(d => h('svg:path', { d }))), h('strong', {}, title), h('span', {}, note));
  return { go, ready, tell, parts: [box, error, button] };
}
// บอกเฉพาะกรณีที่ผู้ใช้แก้ได้เอง ที่เหลือใช้ข้อความกลาง
const failed = (e, link) => e.status === 410 ? link || 'หมดเวลาแล้ว กรุณาสแกนอีกครั้ง'
  : e.status === 404 ? 'อุปกรณ์เครื่องนี้ยังไม่ได้ลงทะเบียน หรือถูกยกเลิกแล้ว ' + ADMIN
  : e.status === 401 ? 'ไม่สามารถยืนยันตัวตนได้ กรุณาสแกนอีกครั้ง'
  : e.status === 409 ? 'กรุณาเชื่อมต่อโทรศัพท์กับ Wi-Fi หรืออินเทอร์เน็ตเดียวกับอุปกรณ์นั้น แล้วสแกน QR อีกครั้ง'      // ปกติไม่ขึ้น ผู้ใช้ให้ใช้คนละเครือข่ายได้ (private.web_rule.near = false)
  : e.status != null ? trouble(e) : '';
const NO_SCAN = 'ไม่สามารถสแกนได้ หรือการสแกนถูกยกเลิก หากอุปกรณ์เครื่องนี้ลงทะเบียนไว้แล้ว กรุณาลองอีกครั้ง หากยังไม่ได้ลงทะเบียน ' + ADMIN;
const NO_LOCK = 'กรุณาตั้งค่าการล็อกหน้าจอของอุปกรณ์ (ลายนิ้วมือ ใบหน้า หรือ PIN) และเปิดเว็บไซต์ด้วย Chrome หรือ Safari แล้วลองอีกครั้ง', NO_READER = 'อุปกรณ์เครื่องนี้ยังสแกนนิ้วหรือใบหน้าไม่ได้ ' + NO_LOCK;

// ---------- ขั้นสุดท้ายก่อนเข้าเว็บ: แจ้งตำแหน่ง ----------
// สแกนผ่านแล้วต้องแจ้งตำแหน่งภายใน 5 นาที ฐานข้อมูลให้ดูข้อมูลเฉพาะการเข้าสู่ระบบที่แจ้งตำแหน่งแล้ว   \u2060 กันไม่ให้คำถูกตัดคนละบรรทัด
const ASK = HANDHELD ? 'กรุณาเปิดใช้งาน GPS และเลือก “อนุญาต” เมื่อเบราว์เซอร์ขอเข้าถึงตำแหน่ง มิฉะนั้นจะไม่สามารถเข้า\u2060สู่\u2060ระบบได้'
  : 'กรุณาเลือก “อนุญาต” เมื่อเบราว์เซอร์ขอเข้าถึงตำแหน่ง';
function help({ why, acc }, act = 'เข้าสู่ระบบ') {      // หาตำแหน่งไม่ได้: บอกว่าต้องเปิดอะไรตรงไหน   act = กำลังจะทำอะไร
  const IOS_SET = 'การตั้งค่า > ความเป็นส่วนตัวและความปลอดภัย > บริการหาตำแหน่งที่ตั้ง';
  const app = /CriOS/.test(UA) ? 'Chrome' : /EdgiOS/.test(UA) ? 'Edge' : /FxiOS/.test(UA) ? 'Firefox' : 'เว็บไซต์ Safari (Safari Websites)';
  const steps = (title, ...list) => [h('p', {}, title), h('ol', {}, list.map(x => h('li', {}, x)))];
  if (why === 'rough') return steps(`ตำแหน่งที่ได้รับยังไม่แม่นยำเพียงพอ คลาดเคลื่อนประมาณ ${acc < 1000 ? num(acc) + ' เมตร' : num(acc / 1000, 1) + ' กม.'} (กำหนดไม่เกิน ${NEAR} เมตร)`,
    IOS ? `ไปที่ ${IOS_SET} > ${app} แล้วเปิดใช้งาน ตำแหน่งที่ตั้งจริง` : 'แตะไอคอนด้านหน้าช่องที่อยู่เว็บไซต์ > สิทธิ์ > ตำแหน่ง แล้วเลือกแบบแม่นยำ',
    'หากเปิดใช้งานแล้ว กรุณาเปิด Wi-Fi หรือย้ายไปยังบริเวณใกล้หน้าต่าง', 'กดปุ่มด้านล่างอีกครั้ง');
  if (why === 'denied' && IOS) return [h('p', {}, 'กรุณาอนุญาตให้เข้าถึงตำแหน่งก่อน' + act)];
  if (why === 'denied') return steps('กรุณาอนุญาตให้เข้าถึงตำแหน่งก่อน' + act, 'ปัดหน้าจอจากขอบบนลงมา แล้วเปิดใช้งาน ตำแหน่ง (GPS)',
    'แตะไอคอนด้านหน้าช่องที่อยู่เว็บไซต์ > สิทธิ์ > ตำแหน่ง แล้วเลือก “อนุญาต” แบบแม่นยำ', act === 'เข้าสู่ระบบ' ? 'โหลดหน้านี้ใหม่ เข้าสู่ระบบอีกครั้ง แล้วเลือก “อนุญาต”' : 'โหลดหน้านี้ใหม่ แล้วเลือก “อนุญาต”');
  return steps('ไม่สามารถระบุตำแหน่งได้', 'เปิดใช้งาน ตำแหน่ง (GPS) และ Wi-Fi ของอุปกรณ์', 'ย้ายไปยังบริเวณใกล้หน้าต่างหรือพื้นที่เปิดโล่ง', 'กดปุ่มด้านล่างอีกครั้ง');
}
// จำการสแกนที่ผ่านแล้วไว้ในแท็บนี้ โหลดหน้าใหม่แล้วไม่ต้องสแกนซ้ำ   was = ของที่จำไว้ก่อนโหลดหน้าใหม่ รอให้กดเอง
const WAIT = 'krabi-lora-wait', DENIED = 'krabi-lora-denied', AGAIN = 'ระบุตำแหน่งอีกครั้ง', TOO_LATE = 'หมดเวลาแล้ว กรุณาเข้าสู่ระบบอีกครั้ง';
const held = () => { const w = JSON.parse(memo(sessionStorage, WAIT) || 'null'); return w && Date.now() - w.at < 290000 ? w : null; };
function arrive(s, was) {
  const at = was ? was.at : Date.now(), hold = x => memo(sessionStorage, WAIT, x && JSON.stringify({ s, at, ...x }));
  const error = h('div', { class: 'error', role: 'alert' }), button = h('button', { type: 'button', class: 'main' }, AGAIN);
  const go = async () => {
    button.disabled = true;
    button.textContent = 'กำลังระบุตำแหน่ง';
    error.replaceChildren();
    try {
      const spot = await locate();
      button.textContent = 'กำลังเข้าสู่ระบบ';
      await request('/rest/v1/rpc/web_checkin', { method: 'POST', body: JSON.stringify({ p_page: PAGE, p_gps: HANDHELD, ...spot }) }, s.access_token);
      hold(null);
      mark();
      keep(s, s.email);
      navigator.sendBeacon(SUPABASE_URL + '/functions/v1/place');                                              // ให้เซิร์ฟเวอร์เติมชื่อตำบลในประวัติ ไม่ต้องรอผล
      return leave();
    } catch (e) {
      const x = e.status === 422 ? new NoSpot('denied') : e;
      if (x.status === 409 || x.status === 401) {
        hold(null);
        return draw('place', h('h2', {}, 'ยังเข้าสู่ระบบไม่ได้'), h('p', {}, TOO_LATE), home('ไปหน้าเข้าสู่ระบบ'));
      }
      if (x.why === 'denied' && IOS) {           // Safari ไม่ถามตำแหน่งซ้ำจนกว่าจะโหลดหน้าใหม่ จึงโหลดให้เอง แล้วบอกสาเหตุในหน้าที่วาดใหม่
        hold({ why: 'denied' });
        if (held()) return location.reload();
      }
      button.disabled = false;
      button.textContent = AGAIN;
      error.replaceChildren(...(x instanceof NoSpot ? help(x) : [trouble(x)]));
    }
  };
  button.addEventListener('click', go);
  history.replaceState(null, '', location.pathname);                                                           // ลิงก์ลงทะเบียนใช้ไปแล้ว ไม่ต้องเหลือไว้ในที่อยู่
  draw('place', h('h2', {}, 'ระบุตำแหน่งเพื่อเข้าสู่ระบบ'), h('p', {}, ASK), error, button);
  if (was) { if (was.why) error.replaceChildren(...help(was)); }
  else { hold({}); go(); }
}

function outside() {                             // เบราว์เซอร์ในแอปแชต: ให้เปิดในเบราว์เซอร์ของเครื่อง
  const real = IOS ? 'Safari' : 'Chrome', u = new URL(location.href);
  u.searchParams.set('openExternalBrowser', '1');                                                              // LINE เปิดลิงก์ที่มีตัวนี้ในเบราว์เซอร์ของเครื่อง
  draw('outside', h('h2', {}, `กรุณาเปิดเว็บไซต์นี้ด้วย ${real}`), h('p', {}, `เบราว์เซอร์ภายใน ${IN_APP} ไม่รองรับการสแกนนิ้วหรือใบหน้า`),
    h('p', {}, IN_APP === 'LINE' ? h('a', { href: u.href }, `เปิดด้วย ${real}`) : `กรุณาแตะเมนูของหน้านี้ แล้วเลือกเปิดด้วย ${real}`));
}

async function openLink() {
  const dead = link.token ? 'ลิงก์นี้ถูกใช้งานแล้วหรือเกินกำหนด 7 วัน หากอุปกรณ์เครื่องนี้ลงทะเบียนแล้ว กรุณาเข้าสู่ระบบ หากยังไม่ได้ลงทะเบียน กรุณาติดต่อผู้ดูแลระบบเพื่อขอลิงก์ใหม่'
    : 'รหัสนี้ถูกใช้งานแล้วหรือหมดเวลา กรุณาสแกน QR ใหม่จากหน้าจอของอุปกรณ์นั้น';
  draw('link', h('h2', {}, 'กำลังตรวจสอบ'));
  const job = prepare(link);
  let d;
  try { d = await job.info; }
  catch (e) {
    if (e.status === 410 && link.token && loggedIn() && session.viewer) return leave();      // ลิงก์ใช้ไปแล้ว แต่เครื่องนี้เข้าสู่ระบบอยู่: เข้าหน้าเว็บเลย
    return draw('link', h('h2', {}, e.status === 410 ? 'ไม่สามารถใช้งานได้แล้ว' : e.status === 409 ? 'ยังอนุมัติไม่ได้' : 'ไม่สามารถเปิดลิงก์ได้'), h('p', {}, failed(e, dead)), home('ไปหน้าเข้าสู่ระบบ'));
  }
  return d.email ? enrol(job, d, dead) : approve(job, d, dead);
}
// คนที่ให้จออื่นเข้าสู่ระบบต้องแจ้งตำแหน่งก่อนสแกน เก็บไว้เทียบกับตำแหน่งของจอ (ผู้ใช้ขอ 28 ธ.ค. 2569)   act = อนุมัติ หรือ ลงทะเบียน
function vouch(act) {
  const refused = memo(sessionStorage, DENIED) === link.code;
  memo(sessionStorage, DENIED, null);
  return {
    ask: h('p', {}, ASK.replace('เข้า\u2060สู่\u2060ระบบ', act.replace('ลง', 'ลง\u2060') + '\u2060')),
    first: () => locate().then(x => {
      if (!(x.p_acc <= NEAR)) throw new NoSpot('rough', x.p_acc);                                            // คอมให้ตำแหน่งหยาบหรือไม่ให้เลย
      return { gps: HANDHELD, lat: x.p_lat, lon: x.p_lon, acc: x.p_acc };
    }, e => {
      if (e.why === 'denied' && IOS) memo(sessionStorage, DENIED, link.code);                                // Safari ไม่ถามตำแหน่งซ้ำจนกว่าจะโหลดหน้าใหม่ จึงโหลดให้เอง
      if (memo(sessionStorage, DENIED)) location.reload();
      throw e;
    }),
    say: e => !(e instanceof NoSpot || e.status === 422) ? null : HANDHELD ? help(e instanceof NoSpot ? e : { why: 'denied' }, act)
      : 'อุปกรณ์เครื่องนี้ระบุตำแหน่งได้ไม่แม่นยำเพียงพอ กรุณาสแกน QR ด้วยโทรศัพท์แทน',
    start: box => refused ? box.tell(new NoSpot('denied')) : box.ready(),
  };
}
// อนุมัติให้จออื่นเข้าสู่ระบบ
async function approve(job, d, dead) {
  const able = await CAN, near = vouch('อนุมัติ');
  const box = able && scanner({ title: 'แตะเพื่อสแกนนิ้วหรือใบหน้า', note: 'อุปกรณ์นั้นจะเข้าสู่ระบบในชื่อบัญชีของท่าน', name: 'สแกนเพื่ออนุมัติ', job, first: near.first, say: e => near.say(e) || failed(e, dead) || NO_SCAN,
    work: () => draw('link', h('h2', {}, 'อนุมัติแล้ว'), h('p', {}, 'อุปกรณ์นั้นจะเข้าสู่ระบบภายในไม่กี่วินาที'), home('ไปหน้าหลัก')) });
  draw('link', h('h2', {}, 'อนุมัติให้อุปกรณ์อื่นเข้าสู่ระบบ'), h('p', {}, `อุปกรณ์: ${d.name}`), h('p', { class: 'pin' }, d.pin),
    h('p', {}, 'กรุณาตรวจสอบว่าหมายเลขนี้ตรงกับหน้าจอของอุปกรณ์นั้น และอนุมัติเฉพาะอุปกรณ์ที่ท่านกำลังใช้งานอยู่'),
    box ? [near.ask, box.parts] : h('p', { class: 'error' }, NO_READER), home('ไม่อนุมัติ'));
  if (box) near.start(box);
}
// ลงทะเบียนเครื่องนี้ มาจาก 3 ทาง: ลิงก์เชิญ, QR บนจอที่ใส่รหัสผ่านเดิมแล้ว (มี d.pin ลงทะเบียนเสร็จจอนั้นเป็นฝ่ายเข้าเว็บ) หรือใส่รหัสผ่านเดิมบนเครื่องนี้เอง (join)
// สองทางหลังข้ามไม่ได้ เพราะฐานข้อมูลไม่ให้การเข้าด้วยรหัสผ่านเห็นข้อมูล
async function enrol(job, d, dead, join) {
  const able = await CAN, near = d.pin && vouch('ลงทะเบียน'), forced = join || d.pin;
  const box = able && scanner({ title: 'แตะเพื่อสแกนนิ้วหรือใบหน้า', note: 'รองรับ Touch ID, Face ID, Windows Hello และการล็อกหน้าจอของ Android', name: 'สแกนเพื่อลงทะเบียน', job, first: near && near.first,
    work: r => d.pin ? draw('link', h('h2', {}, 'ลงทะเบียนแล้ว'), h('p', {}, r.allowed ? 'อุปกรณ์นั้นจะเข้าสู่ระบบภายในไม่กี่วินาที' : 'กรุณาสแกน QR บนหน้าจอของอุปกรณ์นั้นอีกครั้งเพื่ออนุมัติ'),
      h('p', {}, 'ครั้งต่อไปท่านสามารถเข้าสู่ระบบบนอุปกรณ์เครื่องนี้ได้ด้วยการสแกน'), home('ไปหน้าหลัก')) : arrive(r),
    say: e => (near && near.say(e)) || failed(e, dead) || (e.name === 'InvalidStateError' ? 'อุปกรณ์เครื่องนี้ลงทะเบียนไว้แล้ว กรุณาเข้าสู่ระบบได้เลย' : 'ยังไม่ได้ลงทะเบียน กรุณาลองอีกครั้ง หากไม่มีหน้าต่างให้สแกน ' + NO_LOCK) });
  draw(join ? 'enrol' : 'link', h('h2', {}, 'ลงทะเบียนอุปกรณ์เครื่องนี้'), h('p', {}, `บัญชี: ${d.email}`),
    d.pin && [h('p', {}, `อุปกรณ์ที่รอเข้าสู่ระบบ: ${d.name}`), h('p', { class: 'pin' }, d.pin), h('p', {}, 'กรุณาตรวจสอบว่าหมายเลขนี้ตรงกับหน้าจอของอุปกรณ์นั้น เมื่อลงทะเบียนแล้ว อุปกรณ์นั้นจะเข้าสู่ระบบทันที')],
    h('p', {}, forced ? FORCED : 'เมื่อลงทะเบียนแล้ว ท่านจะเข้าสู่ระบบด้วยการสแกนนิ้วหรือใบหน้าบนอุปกรณ์เครื่องนี้แทนรหัสผ่าน ลิงก์นี้ใช้ลงทะเบียนได้เพียงเครื่องเดียว'),
    box ? [near && near.ask, box.parts] : h('p', { class: 'error' }, NO_READER, !HANDHELD && (d.pin ? ' หรือสแกน QR ด้วยโทรศัพท์แทน' : ' หรือเปิดลิงก์นี้บนโทรศัพท์ของท่าน')),
    join && !HANDHELD && h('p', {}, plain('ลงทะเบียนด้วยโทรศัพท์แทน', () => byPhone(join))), home(forced ? 'ยกเลิก' : 'ไปหน้าเข้าสู่ระบบ'));
  if (box && near) near.start(box);
}
const FORCED = 'กรุณาลงทะเบียนการสแกนนิ้วหรือใบหน้าก่อนเข้าใช้งาน หลังจากนี้ท่านจะเข้าสู่ระบบด้วยการสแกน และรหัสผ่านเดิมจะใช้ไม่ได้อีก';
const enrolHere = join => enrol(prepare({ token: join.token }), join, TOO_LATE, join);

const unlisted = () => ['ยังไม่ได้ลงทะเบียนอุปกรณ์: ', plain('เข้าสู่ระบบด้วยรหัสผ่าน', byPassword)];      // คนที่ยังใช้รหัสผ่านเดิม
const AUTO = 'krabi-lora-auto', BYE = 'krabi-lora-bye';
const memo = (box, key, value) => { try { return value === undefined ? box.getItem(key) : value === null ? box.removeItem(key) : box.setItem(key, value); } catch { return null; } };
async function login() {
  if (IN_APP) return outside();
  const w = held();
  if (w) return arrive(w.s, w);
  draw('login', h('h2', {}, 'เข้าสู่ระบบเพื่อดูข้อมูล'));
  const able = await CAN;
  if (!able && !HANDHELD) return byPhone();
  if (loggedIn()) return;                        // แท็บอื่นเข้าสู่ระบบไปแล้วระหว่างรอ
  const job = prepare({}), old = h('p', { hidden: true }, unlisted());
  const box = scanner({ title: 'แตะเพื่อสแกนนิ้วหรือใบหน้า', note: 'ใช้ได้เฉพาะอุปกรณ์ที่ลงทะเบียนไว้แล้ว', name: 'สแกนนิ้ว / ใบหน้า เพื่อเข้าสู่ระบบ', job, say: e => failed(e) || NO_SCAN,
    work: s => arrive(s) });
  const auto = h('input', { type: 'checkbox', checked: memo(localStorage, AUTO) === '1', onchange: () => memo(localStorage, AUTO, auto.checked ? '1' : null) });
  draw('login', h('h2', {}, 'เข้าสู่ระบบเพื่อดูข้อมูล'), able ? [...box.parts, h('p', { class: 'fine' }, 'รองรับ Touch ID, Face ID และ Windows Hello'), h('label', { class: 'check' }, auto, 'สแกนอัตโนมัติเมื่อเปิดหน้านี้')] : h('p', { class: 'error' }, NO_READER),
    h('p', {}, 'ถ้าอุปกรณ์นี้ไม่ได้ลงทะเบียน: ', plain('ใช้โทรศัพท์ที่ลงทะเบียนแล้ว', () => byPhone())), old, h('p', {}, `หากต้องการลงทะเบียนอุปกรณ์ ${ADMIN}`));
  const left = memo(sessionStorage, BYE);        // เพิ่งกดออกจากระบบ ไม่ต้องสแกนให้เอง
  memo(sessionStorage, BYE, null);
  if (able && auto.checked && !left && !document.hidden) box.go(true);
  old.hidden = !able || !(await job.info.catch(() => ({}))).password;                                        // โทรศัพท์ที่ยังไม่ตั้งล็อกหน้าจอ: ข้อความด้านบนบอกให้ตั้งก่อนแล้ว
}

// ทีวีหรือคอมที่สแกนไม่ได้: ขึ้น QR ให้โทรศัพท์ที่ลงทะเบียนแล้วอนุมัติ ถามผลทุก 3 วินาที ครบ 2 รอบ (10 นาที) แล้วหยุด รอให้กดขอใหม่
// join = ใส่รหัสผ่านเดิมบนจอนี้แล้ว QR จึงให้โทรศัพท์ที่ยังไม่ได้ลงทะเบียน เสร็จแล้วจอนี้เข้าเว็บให้เอง (ผู้ใช้ขอ 28 ธ.ค. 2569)
let waiting = 0;
async function byPhone(join) {
  const mine = ++waiting, on = () => mine === waiting && $('gate').dataset.page === 'phone' && !loggedIn(), able = await CAN;
  const again = name => h('p', {}, plain(name, () => byPhone(join)));
  const foot = join ? [able && h('p', {}, plain('ลงทะเบียน Windows Hello หรือ Touch ID บนอุปกรณ์เครื่องนี้แทน', () => enrolHere(join))), home('ยกเลิก')]
    : [able && h('p', {}, plain('กลับไปสแกนบนอุปกรณ์เครื่องนี้', login)), h('p', { hidden: true, id: 'old' }, unlisted())];
  const show = (...kids) => draw('phone', join ? [h('h2', {}, 'ลงทะเบียนการสแกนนิ้วหรือใบหน้า'), h('p', {}, `บัญชี: ${join.email}`), h('p', {}, FORCED)] : h('h2', {}, 'เข้าสู่ระบบด้วยโทรศัพท์'), kids, foot);
  show(h('p', {}, 'กำลังเตรียม QR'));
  if (!join) pass({ do: 'start' }).then(d => { if ($('old')) $('old').hidden = !d.password; }, () => {});
  for (let round = 0; round < 2; round++) {
    let s;
    try { s = await pass({ do: 'screen', ...(join && { token: join.token }) }); }
    catch (e) {
      if (!on()) return;
      if (join && e.status === 410) return byPhone();                                                          // ลงทะเบียนไปแล้วแต่จอนี้ยังไม่ได้เข้า หรือหมดเวลา: ใช้ QR แบบปกติ
      return show(h('p', { class: 'error', role: 'alert' }, trouble(e)), again('ลองอีกครั้ง'));
    }
    if (!on()) return;
    show(h('div', { class: 'qr' }, h('svg:svg', { viewBox: `0 0 ${s.qr.size} ${s.qr.size}`, role: 'img', 'aria-label': join ? 'QR สำหรับลงทะเบียนด้วยโทรศัพท์' : 'QR สำหรับอนุมัติด้วยโทรศัพท์', 'shape-rendering': 'crispEdges' }, h('svg:path', { d: s.qr.path })),
      h('ol', {}, h('li', {}, join ? 'ใช้กล้องของโทรศัพท์ท่าน สแกน QR นี้' : 'ใช้กล้องของโทรศัพท์ที่ลงทะเบียนไว้แล้ว สแกน QR นี้'), h('li', {}, 'ตรวจสอบว่าหมายเลขบนโทรศัพท์ตรงกับ ', h('strong', { class: 'pin' }, s.pin)),
        h('li', {}, join ? 'ลงทะเบียน Face ID, Touch ID หรือการล็อกหน้าจอบนโทรศัพท์ แล้วหน้านี้จะเข้าสู่ระบบเอง' : 'สแกนนิ้วหรือใบหน้าบนโทรศัพท์เพื่ออนุมัติ'))));
    for (const end = Date.now() + 295000; Date.now() < end;) {
      await new Promise(done => setTimeout(done, 3000));
      if (!on()) return;
      if (document.hidden) continue;
      const state = await request('/rest/v1/rpc/screen_state', { method: 'POST', body: JSON.stringify({ p_secret: s.secret }) }).catch(() => 'wait');      // เน็ตหลุดชั่วครู่ รอบหน้าลองใหม่
      if (state === 'go') {
        try { return arrive(await pass({ do: 'enter', secret: s.secret })); }
        catch (e) { return show(h('p', { class: 'error', role: 'alert' }, failed(e, 'หมดเวลาแล้ว กรุณาลองอีกครั้ง')), again('แสดง QR ใหม่')); }
      }
      if (state == null) break;
    }
  }
  if (on()) show(h('p', {}, 'QR หมดเวลาแล้ว'), again('แสดง QR ใหม่'));
}

function byPassword() {
  const email = h('input', { type: 'email', name: 'email', id: 'email', autocomplete: 'username', required: true }), password = h('input', { type: 'password', name: 'password', id: 'password', autocomplete: 'current-password', required: true });
  const error = h('div', { class: 'error', role: 'alert' }), button = h('button', { class: 'main' }, 'เข้าสู่ระบบ');
  const submit = async e => {
    e.preventDefault();
    button.disabled = true;
    error.replaceChildren();
    try {                                        // รหัสผ่านถูกแล้วต้องลงทะเบียนทันที (ผู้ใช้กำหนด 28 ธ.ค. 2569) ลงทะเบียนแล้วรหัสผ่านเดิมใช้ไม่ได้อีก
      const s = await request('/auth/v1/token?grant_type=password', { method: 'POST', body: JSON.stringify({ email: email.value.trim(), password: password.value }) });
      const token = await request('/rest/v1/rpc/scan_claim', { method: 'POST', body: '{}' }, s.access_token);
      request('/auth/v1/logout?scope=local', { method: 'POST' }, s.access_token).catch(() => {});             // ใช้แค่ขอลงทะเบียน ดูข้อมูลไม่ได้
      if (!token) throw new ApiError(403, 'ไม่ได้รับเชิญ');
      const join = { token, email: email.value.trim() };
      await (HANDHELD && await CAN ? enrolHere(join) : byPhone(join));                                         // คอมให้ใช้โทรศัพท์ลงทะเบียนเป็นหลัก เพราะโทรศัพท์อนุมัติเครื่องอื่นได้ด้วย
    }
    catch (x) {
      button.disabled = false;
      error.replaceChildren(x.status === 400 ? 'อีเมลหรือรหัสผ่านไม่ถูกต้อง หากบัญชีนี้ลงทะเบียนอุปกรณ์แล้ว กรุณาเข้าสู่ระบบด้วยการสแกน'
        : x.status === 403 ? 'บัญชีนี้ยังไม่ได้รับสิทธิ์เข้าถึงข้อมูล ' + ADMIN : x.status === 429 ? 'มีการพยายามเข้าสู่ระบบบ่อยเกินไป กรุณารอสักครู่แล้วลองอีกครั้ง' : trouble(x));
    }
  };
  draw('password', h('h2', {}, 'เข้าสู่ระบบด้วยรหัสผ่าน'), h('p', {}, `สำหรับบัญชีที่ยังไม่ได้ลงทะเบียนอุปกรณ์เท่านั้น เมื่อเข้าสู่ระบบแล้ว ต้องลงทะเบียนการสแกนนิ้วหรือใบหน้า${HANDHELD ? 'บนอุปกรณ์เครื่องนี้ทันที' : 'ทันที กรุณาเตรียมโทรศัพท์ของท่านไว้'}`),
    h('form', { onsubmit: submit }, h('label', { for: 'email' }, 'อีเมล'), email, h('label', { for: 'password' }, 'รหัสผ่าน'), password, error, button), h('p', {}, plain('กลับไปเข้าสู่ระบบด้วยการสแกน', login)));
}

// ยังไม่ล็อกอิน: แสดงหน้าเข้าสู่ระบบแทนเนื้อหา คืน true ถ้าดูข้อมูลได้แล้ว
export function gate() {
  const open = demoName != null || (configured && !link && loggedIn() && session.viewer);
  $('main').hidden = !open;
  $('gate').hidden = open;
  if (open) { memo(sessionStorage, WAIT, null); return true; }
  if (!configured) draw('off', h('h2', {}, 'ระบบยังไม่พร้อมใช้งาน'), h('p', {}, ADMIN));
  else if (link) { if (IN_APP) outside(); else openLink(); }
  else if (loggedIn()) draw('no', h('h2', {}, 'บัญชีนี้ยังไม่ได้รับสิทธิ์เข้าถึงข้อมูล'), h('p', {}, `บัญชี ${who()} ยังไม่ได้รับสิทธิ์ ${ADMIN}`));
  else if (!/login|phone|password|enrol|place|outside/.test($('gate').dataset.page)) login();                              // หน้าเข้าสู่ระบบขึ้นอยู่แล้ว ไม่วาดทับสิ่งที่กำลังทำ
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
    if (e.key !== STORE || link) return;
    const s = load();
    if (s && !session) location.reload();
    else if (s) follow();
    else if (session) { session = null; gate(); chrome(here); }
  });
}
