import { h, $, api, SENSORS, SLOT, num, clock, stamp, longDay, isoDay, fromIsoDay, midnight, DAY, demoName, chrome, gate, trouble, loggedIn } from './app.js?v=11';

// ---------- ข้อความของแต่ละเหตุการณ์ ชนิดและความหมายของแต่ละช่องอยู่ที่ public.problems ในฐานข้อมูล ----------
const RESET = { 1: 'ไฟเลี้ยงเกตเวย์ดับ หรือมีคนกดปุ่ม RESET', 3: 'โปรแกรมของเกตเวย์สั่งรีสตาร์ทเอง เช่น ค้างเกิน 10 นาที หรือเพิ่งบันทึกหน้าตั้งค่า', 9: 'ไฟเลี้ยงเกตเวย์ตก' };
const why = v => RESET[v.reset] || (v.reset >= 4 && v.reset <= 7 ? 'โปรแกรมของเกตเวย์ขัดข้อง แล้วรีสตาร์ทเอง' : `เกตเวย์รีสตาร์ท ไม่รู้สาเหตุ (รหัส ${v.reset})`);
const named = ids => SENSORS.filter((_, i) => ids >> i & 1).map(([id, what]) => `ID ${id} (${what})`).join(', ');
const TELL = {                                   // คืน [หัวข้อ, สาเหตุเท่าที่รู้, ผลต่อข้อมูล, ข้อมูลหายไหม]
  gap: (v, d) => ['เกตเวย์ไม่ส่งข้อมูล',
    v.fw ? `เกตเวย์รีสตาร์ทเพื่ออัปเดตเฟิร์มแวร์เป็น ${v.fw}`
      : v.boot ? `${why(v)} เปิดเครื่องใหม่เมื่อ ${stamp(v.boot, v.a)}${v.times > 1 ? ` และเปิดซ้ำอีก ${v.times - 1} ครั้ง` : ''}${v.b == null ? ' เกตเวย์กลับมาแล้ว รอข้อมูลรอบถัดไป' : ''}`
      : v.b == null ? 'ยังไม่รู้สาเหตุ จะรู้เมื่อเกตเวย์กลับมา ตรวจไฟเลี้ยงและอินเทอร์เน็ต (WiFi) ของเกตเวย์ ถ้าเครื่องยังมีไฟอย่าเพิ่งรีสตาร์ท เพราะข้อมูลที่เก็บไว้จะส่งย้อนหลังเอง'
      : !d.since || v.a < d.since ? `ไม่รู้สาเหตุ${d.since ? ` ระบบเริ่มเก็บสาเหตุเมื่อ ${stamp(d.since, 0)}` : ''}` : 'ไม่รู้สาเหตุ เกตเวย์ไม่ได้เปิดเครื่องใหม่ในช่วงนี้',
    `${v.b == null ? 'ขาดไปแล้ว' : 'ข้อมูลหาย'} ${num(v.n)} รอบ`, true],
  late: v => ['อินเทอร์เน็ตของเกตเวย์หลุด', `${v.nowifi ? 'เกตเวย์ต่อ WiFi ไม่ได้' : 'เกตเวย์ต่อ WiFi ได้ แต่ออกอินเทอร์เน็ตไม่ได้'} ส่งข้อมูลย้อนหลังเมื่อ ${stamp(v.back, v.a)}`, 'ข้อมูลไม่หาย'],
  head: v => ['สถานีตรวจวัดไม่ตอบ', 'เกตเวย์ออนไลน์อยู่ แต่ถามสถานีแล้วไม่ได้คำตอบ มักเกิดจากสาย A/B ไฟเลี้ยงของสถานี DTU เสาอากาศ หรือมีของบังสัญญาณ', `ไม่มีค่าจากสถานี ${num(v.n)} รอบ`, true],
  sensor: v => [v.ids === 127 ? 'เซนเซอร์ไม่ตอบทั้ง 7 ตัว' : `เซนเซอร์ไม่ตอบ: ${named(v.ids)}`, 'สถานีถามแล้วไม่ได้คำตอบ ตรวจสายและไฟเลี้ยงของเซนเซอร์', `ค่าของเซนเซอร์หาย ${num(v.n)} รอบ`, true],
  gas: v => [`อ่านก๊าซไม่ได้: ${named(v.ids)}`, 'เซนเซอร์ตอบสถานีอยู่ แต่เกตเวย์ถามตรงแล้วไม่ได้คำตอบ', `ค่าก๊าซหาย ${num(v.n)} รอบ`, true],
  wifi: v => ['WiFi ของเกตเวย์อ่อนมาก', `ต่ำสุด ${v.lo} dBm เสี่ยงหลุด`, 'ข้อมูลไม่หาย'],
  restart: v => ['เกตเวย์เปิดเครื่องใหม่', why(v), 'ข้อมูลไม่หาย'],
  headboot: () => ['สถานีตรวจวัดเปิดเครื่องใหม่', 'ไฟเลี้ยงของสถานีขาดชั่วครู่ มีคนกดรีเซ็ต หรือโปรแกรมรีสตาร์ทเอง', ''],
};
function long(s) {
  const d = Math.floor(s / DAY), hour = Math.floor(s % DAY / 3600), m = Math.floor(s % 3600 / 60);
  return [d && `${d} วัน`, hour && `${hour} ชม.`, !d && m && `${m} นาที`].filter(Boolean).join(' ') || 'ไม่ถึง 1 นาที';
}
function when(v, now) {                          // เวลา และนานเท่าไร
  if (v.b == null) return [`ตั้งแต่ ${clock(v.a)} น.`, long(now - v.a)];
  if (!v.n) return [`${clock(v.a)} น.`, ''];
  const end = midnight(v.a) === midnight(v.b) ? `–${clock(v.b)} น.` : ` ถึง ${stamp(v.b, v.a)}`;
  return [v.a === v.b ? `${clock(v.a)} น.` : clock(v.a) + end, long(v.b - v.a + SLOT)];
}
function event(v, d) {
  const [title, cause, effect, lost] = TELL[v.kind](v, d), [time, span] = when(v, d.now);
  return h('li', { class: 'event' }, h('p', { class: 'time' }, time, span ? h('small', {}, span) : null),
    h('div', {}, h('p', { class: 'state ' + (lost ? 'off' : 'part') }, title, v.b == null ? h('span', { class: 'tag' }, 'ยังไม่จบ') : null),
      h('p', { class: 'why' }, cause), v.note ? h('p', { class: 'memo' }, 'หมายเหตุ: ' + v.note) : null),
    effect ? h('p', { class: 'lost' }, effect) : null);
}
function draw(d) {
  const got = d.rows - d.silent, days = new Map(), part = Math.floor(got / d.slots * 1000) / 10;                // ปัดลง ขาดแม้รอบเดียวต้องไม่ขึ้น 100%
  for (const v of d.list) { const k = midnight(v.a); days.set(k, [...days.get(k) || [], event(v, d)]); }
  $('events').replaceChildren(...!d.slots && !d.list.length ? [] : [
    h('p', { class: 'sum' }, d.list.length ? `${num(d.list.length)} เหตุการณ์` : 'ไม่พบปัญหาในช่วงที่เลือก'),
    d.slots ? h('p', { class: 'why' }, `เก็บข้อมูลได้ ${num(part, part === 100 ? 0 : 1)}% (${num(got)} จาก ${num(d.slots)} รอบ)`) : '',
    ...[...days].flatMap(([k, list]) => [h('h3', {}, longDay(k)), h('ul', {}, list)])]);
}

// ---------- โหลด ----------
let busy = 0, loaded = 0;
const say = (text, bad) => { $('status').textContent = text; $('status').className = bad ? 'error' : ''; $('status').hidden = !text; };
async function show(quiet) {
  const mine = ++busy, from = fromIsoDay($('from').value), to = fromIsoDay($('to').value) + DAY;
  if (!(from < to)) { say('วันเริ่มต้นต้องไม่อยู่หลังวันสิ้นสุด', true); return; }
  if (to - from > 366 * DAY) { say('ดูได้ครั้งละไม่เกิน 1 ปี เลือกช่วงให้สั้นลง', true); return; }
  for (const b of $('quick').children) b.setAttribute('aria-pressed', String(b.dataset.range === `${$('from').value} ${$('to').value}`));
  if (!quiet) say('กำลังโหลด');
  $('events').setAttribute('aria-busy', String(!quiet));
  try {
    const d = await api.problems(from, to);
    if (mine !== busy) return;
    loaded = Date.now();
    draw(d);
    say(d.born == null ? 'ยังไม่มีข้อมูลจากเกตเวย์' : d.slots || d.list.length ? '' : 'ช่วงที่เลือกไม่มีข้อมูล');
  } catch (e) {
    if (mine !== busy) return;
    if (!loggedIn() && demoName == null) { gate(); chrome('problems.html'); return; }
    say(trouble(e), true);
  } finally { if (mine === busy) $('events').removeAttribute('aria-busy'); }
}

chrome('problems.html');
if (gate()) {
  const back = n => isoDay(Date.now() / 1000 - n * DAY), today = back(0);
  const pick = (name, a) => h('button', { type: 'button', 'data-range': `${a} ${today}`, onclick: () => { $('from').value = a; $('to').value = today; show(); } }, name);
  $('quick').append(pick('วันนี้', today), pick('7 วัน', back(6)), pick('30 วัน', back(29)), pick('1 ปี', back(364)));
  $('from').value = back(29);
  $('to').value = $('from').max = $('to').max = today;
  $('from').onchange = $('to').onchange = () => show();
  show();
  const again = () => { if (!document.hidden && Date.now() - loaded > SLOT * 1000) show(true); };          // เปิดค้างไว้ เหตุการณ์ใหม่ขึ้นเอง
  setInterval(again, 30000);
  document.addEventListener('visibilitychange', again);
}
