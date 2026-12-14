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

console.log(errs.length ? 'FAIL ' + errs.join(' / ') : 'OK');
process.exit(errs.length ? 1 : 0);
