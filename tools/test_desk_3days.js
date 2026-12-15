#!/usr/bin/env node
// 사흘치(수·목·금, 난이도 3·4·5)를 가짜 화면에서 처음부터 끝까지 풀어 봐요.
// 힌트대로 세 책상을 채우고, 결과 화면과 기록이 날짜별로 남는지 확인해요.
// 폰 너비(360px, 375px, 320px)에서 7칸 책상이 화면 안에 들어오는지도 셈으로 확인해요.
const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..');
const L = require(path.join(ROOT, 'desk/logic.js'));
const errs = [];
const ok = (c, m) => { if (!c) errs.push(m); };

function El() { this.children = []; this.style = {}; this.listeners = {}; this.hidden = false; this.clientWidth = 320;
  const set = new Set(); this.cls = set; this.classList = { add: c => set.add(c), remove: c => set.delete(c), toggle: (c, v) => v ? set.add(c) : set.delete(c) }; }
El.prototype.appendChild = function (c) { this.children.push(c); c.parentNode = this; return c; };
El.prototype.removeChild = function (c) { this.children = this.children.filter(x => x !== c); };
El.prototype.setPointerCapture = El.prototype.setAttribute = function () {};
El.prototype.addEventListener = function (k, f) { this.listeners[k] = f; };
Object.defineProperty(El.prototype, 'textContent', { set(v) { this._t = v; this.children = []; }, get() { return this._t; } });
El.prototype.getBoundingClientRect = () => ({ left: 0, top: 0 });
const json = f => JSON.parse(fs.readFileSync(path.join(ROOT, f), 'utf8'));
const store = { deskfine_desk_tut_done: '1' };

function play(date) {
  const els = {};
  ['game', 'intro', 'stages', 'rule', 'board', 'turn', 'reset', 'next', 'msg', 'tray', 'hint', 'meta', 'clock', 'hintcount', 'play', 'result', 'resbtn', 'quit'].forEach(id => { els[id] = new El(); });
  global.document = { getElementById: id => els[id], createElement: () => new El(), body: new El(), hidden: false, addEventListener() {} };
  global.Image = function () { return new El(); };
  global.localStorage = { getItem: k => store[k] || null, setItem: (k, v) => { store[k] = v; } };
  global.location = { search: '?d=' + date };
  global.window = { addEventListener() {}, DESK_DATA: { links: json('links.json'), items: json('desk/items.json'), puzzle: json('desk/puzzles/sample-2026-12-15.json'), puzzles: { [date]: json('desk/puzzles/' + date + '.json') } } };
  global.DeskLogic = L;
  delete require.cache[require.resolve(path.join(ROOT, 'desk/game.js'))];
  require(path.join(ROOT, 'desk/game.js'));
  const p = json('desk/puzzles/' + date + '.json');
  ok(els.intro._t === p.intro, date + ' 첫 문장');
  let hints = 0;
  ['출근', '점심', '퇴근'].forEach((label, i) => {
    if (i) els.next.listeners.click();
    for (let k = 0; k < 20 && !els.msg._t.includes('정리'); k++) {
      els.hint.listeners.click(); hints++;
      const hs = els.board.children.filter(d => d.cls && d.cls.has('hint')).map(d => {
        const m = /left:(\d+)px;top:(\d+)px/.exec(d.style.cssText); return [+m[2], +m[1]];
      }).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
      if (!hs.length) { errs.push(date + ' ' + label + ' 힌트 칸 없음 (' + els.msg._t + ')'); return; }
      els.board.listeners.click({ clientX: 3 + hs[0][1] + 5, clientY: 3 + hs[0][0] + 5 });
    }
    ok(els.msg._t.includes('정리'), date + ' ' + label + ' 책상 끝 (' + els.msg._t + ')');
  });
  const pieces = p.stages.reduce((n, s) => n + s.pieces.length, 0);
  ok(hints === pieces, date + ' 물건 ' + pieces + '개를 힌트 ' + hints + '번에');
  const rec = JSON.parse(store['deskfine_desk_' + date] || '{}');
  ok(rec.done && rec.done.am && rec.done.lunch && rec.done.pm, date + ' 세 책상 기록');
  return new Promise(r => setTimeout(r, 1000)).then(() => {
    ok(!els.result.hidden, date + ' 결과 화면');
  });
}

// 폰 너비 셈: 화면 너비 - 양옆 여백 40 = #game 너비, 칸 = clamp(36, 64, (너비-16)/칸수)
[320, 360, 375, 390].forEach(vw => {
  const game = Math.min(vw - 40, 560), cell = Math.max(36, Math.min(64, Math.floor((game - 16) / 7)));
  ok(cell * 7 + 6 + 5 <= game, vw + 'px 화면에서 7칸 책상이 넘침 (칸 ' + cell + 'px)');
});

play('2026-12-16').then(() => play('2026-12-17')).then(() => play('2026-12-18')).then(() => {
  console.log(errs.length ? 'FAIL ' + errs.join(' / ') : 'OK');
  process.exit(errs.length ? 1 : 0);
});
