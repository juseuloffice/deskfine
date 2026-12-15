#!/usr/bin/env node
// 예비 퍼즐 검사: 30개가 다 있고 난이도가 맞는지, 날짜마다 고르는 예비 퍼즐이 겹치지 않는지,
// 그날 파일이 없을 때 게임이 예비 퍼즐을 그날 퍼즐처럼 여는지 확인해요.
const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..');
const L = require(path.join(ROOT, 'desk/logic.js'));
const { makeSpare, addDays, LEVEL, dayNumber } = require('./gen_desk.js');
const errs = [];
const ok = (c, m) => { if (!c) errs.push(m); };

// 1) 파일 30개, 난이도는 1~5가 차례로
const spares = {};
for (let k = 1; k <= 30; k++) {
  const name = String(k).padStart(2, '0');
  const file = path.join(ROOT, 'desk/puzzles/spare', name + '.json');
  if (!fs.existsSync(file)) { errs.push('예비 ' + name + ' 없음'); continue; }
  spares[name] = JSON.parse(fs.readFileSync(file, 'utf8'));
  ok(spares[name].spare === true && spares[name].level === 1 + (k - 1) % 5, '예비 ' + name + ' 난이도');
}
if (spares['03']) ok(JSON.stringify(makeSpare(3)) === JSON.stringify(spares['03']), '예비 03은 다시 만들어도 같음');

// 2) 날짜별 고르기: 요일 난이도와 맞고, 어느 7일을 잡아도 겹치지 않고, 30개를 다 써요
const used = new Set();
for (let i = 0; i < 730; i++) {
  const d = addDays('2026-12-14', i), s = L.spareFor(d);
  used.add(s.file);
  ok(s.level === LEVEL[(dayNumber(d) + 4) % 7], d + ' 난이도가 gen_desk.js LEVEL과 다름');
  if (spares[s.file]) ok(spares[s.file].level === s.level, d + ' 고른 예비 퍼즐 난이도');
  const week = new Set();
  for (let j = 0; j < 7; j++) week.add(L.spareFor(addDays(d, j)).file);
  if (week.size < 7) { errs.push(d + '부터 7일 안에 같은 예비 퍼즐'); break; }
}
ok(used.size === 30, '예비 퍼즐 30개를 다 씀 (' + used.size + ')');
const p = L.fromSpare(spares['16'] || { intro: 'x', stages: [] }, '2026-12-21');
ok(p.date === '2026-12-21' && p.intro.startsWith('월요일 아침. ') && p.intro.length <= 40, 'fromSpare 날짜와 첫 문장');
ok(spares['16'] && spares['16'].date === undefined, 'fromSpare는 원본을 바꾸지 않음');

// 3) 게임에서: 그날 파일이 없으면 예비, 예비도 없으면 견본
function El() { this.children = []; this.style = {}; this.listeners = {}; this.hidden = false; this.clientWidth = 360;
  const set = new Set(); this.classList = { add: c => set.add(c), remove: c => set.delete(c), toggle: (c, v) => v ? set.add(c) : set.delete(c) }; }
El.prototype.appendChild = function (c) { this.children.push(c); c.parentNode = this; return c; };
El.prototype.removeChild = function (c) { this.children = this.children.filter(x => x !== c); };
El.prototype.setPointerCapture = El.prototype.setAttribute = function () {};
El.prototype.addEventListener = function (k, f) { this.listeners[k] = f; };
Object.defineProperty(El.prototype, 'textContent', { set(v) { this._t = v; this.children = []; }, get() { return this._t; } });
El.prototype.getBoundingClientRect = () => ({ left: 0, top: 0 });
const json = f => JSON.parse(fs.readFileSync(path.join(ROOT, f), 'utf8'));

function run(date, haveSpare) {
  const els = {};
  ['game', 'intro', 'stages', 'rule', 'board', 'turn', 'reset', 'next', 'msg', 'tray', 'hint', 'meta', 'clock', 'hintcount', 'play', 'result', 'resbtn', 'quit'].forEach(id => { els[id] = new El(); });
  global.document = { getElementById: id => els[id], createElement: () => new El(), body: new El(), hidden: false, addEventListener() {} };
  global.Image = function () { return new El(); };
  const store = { deskfine_desk_tut_done: '1' };
  global.localStorage = { getItem: k => store[k] || null, setItem: (k, v) => { store[k] = v; } };
  global.location = { search: '?d=' + date };
  global.window = { addEventListener() {} };
  global.DeskLogic = L;
  const asked = [];
  global.fetch = url => {
    asked.push(url);
    const res = data => Promise.resolve({ ok: !!data, json: () => Promise.resolve(data) });
    if (url === 'items.json') return res(json('desk/items.json'));
    if (url === '../links.json') return res(json('links.json'));
    if (url.startsWith('puzzles/spare/')) return res(haveSpare ? json('desk/' + url) : null);
    if (url.startsWith('puzzles/sample')) return res(json('desk/' + url));
    return res(null); // 그날 파일 없음
  };
  delete require.cache[require.resolve(path.join(ROOT, 'desk/game.js'))];
  require(path.join(ROOT, 'desk/game.js'));
  return new Promise(r => setTimeout(r, 50)).then(() => ({ els, asked, store }));
}

const want = '2030-01-07', sp = L.spareFor(want);
run(want, true).then(({ els, asked }) => {
  ok(asked.includes('puzzles/' + want + '.json') && asked.includes('puzzles/spare/' + sp.file + '.json'), '그날 파일 다음 예비 퍼즐을 찾음');
  ok(els.intro._t === sp.prefix + spares[sp.file].intro, '예비 퍼즐 첫 문장에 요일이 붙음 (' + els.intro._t + ')');
  return run(want, false);
}).then(({ els, asked }) => {
  ok(asked.includes('puzzles/sample-2026-12-15.json'), '예비도 없으면 견본');
  ok(els.intro._t === json('desk/puzzles/sample-2026-12-15.json').intro, '견본 첫 문장');
  console.log(errs.length ? 'FAIL ' + errs.join(' / ') : 'OK');
  process.exit(errs.length ? 1 : 0);
});
