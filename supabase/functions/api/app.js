// Xử lý yêu cầu: đăng nhập, đồng bộ, tài khoản, tệp, sao lưu. Chạy trên Supabase Edge Functions.
import { Buffer } from 'node:buffer';
import crypto from 'node:crypto';
import { promisify } from 'node:util';
import { DAY, KEYS, LISTS, LK, MAPS, CLEAN, UID, adm, arr2, blank, can, forMe, gv, okId, okProf, par, pick, prof, str, today, used, world } from './luat.js';

const scrypt = promisify(crypto.scrypt), pbkdf2 = promisify(crypto.pbkdf2), sha = s => crypto.createHash('sha256').update(s).digest('hex');
const lock = async pw => { const salt = crypto.randomBytes(16).toString('hex'); return { alg: 'scrypt', salt, hash: (await scrypt(pw, salt, 64)).toString('hex') }; };
const DUMMY = { alg: 'scrypt', salt: '00', hash: '00'.repeat(64) };
async function check(a, pw) {
  const x = a?.hash ? a : DUMMY, b = Buffer.from(x.hash, 'hex');
  const h = x.alg === 'scrypt' ? await scrypt(pw, x.salt, 64) : x.alg === 'tam' ? Buffer.from(sha(x.salt + pw), 'hex') : await pbkdf2(pw, Buffer.from(x.salt, 'hex'), 150000, 32, 'sha256');
  return !!a?.hash && b.length === h.length && crypto.timingSafeEqual(h, b);
}
const RULE = 'Mật khẩu cần ít nhất 8 ký tự, gồm chữ cái, chữ số và ký tự đặc biệt.';
const okPw = p => typeof p === 'string' && p.length >= 8 && p.length <= 200 && /\p{L}/u.test(p) && /\d/.test(p) && /[^\p{L}\d\s]/u.test(p);
const ch = (a, n) => Array.from({ length: n }, () => a[crypto.randomInt(a.length)]).join('');
const genPw = () => ch('ABCDEFGHJKMNPQRSTUVWXYZ', 1) + ch('abcdefghjkmnpqrstuvwxyz', 4) + ch('23456789', 4) + ch('@#$%&*!', 1);
const nextId = (pre, taken) => { let n = 1, i; do i = pre + String(n++).padStart(3, '0'); while (taken.has(i)); taken.add(i); return i; };

class Err extends Error { constructor(c, m) { super(m); this.code = c; } }
// Có điều kiện nào không phải đúng tuyệt đối (kể cả undefined) thì từ chối.
const need = (a, ...ok) => { if (!a) throw new Err(401, 'Bạn cần đăng nhập.'); if (!ok.every(x => x === true)) throw new Err(403, 'Bạn không có quyền làm việc này.'); return a; };
const TTL = 7 * DAY, CHUNK = 15, MAXFILE = 50e6;
const TYPES = /^(image\/(jpeg|png|gif|webp)|audio\/(mpeg|mp4|x-m4a|aac|ogg|wav|x-wav|webm)|video\/(mp4|webm|quicktime|ogg)|application\/(pdf|msword|vnd\.openxmlformats-officedocument\.(wordprocessingml\.document|presentationml\.presentation|spreadsheetml\.sheet)))$/;

/* sql: thư viện postgres; store: { upload(id), open(id), remove(ids) }; origins: các địa chỉ trang được phép gọi */
export function createApp({ sql, store, origins }) {
  let cache = null; // bản chỉ đọc, dùng lại khi phiên bản không đổi
  const parse = rows => { const m = new Map(rows.map(r => [r.k, r.v])), S = {}; for (const k of KEYS) S[k] = m.has(k) ? JSON.parse(m.get(k)) : blank(k); return S; };
  const version = async q => Number((await q`select ver from app.meta where id = 1`)[0].ver);
  async function snap() {
    if (cache && cache.ver === await version(sql)) return cache;
    const r = await sql`select m.ver, k.k, k.v from app.meta m left join app.kv k on true where m.id = 1`; // một câu lệnh nên luôn nhất quán
    return cache = { ver: Number(r[0].ver), S: parse(r.filter(x => x.k)) };
  }
  // Mọi thay đổi đi qua đây: khoá, đọc bản mới nhất, sửa, ghi những bảng đã đổi.
  async function write(fn) {
    let gone = [];
    const out = await sql.begin(async tx => {
      const [m] = await tx`select ver, daily from app.meta where id = 1 for update`, S = parse(await tx`select k, v from app.kv`), W = world(S), dirty = new Set();
      const res = await fn({ S, W, tx, dirty, prev: Number(m.ver) });
      if (dirty.size && m.daily !== today()) { gone = await daily(tx, S); for (const k of KEYS) dirty.add(k); await tx`update app.meta set daily = ${today()} where id = 1`; }
      for (const k of dirty) { const v = JSON.stringify(S[k]); await tx`insert into app.kv values (${k}, ${v}) on conflict (k) do update set v = excluded.v`; }
      if (dirty.size) await tx`update app.meta set ver = ver + 1 where id = 1`;
      for (const a of W.kicked) await tx`delete from app.sessions where acc = ${a}`;
      return typeof res === 'function' ? res(Number(m.ver) + (dirty.size ? 1 : 0)) : res;
    });
    if (gone.length) await store.remove(gone).catch(e => console.error('Chưa xoá được tệp cũ', e.message));
    return out;
  }
  async function daily(tx, S) {
    const old = await tx`select k, v from app.kv`; await tx`insert into app.backups values (${today()}, ${JSON.stringify(Object.fromEntries(old.map(r => [r.k, r.v])))}) on conflict (day) do nothing`;
    await tx`delete from app.backups where day not in (select day from app.backups order by day desc limit 7)`;
    await tx`delete from app.sessions where exp < now()`; await tx`delete from app.fails where until < now()`;
    S.acc = S.acc.filter(a => !a.gone || a.gone > Date.now() - 7 * DAY);
    const ids = new Set([...S.students.map(s => s.id), ...S.acc.flatMap(a => [a.id, a.sid])]);
    for (const c of ['att', 'subs', 'plays', 'oks']) for (const k in S[c]) { for (const i in S[c][k]) if (!ids.has(i)) delete S[c][k][i]; if (!Object.keys(S[c][k]).length) delete S[c][k]; }
    for (const c of ['prog', 'prof']) for (const i in S[c]) if (!ids.has(i)) delete S[c][i];
    for (const e in S.regs) S.regs[e] = S.regs[e].filter(i => ids.has(i));
    const u = used(S), dead = (await tx`select id from app.files where at < now() - interval '7 days'`).map(f => f.id).filter(i => !u.has(i)).slice(0, 500);
    if (dead.length) await tx`delete from app.files where id = any(${dead})`;
    return dead;
  }

  const token = req => /^Bearer ([\w-]{20,100})$/.exec(req.headers.get('authorization') || '')?.[1];
  const accOf = async (q, t) => t ? (await q`select acc from app.sessions where t = ${sha(t)} and exp > now()`)[0]?.acc : null;
  const live = (W, id) => { const a = id && W.acct(id); return a && !a.off && (gv(a) || W.stu(a.sid)) ? a : null; };
  const ip = req => req.headers.get('cf-connecting-ip') || (req.headers.get('x-forwarded-for') || '').split(',')[0].trim() || '-';
  const hits = async k => (await sql`select n from app.fails where k = ${k} and until > now()`)[0]?.n || 0;
  const miss = (k, sec) => sql`insert into app.fails values (${k}, 1, now() + ${sec} * interval '1 second') on conflict (k) do update set n = case when app.fails.until > now() then app.fails.n + 1 else 1 end, until = excluded.until`;
  const body = async (req, max) => { if (+(req.headers.get('content-length') || 0) > max) throw new Err(413, 'Dữ liệu gửi lên quá lớn.'); const t = await req.text(); if (t.length > max) throw new Err(413, 'Dữ liệu gửi lên quá lớn.'); try { const o = JSON.parse(t || '{}'); if (!o || typeof o !== 'object') throw 0; return o; } catch { throw new Err(400, 'Dữ liệu không hợp lệ.'); } };
  // Trong giao dịch, luôn xác định lại người gọi từ dữ liệu mới nhất.
  const me = async (c, x) => live(c.W, await accOf(c.tx, x.t));

  const API = {
    async 'GET state'(x) {
      const id = await accOf(sql, x.t), want = x.u.searchParams.get('v');
      if (want && want === String(await version(sql)) && x.u.searchParams.get('me') === (id || '')) return null;
      const { ver, S } = await snap(), W = world(S), a = live(W, id); return { v: ver, me: a?.id || null, state: W.view(a) };
    },
    async 'POST login'(x) {
      const b = await body(x.req, 1e4), i = str(b.id, 60).trim().toLowerCase(), pw = str(b.pw, 200), k1 = `a${i}|${x.ip}`, k2 = 'i' + x.ip, k3 = 'u' + i;
      if (await hits(k1) >= 5 || await hits(k2) >= 100 || await hits(k3) >= 40) throw new Err(429, 'Sai quá nhiều lần. Hãy chờ một phút rồi thử lại.');
      const { S } = await snap(), W = world(S), a = W.acct(i);
      if (!await check(a, pw)) { await miss(k1, 60); await miss(k2, 600); await miss(k3, 600); throw new Err(401, 'ID hoặc mật khẩu chưa đúng.'); }
      if (a.off) throw new Err(403, 'Tài khoản đang bị khoá. Hãy hỏi quản trị viên.');
      if (!live(W, i)) throw new Err(403, 'Tài khoản này không còn hồ sơ học viên.');
      await sql`delete from app.fails where k = ${k1}`;
      if (!['scrypt', 'tam'].includes(a.alg)) { const n = await lock(pw); await write(async c => { const y = c.W.acct(i); if (y?.hash === a.hash) { Object.assign(y, n); c.dirty.add('acc'); } }); }
      const t = crypto.randomBytes(32).toString('base64url'); await sql`insert into app.sessions values (${sha(t)}, ${a.id}, now() + ${TTL / 1000} * interval '1 second')`; return { token: t };
    },
    async 'POST logout'(x) { if (x.t) await sql`delete from app.sessions where t = ${sha(x.t)}`; return { ok: 1 }; },
    async 'POST password'(x) {
      const b = await body(x.req, 1e4), { S } = await snap(), a = need(live(world(S), await accOf(sql, x.t))), k = 'p' + a.id; if (await hits(k) >= 5) throw new Err(429, 'Sai quá nhiều lần. Hãy chờ một phút rồi thử lại.');
      if (!a.must && !await check(a, str(b.old, 200))) { await miss(k, 60); throw new Err(400, 'Mật khẩu hiện tại chưa đúng.'); }
      const nw = str(b.nw, 200); if (!okPw(nw)) throw new Err(400, RULE); if (await check(a, nw)) throw new Err(400, 'Mật khẩu mới phải khác mật khẩu cũ.');
      const n = await lock(nw); return write(async c => { const y = need(await me(c, x)); if (y.hash !== a.hash) throw new Err(409, 'Mật khẩu vừa được thay đổi. Hãy đăng nhập lại.'); Object.assign(y, n, { must: false }); c.dirty.add('acc'); await c.tx`delete from app.sessions where acc = ${y.id} and t <> ${sha(x.t)}`; return { ok: 1 }; });
    },
    async 'POST forgot'(x) {
      const b = await body(x.req, 1e4), k = 'f' + x.ip; if (await hits(k) >= 30) throw new Err(429, 'Bạn gửi quá nhiều yêu cầu. Hãy thử lại sau.'); await miss(k, 600);
      return write(async c => { const a = c.W.acct(str(b.id, 60).trim().toLowerCase()); if (a && !a.root && !a.ask) { a.ask = today(); c.dirty.add('acc'); } return { ok: 1 }; });
    },
    async 'POST sync'(x) {
      need(await accOf(sql, x.t)); const b = await body(x.req, 6e6), ops = arr2(b.ops);
      return write(async c => { const a = await me(c, x); need(a, !a?.must); let denied = 0; for (const o of ops) { const r = o && typeof o === 'object' ? c.W.apply(a, o) : false; if (r) [r].flat().forEach(k => c.dirty.add(k)); else denied++; } return v => ({ v, prev: c.prev, denied }); });
    },
    async 'POST quiz'(x) {
      const b = await body(x.req, 1e5);
      return write(async c => {
        const { S, W } = c, a = await me(c, x); need(a, a?.role === 'hv', !a?.must); const t = S.tasks.find(t => t.id === b.id && t.type === 'quiz'); if (!t || !forMe(W.stu(a.sid), t)) throw new Err(404, 'Không tìm thấy bài tập.');
        if (S.subs[t.id]?.[a.sid]) throw new Err(409, 'Em đã nộp bài này rồi.');
        const ans = t.qs.map((_, i) => pick(b.ans?.[i], ['', 'a', 'b', 'c', 'd'])), right = ans.filter((y, i) => y === t.qs[i].k).length;
        (S.subs[t.id] ||= {})[a.sid] = { ans, right, score: Math.round(100 * right / Math.max(1, t.qs.length)) / 10, at: today() }; c.dirty.add('subs'); return { ok: 1 };
      });
    },
    async 'POST accounts'(x) {
      const b = await body(x.req, 5e5), rows = arr2(b.rows).filter(r => r && typeof r === 'object'), { S: S0 } = await snap(), a0 = live(world(S0), await accOf(sql, x.t)); need(a0, adm(a0), !a0?.must);
      if (!rows.length || rows.length > CHUNK) throw new Err(400, `Mỗi lượt cấp từ 1 đến ${CHUNK} tài khoản.`);
      const secrets = []; for (const r of rows) { const pw = str(r.pw, 200); if (pw && !okPw(pw)) throw new Err(400, RULE); const p = pw || genPw(); secrets.push({ pw: p, k: await lock(p) }); }
      return write(async c => {
        const { S, W } = c, a = await me(c, x); need(a, adm(a), !a?.must); const taken = new Set(S.acc.map(y => y.id)), sids = new Set(S.acc.filter(y => !y.gone && y.sid).map(y => y.sid)), out = [];
        rows.forEach((r, i) => {
          const hv = r.role === 'hv', ad = !hv && !!r.admin; if (ad && !a.root) throw new Err(403, 'Chỉ quản trị viên gốc cấp được tài khoản quản trị viên.');
          const want = str(r.id, 60).trim().toLowerCase(), s = hv && r.sid ? W.stu(r.sid) : null, name = s ? s.name : str(r.name, 100).trim(), saint = s ? s.saint : str(r.saint, 60).trim();
          if (hv && r.sid && (!s || sids.has(s.id))) throw new Err(409, 'Có học viên đã có tài khoản. Hãy tải lại trang.');
          if (!name) throw new Err(400, 'Thiếu họ tên.'); if (want && !UID.test(want)) throw new Err(400, 'ID dài 3 đến 30 ký tự, chỉ gồm chữ không dấu, số, dấu chấm và gạch.'); if (want && taken.has(want)) throw new Err(409, 'ID này đã có người dùng.');
          const id = want || nextId(hv ? 'hv' : ad ? 'qtv' : 'glv', taken); taken.add(id); let sid = s?.id;
          if (hv && !sid) { const lop = LK.includes(r.lop) ? r.lop : ''; sid = 's' + crypto.randomBytes(6).toString('hex'); S.students.push({ id: sid, saint, name, lop, cls: lop ? par(lop) : '' }); } if (sid) sids.add(sid);
          S.acc.push({ id, role: hv ? 'hv' : 'gv', ...(hv ? { sid } : { name, admin: ad, lops: arr2(r.lops).filter(l => LK.includes(l)) }), ...secrets[i].k, must: !!b.must }); if (!hv) S.prof[id] = prof({ saint, name });
          out.push([id, secrets[i].pw, `${saint} ${name}`.trim()]);
        });
        for (const k of ['acc', 'students', 'prof']) c.dirty.add(k); return { out };
      });
    },
    async 'POST reset'(x) {
      const b = await body(x.req, 2e5), ids = [...new Set(arr2(b.ids))], { S: S0 } = await snap(), a0 = live(world(S0), await accOf(sql, x.t)); need(a0, adm(a0), !a0?.must);
      if (!ids.length || ids.length > CHUNK) throw new Err(400, `Mỗi lượt cấp lại từ 1 đến ${CHUNK} mật khẩu.`); const pw = str(b.pw, 200); if (pw && (!okPw(pw) || ids.length > 1)) throw new Err(400, RULE);
      const secrets = []; for (const _ of ids) { const p = pw || genPw(); secrets.push({ pw: p, k: await lock(p) }); }
      return write(async c => {
        const { S, W } = c, a = await me(c, x); need(a, adm(a), !a?.must); const L = ids.map(W.acct); if (L.some(t => !can(a, t))) throw new Err(403, 'Bạn không cấp lại được mật khẩu cho tài khoản này.');
        const out = L.map((t, i) => { Object.assign(t, secrets[i].k, { must: !!b.must }); delete t.ask; W.kicked.add(t.id); const q = (t.sid && W.stu(t.sid)) || S.prof[t.id] || {}; return [t.id, secrets[i].pw, `${q.saint || ''} ${q.name || t.name || ''}`.trim()]; }); c.dirty.add('acc'); return { out };
      });
    },
    async 'POST files'(x) {
      const b = await body(x.req, 1e4), { S } = await snap(), a = live(world(S), await accOf(sql, x.t)); need(a, !a?.must); const type = str(b.type, 120).split(';')[0].toLowerCase(), size = Number(b.size);
      if (!TYPES.test(type)) throw new Err(415, 'Chỉ nhận hình (JPG, PNG, GIF, WebP), âm thanh, video, PDF, Word, PowerPoint và Excel.'); if (!Number.isInteger(size) || size < 1 || size > MAXFILE) throw new Err(413, 'Tệp quá lớn. Tối đa 50 MB. Với video dài, hãy dán liên kết YouTube.');
      if (a.role === 'hv' && !type.startsWith('image/')) throw new Err(403, 'Học viên chỉ gửi được ảnh. Em hãy chụp bài làm rồi gửi ảnh.');
      const [d] = await sql`select coalesce(sum(size) filter (where by = ${a.id} and at > now() - interval '1 day'), 0)::float8 mine, coalesce(sum(size), 0)::float8 total from app.files`;
      if (a.role === 'hv' && d.mine + size > 100e6) throw new Err(429, 'Hôm nay em đã gửi quá nhiều tệp.'); if (d.total + size > 950e6) throw new Err(507, 'Kho tệp đã đầy. Hãy báo quản trị viên xoá bớt bài có tệp lớn.');
      const id = crypto.randomBytes(16).toString('hex'); await sql`insert into app.files (id, name, type, size, by) values (${id}, ${str(b.name, 150)}, ${type}, ${size}, ${a.id})`; return { id, url: await store.upload(id) };
    },
    async 'GET file'(x) {
      const i = x.u.searchParams.get('id'), { S } = await snap(), W = world(S), a = live(W, await accOf(sql, x.t)), f = okId(i) && (await sql`select type, by, name from app.files where id = ${i}`)[0];
      if (!f || !(f.by === a?.id || used(W.view(a)).has(i))) throw new Err(404, 'Không tìm thấy tệp.'); return { type: f.type, name: f.name, url: await store.open(i) };
    },
    async 'GET backup'(x) {
      const st = await write(async c => { const a = await me(c, x); need(a, a?.root === true, !a?.must); c.S.cfg.bk = today(); c.dirty.add('cfg'); const S = c.S; return { ...Object.fromEntries(KEYS.filter(k => k !== 'cfg').map(k => [k, k === 'acc' ? S.acc.filter(y => !y.gone) : S[k]])), review: S.cfg.review }; });
      const u = [...used(st)], rows = u.length ? await sql`select id, name, type from app.files where id = any(${u})` : []; return { app: 'tntt-phu-sa', v: 1, date: today(), state: st, files: rows.map(f => ({ id: f.id, n: f.name, type: f.type })) };
    },
    async 'POST restore'(x) {
      need(await accOf(sql, x.t)); const b = await body(x.req, 20e6), s = b.state; if (b.app !== 'tntt-phu-sa' || !s || !LISTS.every(k => Array.isArray(s[k])) || !Array.isArray(s.acc)) throw new Err(400, 'Tệp này không phải tệp sao lưu hợp lệ.');
      return write(async c => {
        const { S } = c, a = await me(c, x); need(a, a?.root === true, !a?.must);
        const old = await c.tx`select k, v from app.kv`; await c.tx`insert into app.backups values (${'9-truoc-khoi-phuc'}, ${JSON.stringify(Object.fromEntries(old.map(r => [r.k, r.v])))}) on conflict (day) do update set data = excluded.data`;
        const root = S.acc.find(y => y.root); for (const k of LISTS) S[k] = s[k].filter(y => okId(y?.id)).map(y => ({ id: y.id, ...CLEAN[k](y), ...(k !== 'students' ? { by: okProf(y.by) ? y.by : '' } : {}), ...(k === 'lessons' || k === 'posts' ? { wait: !!y.wait, back: str(y.back, 1000) } : {}) }));
        const ids = new Set(S.students.map(y => y.id));
        for (const m of MAPS) { S[m] = {}; for (const [k, o] of Object.entries(s[m] || {})) for (const [q, v] of Object.entries(o || {})) { if (!ids.has(m === 'prog' ? k : q)) continue; const n = c.W.MAPV[m](k, q, v); if (n !== undefined) (S[m][k] ||= {})[q] = n; } }
        S.regs = {}; for (const [k, r] of Object.entries(s.regs || {})) if (okId(k)) S.regs[k] = arr2(r).filter(i => ids.has(i)); S.prof = {}; for (const [k, p] of Object.entries(s.prof || {})) if (okProf(k)) S.prof[k] = prof(p);
        const seen = new Set([root.id]); S.acc = [root, ...s.acc.filter(y => y && !y.root && UID.test(y.id) && !seen.has(y.id) && seen.add(y.id) && /^[0-9a-f]{32}$/.test(y.salt) && /^([0-9a-f]{64}|[0-9a-f]{128})$/.test(y.hash) && (y.role === 'gv' || (y.role === 'hv' && ids.has(y.sid)))).map(y => ({ id: y.id, role: y.role, ...(y.role === 'hv' ? { sid: y.sid } : { name: str(y.name, 100), admin: !!y.admin, lops: arr2(y.lops).filter(l => LK.includes(l)) }), salt: y.salt, hash: y.hash, alg: y.hash.length === 128 ? 'scrypt' : 'pbkdf2', must: !!y.must, off: !!y.off }))];
        S.cfg = { ...S.cfg, review: s.review !== false }; for (const k of KEYS) c.dirty.add(k); await c.tx`delete from app.sessions where acc <> ${root.id}`; return { ok: 1 };
      });
    },
  };

  return async req => {
    const o = req.headers.get('origin'), h = { 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', vary: 'Origin', ...(o && origins.includes(o) ? { 'access-control-allow-origin': o, 'access-control-allow-headers': 'authorization, content-type', 'access-control-allow-methods': 'GET, POST', 'access-control-max-age': '86400' } : {}) };
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: h });
    try {
      const u = new URL(req.url), f = API[`${req.method} ${u.pathname.split('/').pop()}`]; if (!f) throw new Err(404, 'Không tìm thấy.');
      const r = await f({ req, u, t: token(req), ip: ip(req) }); return r === null ? new Response(null, { status: 204, headers: h }) : Response.json(r, { headers: h });
    } catch (e) { const k = e instanceof Err; if (!k) console.error(req.method, new URL(req.url).pathname, e?.message, e?.stack); return Response.json({ error: k ? e.message : 'Máy chủ gặp lỗi. Hãy thử lại.' }, { status: k ? e.code : 500, headers: h }); }
  };
}
