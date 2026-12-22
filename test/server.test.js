import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tntt-')), PORT = 4300 + (process.pid % 500), U = `http://127.0.0.1:${PORT}`, ADMIN = 'Thu-nghiem-2026!';
let p;
const boot = async () => { p = spawn(process.execPath, ['server.js'], { env: { ...process.env, PORT, DATA_DIR: dir, ADMIN_PASSWORD: ADMIN }, stdio: ['ignore', 'pipe', 'inherit'] }); await new Promise(r => p.stdout.on('data', d => String(d).includes('đang chạy') && r())); };
const halt = () => new Promise(r => { p.on('exit', r); p.kill(); });
class C {
  ck = '';
  async f(m, u, b, h = {}) { const r = await fetch(U + u, { method: m, headers: { 'x-tntt': '1', cookie: this.ck, ...h }, body: b === undefined ? undefined : typeof b === 'object' && !(b instanceof Uint8Array) ? JSON.stringify(b) : b }); const c = r.headers.get('set-cookie'); if (c) this.ck = c.split(';')[0]; return r; }
  async j(m, u, b) { const r = await this.f(m, '/api/' + u, b); return { c: r.status, ...(r.status === 204 ? {} : await r.json()) }; }
  login(id, pw) { return this.j('POST', 'login', { id, pw }); }
  async st() { return (await this.j('GET', 'state')).state; }
  sync(...ops) { return this.j('POST', 'sync', { ops }); }
}
const root = new C, teach = new C, kid = new C, guest = new C; let cred, sid, sid2;

test.before(boot); test.after(async () => { await halt(); fs.rmSync(dir, { recursive: true, force: true }); });

test('đăng nhập và cấp tài khoản', async () => {
  assert.equal((await root.login('admin01', 'sai')).c, 401);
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
  const up = (c, b, t) => c.f('POST', '/api/files?name=a.png', b, { 'content-type': t });
  assert.equal((await up(kid, new Uint8Array(9), 'image/svg+xml')).status, 415); assert.equal((await up(guest, new Uint8Array(9), 'image/png')).status, 401);
  const { id } = await (await up(kid, new Uint8Array([1, 2, 3, 4]), 'image/png')).json(); await kid.sync({ t: 'prof', id: sid, v: { f: id } });
  assert.equal((await teach.f('GET', '/api/files/' + id)).status, 200); assert.equal((await guest.f('GET', '/api/files/' + id)).status, 404);
  const other = new C; await other.login(cred[1][0], cred[1][1]); assert.equal((await other.f('GET', '/api/files/' + id)).status, 404);
  const r = await kid.f('GET', '/api/files/' + id, undefined, { range: 'bytes=1-2' }); assert.equal(r.status, 206); assert.deepEqual([...new Uint8Array(await r.arrayBuffer())], [2, 3]);
});
test('chặn yêu cầu giả mạo, đường dẫn lạ và khoá prototype', async () => {
  assert.equal((await fetch(U + '/api/sync', { method: 'POST', headers: { cookie: root.ck }, body: '{}' })).status, 403);
  assert.equal((await root.f('POST', '/api/sync', { ops: [] }, { origin: 'https://xau.example' })).status, 403);
  for (const x of ['/..%2fserver.js', '/%2e%2e/package.json', '/data/tntt.db']) assert.notEqual((await fetch(U + x)).status, 200);
  assert.equal((await root.sync({ t: 'map', c: 'prog', a: '__proto__', b: 'x', v: [1] }, { t: 'prof', id: '__proto__', v: { note: 'x' } })).denied, 2);
  assert.equal((await root.f('POST', '/api/login', 'không phải json')).status, 400);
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
  const b = await root.j('GET', 'backup'); assert.equal(b.state.students.length, 2); assert.equal(Object.keys(b.files).length, 1);
  await root.sync({ t: 'del', c: 'students', id: sid }); assert.equal((await root.st()).students.length, 1);
  assert.equal((await teach.j('POST', 'restore', b)).c, 403); b.state.lessons.push({ id: '"><img>', title: 'xấu' }); assert.equal((await root.j('POST', 'restore', b)).c, 200);
  let s = await root.st(); assert.equal(s.students.length, 2); assert.equal(s.lessons.length, 1); assert.equal(s.att['2026-12-20|Giáo lý'][sid], 'co');
  await halt(); await boot(); s = await root.st(); assert.equal(s.students.length, 2, 'dữ liệu còn sau khi khởi động lại');
});
