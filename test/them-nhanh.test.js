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
