#!/usr/bin/env node
// desk/game.js를 아주 작은 가짜 화면에서 돌려, 연습 책상 흐름이 오류 없이 끝까지 가는지 확인해요.
// 실제 브라우저 대신이라 모양은 못 보고, 누르는 순서와 안내 문구만 확인해요.
const path = require('path');
const ROOT = path.join(__dirname, '..');
function El() { this.children = []; this.style = {}; this.listeners = {}; this.hidden = false; this.clientWidth = 360;
  const set = new Set(); this.classList = { add: c => set.add(c), toggle: (c, v) => v ? set.add(c) : set.delete(c) }; }
El.prototype.appendChild = function (c) { this.children.push(c); return c; };
El.prototype.setAttribute = function () {};
El.prototype.addEventListener = function (k, f) { this.listeners[k] = f; };
Object.defineProperty(El.prototype, 'textContent', { set(v) { this._t = v; this.children = []; }, get() { return this._t; } });
El.prototype.getBoundingClientRect = () => ({ left: 0, top: 0 });
const els = {};
['game', 'intro', 'stages', 'rule', 'board', 'turn', 'reset', 'next', 'msg', 'tray'].forEach(id => { els[id] = new El(); });
global.document = { getElementById: id => els[id], createElement: () => new El() };
global.Image = function () { return new El(); };
const store = {};
global.localStorage = { getItem: k => store[k] || null, setItem: (k, v) => { store[k] = v; } };
global.location = { search: '' };
global.window = { addEventListener() {}, DESK_DATA: { items: require(path.join(ROOT, 'desk/items.json')), puzzle: require(path.join(ROOT, 'desk/puzzles/sample-2026-12-15.json')) } };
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
els.next.listeners.click();
ok(els.board.style.width === 5 * 64 + 'px', '출근 책상으로 넘어감');

console.log(errs.length ? 'FAIL ' + errs.join(' / ') : 'OK');
process.exit(errs.length ? 1 : 0);
