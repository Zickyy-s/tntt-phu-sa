import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const s = fs.readFileSync('docs/app.js', 'utf8'), i = s.indexOf('function parseQs('), parse = new Function(s.slice(i, s.indexOf('\nconst quick=', i)) + ';return parseQs')();
const ks = t => { const r = parse(t); assert.deepEqual(r.bad, []); return r.out.map(q => [q.q, q.a, q.b, q.c, q.d, q.k]); };
test('các cách ghi thường gặp', () => {
  assert.deepEqual(ks('Câu 1: Hỏi một?\nA. x\nB. y\nC. z\nĐáp án: B\n\nCâu 2. Hỏi hai\n*a) m\nb) n'), [['Hỏi một?', 'x', 'y', 'z', '', 'b'], ['Hỏi hai', 'm', 'n', '', '', 'a']]);
  assert.deepEqual(ks('1. Một\nA. x B. y C. z D. t\n2. Hai\nA. 1\nB. 2 (đúng)\n'.replace('D. t\n', 'D. t\nĐáp án đúng là C\n')), [['Một', 'x', 'y', 'z', 't', 'c'], ['Hai', '1', '2', '', '', 'b']]);
  assert.deepEqual(ks('Câu 1: Một\nA. x\nB. y\nCâu 2: Hai\nA. x\nB. y\nĐáp án: 1A, 2B').map(q => q[5]), ['a', 'b']);
  assert.deepEqual(ks('Câu 1: Một\nA. x\nB. y\nCâu 2: Hai\nA. x\nB. y\nBảng đáp án\n1.B 2-A').map(q => q[5]), ['b', 'a']);
  assert.deepEqual(ks('Ai dẫn dân\nra khỏi Ai Cập?\nA. Môsê\nB. Đavít\nĐáp án: A\n\nHỏi nữa?\nA. x\nB. y\nĐ/A: B').map(q => [q[0], q[5]]), [['Ai dẫn dân ra khỏi Ai Cập?', 'a'], ['Hỏi nữa?', 'b']]);
  assert.deepEqual(ks('Câu 1: Một\nA. dòng dài\ntiếp theo\nB. y\nĐáp án: A')[0][1], 'dòng dài tiếp theo');
});
test('dán từ Excel', () => assert.deepEqual(ks('Câu hỏi\tA\tB\tC\tD\tĐáp án\nMột\tx\ty\tz\tt\tC\nHai\tĐúng\tSai\t\t\tA'), [['Một', 'x', 'y', 'z', 't', 'c'], ['Hai', 'Đúng', 'Sai', '', '', 'a']]));
test('báo đúng câu bị lỗi', () => {
  const r = parse('Câu 1: Một\nA. x\nB. y\nCâu 2: Hai\nA. x\nĐáp án: D'); assert.equal(r.bad.length, 2); assert.match(r.bad[0], /Câu 1.*chưa có đáp án đúng/); assert.match(r.bad[1], /Câu 2.*A và B.*D đang trống/);
  assert.equal(parse('  \n').out.length, 0);
});

const p1 = s.indexOf('const NG='), p2 = s.indexOf('const rim='), l1 = s.indexOf('const LOP='), l2 = s.indexOf('const ng=k', l1), h1 = s.indexOf('const plain='), h2 = s.indexOf('\nconst quick=', h1);
const hv = new Function(s.slice(p1, p2) + s.slice(l1, l2) + "const full=s=>(s.saint?s.saint+' ':'')+s.name;" + s.slice(h1, h2) + ';return (t,d="",a=LOP.map(l=>l[0]),o=[])=>parseHV(t,d,a,o)')();
test('danh sách học viên từ Excel và văn bản', () => {
  const r = hv('STT\tTên thánh\tHọ và tên\tLớp\n1\tMaria\tNguyễn Thị An\tSơ Cấp 1\n2\t\tTrần Bình\tcb2\n3\tGiuse\tLê Văn\tCường\tKinh thánh 3'); assert.deepEqual(r.bad, []);
  assert.deepEqual(r.rows, [{ saint: 'Maria', name: 'Nguyễn Thị An', lop: 'sc1' }, { saint: '', name: 'Trần Bình', lop: 'cb2' }, { saint: 'Giuse', name: 'Lê Văn Cường', lop: 'kt3' }]);
  assert.deepEqual(hv('1. Anna, Lê Hoa, Tông Đồ Đội Trưởng\nPhạm Gia Huy').rows.length, 1); assert.deepEqual(hv('Anna, Lê Hoa\nPhạm Gia Huy', 'vd1').rows, [{ saint: 'Anna', name: 'Lê Hoa', lop: 'vd1' }, { saint: '', name: 'Phạm Gia Huy', lop: 'vd1' }]);
});
test('danh sách học viên: lớp sai, trùng tên, lớp không phụ trách', () => {
  assert.match(hv('Anna, Lê Hoa, Sơ Cấp 9').bad[0], /Dòng 1: không có lớp "Sơ Cấp 9"/); assert.match(hv('Anna, Lê Hoa, SC1', '', ['cb1']).bad[0], /không phụ trách/);
  const r = hv('Anna, Lê Hoa, SC1\nanna, lê hoa, Sơ Cấp 1\nMaria, An, SC1', '', ['sc1'], [{ saint: 'Maria', name: 'An', lop: 'sc1' }]); assert.equal(r.rows.length, 1); assert.equal(r.dup.length, 2);
});
