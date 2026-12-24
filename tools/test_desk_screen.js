#!/usr/bin/env node
// desk/game.js를 아주 작은 가짜 화면에서 돌려, 연습 책상 흐름이 오류 없이 끝까지 가는지 확인해요.
// 실제 브라우저 대신이라 모양은 못 보고, 누르는 순서와 안내 문구만 확인해요.
const path = require('path');
const ROOT = path.join(__dirname, '..');
function El() { this.children = []; this.style = {}; this.listeners = {}; this.hidden = false; this.clientWidth = 360;
  const set = new Set(); this.cls = set;
  this.classList = { add: c => set.add(c), remove: c => set.delete(c), toggle: (c, v) => v ? set.add(c) : set.delete(c) }; }
El.prototype.appendChild = function (c) { this.children.push(c); c.parentNode = this; return c; };
El.prototype.removeChild = function (c) { this.children = this.children.filter(x => x !== c); c.parentNode = null; };
El.prototype.setPointerCapture = function () {};
El.prototype.setAttribute = function () {};
El.prototype.addEventListener = function (k, f) { this.listeners[k] = f; };
Object.defineProperty(El.prototype, 'textContent', { set(v) { this._t = v; this.children = []; }, get() { return this._t; } });
El.prototype.getBoundingClientRect = () => ({ left: 0, top: 0 });
const els = {};
['game', 'intro', 'stages', 'rule', 'board', 'turn', 'reset', 'next', 'msg', 'tray', 'hint', 'meta', 'clock', 'hintcount', 'play', 'result', 'resbtn', 'quit'].forEach(id => { els[id] = new El(); });
global.document = { getElementById: id => els[id], createElement: () => new El(), body: new El(), hidden: false, addEventListener() {} };
global.Image = function () { return new El(); };
const store = {};
global.localStorage = { getItem: k => store[k] || null, setItem: (k, v) => { store[k] = v; } };
global.location = { search: '' };
const winL = {};
global.window = { addEventListener(k, f) { winL[k] = f; }, DESK_DATA: { links: require(path.join(ROOT, 'links.json')), items: require(path.join(ROOT, 'desk/items.json')), puzzle: require(path.join(ROOT, 'desk/puzzles/sample-2026-12-15.json')) } };
global.DeskLogic = require(path.join(ROOT, 'desk/logic.js'));
require(path.join(ROOT, 'desk/game.js'));

const C = 64; // 360px 화면에서 2칸 책상의 칸 크기
const tap = (r, c) => els.board.listeners.click({ clientX: 3 + c * C + 5, clientY: 3 + r * C + 5 });
const tray = () => els.tray.children.filter(b => b.listeners.click);
const errs = [];
const ok = (cond, msg) => { if (!cond) errs.push(msg + ' (' + els.msg._t + ')'); };

ok(els.msg._t.startsWith('연습'), '처음엔 연습 책상');
tray()[0].listeners.click(); ok(els.msg._t.includes('돌려요'), '누운 팜레스트는 돌리라고 안내');
tray()[0].listeners.click(); tap(0, 0);
tray()[0].listeners.click(); tray()[0].listeners.click(); tap(0, 1);
tray()[0].listeners.click(); tap(2, 1);
ok(els.msg._t.startsWith('연습 끝'), '연습 끝 안내');
ok(!els.next.hidden && store.deskfine_desk_tut_done === '1', '다음 버튼과 연습 완료 저장');
ok(els.play.cls.has('fin') && els.next._t.includes('출근'), '끝나면 끝 화면으로 바뀌고 다음 버튼은 출근 책상');
els.next.listeners.click(); ok(!els.play.cls.has('fin') && els.next.hidden, '다음 책상에선 끝 화면이 접힘');
ok(els.board.style.width === 5 * 64 + 'px', '출근 책상으로 넘어감');

// 끌어다 놓기: 출근 책상 정답의 첫 물건을 서랍에서 끌어 정답 자리에 놓아요(마우스, 칸 64px).
const am = require(path.join(ROOT, 'desk/puzzles/sample-2026-12-15.json')).stages[0];
const L = require(path.join(ROOT, 'desk/logic.js'));
const items = {}; require(path.join(ROOT, 'desk/items.json')).items.forEach(it => { items[it.id] = it; });
const ev = (x, y) => ({ clientX: x, clientY: y, pointerId: 1, pointerType: 'mouse', button: 0, cancelable: true, preventDefault() {} });
function dragFromTray(id, rot, r, c) {
  const btn = tray().find(b => b.children[1]._t === items[id].name);
  btn.listeners.pointerdown(ev(10, 600));
  winL.pointermove(ev(30, 620)); // 끌기 시작
  for (let k = 0; k < rot; k++) {} // 서랍 물건 방향은 클릭으로 미리 맞춰요(아래)
  const [ar, ac] = L.rotate(items[id].cells, rot)[0];
  // 그림 왼쪽 위가 (r, c) 칸에 오도록: 손가락 = 왼쪽 위 + 첫 칸 가운데
  const x = 3 + c * C + (ac + 0.5) * C, y = 3 + r * C + (ar + 0.5) * C;
  winL.pointermove(ev(x, y));
  const hinted = els.board.children.filter(d => d.cls && d.cls.has('hint')).length;
  winL.pointerup(ev(x, y));
  return hinted;
}
const first = am.solution[0];
// 방향 맞추기: 고르고 rot번 돌린 뒤 끌어요
let b0 = tray().find(b => b.children[1]._t === items[first.id].name);
b0.listeners.click();
for (let k = 0; k < first.rot; k++) tray().find(b => b.children[1]._t === items[first.id].name).listeners.click();
const hinted = dragFromTray(first.id, first.rot, first.r, first.c);
ok(hinted === items[first.id].cells.length, '끄는 동안 들어갈 칸이 분홍으로 표시');
ok(els.board.children.some(n => n.className === 'piece'), '끌어서 놓으면 책상에 물건이 놓임');
ok(document.body.children.length === 0, '끌던 그림은 손을 떼면 사라짐');
// 끌고 난 직후 click이 와도 서랍 물건을 다시 고르지 않아요
// 책상 밖에 떨어뜨리면 서랍으로 돌아가요
const second = am.solution[1];
const btn2 = tray().find(b => b.children[1]._t === items[second.id].name);
btn2.listeners.pointerdown(ev(10, 600)); winL.pointermove(ev(40, 640)); winL.pointermove(ev(-500, -500)); winL.pointerup(ev(-500, -500));
ok(els.msg._t.includes('서랍에 넣어 뒀어요'), '책상 밖에 놓으면 서랍으로');
ok(tray().some(b => b.children[1]._t === items[second.id].name), '서랍에 그대로 있음');
// 놓인 물건을 끌어서 옮기기: 첫 물건을 잡아 책상 밖으로 끌면 서랍으로 돌아감
const px = 3 + first.c * C + 5, py = 3 + first.r * C + 5;
const cellsFirst = L.rotate(items[first.id].cells, first.rot);
const gx = 3 + (first.c + cellsFirst[0][1]) * C + 5, gy = 3 + (first.r + cellsFirst[0][0]) * C + 5;
els.board.listeners.pointerdown(ev(gx, gy)); winL.pointermove(ev(gx + 20, gy + 20)); winL.pointermove(ev(gx, gy)); winL.pointerup(ev(gx, gy));
ok(els.board.children.some(n => n.className === 'piece'), '잡았다가 제자리에 다시 놓기');
// 조금만 움직이고 떼면 누르기로 처리(끌기 아님)
btn2.listeners && tray()[0].listeners.pointerdown(ev(10, 600)); winL.pointermove(ev(13, 602)); winL.pointerup(ev(13, 602));
ok(document.body.children.length === 0, '조금 움직인 건 끌기가 아님');

// 끌기 직후 잠깐(0.4초)은 누르기를 무시하니, 조금 기다렸다가 힌트를 해 봐요.
setTimeout(() => {
// 힌트: 지금 상태에서 힌트대로 계속 놓으면 출근 책상이 끝나고, 기록이 저장돼요.
ok(!els.meta.hidden && els.clock._t.startsWith('시간 '), '출근 책상에서 시간 표시');
let presses = 0;
for (; presses < 20 && !els.msg._t.includes('정리 끝'); presses++) {
  els.hint.listeners.click();
  const hs = els.board.children.filter(d => d.cls && d.cls.has('hint')).map(d => {
    const m = /left:(\d+)px;top:(\d+)px/.exec(d.style.cssText); return [+m[2] / C, +m[1] / C];
  }).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  if (!hs.length) { errs.push('힌트 칸 표시 없음 (' + els.msg._t + ')'); break; }
  tap(hs[0][0], hs[0][1]);
}
ok(els.msg._t.includes('출근 책상 정리 끝') && els.msg._t.includes('힌트 ' + presses + '번'), '힌트대로 놓아 출근 책상 끝');
const saved = JSON.parse(store['deskfine_desk_2026-12-15'] || '{}');
ok(saved.done && saved.done.am && saved.done.am.hints === presses, '오늘 기록 저장');
ok(els.clock._t.startsWith('기록 '), '끝낸 책상은 기록 표시');
// 틀린 자리: 점심 책상에서 맨 위 왼쪽 칸이 아닌 엉뚱한 곳을 막는 식으로, 힌트가 '자리를 바꿔야' 한다고 알려 주는지
els.next.listeners.click();
const lunch = require(path.join(ROOT, 'desk/puzzles/sample-2026-12-15.json')).stages[1];
// 서랍 물건을 하나씩 정답이 아닌 첫 빈 자리에 놓다 보면 막히는 상태가 생겨요. 막히면 힌트가 빨간(회색) 칸을 보여야 해요.
let sawBad = false;
for (let k = 0; k < 6 && !sawBad; k++) {
  const b = tray()[0]; if (!b) break;
  b.listeners.click();
  let placedOne = false;
  for (let r = lunch.h - 1; r >= 0 && !placedOne; r--) for (let c = lunch.w - 1; c >= 0 && !placedOne; c--) {
    const before = els.board.children.filter(n => n.className === 'piece').length;
    tap(r, c);
    placedOne = els.board.children.filter(n => n.className === 'piece').length > before;
  }
  els.hint.listeners.click();
  sawBad = els.board.children.some(d => d.cls && d.cls.has('bad')) || els.msg._t.includes('돌려 보내야');
}
ok(sawBad, '막힌 상태에서 바꿀 물건 알려 주기 (' + els.msg._t + ')');
ok(!els.quit.hidden && els.resbtn.hidden, '출근만 끝냈을 때 여기까지 버튼');

// 점심, 퇴근은 처음부터 힌트대로 끝내고 결과 화면을 봐요.
function solveByHints(label) {
  els.reset.listeners.click();
  for (let k = 0; k < 20 && !els.msg._t.includes('정리'); k++) {
    els.hint.listeners.click();
    const hs = els.board.children.filter(d => d.cls && d.cls.has('hint')).map(d => {
      const m = /left:(\d+)px;top:(\d+)px/.exec(d.style.cssText); return [+m[2], +m[1]];
    }).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    if (!hs.length) { errs.push(label + ' 힌트 칸 없음 (' + els.msg._t + ')'); return; }
    els.board.listeners.click({ clientX: 3 + hs[0][1] + 5, clientY: 3 + hs[0][0] + 5 });
  }
  ok(els.msg._t.includes('정리'), label + ' 책상 끝');
}
solveByHints('점심');
els.next.listeners.click();
solveByHints('퇴근');
ok(els.msg._t.startsWith('오늘 책상 셋 다'), '세 책상 끝 문구');
ok(presses === 5, '남은 물건 5개를 힌트 5번에 (' + presses + ')');

setTimeout(() => {
  // 결과 화면
  const texts = [];
  (function walk(n) { if (n._t) texts.push(n._t); (n.children || []).forEach(walk); })(els.result);
  ok(!els.result.hidden && els.play.hidden, '결과 화면이 열림');
  ok(texts.some(t => /형$|칼정리러/.test(t)), '정리 유형 표시');
  ok(texts.includes('합계') && texts.includes('오늘 책상에 올라간 물건'), '합계와 상점 물건');
  ok(texts.some(t => t.includes('네이버 쇼핑 커넥트')), '제휴 안내 문구');
  ok(!els.resbtn.hidden && els.quit.hidden, '다 끝내면 결과 보기 버튼');
  ok(texts.includes('부장님 몰래 칼퇴하기'), '칼퇴 게임 바로가기');
  const ad = els.result.children.find(n => n.className === 'adslot');
  ok(ad && ad.hidden && els.result.children[els.result.children.length - 1] === ad, '광고 칸은 맨 아래, 미리보기에선 숨김');
  console.log(errs.length ? 'FAIL ' + errs.join(' / ') : 'OK');
  process.exit(errs.length ? 1 : 0);
}, 1000);
}, 450);
