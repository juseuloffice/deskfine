#!/usr/bin/env node
// 매일 퍼즐 만들기 검사: 같은 날짜는 같은 퍼즐, 요일 난이도, 풀이 개수 다시 세기
const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..');
const { makePuzzle } = require('./gen_desk.js');
const { countSolutions, edgeOk } = require('./desk_solver.js');
const items = {};
require(path.join(ROOT, 'desk/items.json')).items.forEach(it => { items[it.id] = it; });
const errs = [];
const ok = (c, m) => { if (!c) errs.push(m); };

// 연습 책상(2x3, 팜레스트·달력·머그)은 세워서만 들어가요
ok(countSolutions({ w: 2, h: 3, blocked: [], pieces: ['palmrest', 'calendar', 'mug'] }, items, 100) > 0, '연습 책상 풀이 있음');

const date = '2026-12-18'; // 금요일
const a = makePuzzle(date), b = makePuzzle(date);
ok(JSON.stringify(a) === JSON.stringify(b), '같은 날짜는 같은 퍼즐');
ok(a.level === 5 && a.intro.startsWith('금요일'), '금요일 난이도 5');
a.stages.forEach(s => {
  const n = countSolutions(s, items, 3000, edgeOk);
  ok(n === s.ways, s.key + ' 풀이 개수 ' + n + ' (파일 ' + s.ways + ')');
});
const file = path.join(ROOT, 'desk/puzzles', date + '.json');
if (fs.existsSync(file)) ok(JSON.stringify(JSON.parse(fs.readFileSync(file, 'utf8'))) === JSON.stringify(a), '저장된 파일과 같음');

console.log(errs.length ? 'FAIL ' + errs.join(' / ') : 'OK');
process.exit(errs.length ? 1 : 0);
