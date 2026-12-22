// Luật của trang: ai xem được gì, ai sửa được gì. Không gọi mạng, không đụng cơ sở dữ liệu.
export const DAY = 864e5;
export const today = () => new Date(Date.now() + 7 * 36e5).toISOString().slice(0, 10); // giờ Việt Nam
export const LISTS = ['students', 'lessons', 'tasks', 'games', 'events', 'posts'], MAPS = ['att', 'subs', 'plays', 'prog', 'oks']; // oks: kết quả duyệt đăng ký sự kiện
export const KEYS = [...LISTS, ...MAPS, 'prof', 'regs', 'acc', 'cfg'];
export const blank = k => k === 'acc' || LISTS.includes(k) ? [] : k === 'cfg' ? { review: true } : {};
export const LOP = [['dcn', 3, 'chien'], ['sc', 2, 'au'], ['cb', 3, 'thieu'], ['kt', 3, 'nghia'], ['vd', 3, 'hiep']].flatMap(([k, n, g]) => Array.from({ length: n }, (_, i) => [k + (i + 1), g])).concat([['tddt', 'tddt'], ['dt', 'dt']]);
export const LK = LOP.map(l => l[0]), NG = [...new Set(LOP.map(l => l[1]))], par = l => LOP.find(x => x[0] === l)?.[1] || '';
export const adm = a => !!(a?.root || a?.admin), gv = a => a?.role === 'gv';
export const lopsOf = a => adm(a) ? LK : a?.lops || [];
export const can = (a, t) => !!t && !t.root && (!!a.root || (adm(a) && !t.admin));
export const covers = (a, c) => adm(a) || lopsOf(a).includes(c) || (NG.includes(c) && LOP.filter(l => l[1] === c).every(l => lopsOf(a).includes(l[0])));
export const own = (a, x) => adm(a) || (gv(a) && (x.by === a.id || (!!x.cls && covers(a, x.cls))));
export const forMe = (s, x) => !x.cls || x.cls === s.cls || x.cls === s.lop;
export const isPub = (t, l) => !!(t.pubs ? t.pubs[l || ''] : t.pub);

/* ---------- làm sạch dữ liệu nhận vào ---------- */
export const str = (v, n = 200) => typeof v === 'string' ? v.normalize('NFC').slice(0, n) : '';
export const ID = /^[\w-]{1,40}$/, UID = /^[a-z0-9._-]{3,30}$/, BAD = new Set(['__proto__', 'constructor', 'prototype']);
export const okId = v => typeof v === 'string' && ID.test(v) && !BAD.has(v), id = v => okId(v) ? v : '';
export const dt = v => typeof v === 'string' && /^\d{4}-\d\d-\d\d$/.test(v) && !isNaN(Date.parse(v)) ? v : '';
export const cls = v => LK.includes(v) || NG.includes(v) ? v : '', pick = (v, o) => o.includes(v) ? v : o[0];
export const arr = (v, f, n = 200) => Array.isArray(v) ? v.slice(0, n).filter(x => x && typeof x === 'object').map(f) : [];
export const link = v => /^https:\/\/[^\s"'<>]+$/.test(v || '') ? str(v, 500) : '';
export const Q = q => ({ q: str(q.q, 500), f: id(q.f), a: str(q.a), b: str(q.b), c: str(q.c), d: str(q.d), k: pick(q.k, ['a', 'b', 'c', 'd']) });
export const pubs = p => { const o = {}; for (const l of ['', ...LK]) o[l] = !!p?.[l]; return o; };
const tep = (v, n = 5) => arr(v, y => ({ f: id(y.f) }), n).filter(y => y.f); // giới hạn số tệp đính kèm
export const CLEAN = {
  students: x => { const l = LK.includes(x.lop) ? x.lop : ''; return { saint: str(x.saint, 60), name: str(x.name, 100), lop: l, cls: l ? par(l) : '' }; },
  lessons: x => ({ title: str(x.title), cls: cls(x.cls), parts: arr(x.parts, p => ({ h: str(p.h), t: str(p.t, 20000), f: id(p.f), u: link(p.u) }), 60) }),
  tasks: x => ({ type: pick(x.type, ['quiz', 'essay']), title: str(x.title), cls: cls(x.cls), due: dt(x.due) || today(), desc: str(x.desc, 10000), fs: tep(x.fs), qs: arr(x.qs, Q), pubs: x.pubs ? pubs(x.pubs) : pubs(Object.fromEntries(['', ...LK].map(l => [l, !!x.pub]))) }),
  games: x => ({ type: pick(x.type, ['race', 'mem', 'word']), title: str(x.title), cls: cls(x.cls), sec: pick(x.sec, ['20', '10', '30', '60', '90']), mix: x.mix === '1' ? '1' : '', qs: arr(x.qs, Q), ps: arr(x.ps, p => ({ a: str(p.a), b: str(p.b) })) }),
  events: x => ({ title: str(x.title), cls: cls(x.cls), date: dt(x.date) || today(), time: /^\d\d:\d\d$/.test(x.time) ? x.time : '', place: str(x.place), desc: str(x.desc, 5000), ap: x.ap === '1' ? '1' : '', fs: tep(x.fs, 10) }),
  posts: x => ({ title: str(x.title), cat: pick(x.cat, ['Thông báo', 'Hoạt động', 'Kết quả', 'Suy niệm']), text: str(x.text, 10000), f: id(x.f), pin: x.pin === '1' ? '1' : '', date: dt(x.date) || today() }),
};
export const PROF = { f: id, sex: v => ['Nam', 'Nữ'].includes(v) ? v : '', dob: dt, bap: dt, com: dt, conf: dt, oVao: dt, oDoi: dt, oDu: dt, oHuynh: dt, oath: dt, saint: v => str(v, 60), name: v => str(v, 100), feast: v => str(v, 100), phone: v => str(v, 30), parent: v => str(v, 100), duty: v => str(v), addr: v => str(v), hobby: v => str(v, 500), note: v => str(v, 3000) };
export const prof = x => Object.fromEntries(Object.entries(PROF).map(([k, f]) => [k, f(x?.[k])]).filter(e => e[1]));
export const score = v => typeof v === 'number' && v >= 0 && v <= 10 ? v : null;
export const cleanSub = (x, t) => t?.type === 'quiz' ? { ans: (Array.isArray(x.ans) ? x.ans : []).slice(0, 200).map(k => pick(k, ['', 'a', 'b', 'c', 'd'])), right: Number.isInteger(x.right) ? x.right : 0, score: score(x.score) ?? 0, at: dt(x.at) || today() }
  : { text: str(x.text, 20000), f: id(x.f), fs: tep(x.fs), at: dt(x.at) || today(), ...(score(x.score) != null ? { score: x.score, note: str(x.note, 1000) } : {}) };
export const ATT = /^\d{4}-\d\d-\d\d\|(Giáo lý|Thánh lễ|Sinh hoạt)$/, STT = ['co', 'tre', 'phep', 'vang'];
export const arr2 = v => Array.isArray(v) ? v.slice(0, 5000) : [];
export const okProf = i => typeof i === 'string' && /^[\w.-]{1,40}$/.test(i) && !BAD.has(i);
export const used = v => new Set([...JSON.stringify(v).matchAll(/"f":"([\w-]+)"/g)].map(m => m[1]));

// S là toàn bộ dữ liệu tại một thời điểm.
export function world(S) {
  const kicked = new Set(); // tài khoản phải đăng nhập lại
  const stu = id => S.students.find(s => s.id === id), acct = id => S.acc.find(a => a.id === id && !a.gone);
  const vis = (a, s) => !!s && (adm(a) || (gv(a) && lopsOf(a).includes(s.lop)));

  const MAPV = {
    att: (k, s, v) => ATT.test(k) && okId(s) && STT.includes(v) ? v : undefined,
    prog: (s, l, v) => okId(s) && okId(l) && Array.isArray(v) ? [...new Set(v.filter(n => Number.isInteger(n) && n >= 0 && n < 100))] : undefined,
    plays: (g, s, v) => okId(g) && okId(s) && Number.isFinite(v) && v >= 0 && v <= 400000 ? Math.round(v) : undefined,
    oks: (e, s, v) => okId(e) && okId(s) && ['ok', 'no'].includes(v) ? v : undefined,
    subs: (t, s, v) => okId(t) && okId(s) && v && typeof v === 'object' ? cleanSub(v, S.tasks.find(x => x.id === t)) : undefined,
  };

  /* mỗi người chỉ nhận phần dữ liệu được phép xem */
  function view(a) {
    const base = { ...Object.fromEntries(LISTS.map(k => [k, []])), att: {}, subs: {}, plays: {}, prog: {}, oks: {}, prof: {}, regs: {}, acc: [], top: {}, review: S.cfg.review !== false };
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
      for (const e of v.events) { const r = S.regs[e.id] || [], on = r.includes(me); v.regs[e.id] = [...(on ? [me] : []), ...hide(r.length - on)]; const k = S.oks[e.id]?.[me]; if (on && k) v.oks[e.id] = { [me]: k }; }
      for (const g of v.games) { const m = S.plays[g.id] || {}; if (m[me] != null) v.plays[g.id] = { [me]: m[me] }; if (g.type === 'race') v.top[g.id] = Object.entries(m).map(([i, n]) => [stu(i), n]).filter(x => x[0] && x[0].lop === s.lop).map(([x, n]) => ({ n: `${x.saint} ${x.name}`.trim(), s: n })).sort((x, y) => y.s - x.s).slice(0, 5); }
      return v;
    }
    const all = adm(a), ok = new Set(S.students.filter(s => vis(a, s)).map(s => s.id)), see = x => !x.wait || all || x.by === a.id;
    const inner = m => Object.fromEntries(Object.entries(m).map(([k, o]) => [k, Object.fromEntries(Object.entries(o).filter(([i]) => ok.has(i)))]));
    const v = { ...base, students: S.students.filter(s => ok.has(s.id)), lessons: S.lessons.filter(see), posts: S.posts.filter(see), tasks: S.tasks, games: S.games, events: S.events, att: inner(S.att), subs: inner(S.subs), plays: inner(S.plays), oks: inner(S.oks), prog: Object.fromEntries(Object.entries(S.prog).filter(([i]) => ok.has(i))) };
    for (const e of S.events) { const r = S.regs[e.id] || []; v.regs[e.id] = r.map(i => ok.has(i) ? i : null); }
    const list = S.acc.filter(x => !x.gone);
    v.acc = all ? list.map(x => ({ ...pubAcc(x), off: x.off, ask: x.ask })) : list.filter(gv).map(pubAcc);
    for (const [i, p] of Object.entries(S.prof)) if (ok.has(i) || i === a.id || all) v.prof[i] = p; else if (list.some(x => x.id === i && gv(x))) v.prof[i] = { saint: p.saint, name: p.name };
    if (a.root) v.bk = S.cfg.bk;
    return v;
  }

  /* nhận từng thay đổi, kiểm tra quyền; trả về tên bảng đã đổi hoặc false */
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
      if (o.c === 'students') { for (const c of S.acc) if (c.sid === x.id && !c.gone) { c.gone = Date.now(); kicked.add(c.id); } return ['students', 'acc']; }
      return o.c;
    }
    if (o.t === 'map' && MAPS.includes(o.c)) {
      const { c, a: k, b, v } = o; if (typeof k !== 'string' || typeof b !== 'string' || BAD.has(k) || BAD.has(b)) return no;
      const sid = c === 'prog' ? k : b, mine = a.role === 'hv' && a.sid === sid; let n = null;
      if (v == null) { if (!(all || ((c === 'att' || c === 'oks') && vis(a, stu(sid))))) return no; }
      else {
        if (!stu(sid)) return no;
        n = MAPV[c](k, b, v); if (n === undefined) return no;
        if (c === 'att') { if (!vis(a, stu(sid))) return no; }
        else if (c === 'oks') { if (!vis(a, stu(sid)) || !S.events.find(e => e.id === k)?.ap || !(S.regs[k] || []).includes(sid)) return no; }
        else if (c === 'subs') {
          const t = S.tasks.find(t => t.id === k), old = S.subs[k]?.[b]; if (!t) return no;
          if (mine) { if (t.type !== 'essay' || !forMe(stu(sid), t) || old?.score != null) return no; n = { text: n.text, f: n.f, fs: n.fs, at: today() }; }
          else if (vis(a, stu(sid)) && old && t.type === 'essay') { n = { ...old }; if (score(v.score) != null) { n.score = v.score; n.note = str(v.note, 1000); } else { delete n.score; delete n.note; } }
          else if (!all) return no;
        } else if (c === 'plays') { const g = S.games.find(g => g.id === k), old = S.plays[k]?.[b]; if (!all && !(mine && g && forMe(stu(sid), g))) return no; if (mine && old != null && (g.type === 'mem' ? n >= old : n <= old)) return c; }
        else if (!mine && !all) return no;
      }
      if (n === null) { if (S[c][k]) { delete S[c][k][b]; if (!Object.keys(S[c][k]).length) delete S[c][k]; } } else (S[c][k] ||= {})[b] = n;
      return c;
    }
    if (o.t === 'prof' && okProf(o.id)) { if (!(o.id === (gv(a) ? a.id : a.sid) || (gv(a) && vis(a, stu(o.id))) || all)) return no; const t = acct(o.id); if (all && t && t.id !== a.id && !can(a, t)) return no; if (o.v) S.prof[o.id] = prof(o.v); else if (all) delete S.prof[o.id]; else return no; return 'prof'; }
    if (o.t === 'reg') { const e = S.events.find(e => e.id === o.id); if (a.role !== 'hv' || !e || !forMe(stu(a.sid), e) || e.date < today() || (e.ap && S.oks[e.id]?.[a.sid] === 'no')) return no; const r = (S.regs[e.id] || []).filter(x => x !== a.sid); if (o.on) r.push(a.sid); else if (S.oks[e.id]) delete S.oks[e.id][a.sid]; S.regs[e.id] = r; return ['regs', 'oks']; }
    if (o.t === 'regs') { if (!all || !okId(o.id)) return no; const r = arr2(o.v).filter(okId); if (r.length) S.regs[o.id] = r; else delete S.regs[o.id]; return 'regs'; }
    if (o.t === 'acc') {
      const t = S.acc.find(x => x.id === o.id); if (!t || !can(a, t)) return no;
      if (o.v == null) { t.gone = Date.now(); kicked.add(t.id); return 'acc'; }
      delete t.gone;
      if (gv(t)) { t.lops = arr2(o.v.lops).filter(l => LK.includes(l)); if (a.root) t.admin = !!o.v.admin; }
      t.off = !!o.v.off; if (t.off) kicked.add(t.id); if (!o.v.ask) delete t.ask; return 'acc';
    }
    if (o.t === 'review') { if (!all) return no; S.cfg.review = !!o.v; return 'cfg'; }
    return no;
  }

  return { stu, acct, vis, view, apply, MAPV, kicked };
}
