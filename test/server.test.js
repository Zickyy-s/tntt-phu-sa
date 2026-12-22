import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import EmbeddedPostgres from 'embedded-postgres';
import postgres from 'postgres';
import { createApp } from '../supabase/functions/api/app.js';

const PORT = 5600 + (process.pid % 300), WEB = 'https://trang.example';
const pg = new EmbeddedPostgres({ databaseDir: path.join(os.tmpdir(), 'tntt-pg-' + process.pid), port: PORT, user: 'postgres', password: 'x', persistent: false, createPostgresUser: true, onLog() { }, onError() { } });
let sql, app, ADMIN = 'Thu-nghiem-2026!', tmp;
const kho = new Set(), store = { upload: async i => (kho.add(i), 'https://kho/up/' + i), open: async i => 'https://kho/' + i, remove: async l => l.forEach(i => kho.delete(i)) };
const boot = () => { app = createApp({ sql, store, origins: [WEB] }); };
class C {
  tk = '';
  f(m, u, b, h = {}) { return app(new Request('https://api/functions/v1/api/' + u, { method: m, headers: { ...(this.tk ? { authorization: 'Bearer ' + this.tk } : {}), ...h }, body: b === undefined ? undefined : typeof b === 'string' ? b : JSON.stringify(b) })); }
  async j(m, u, b) { const r = await this.f(m, u, b); return { c: r.status, ...(r.status === 204 ? {} : await r.json()) }; }
  async login(id, pw) { const r = await this.j('POST', 'login', { id, pw }); if (r.token) this.tk = r.token; return r; }
  async st() { return (await this.j('GET', 'state')).state; }
  sync(...ops) { return this.j('POST', 'sync', { ops }); }
}
const root = new C, teach = new C, kid = new C, guest = new C; let cred, sid, sid2;

test.before(async () => {
  await pg.initialise(); await pg.start(); sql = postgres(`postgres://postgres:x@127.0.0.1:${PORT}/postgres`, { max: 1, prepare: false, onnotice() { } });
  await sql.unsafe('create role anon; create role authenticated;'); for (const f of fs.readdirSync('supabase/migrations').sort()) if (!f.includes('kho_tep')) await sql.unsafe(fs.readFileSync('supabase/migrations/' + f, 'utf8'));
  tmp = (await sql`select app.dat_lai_admin() p`)[0].p; boot();
});
test.after(async () => { await sql.end(); await pg.stop(); });

test('đăng nhập và cấp tài khoản', async () => {
  assert.equal((await root.login('admin01', 'sai')).c, 401);
  assert.equal((await root.login('admin01', tmp)).c, 200); assert.equal((await root.j('POST', 'accounts', { rows: [{ role: 'gv', name: 'x' }] })).c, 403, 'phải đổi mật khẩu tạm trước');
  assert.equal((await root.j('POST', 'password', { nw: ADMIN })).c, 200);
  assert.equal((await root.login('admin01', ADMIN)).c, 200);
  const r = await root.j('POST', 'accounts', { must: false, rows: [{ role: 'hv', name: 'Em Một', lop: 'cb1' }, { role: 'hv', name: 'Em Hai', lop: 'sc1' }, { role: 'gv', name: 'Cô Hoa', lops: ['cb1'] }] });
  assert.equal(r.c, 200); cred = r.out;
  await kid.login(cred[0][0], cred[0][1]); await teach.login(cred[2][0], cred[2][1]);
  const s = await root.st(); sid = s.students.find(x => x.name === 'Em Một').id; sid2 = s.students.find(x => x.name === 'Em Hai').id;
  assert.ok(!JSON.stringify(s).includes('"hash"') && !JSON.stringify(s).includes('"salt"'));
});
test('khách không thấy học viên và không ghi được', async () => {
  const s = await guest.st(); assert.equal(s.students.length + s.lessons.length + s.acc.length, 0);
  assert.equal((await guest.sync({ t: 'review', v: false })).c, 401);
  assert.equal((await guest.j('GET', 'backup')).c, 401);
});
test('giáo lý viên chỉ làm việc với lớp mình', async () => {
  const s = await teach.st(); assert.deepEqual(s.students.map(x => x.name), ['Em Một']);
  assert.equal((await teach.sync({ t: 'map', c: 'att', a: '2026-12-20|Giáo lý', b: sid2, v: 'co' })).denied, 1);
  assert.equal((await teach.sync({ t: 'map', c: 'att', a: '2026-12-20|Giáo lý', b: sid, v: 'co' })).denied, 0);
  assert.equal((await teach.sync({ t: 'set', c: 'lessons', id: 'x1', v: { title: 'Lớp khác', cls: 'sc1', parts: [] } })).denied, 1);
  assert.equal((await teach.sync({ t: 'set', c: 'lessons', id: 'x2', v: { title: 'Lớp mình', cls: 'cb1', parts: [], wait: false } })).denied, 0);
  assert.equal((await teach.st()).lessons[0].wait, true, 'bài phải chờ duyệt dù trình duyệt gửi wait=false');
  assert.equal((await teach.sync({ t: 'acc', id: cred[0][0], v: null }, { t: 'del', c: 'students', id: sid }, { t: 'acc', id: cred[2][0], v: { admin: true, lops: ['sc1'] } })).denied, 3);
  assert.equal((await teach.j('POST', 'accounts', { rows: [{ role: 'gv', name: 'X' }] })).c, 403);
  assert.equal((await teach.j('POST', 'reset', { ids: ['admin01'] })).c, 403);
});
test('học viên không thấy bài chưa duyệt, đáp án và dữ liệu bạn khác', async () => {
  assert.equal((await kid.st()).lessons.length, 0);
  const l = (await root.st()).lessons[0]; await root.sync({ t: 'set', c: 'lessons', id: l.id, v: { ...l, wait: false } });
  await root.sync({ t: 'set', c: 'tasks', id: 'q1', v: { type: 'quiz', title: 'Q', cls: '', due: '2030-01-01', qs: [{ q: '1+1', a: '2', b: '3', k: 'a' }] } }, { t: 'set', c: 'tasks', id: 'e1', v: { type: 'essay', title: 'E', cls: '', due: '2030-01-01', desc: 'x' } });
  let s = await kid.st(); assert.equal(s.lessons.length, 1); assert.deepEqual(s.students.map(x => x.id), [sid]); assert.ok(!('k' in s.tasks.find(t => t.id === 'q1').qs[0]));
  assert.equal((await kid.sync({ t: 'map', c: 'subs', a: 'q1', b: sid, v: { ans: ['b'], right: 1, score: 10 } }, { t: 'map', c: 'att', a: '2026-12-20|Giáo lý', b: sid, v: 'co' }, { t: 'prof', id: sid2, v: { note: 'x' } }, { t: 'set', c: 'posts', id: 'p', v: { title: 'x' } })).denied, 4);
  assert.equal((await kid.j('POST', 'quiz', { id: 'q1', ans: ['a'] })).c, 200); assert.equal((await kid.j('POST', 'quiz', { id: 'q1', ans: ['a'] })).c, 409);
  s = await kid.st(); assert.equal(s.subs.q1[sid].score, 10); assert.equal(s.tasks.find(t => t.id === 'q1').qs[0].k, 'a');
  await kid.sync({ t: 'map', c: 'subs', a: 'e1', b: sid, v: { text: 'bài', score: 10 } }); assert.equal((await teach.st()).subs.e1[sid].score, undefined);
  await teach.sync({ t: 'map', c: 'subs', a: 'e1', b: sid, v: { score: 7, note: 'tốt' } });
  s = await kid.st(); assert.equal(s.subs.e1[sid].graded, true); assert.equal(s.subs.e1[sid].score, undefined, 'chưa công bố thì không gửi điểm');
  assert.equal((await kid.sync({ t: 'map', c: 'subs', a: 'e1', b: sid, v: { text: 'sửa' } })).denied, 1);
  const t = (await teach.st()).tasks.find(t => t.id === 'e1'), all = Object.fromEntries(Object.keys(t.pubs).map(k => [k, true]));
  await teach.sync({ t: 'set', c: 'tasks', id: 'e1', v: { ...t, title: 'đổi tên', pubs: all } });
  const n = (await root.st()).tasks.find(t => t.id === 'e1'); assert.equal(n.title, 'E'); assert.deepEqual(Object.keys(n.pubs).filter(k => n.pubs[k]), ['cb1']);
  assert.equal((await kid.st()).subs.e1[sid].score, 7);
});
test('tệp chỉ mở được khi có quyền', async () => {
  const up = (c, type, size = 9) => c.j('POST', 'files', { type, size, name: 'a.png' });
  assert.equal((await up(kid, 'image/svg+xml')).c, 415); assert.equal((await up(guest, 'image/png')).c, 401); assert.equal((await up(kid, 'image/png', 51e6)).c, 413);
  const { id } = await up(kid, 'image/png'); await kid.sync({ t: 'prof', id: sid, v: { f: id, sex: 'Nữ' } }); assert.equal((await kid.st()).prof[sid].sex, 'Nữ'); await kid.sync({ t: 'prof', id: sid, v: { f: id, sex: '<b>' } }); assert.equal((await kid.st()).prof[sid].sex, undefined);
  assert.equal((await teach.j('GET', 'file?id=' + id)).url, 'https://kho/' + id); assert.equal((await guest.j('GET', 'file?id=' + id)).c, 404);
  const other = new C; await other.login(cred[1][0], cred[1][1]); assert.equal((await other.j('GET', 'file?id=' + id)).c, 404);
});
test('bài tự luận nộp nhiều tệp, giáo lý viên mở được', async () => {
  const up = async (c, type, name) => (await c.j('POST', 'files', { type, size: 9, name })).id, pdf = 'application/pdf';
  assert.equal((await kid.j('POST', 'files', { type: 'text/html', size: 9, name: 'a.html' })).c, 415);
  for (const k of ['wordprocessingml.document', 'presentationml.presentation', 'spreadsheetml.sheet']) { const t = 'application/vnd.openxmlformats-officedocument.' + k; assert.ok(await up(teach, t, 'a'), k); assert.equal((await kid.j('POST', 'files', { type: t, size: 9, name: 'a' })).c, 403); }
  for (const t of [pdf, 'video/mp4', 'audio/mpeg']) assert.equal((await kid.j('POST', 'files', { type: t, size: 9, name: 'a' })).c, 403, t);
  const de = await up(root, pdf, 'De bai.pdf'); await root.sync({ t: 'set', c: 'tasks', id: 'e2', v: { type: 'essay', title: 'E2', cls: '', due: '2030-01-01', desc: 'x', fs: [{ f: de }, { f: '' }] } });
  assert.equal((await kid.j('GET', 'file?id=' + de)).name, 'De bai.pdf'); assert.equal((await guest.j('GET', 'file?id=' + de)).c, 404);
  const ids = []; for (let i = 0; i < 7; i++) ids.push(await up(kid, 'image/jpeg', i + '.jpg')); await kid.sync({ t: 'map', c: 'subs', a: 'e2', b: sid, v: { text: '', fs: ids.map(f => ({ f })) } });
  const s = (await teach.st()).subs.e2[sid]; assert.equal(s.fs.length, 5); assert.equal((await teach.j('GET', 'file?id=' + ids[0])).c, 200); assert.equal((await teach.j('GET', 'file?id=' + ids[6])).c, 404);
  await teach.sync({ t: 'map', c: 'subs', a: 'e2', b: sid, v: { score: 8, note: '' } }); assert.equal((await teach.st()).subs.e2[sid].fs.length, 5, 'chấm điểm không làm mất tệp');
});
test('ảnh của sự kiện: khách xem được, lớp khác không sửa được', async () => {
  const { id } = await root.j('POST', 'files', { type: 'image/jpeg', size: 9, name: 'trai.jpg' }); assert.equal((await guest.j('GET', 'file?id=' + id)).c, 404);
  await root.sync({ t: 'set', c: 'events', id: 'ev1', v: { title: 'Trại', cls: '', date: '2030-01-01', time: '07:00', place: 'Sân', fs: [{ f: id }] } });
  assert.equal((await guest.j('GET', 'file?id=' + id)).type, 'image/jpeg'); assert.equal((await teach.sync({ t: 'set', c: 'events', id: 'ev1', v: { title: 'x', cls: '' } })).denied, 1);
  assert.equal((await teach.sync({ t: 'set', c: 'students', id: 'sm1', v: { name: 'Em Mới', lop: 'cb1' } }, { t: 'set', c: 'students', id: 'sm2', v: { name: 'Em Khác', lop: 'kt1' } })).denied, 1); await root.sync({ t: 'del', c: 'students', id: 'sm1' });
});
test('sự kiện đặc biệt cần duyệt đăng ký', async () => {
  const ev = (id, ap) => ({ t: 'set', c: 'events', id, v: { title: id, cls: '', date: '2030-01-01', time: '07:00', place: 'S', ap } }), ok = (e, s, v) => ({ t: 'map', c: 'oks', a: e, b: s, v }), reg = (id, on = true) => ({ t: 'reg', id, on });
  await root.sync(ev('ap1', '1'), ev('ap2', '')); const two = new C; await two.login(cred[1][0], cred[1][1]);
  assert.equal((await teach.sync(ok('ap1', sid, 'ok'))).denied, 1, 'chưa đăng ký thì chưa duyệt được');
  assert.ok(!(await kid.sync(reg('ap1'), reg('ap2'))).denied); await two.sync(reg('ap1'));
  assert.equal((await kid.sync(ok('ap1', sid, 'ok'))).denied, 1, 'học viên không tự duyệt'); assert.equal((await teach.sync(ok('ap2', sid, 'ok'))).denied, 1, 'sự kiện thường không cần duyệt');
  assert.equal((await teach.sync(ok('ap1', sid2, 'ok'))).denied, 1, 'không duyệt em lớp khác'); assert.ok(!(await teach.sync(ok('ap1', sid, 'ok'))).denied);
  assert.equal((await kid.st()).oks.ap1[sid], 'ok'); assert.deepEqual((await two.st()).oks, {}); assert.deepEqual((await guest.st()).oks, {});
  await kid.sync(reg('ap1', false), reg('ap1')); assert.deepEqual((await kid.st()).oks, {}, 'huỷ rồi đăng ký lại thì phải duyệt lại');
  await teach.sync(ok('ap1', sid, 'no')); assert.equal((await kid.sync(reg('ap1', false))).denied, 1); assert.ok(!(await root.sync(ok('ap1', sid2, 'ok'))).denied);
  await root.sync({ t: 'del', c: 'events', id: 'ap1' }, { t: 'del', c: 'events', id: 'ap2' });
});
test('chỉ trang của giáo xứ gọi được từ trình duyệt; dữ liệu lạ bị từ chối', async () => {
  assert.equal((await guest.f('GET', 'state', undefined, { origin: WEB })).headers.get('access-control-allow-origin'), WEB);
  assert.equal((await guest.f('GET', 'state', undefined, { origin: 'https://xau.example' })).headers.get('access-control-allow-origin'), null);
  assert.equal((await root.sync({ t: 'map', c: 'prog', a: '__proto__', b: 'x', v: [1] }, { t: 'prof', id: '__proto__', v: { note: 'x' } })).denied, 2);
  assert.equal((await root.f('POST', 'login', 'không phải json')).status, 400); assert.equal((await root.f('POST', 'login', 'null')).status, 400);
  await assert.rejects(sql.begin(async t => { await t`set local role anon`; await t`select * from app.kv`; }));
  await assert.rejects(sql.begin(async t => { await t`set local role anon`; await t`select app.dat_lai_admin()`; }));
});
test('nhiều người lưu cùng lúc không đè lên nhau', async () => {
  const days = Array.from({ length: 20 }, (_, i) => `2026-11-${String(i + 1).padStart(2, '0')}|Sinh hoạt`), app2 = createApp({ sql, store, origins: [] }), t2 = new C; t2.tk = teach.tk; t2.f = (m, u, b) => app2(new Request('https://api/' + u, { method: m, headers: { authorization: 'Bearer ' + t2.tk }, body: b && JSON.stringify(b) }));
  await Promise.all(days.map((d, i) => (i % 2 ? teach : t2).sync({ t: 'map', c: 'att', a: d, b: sid, v: 'co' }))); const s = await teach.st(); assert.equal(days.filter(d => s.att[d]?.[sid] === 'co').length, 20);
  const v = (await teach.j('GET', 'state')).v; assert.equal((await teach.f('GET', `state?v=${v}&me=${cred[2][0]}`)).status, 204);
});
test('khoá tài khoản, cấp lại mật khẩu và bắt đổi mật khẩu', async () => {
  const r = await root.j('POST', 'reset', { ids: [cred[0][0]], must: true }); assert.equal((await kid.st()).acc.length, 0, 'phiên cũ phải hết hiệu lực');
  await kid.login(cred[0][0], r.out[0][1]); assert.equal((await kid.sync({ t: 'review', v: false })).c, 403); assert.equal((await kid.st()).lessons.length, 0);
  assert.equal((await kid.j('POST', 'password', { nw: 'yeu' })).c, 400); assert.equal((await kid.j('POST', 'password', { nw: 'Matkhau-moi1' })).c, 200); assert.equal((await kid.st()).lessons.length, 1);
  await root.sync({ t: 'acc', id: cred[0][0], v: { off: true } }); assert.equal((await kid.st()).acc.length, 0); assert.equal((await kid.login(cred[0][0], 'Matkhau-moi1')).c, 403);
  const bad = new C; for (let i = 0; i < 5; i++) await bad.login(cred[1][0], 'x'); assert.equal((await bad.login(cred[1][0], cred[1][1])).c, 429);
});
test('sao lưu, khôi phục và khởi động lại', async () => {
  assert.equal((await teach.j('GET', 'backup')).c, 403); const kid2 = new C; assert.equal((await kid2.j('POST', 'restore', {})).c, 401);
  const b = await root.j('GET', 'backup'); assert.equal(b.state.students.length, 2); assert.equal(b.files.length, 8);
  await root.sync({ t: 'del', c: 'students', id: sid }); assert.equal((await root.st()).students.length, 1);
  assert.equal((await teach.j('POST', 'restore', b)).c, 403); b.state.lessons.push({ id: '"><img>', title: 'xấu' }); assert.equal((await root.j('POST', 'restore', b)).c, 200);
  let s = await root.st(); assert.equal(s.students.length, 2); assert.equal(s.lessons.length, 1); assert.equal(s.att['2026-12-20|Giáo lý'][sid], 'co');
  boot(); s = await root.st(); assert.equal(s.students.length, 2, 'dữ liệu còn khi máy chủ khởi động lại');
  assert.ok((await sql`select count(*)::int n from app.backups`)[0].n >= 1);
});
