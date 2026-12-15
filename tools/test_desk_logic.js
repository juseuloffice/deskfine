#!/usr/bin/env node
// desk/logic.js 검사: 퍼즐 파일의 정답대로 놓으면 다 채워지는지, 겹치기·상자·책상 밖은 막히는지.
// 사용: node tools/test_desk_logic.js [퍼즐 파일]
const path = require('path');
const ROOT = path.join(__dirname, '..');
const { Desk, rotate } = require(path.join(ROOT, 'desk/logic.js'));
const items = {};
require(path.join(ROOT, 'desk/items.json')).items.forEach(it => { items[it.id] = it; });
const file = process.argv[2] || path.join(ROOT, 'desk/puzzles/sample-2026-12-15.json');
const p = require(path.resolve(file));
const errs = [];
const ok = (cond, msg) => { if (!cond) errs.push(msg); };

// 돌리기: 네 번 돌리면 제자리, 서류철 한 번 돌리면 가로 3칸
ok(JSON.stringify(rotate(items.binder.cells, 4)) === JSON.stringify(rotate(items.binder.cells, 0)), '네 번 돌리기');
ok(JSON.stringify(rotate(items.binder.cells, 1)) === JSON.stringify([[0, 0], [0, 1], [0, 2], [1, 0]]), '서류철 90도');

p.stages.forEach(s => {
  const tag = '[' + s.key + '] ';
  const d = new Desk(s, items);
  const used = new Set();
  s.solution.forEach(x => {
    const uid = d.pieces.findIndex(pc => pc.id === x.id && !used.has(pc.uid));
    used.add(uid);
    for (let i = 0; i < x.rot; i++) d.turn(uid);
    // 첫 칸을 누른 것처럼 놓기
    const first = d.shape(uid)[0];
    const [r0, c0] = d.spotFor(uid, x.r + first[0], x.c + first[1]);
    ok(r0 === x.r && c0 === x.c, tag + '누른 칸 계산 ' + x.id);
    ok(d.place(uid, r0, c0), tag + '정답 자리에 안 놓임 ' + x.id);
  });
  ok(d.done(), tag + '다 놓았는데 끝나지 않음');
  // 하나 집으면 끝나지 않고, 그 자리에 다른 물건은 겹쳐 못 놓음
  const u0 = d.pieces[0].uid, at = d.pieces[0].placed;
  ok(d.pickUp(u0) && !d.done(), tag + '집기');
  ok(d.place(u0, at[0], at[1]), tag + '다시 놓기');
  const free = d.pieces.find(pc => pc.uid !== u0);
  d.pickUp(free.uid);
  ok(!d.place(free.uid, at[0], at[1]) || free.id === d.pieces[0].id, tag + '겹쳐 놓기가 막히지 않음');
  if (s.blocked.length) {
    const [br, bc] = s.blocked[0];
    const mug = new Desk({ w: s.w, h: s.h, blocked: s.blocked, pieces: ['mug'] }, items);
    ok(!mug.place(0, br, bc), tag + '상자 칸에 놓임');
  }
  const k = new Desk({ w: s.w, h: s.h, blocked: [], pieces: ['keyboard'] }, items);
  ok(!k.place(0, 0, s.w - 2), tag + '책상 밖으로 나감');
  d.reset();
  ok(d.pieces.every(pc => !pc.placed && pc.rot === 0) && !Object.keys(d.grid).length, tag + '처음부터');
});

// 연습 책상(game.js의 TUT): 2칸 x 3줄. 팜레스트를 세우지 않으면 못 놓고, 세우면 다 채워져요.
{
  const tut = new Desk({ w: 2, h: 3, blocked: [], pieces: ['palmrest', 'calendar', 'mug'] }, items);
  ok(!tut.place(0, 0, 0), '연습: 팜레스트가 누운 채로 들어감');
  tut.turn(0); tut.turn(1);
  ok(tut.place(0, 0, 0) && tut.place(1, 0, 1) && tut.place(2, 2, 1) && tut.done(), '연습 책상을 다 채우지 못함');
}

// 힌트용 풀이 찾기: 31일치 매일 퍼즐 전부, 빈 책상에서 찾은 풀이대로 놓으면 다 채워지고 조건도 지켜요.
const fs = require('fs');
const L = require(path.join(ROOT, 'desk/logic.js'));
let slow = 0;
fs.readdirSync(path.join(ROOT, 'desk/puzzles')).filter(f => /^\d{4}/.test(f)).forEach(f => {
  const pz = JSON.parse(fs.readFileSync(path.join(ROOT, 'desk/puzzles', f), 'utf8'));
  pz.stages.forEach(s => {
    const tag = f + ' ' + s.key + ' ';
    const d = new Desk(s, items);
    const t0 = Date.now();
    const sol = d.solve(s.rule);
    slow = Math.max(slow, Date.now() - t0);
    if (!sol) { errs.push(tag + '힌트 풀이 못 찾음'); return; }
    sol.forEach(x => { d.pieces[x.uid].rot = x.rot; ok(d.place(x.uid, x.r, x.c), tag + '힌트 풀이대로 안 놓임'); });
    ok(d.done(), tag + '힌트 풀이로 다 안 채워짐');
    if (s.rule) ok(d.pieces.some(p => p.id === s.rule.item && d.shape(p.uid).some(([dr, dc]) => L.onEdge(s.rule.edge, p.placed[0] + dr, p.placed[1] + dc, d.w, d.h))), tag + '힌트 풀이가 조건을 안 지킴');
    // 정답 첫 물건을 놓고 나서도 풀이를 이어서 찾아요.
    d.reset();
    const a = s.solution[0], ua = d.pieces.find(p => p.id === a.id).uid;
    d.pieces[ua].rot = a.rot; d.place(ua, a.r, a.c);
    const rest = d.solve(s.rule);
    ok(rest && rest.length === s.pieces.length - 1 && rest.every(x => x.uid !== ua), tag + '놓은 뒤 이어서 찾기');
  });
});
ok(slow < 2000, '힌트 계산이 2초 넘게 걸림 (' + slow + 'ms)');
// 막다른 상태: 2x2 책상에 달력을 가로로 위에 놓고, 남은 건 머그 하나 + 달력 하나... 일부러 안 되는 경우
{
  const d = new Desk({ w: 2, h: 3, blocked: [], pieces: ['palmrest', 'calendar', 'mug'] }, items);
  d.place(1, 0, 0); // 달력을 누운 채로 맨 윗줄에 → 팜레스트(3칸)를 세울 자리가 없음
  ok(d.solve() === null, '막힌 상태를 불가능으로 판단');
}
console.log('slowest solve ' + slow + 'ms');
// 결과 유형
{
  const t = st => L.resultType(Object.assign({ finished: true, ms: 120000, hints: 0, backs: 0 }, st)).name;
  ok(t({ finished: false }) === '내일 정리할 형', '유형: 못 끝냄');
  ok(t({ hints: 2 }) === '힌트 애용형', '유형: 힌트 2번');
  ok(t({ backs: 1 }) === '칼정리러', '유형: 거의 안 듦');
  ok(t({ backs: 6, ms: 400000 }) === '끝까지 붙잡는 형', '유형: 힌트 없이 오래');
  ok(t({ backs: 6, hints: 1 }) === '일단 올리는 형', '유형: 많이 옮김');
}

console.log(errs.length ? 'FAIL ' + errs.join(' / ') : 'OK');
process.exit(errs.length ? 1 : 0);
