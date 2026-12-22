// Máy chủ trang TNTT giáo xứ Phù Sa. Không cần cài thêm thư viện, chỉ cần Node.js 22.13 trở lên.
process.env.TZ ||= 'Asia/Ho_Chi_Minh';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { promisify } from 'node:util';
import { pipeline } from 'node:stream/promises';
import { DatabaseSync } from 'node:sqlite';

const HERE = import.meta.dirname, PUB = path.join(HERE, 'public');
const DATA = path.resolve(process.env.DATA_DIR || path.join(HERE, 'data')), FILES = path.join(DATA, 'files'), BK = path.join(DATA, 'backups');
const PORT = +(process.env.PORT || 3000), PROXY = process.env.TRUST_PROXY === '1';
for (const d of [FILES, BK]) fs.mkdirSync(d, { recursive: true, mode: 0o700 });

/* ---------- lưu trữ ---------- */
const db = new DatabaseSync(path.join(DATA, 'tntt.db'));
db.exec(`PRAGMA journal_mode=WAL; PRAGMA synchronous=NORMAL; PRAGMA busy_timeout=5000;
CREATE TABLE IF NOT EXISTS kv(k TEXT PRIMARY KEY, v TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS sessions(t TEXT PRIMARY KEY, acc TEXT NOT NULL, exp INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS files(id TEXT PRIMARY KEY, name TEXT, type TEXT, size INTEGER, by TEXT, at INTEGER);`);
const LISTS = ['students', 'lessons', 'tasks', 'games', 'events', 'posts'], MAPS = ['att', 'subs', 'plays', 'prog'];
const qPut = db.prepare('INSERT INTO kv VALUES(?,?) ON CONFLICT(k) DO UPDATE SET v=excluded.v');
const S = {}; let ver = 1;
const blank = k => k === 'acc' || LISTS.includes(k) ? [] : k === 'cfg' ? { review: true } : {};
const KEYS = [...LISTS, ...MAPS, 'prof', 'regs', 'acc', 'cfg'];
const load = () => { const m = new Map(db.prepare('SELECT k,v FROM kv').all().map(r => [r.k, r.v])); for (const k of KEYS) S[k] = m.has(k) ? JSON.parse(m.get(k)) : blank(k); ver = m.has('ver') ? +m.get('ver') : 1; };
load();
const tx = fn => { db.exec('BEGIN IMMEDIATE'); try { fn(); db.exec('COMMIT'); } catch (e) { db.exec('ROLLBACK'); throw e; } };
function commit(keys) { ver++; try { tx(() => { for (const k of new Set(keys)) qPut.run(k, JSON.stringify(S[k])); qPut.run('ver', String(ver)); }); } catch (e) { load(); throw e; } }

/* ---------- lớp và quyền ---------- */
const LOP = [['dcn', 3, 'chien'], ['sc', 2, 'au'], ['cb', 3, 'thieu'], ['kt', 3, 'nghia'], ['vd', 3, 'hiep']].flatMap(([k, n, g]) => Array.from({ length: n }, (_, i) => [k + (i + 1), g])).concat([['tddt', 'tddt'], ['dt', 'dt']]);
const LK = LOP.map(l => l[0]), NG = [...new Set(LOP.map(l => l[1]))], par = l => LOP.find(x => x[0] === l)?.[1] || '';
const adm = a => !!(a?.root || a?.admin), gv = a => a?.role === 'gv';
const lopsOf = a => adm(a) ? LK : a?.lops || [];
const stu = id => S.students.find(s => s.id === id), acct = id => S.acc.find(a => a.id === id && !a.gone);
const vis = (a, s) => !!s && (adm(a) || (gv(a) && lopsOf(a).includes(s.lop)));
const can = (a, t) => !!t && !t.root && (!!a.root || (adm(a) && !t.admin));
const covers = (a, c) => adm(a) || lopsOf(a).includes(c) || (NG.includes(c) && LOP.filter(l => l[1] === c).every(l => lopsOf(a).includes(l[0])));
const own = (a, x) => adm(a) || (gv(a) && (x.by === a.id || (!!x.cls && covers(a, x.cls))));
const forMe = (s, x) => !x.cls || x.cls === s.cls || x.cls === s.lop;
const isPub = (t, l) => !!(t.pubs ? t.pubs[l || ''] : t.pub);
const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

/* ---------- làm sạch dữ liệu nhận vào ---------- */
const str = (v, n = 200) => typeof v === 'string' ? v.normalize('NFC').slice(0, n) : '';
const ID = /^[\w-]{1,40}$/, UID = /^[a-z0-9._-]{3,30}$/, BAD = new Set(['__proto__', 'constructor', 'prototype']);
const okId = v => typeof v === 'string' && ID.test(v) && !BAD.has(v), id = v => okId(v) ? v : '';
const dt = v => typeof v === 'string' && /^\d{4}-\d\d-\d\d$/.test(v) && !isNaN(Date.parse(v)) ? v : '';
const cls = v => LK.includes(v) || NG.includes(v) ? v : '', pick = (v, o) => o.includes(v) ? v : o[0];
const arr = (v, f, n = 200) => Array.isArray(v) ? v.slice(0, n).filter(x => x && typeof x === 'object').map(f) : [];
const link = v => /^https:\/\/[^\s"'<>]+$/.test(v || '') ? str(v, 500) : '';
const Q = q => ({ q: str(q.q, 500), f: id(q.f), a: str(q.a), b: str(q.b), c: str(q.c), d: str(q.d), k: pick(q.k, ['a', 'b', 'c', 'd']) });
const pubs = p => { const o = {}; for (const l of ['', ...LK]) o[l] = !!p?.[l]; return o; };
const CLEAN = {
  students: x => { const l = LK.includes(x.lop) ? x.lop : ''; return { saint: str(x.saint, 60), name: str(x.name, 100), lop: l, cls: l ? par(l) : '' }; },
  lessons: x => ({ title: str(x.title), cls: cls(x.cls), parts: arr(x.parts, p => ({ h: str(p.h), t: str(p.t, 20000), f: id(p.f), u: link(p.u) }), 60) }),
  tasks: x => ({ type: pick(x.type, ['quiz', 'essay']), title: str(x.title), cls: cls(x.cls), due: dt(x.due) || today(), desc: str(x.desc, 10000), qs: arr(x.qs, Q), pubs: x.pubs ? pubs(x.pubs) : pubs(Object.fromEntries(['', ...LK].map(l => [l, !!x.pub]))) }),
  games: x => ({ type: pick(x.type, ['race', 'mem', 'word']), title: str(x.title), cls: cls(x.cls), sec: pick(x.sec, ['20', '10', '30', '60', '90']), mix: x.mix === '1' ? '1' : '', qs: arr(x.qs, Q), ps: arr(x.ps, p => ({ a: str(p.a), b: str(p.b) })) }),
  events: x => ({ title: str(x.title), cls: cls(x.cls), date: dt(x.date) || today(), time: /^\d\d:\d\d$/.test(x.time) ? x.time : '', place: str(x.place), desc: str(x.desc, 5000) }),
  posts: x => ({ title: str(x.title), cat: pick(x.cat, ['Thông báo', 'Hoạt động', 'Kết quả', 'Suy niệm']), text: str(x.text, 10000), f: id(x.f), pin: x.pin === '1' ? '1' : '', date: dt(x.date) || today() }),
};
const PROF = { f: id, dob: dt, bap: dt, com: dt, conf: dt, oVao: dt, oDoi: dt, oDu: dt, oHuynh: dt, oath: dt, saint: v => str(v, 60), name: v => str(v, 100), feast: v => str(v, 100), phone: v => str(v, 30), parent: v => str(v, 100), duty: v => str(v), addr: v => str(v), hobby: v => str(v, 500), note: v => str(v, 3000) };
const prof = x => Object.fromEntries(Object.entries(PROF).map(([k, f]) => [k, f(x?.[k])]).filter(e => e[1]));
const score = v => typeof v === 'number' && v >= 0 && v <= 10 ? v : null;
const cleanSub = (x, t) => t?.type === 'quiz' ? { ans: (Array.isArray(x.ans) ? x.ans : []).slice(0, 200).map(k => pick(k, ['', 'a', 'b', 'c', 'd'])), right: Number.isInteger(x.right) ? x.right : 0, score: score(x.score) ?? 0, at: dt(x.at) || today() }
  : { text: str(x.text, 20000), f: id(x.f), at: dt(x.at) || today(), ...(score(x.score) != null ? { score: x.score, note: str(x.note, 1000) } : {}) };
const ATT = /^\d{4}-\d\d-\d\d\|(Giáo lý|Thánh lễ|Sinh hoạt)$/, STT = ['co', 'tre', 'phep', 'vang'];
const MAPV = {
  att: (k, s, v) => ATT.test(k) && okId(s) && STT.includes(v) ? v : undefined,
  prog: (s, l, v) => okId(s) && okId(l) && Array.isArray(v) ? [...new Set(v.filter(n => Number.isInteger(n) && n >= 0 && n < 100))] : undefined,
  plays: (g, s, v) => okId(g) && okId(s) && Number.isFinite(v) && v >= 0 && v <= 400000 ? Math.round(v) : undefined,
  subs: (t, s, v) => okId(t) && okId(s) && v && typeof v === 'object' ? cleanSub(v, S.tasks.find(x => x.id === t)) : undefined,
};

/* ---------- mật khẩu, phiên đăng nhập ---------- */
const scrypt = promisify(crypto.scrypt), pbkdf2 = promisify(crypto.pbkdf2), sha = s => crypto.createHash('sha256').update(s).digest('hex');
const lock = async pw => { const salt = crypto.randomBytes(16).toString('hex'); return { alg: 'scrypt', salt, hash: (await scrypt(pw, salt, 64)).toString('hex') }; };
const DUMMY = await lock(crypto.randomUUID());
async function check(a, pw) { const x = a?.hash ? a : DUMMY, h = x.alg === 'scrypt' ? await scrypt(pw, x.salt, 64) : await pbkdf2(pw, Buffer.from(x.salt, 'hex'), 150000, 32, 'sha256'), b = Buffer.from(x.hash, 'hex'); return !!a?.hash && b.length === h.length && crypto.timingSafeEqual(h, b); }
const RULE = 'Mật khẩu cần ít nhất 8 ký tự, gồm chữ cái, chữ số và ký tự đặc biệt.';
const okPw = p => typeof p === 'string' && p.length >= 8 && p.length <= 200 && /\p{L}/u.test(p) && /\d/.test(p) && /[^\p{L}\d\s]/u.test(p);
const ch = (a, n) => Array.from({ length: n }, () => a[crypto.randomInt(a.length)]).join('');
const genPw = () => ch('ABCDEFGHJKMNPQRSTUVWXYZ', 1) + ch('abcdefghjkmnpqrstuvwxyz', 4) + ch('23456789', 4) + ch('@#$%&*!', 1);
const DAY = 864e5, TTL = 7 * DAY;
const cookie = (req, v, age) => `tntt=${v}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${age}${secure(req) ? '; Secure' : ''}`;
const secure = req => process.env.COOKIE_SECURE === '1' || (PROXY && req.headers['x-forwarded-proto'] === 'https');
const tok = req => /(?:^|;\s*)tntt=([\w-]+)/.exec(req.headers.cookie || '')?.[1];
function who(req) { const t = tok(req); if (!t) return null; const r = db.prepare('SELECT acc FROM sessions WHERE t=? AND exp>?').get(sha(t), Date.now()), a = r && acct(r.acc); return a && !a.off && (gv(a) || stu(a.sid)) ? a : null; }
const kick = (acc, keep = '') => db.prepare('DELETE FROM sessions WHERE acc=? AND t<>?').run(acc, keep);
const fails = new Map();
const ip = req => (PROXY && req.headers['x-forwarded-for']?.split(',').pop().trim()) || req.socket.remoteAddress;
const hits = k => { const f = fails.get(k); return f && f.until > Date.now() ? f.n : 0; };
const miss = (k, ms) => fails.set(k, { n: hits(k) + 1, until: Date.now() + ms });

/* ---------- mỗi người chỉ nhận phần dữ liệu được phép xem ---------- */
function view(a) {
  const base = { ...Object.fromEntries(LISTS.map(k => [k, []])), att: {}, subs: {}, plays: {}, prog: {}, prof: {}, regs: {}, acc: [], top: {}, review: S.cfg.review !== false };
  const pubAcc = x => ({ id: x.id, role: x.role, name: x.name, sid: x.sid, lops: x.lops, admin: x.admin, root: x.root });
  if (a?.must) return { ...base, acc: [{ ...pubAcc(a), must: true }], students: a.sid ? [stu(a.sid)] : [], prof: { [a.id]: S.prof[a.id] || {} } };
  const hide = n => Array(n).fill(null);
  if (!a) return { ...base, events: S.events, posts: S.posts.filter(x => !x.wait), regs: Object.fromEntries(S.events.map(e => [e.id, hide((S.regs[e.id] || []).length)])) };
  if (a.role === 'hv') {
    const s = stu(a.sid), me = s.id, sub = t => S.subs[t]?.[me], v = { ...base, students: [s], acc: [pubAcc(a)], prof: { [me]: S.prof[me] || {} }, prog: { [me]: S.prog[me] || {} } };
    v.posts = S.posts.filter(x => !x.wait); v.lessons = S.lessons.filter(x => !x.wait && forMe(s, x)); v.games = S.games.filter(x => forMe(s, x)); v.events = S.events.filter(x => forMe(s, x));
    v.tasks = S.tasks.filter(x => forMe(s, x)).map(t => t.type === 'quiz' && !sub(t.id) ? { ...t, qs: t.qs.map(({ k, ...q }) => q) } : t);
    for (const t of v.tasks) { const x = sub(t.id); if (x) { const { score: sc, note, ...r } = x; v.subs[t.id] = { [me]: t.type === 'quiz' || isPub(t, s.lop) ? { ...x, ...(sc != null ? { graded: true } : {}) } : { ...r, ...(sc != null ? { graded: true } : {}) } }; } }
    for (const [k, m] of Object.entries(S.att)) if (m[me]) v.att[k] = { [me]: m[me] };
    for (const e of v.events) { const r = S.regs[e.id] || [], on = r.includes(me); v.regs[e.id] = [...(on ? [me] : []), ...hide(r.length - on)]; }
    for (const g of v.games) { const m = S.plays[g.id] || {}; if (m[me] != null) v.plays[g.id] = { [me]: m[me] }; if (g.type === 'race') v.top[g.id] = Object.entries(m).map(([i, n]) => [stu(i), n]).filter(x => x[0] && x[0].lop === s.lop).map(([x, n]) => ({ n: `${x.saint} ${x.name}`.trim(), s: n })).sort((x, y) => y.s - x.s).slice(0, 5); }
    return v;
  }
  const all = adm(a), ok = new Set(S.students.filter(s => vis(a, s)).map(s => s.id)), see = x => !x.wait || all || x.by === a.id;
  const inner = m => Object.fromEntries(Object.entries(m).map(([k, o]) => [k, Object.fromEntries(Object.entries(o).filter(([i]) => ok.has(i)))]));
  const v = { ...base, students: S.students.filter(s => ok.has(s.id)), lessons: S.lessons.filter(see), posts: S.posts.filter(see), tasks: S.tasks, games: S.games, events: S.events, att: inner(S.att), subs: inner(S.subs), plays: inner(S.plays), prog: Object.fromEntries(Object.entries(S.prog).filter(([i]) => ok.has(i))) };
  for (const e of S.events) { const r = S.regs[e.id] || []; v.regs[e.id] = r.map(i => ok.has(i) ? i : null); }
  const list = S.acc.filter(x => !x.gone);
  v.acc = all ? list.map(x => ({ ...pubAcc(x), off: x.off, ask: x.ask })) : list.filter(gv).map(pubAcc);
  for (const [i, p] of Object.entries(S.prof)) if (ok.has(i) || i === a.id || all) v.prof[i] = p; else if (list.some(x => x.id === i && gv(x))) v.prof[i] = { saint: p.saint, name: p.name };
  if (a.root) v.bk = S.cfg.bk;
  return v;
}

/* ---------- nhận thay đổi, kiểm tra quyền từng việc ---------- */
function apply(a, o) {
  const no = false, all = adm(a);
  if (o.t === 'set' && LISTS.includes(o.c) && okId(o.id) && o.v && typeof o.v === 'object') {
    const L = S[o.c], i = L.findIndex(x => x.id === o.id), old = L[i], n = { id: o.id, ...CLEAN[o.c](o.v) };
    if (!gv(a) || (!n.title && !n.name)) return no;
    if (o.c === 'students') { if (!all && (!lopsOf(a).includes(n.lop) || (old && !vis(a, old)))) return no; }
    else {
      n.by = old ? old.by : a.id;
      if (o.c === 'tasks' && old && !own(a, old)) { const p = { ...pubs(old.pubs) }; for (const l of lopsOf(a)) p[l] = n.pubs[l]; L[i] = { ...old, pubs: p }; return o.c; }
      if (old && !own(a, old)) return no;
      if (!all && !lopsOf(a).length) return no;
      if (!all && o.c !== 'posts' && !(old && old.cls === n.cls) && !covers(a, n.cls)) return no;
      if (o.c === 'tasks' && !all) { const p = pubs(old?.pubs); for (const l of lopsOf(a)) p[l] = n.pubs[l]; n.pubs = p; }
      if (o.c === 'posts' && old) n.date = old.date;
      if (o.c === 'lessons' || o.c === 'posts') { n.wait = all ? !!o.v.wait : S.cfg.review !== false; n.back = all && n.wait ? str(o.v.back, 1000) : ''; }
    }
    if (old) L[i] = n; else { if (L.length >= 5000) return no; L.unshift(n); }
    return o.c;
  }
  if (o.t === 'del' && LISTS.includes(o.c)) {
    const x = S[o.c].find(x => x.id === o.id); if (!x) return o.c;
    if (o.c === 'students' ? !all : !own(a, x)) return no;
    S[o.c] = S[o.c].filter(y => y !== x);
    if (o.c === 'students') { for (const c of S.acc) if (c.sid === x.id && !c.gone) { c.gone = Date.now(); kick(c.id); } return ['students', 'acc']; }
    return o.c;
  }
  if (o.t === 'map' && MAPS.includes(o.c)) {
    const { c, a: k, b, v } = o; if (typeof k !== 'string' || typeof b !== 'string' || BAD.has(k) || BAD.has(b)) return no;
    const sid = c === 'prog' ? k : b, mine = a.role === 'hv' && a.sid === sid; let n = null;
    if (v == null) { if (!(all || (c === 'att' && vis(a, stu(sid))))) return no; }
    else {
      if (!stu(sid)) return no;
      n = MAPV[c](k, b, v); if (n === undefined) return no;
      if (c === 'att') { if (!vis(a, stu(sid))) return no; }
      else if (c === 'subs') {
        const t = S.tasks.find(t => t.id === k), old = S.subs[k]?.[b]; if (!t) return no;
        if (mine) { if (t.type !== 'essay' || !forMe(stu(sid), t) || old?.score != null) return no; n = { text: n.text, f: n.f, at: today() }; }
        else if (vis(a, stu(sid)) && old && t.type === 'essay') { n = { ...old }; if (score(v.score) != null) { n.score = v.score; n.note = str(v.note, 1000); } else { delete n.score; delete n.note; } }
        else if (!all) return no;
      } else if (c === 'plays') { const g = S.games.find(g => g.id === k), old = S.plays[k]?.[b]; if (!all && !(mine && g && forMe(stu(sid), g))) return no; if (mine && old != null && (g.type === 'mem' ? n >= old : n <= old)) return c; }
      else if (!mine && !all) return no;
    }
    if (n === null) { if (S[c][k]) { delete S[c][k][b]; if (!Object.keys(S[c][k]).length) delete S[c][k]; } } else (S[c][k] ||= {})[b] = n;
    return c;
  }
  if (o.t === 'prof' && okProf(o.id)) { if (!(o.id === (gv(a) ? a.id : a.sid) || (gv(a) && vis(a, stu(o.id))) || all)) return no; const t = acct(o.id); if (all && t && t.id !== a.id && !can(a, t)) return no; if (o.v) S.prof[o.id] = prof(o.v); else if (all) delete S.prof[o.id]; else return no; return 'prof'; }
  if (o.t === 'reg') { const e = S.events.find(e => e.id === o.id); if (a.role !== 'hv' || !e || !forMe(stu(a.sid), e) || e.date < today()) return no; const r = (S.regs[e.id] || []).filter(x => x !== a.sid); if (o.on) r.push(a.sid); S.regs[e.id] = r; return 'regs'; }
  if (o.t === 'regs') { if (!all || !okId(o.id)) return no; const r = arr2(o.v).filter(okId); if (r.length) S.regs[o.id] = r; else delete S.regs[o.id]; return 'regs'; }
  if (o.t === 'acc') {
    const t = S.acc.find(x => x.id === o.id); if (!t || !can(a, t)) return no;
    if (o.v == null) { t.gone = Date.now(); kick(t.id); return 'acc'; }
    delete t.gone;
    if (gv(t)) { t.lops = arr2(o.v.lops).filter(l => LK.includes(l)); if (a.root) t.admin = !!o.v.admin; }
    t.off = !!o.v.off; if (t.off) kick(t.id); if (!o.v.ask) delete t.ask; return 'acc';
  }
  if (o.t === 'review') { if (!all) return no; S.cfg.review = !!o.v; return 'cfg'; }
  return no;
}
const arr2 = v => Array.isArray(v) ? v.slice(0, 5000) : [], okProf = i => typeof i === 'string' && /^[\w.-]{1,40}$/.test(i) && !BAD.has(i);

/* ---------- tiện ích HTTP ---------- */
class Err extends Error { constructor(c, m) { super(m); this.code = c; } }
const body = async (req, max) => { let n = 0; const b = []; for await (const c of req) { if ((n += c.length) > max) throw new Err(413, 'Dữ liệu gửi lên quá lớn.'); b.push(c); } try { return JSON.parse(Buffer.concat(b).toString('utf8') || '{}'); } catch { throw new Err(400, 'Dữ liệu không hợp lệ.'); } };
const json = (res, o, c = 200, h = {}) => { res.writeHead(c, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...h }); res.end(JSON.stringify(o)); };
const HEAD = { 'x-content-type-options': 'nosniff', 'referrer-policy': 'same-origin', 'x-frame-options': 'DENY', 'content-security-policy': "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; media-src 'self' blob:; font-src 'self'; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'" };
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.woff2': 'font/woff2' };
const TYPES = /^(image\/(jpeg|png|gif|webp)|audio\/(mpeg|mp4|x-m4a|aac|ogg|wav|x-wav|webm)|video\/(mp4|webm|quicktime|ogg))$/;
const used = v => new Set([...JSON.stringify(v).matchAll(/"f":"([\w-]+)"/g)].map(m => m[1]));
const nextId = (pre, taken) => { let n = 1, i; do i = pre + String(n++).padStart(3, '0'); while (taken.has(i)); taken.add(i); return i; };
// ok là danh sách điều kiện: có điều kiện nào không phải đúng tuyệt đối (kể cả undefined) thì từ chối.
const need = (a, ...ok) => { if (!a) throw new Err(401, 'Bạn cần đăng nhập.'); if (!ok.every(x => x === true)) throw new Err(403, 'Bạn không có quyền làm việc này.'); return a; };

/* ---------- các địa chỉ API ---------- */
const API = {
  async 'GET state'(req, res, a, u) { if (u.searchParams.get('v') === String(ver) && u.searchParams.get('me') === (a?.id || '')) { res.writeHead(204); return res.end(); } json(res, { v: ver, me: a?.id || null, state: view(a) }); },
  async 'POST login'(req, res) {
    const b = await body(req, 1e4), i = str(b.id, 60).trim().toLowerCase(), pw = str(b.pw, 200), k1 = 'a' + i + '|' + ip(req), k2 = 'i' + ip(req), k3 = 'u' + i;
    if (hits(k1) >= 5 || hits(k2) >= 100 || hits(k3) >= 40) throw new Err(429, 'Sai quá nhiều lần. Hãy chờ một phút rồi thử lại.');
    const a = acct(i), ok = await check(a, pw);
    if (!ok) { miss(k1, 6e4); miss(k2, 6e5); miss(k3, 6e5); throw new Err(401, 'ID hoặc mật khẩu chưa đúng.'); }
    if (a.off) throw new Err(403, 'Tài khoản đang bị khoá. Hãy hỏi quản trị viên.');
    if (a.role === 'hv' && !stu(a.sid)) throw new Err(403, 'Tài khoản này không còn hồ sơ học viên.');
    fails.delete(k1); if (a.alg !== 'scrypt') { Object.assign(a, await lock(pw)); commit(['acc']); }
    const t = crypto.randomBytes(32).toString('base64url'); db.prepare('INSERT INTO sessions VALUES(?,?,?)').run(sha(t), a.id, Date.now() + TTL);
    json(res, { ok: 1 }, 200, { 'set-cookie': cookie(req, t, TTL / 1000) });
  },
  async 'POST logout'(req, res) { const t = tok(req); if (t) db.prepare('DELETE FROM sessions WHERE t=?').run(sha(t)); json(res, { ok: 1 }, 200, { 'set-cookie': cookie(req, '', 0) }); },
  async 'POST password'(req, res, a) {
    need(a); const b = await body(req, 1e4), k = 'p' + a.id; if (hits(k) >= 5) throw new Err(429, 'Sai quá nhiều lần. Hãy chờ một phút rồi thử lại.');
    if (!a.must && !await check(a, str(b.old, 200))) { miss(k, 6e4); throw new Err(400, 'Mật khẩu hiện tại chưa đúng.'); }
    const nw = str(b.nw, 200); if (!okPw(nw)) throw new Err(400, RULE); if (await check(a, nw)) throw new Err(400, 'Mật khẩu mới phải khác mật khẩu cũ.');
    Object.assign(a, await lock(nw), { must: false }); commit(['acc']); kick(a.id, sha(tok(req))); json(res, { ok: 1 });
  },
  async 'POST forgot'(req, res) { const b = await body(req, 1e4), k = 'f' + ip(req); if (hits(k) >= 30) throw new Err(429, 'Bạn gửi quá nhiều yêu cầu. Hãy thử lại sau.'); miss(k, 6e5); const a = acct(str(b.id, 60).trim().toLowerCase()); if (a && !a.root && !a.ask) { a.ask = today(); commit(['acc']); } json(res, { ok: 1 }); },
  async 'POST sync'(req, res, a) {
    need(a, !a?.must); const b = await body(req, 8e6), ops = Array.isArray(b.ops) ? b.ops.slice(0, 20000) : [], prev = ver, ch = []; let denied = 0;
    a = acct(a.id); if (!a || a.off) throw new Err(401, 'Bạn cần đăng nhập.');
    try { for (const o of ops) { const r = o && typeof o === 'object' ? apply(a, o) : false; if (r) ch.push(...[r].flat()); else denied++; } } catch (e) { load(); throw e; }
    if (ch.length) commit(ch); json(res, { v: ver, prev, denied });
  },
  async 'POST quiz'(req, res, a) {
    need(a, a?.role === 'hv' && !a.must); const b = await body(req, 1e5), t = S.tasks.find(t => t.id === b.id && t.type === 'quiz'); if (!t || !forMe(stu(a.sid), t)) throw new Err(404, 'Không tìm thấy bài tập.');
    if (S.subs[t.id]?.[a.sid]) throw new Err(409, 'Em đã nộp bài này rồi.');
    const ans = t.qs.map((_, i) => pick(b.ans?.[i], ['', 'a', 'b', 'c', 'd'])), right = ans.filter((x, i) => x === t.qs[i].k).length;
    (S.subs[t.id] ||= {})[a.sid] = { ans, right, score: Math.round(100 * right / Math.max(1, t.qs.length)) / 10, at: today() }; commit(['subs']); json(res, { ok: 1 });
  },
  async 'POST accounts'(req, res, a) {
    need(a, adm(a) && !a.must); const b = await body(req, 2e6), rows = arr2(b.rows).filter(x => x && typeof x === 'object'); if (!rows.length || rows.length > 500) throw new Err(400, 'Mỗi lần cấp từ 1 đến 500 tài khoản.');
    const taken = new Set(S.acc.map(x => x.id)), plan = [], sids = new Set(S.acc.filter(x => !x.gone && x.sid).map(x => x.sid));
    for (const r of rows) {
      const hv = r.role === 'hv', ad = !hv && !!r.admin; if (ad && !a.root) throw new Err(403, 'Chỉ quản trị viên gốc cấp được tài khoản quản trị viên.');
      const want = str(r.id, 60).trim().toLowerCase(), pw = str(r.pw, 200), s = hv && r.sid ? stu(r.sid) : null, name = s ? s.name : str(r.name, 100).trim(), saint = s ? s.saint : str(r.saint, 60).trim();
      if (hv && r.sid && (!s || sids.has(s.id))) throw new Err(409, 'Có học viên đã có tài khoản. Hãy tải lại trang.'); if (s) sids.add(s.id);
      if (!name) throw new Err(400, 'Thiếu họ tên.'); if (want && !UID.test(want)) throw new Err(400, 'ID dài 3 đến 30 ký tự, chỉ gồm chữ không dấu, số, dấu chấm và gạch.'); if (want && taken.has(want)) throw new Err(409, 'ID này đã có người dùng.'); if (pw && !okPw(pw)) throw new Err(400, RULE);
      if (want) taken.add(want); plan.push({ hv, ad, s, name, saint, lop: LK.includes(r.lop) ? r.lop : '', lops: arr2(r.lops).filter(l => LK.includes(l)), pw: pw || genPw(), id: want || nextId(hv ? 'hv' : ad ? 'qtv' : 'glv', taken) });
    }
    for (const p of plan) p.k = await lock(p.pw);
    if (plan.some(p => S.acc.some(x => x.id === p.id) || (p.s && !stu(p.s.id)))) throw new Err(409, 'Danh sách vừa thay đổi. Hãy thử lại.');
    for (const p of plan) { let sid = p.s?.id; if (p.hv && !sid) { sid = 's' + crypto.randomBytes(6).toString('hex'); S.students.push({ id: sid, saint: p.saint, name: p.name, lop: p.lop, cls: p.lop ? par(p.lop) : '' }); } S.acc.push({ id: p.id, role: p.hv ? 'hv' : 'gv', ...(p.hv ? { sid } : { name: p.name, admin: p.ad, lops: p.lops }), ...p.k, must: !!b.must }); if (!p.hv) S.prof[p.id] = prof({ saint: p.saint, name: p.name }); }
    commit(['acc', 'students', 'prof']); json(res, { out: plan.map(p => [p.id, p.pw, `${p.saint} ${p.name}`.trim()]) });
  },
  async 'POST reset'(req, res, a) {
    need(a, adm(a) && !a.must); const b = await body(req, 2e5), L = arr2(b.ids).map(acct); if (!L.length || L.length > 500 || L.some(t => !can(a, t))) throw new Err(403, 'Bạn không cấp lại được mật khẩu cho tài khoản này.');
    const pw = str(b.pw, 200); if (pw && (!okPw(pw) || L.length > 1)) throw new Err(400, RULE); const out = [];
    for (const t of L) { const p = pw || genPw(); Object.assign(t, await lock(p), { must: !!b.must }); delete t.ask; kick(t.id); const s = t.sid && stu(t.sid), q = s || S.prof[t.id] || {}; out.push([t.id, p, `${q.saint || ''} ${q.name || t.name || ''}`.trim()]); }
    commit(['acc']); json(res, { out });
  },
  async 'POST files'(req, res, a, u) {
    need(a, !a?.must); const type = String(req.headers['content-type'] || '').split(';')[0].toLowerCase(); if (!TYPES.test(type)) throw new Err(415, 'Chỉ nhận hình (JPG, PNG, GIF, WebP), âm thanh và video.');
    const max = a.role === 'hv' ? 60e6 : 200e6, i = crypto.randomBytes(16).toString('hex'), p = path.join(FILES, i); let n = 0;
    if (a.role === 'hv' && db.prepare('SELECT COALESCE(SUM(size),0) s FROM files WHERE by=? AND at>?').get(a.id, Date.now() - DAY).s > 300e6) throw new Err(429, 'Hôm nay em đã gửi quá nhiều tệp.');
    try { await pipeline(req, async function* (s) { for await (const c of s) { if ((n += c.length) > max) throw new Err(413, `Tệp quá lớn. Tối đa ${max / 1e6} MB.`); yield c; } }, fs.createWriteStream(p, { mode: 0o600 })); } catch (e) { fs.rmSync(p, { force: true }); throw e; }
    let name = ''; try { name = str(decodeURIComponent(u.searchParams.get('name') || ''), 150); } catch { } db.prepare('INSERT INTO files VALUES(?,?,?,?,?,?)').run(i, name, type, n, a.id, Date.now()); json(res, { id: i });
  },
  async 'GET backup'(req, res, a) {
    need(a, a?.root === true, !a?.must); S.cfg.bk = today(); commit(['cfg']);
    res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store', 'content-disposition': `attachment; filename="TNTT-Phu-Sa-sao-luu-${today()}.json"` });
    const st = { ...Object.fromEntries(KEYS.filter(k => k !== 'cfg').map(k => [k, k === 'acc' ? S.acc.filter(x => !x.gone) : S[k]])), review: S.cfg.review };
    const w = s => res.write(s) || new Promise(r => { res.once('drain', r); res.once('close', r); });
    await w(`{"app":"tntt-phu-sa","v":1,"date":"${today()}","state":${JSON.stringify(st)},"files":{`); let first = true;
    for (const i of used(st)) { const f = db.prepare('SELECT * FROM files WHERE id=?').get(i), p = path.join(FILES, i); if (!f || !fs.existsSync(p) || res.destroyed) continue; await w(`${first ? '' : ','}"${i}":${JSON.stringify({ n: f.name, d: `data:${f.type};base64,${(await fs.promises.readFile(p)).toString('base64')}` })}`); first = false; }
    res.end('}}');
  },
  async 'POST restore'(req, res, a) {
    need(a, a?.root === true, !a?.must); const b = await body(req, 500e6), s = b.state; if (b.app !== 'tntt-phu-sa' || !s || !LISTS.every(k => Array.isArray(s[k])) || !Array.isArray(s.acc)) throw new Err(400, 'Tệp này không phải tệp sao lưu hợp lệ.');
    snapshot('truoc-khoi-phuc'); const root = S.acc.find(x => x.root), N = {};
    for (const k of LISTS) N[k] = s[k].filter(x => okId(x?.id)).map(x => ({ id: x.id, ...CLEAN[k](x), ...(k !== 'students' ? { by: okProf(x.by) ? x.by : '' } : {}), ...(k === 'lessons' || k === 'posts' ? { wait: !!x.wait, back: str(x.back, 1000) } : {}) }));
    const ids = new Set(N.students.map(x => x.id)), save = { ...S }; Object.assign(S, N);
    try {
      for (const c of MAPS) { S[c] = {}; for (const [k, m] of Object.entries(s[c] || {})) for (const [q, v] of Object.entries(m || {})) { if (!ids.has(c === 'prog' ? k : q)) continue; const n = MAPV[c](k, q, v); if (n !== undefined) (S[c][k] ||= {})[q] = n; } }
      S.regs = {}; for (const [k, r] of Object.entries(s.regs || {})) if (okId(k)) S.regs[k] = arr2(r).filter(i => ids.has(i));
      S.prof = {}; for (const [k, p] of Object.entries(s.prof || {})) if (okProf(k)) S.prof[k] = prof(p);
      const seen = new Set([root.id]); S.acc = [root, ...s.acc.filter(x => x && !x.root && UID.test(x.id) && !seen.has(x.id) && seen.add(x.id) && /^[0-9a-f]{32}$/.test(x.salt) && /^([0-9a-f]{64}|[0-9a-f]{128})$/.test(x.hash) && (x.role === 'gv' || (x.role === 'hv' && ids.has(x.sid)))).map(x => ({ id: x.id, role: x.role, ...(x.role === 'hv' ? { sid: x.sid } : { name: str(x.name, 100), admin: !!x.admin, lops: arr2(x.lops).filter(l => LK.includes(l)) }), salt: x.salt, hash: x.hash, alg: x.hash.length === 128 ? 'scrypt' : 'pbkdf2', must: !!x.must, off: !!x.off }))];
      S.cfg = { ...S.cfg, review: s.review !== false };
      for (const [i, f] of Object.entries(b.files || {})) { const m = /^data:([\w/+.-]+);base64,(.*)$/s.exec(f?.d || ''); if (!okId(i) || !m || !TYPES.test(m[1])) continue; const buf = Buffer.from(m[2], 'base64'); fs.writeFileSync(path.join(FILES, i), buf, { mode: 0o600 }); db.prepare('INSERT OR REPLACE INTO files VALUES(?,?,?,?,?,?)').run(i, str(f.n, 150), m[1], buf.length, root.id, Date.now()); }
      commit(KEYS);
    } catch (e) { Object.assign(S, save); load(); throw e; }
    db.prepare('DELETE FROM sessions WHERE acc<>?').run(root.id); json(res, { ok: 1 });
  },
};

function sendFile(req, res, a, i) {
  const f = okId(i) && db.prepare('SELECT * FROM files WHERE id=?').get(i), p = path.join(FILES, String(i)); if (!f || !(f.by === a?.id || used(view(a)).has(i)) || !fs.existsSync(p)) throw new Err(404, 'Không tìm thấy tệp.');
  const size = fs.statSync(p).size, h = { 'content-type': f.type, 'accept-ranges': 'bytes', 'cache-control': 'private, max-age=3600', 'content-security-policy': "default-src 'none'; sandbox", 'content-disposition': `inline; filename*=UTF-8''${encodeURIComponent(f.name || 'tep')}` }, m = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range || '');
  let s = 0, e = size - 1, c = 200; if (m && (m[1] || m[2])) { s = m[1] ? +m[1] : Math.max(0, size - +m[2]); e = m[1] && m[2] ? Math.min(+m[2], size - 1) : size - 1; if (s > e) { res.writeHead(416, { 'content-range': `bytes */${size}` }); return res.end(); } c = 206; h['content-range'] = `bytes ${s}-${e}/${size}`; }
  res.writeHead(c, { ...h, 'content-length': e - s + 1 }); if (req.method === 'HEAD' || !size) return res.end(); fs.createReadStream(p, { start: s, end: e }).on('error', () => res.destroy()).pipe(res);
}

export const server = http.createServer(async (req, res) => {
  for (const [k, v] of Object.entries(HEAD)) res.setHeader(k, v);
  try {
    const u = new URL(req.url, 'http://x'), p = u.pathname, m = req.method;
    if (p === '/healthz') return json(res, { ok: 1 });
    if (p.startsWith('/api/')) {
      if (m !== 'GET' && m !== 'HEAD') { const o = req.headers.origin; if (req.headers['x-tntt'] !== '1' || (o && new URL(o).host !== req.headers.host)) throw new Err(403, 'Yêu cầu không hợp lệ.'); }
      const a = who(req), f = /^\/api\/files\/([\w-]+)$/.exec(p); if (f && (m === 'GET' || m === 'HEAD')) return sendFile(req, res, a, f[1]);
      const h = API[`${m} ${p.slice(5)}`]; if (!h) throw new Err(404, 'Không tìm thấy.'); return await h(req, res, a, u);
    }
    if (m !== 'GET' && m !== 'HEAD') throw new Err(405, 'Không hỗ trợ.');
    const file = path.join(PUB, p === '/' ? 'index.html' : decodeURIComponent(p)), ext = path.extname(file);
    if (!file.startsWith(PUB + path.sep) || !MIME[ext] || !fs.existsSync(file)) throw new Err(404, 'Không tìm thấy trang.');
    res.writeHead(200, { 'content-type': MIME[ext], 'cache-control': ext === '.woff2' ? 'public, max-age=31536000, immutable' : 'no-cache' }); m === 'HEAD' ? res.end() : fs.createReadStream(file).pipe(res);
  } catch (e) { if (!(e instanceof Err) && !(e instanceof URIError) && e.code !== 'ERR_STREAM_PREMATURE_CLOSE') console.error(new Date().toISOString(), req.method, req.url.split('?')[0], e); if (res.headersSent) return res.destroy(); json(res, { error: e instanceof Err ? e.message : 'Máy chủ gặp lỗi. Hãy thử lại.' }, e instanceof Err ? e.code : 500, e.code === 413 ? { connection: 'close' } : {}); }
});

/* ---------- khởi tạo và dọn dẹp hằng ngày ---------- */
function snapshot(tag = 'tu-dong') { const f = path.join(BK, `${today()}-${tag}.db`); fs.rmSync(f, { force: true }); db.exec(`VACUUM INTO '${f.replaceAll("'", "''")}'`); fs.readdirSync(BK).filter(x => x.endsWith('-tu-dong.db')).sort().slice(0, -14).forEach(x => fs.rmSync(path.join(BK, x))); }
function daily() {
  try {
    db.prepare('DELETE FROM sessions WHERE exp<?').run(Date.now()); for (const [k, f] of fails) if (f.until < Date.now()) fails.delete(k);
    S.acc = S.acc.filter(a => !a.gone || a.gone > Date.now() - 7 * DAY); const live = i => !!stu(i) || S.acc.some(a => a.sid === i || a.id === i);
    for (const c of ['att', 'subs', 'plays']) for (const k in S[c]) { for (const i in S[c][k]) if (!live(i)) delete S[c][k][i]; if (!Object.keys(S[c][k]).length) delete S[c][k]; }
    for (const c of ['prog', 'prof']) for (const i in S[c]) if (!live(i)) delete S[c][i]; for (const e in S.regs) S.regs[e] = S.regs[e].filter(live); commit(KEYS);
    const u = used(S); for (const f of db.prepare('SELECT id FROM files WHERE at<?').all(Date.now() - 7 * DAY)) if (!u.has(f.id)) { fs.rmSync(path.join(FILES, f.id), { force: true }); db.prepare('DELETE FROM files WHERE id=?').run(f.id); }
    snapshot();
  } catch (e) { console.error('Dọn dẹp hằng ngày gặp lỗi:', e); }
}
if (!S.acc.some(a => a.root)) {
  const given = process.env.ADMIN_PASSWORD; if (given && !okPw(given)) { console.error('ADMIN_PASSWORD chưa đạt. ' + RULE); process.exit(1); }
  const pw = given || genPw() + genPw(); S.acc.unshift({ id: 'admin01', role: 'gv', root: true, name: 'Quản trị viên gốc', ...await lock(pw), must: !given }); commit(KEYS);
  console.log(given ? 'Đã tạo tài khoản admin01 với mật khẩu trong ADMIN_PASSWORD.' : `Đã tạo tài khoản admin01. Mật khẩu tạm: ${pw}  (phải đổi ở lần đăng nhập đầu)`);
}
if (process.argv[2] === 'dat-lai-admin') { const pw = genPw() + genPw(); Object.assign(S.acc.find(a => a.root), await lock(pw), { must: true }); commit(['acc']); kick('admin01'); console.log(`Mật khẩu tạm mới của admin01: ${pw}`); process.exit(0); }
daily(); setInterval(daily, DAY).unref();
server.requestTimeout = 15 * 6e4; server.listen(PORT, () => console.log(`Trang đang chạy tại http://localhost:${PORT}`));
for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => { server.close(); server.closeAllConnections(); db.close(); process.exit(0); });
