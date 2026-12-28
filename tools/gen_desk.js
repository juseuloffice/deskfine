#!/usr/bin/env node
// 자리 맞추기 매일 퍼즐 만들기
// 사용법: node tools/gen_desk.js 2026-12-15 [며칠치] [--force]
//   desk/puzzles/<날짜>.json 을 만들어요. 이미 있으면 건너뛰어요(--force면 다시 만들어요).
// 예비 퍼즐: node tools/gen_desk.js --spare 30 [--force]
//   desk/puzzles/spare/01.json ~ 30.json. 그날 파일이 없을 때 게임이 요일 난이도에 맞는 것을 열어요.
//   난이도 1~5가 차례로 돌아서 30개면 난이도마다 6개예요.
// 날짜가 같으면 언제 돌려도 같은 퍼즐이 나와요(날짜로 난수 시작값을 정해요).
// 난이도: 월요일이 가장 쉽고 금요일이 가장 어려워요. 주말은 중간.
//   풀이가 여러 개인 책상일수록 쉬워서, 후보를 여러 개 만든 뒤 요일에 맞는 풀이 개수의 책상을 골라요.
const fs = require('fs');
const path = require('path');
const { rotate, Desk } = require('../desk/logic.js');
const { countSolutions, edgeOk } = require('./desk_solver.js');

const ROOT = path.join(__dirname, '..');
const itemList = JSON.parse(fs.readFileSync(path.join(ROOT, 'desk/items.json'), 'utf8')).items;
const items = {};
itemList.forEach(it => { items[it.id] = it; });

// 단계 크기와 물건 수, 꺾인 모양 수. validate_desk.js의 STAGES와 같아야 해요.
const SPEC = { am: { w: 5, h: 5, min: 5, max: 6, irregular: 0 }, lunch: { w: 6, h: 6, min: 7, max: 8, irregular: 1 }, pm: { w: 7, h: 7, min: 9, max: 11, irregular: 2 } };
const isIrregular = it => it.cells.length !== (1 + Math.max(...it.cells.map(c => c[0]))) * (1 + Math.max(...it.cells.map(c => c[1])));
const IRR = new Set(itemList.filter(isIrregular).map(it => it.id));
const CANDIDATES = 24, CAP = 3000;
// 한 책상에 같은 물건은 2개까지. 노트북 거치대처럼 큰 물건이 서너 개씩 몰리면 단조로워요(10일차 점검).
const MAX_SAME = 2;

// 퇴근 단계 조건 카드. 말하는 사람 말투 그대로, 30자 안쪽.
const RULES = [
  { item: 'mug', edge: 'top', who: 'realist', line: '머그는 맨 윗줄. 손 뻗기 귀찮다.' },
  { item: 'mug', edge: 'right', who: 'sales', line: '머그는 오른쪽 끝. 통화하면서 마셔야 해.' },
  { item: 'plant', edge: 'left', who: 'design', line: '화분은 왼쪽 끝 줄. 햇빛 받아야 해.' },
  { item: 'plant', edge: 'top', who: 'ace', line: '화분은 맨 윗줄. 보고서 쓰다 눈 좀 쉬게.' },
  { item: 'keyboard', edge: 'bottom', who: 'dev', line: '키보드는 맨 아랫줄. 손목 각도 중요해.' },
  { item: 'laptop', edge: 'top', who: 'overtime', line: '거치대는 맨 윗줄. 눈높이 맞춰야 버틴다.' },
  { item: 'timer', edge: 'right', who: 'accounting', line: '타이머는 오른쪽 끝. 마감 시간 보이게.' },
  { item: 'calendar', edge: 'top', who: 'boss', line: '달력은 맨 윗줄. 내 일정 잘 보이게.' },
  { item: 'ball', edge: 'left', who: 'new', line: '스트레스볼은 왼쪽 끝. 몰래 쥐려고요.' },
  { item: 'binder', edge: 'right', who: 'hr', line: '서류철은 오른쪽 끝. 결재 올릴 거예요.' },
  { item: 'postit', edge: 'top', who: 'marketer', line: '포스트잇은 맨 윗줄. 아이디어 붙일 자리.' },
  { item: 'palmrest', edge: 'bottom', who: 'freespirit', line: '팜레스트는 맨 아랫줄. 손목이 편해야지.' }
];

// 첫 문장 뒤에 오는 오늘의 사정. {n}은 사람 이름, {n이}는 이/가가 붙은 이름.
const EVENTS = [
  '{n} 책상에 택배 상자가 올라왔다.',
  '{n} 자리에 택배가 또 왔다.',
  '{n이} 반품 상자를 책상에 두고 갔다.',
  '{n} 책상에 사은품 상자가 도착했다.',
  '옆 팀 상자가 {n} 책상까지 넘어왔다.',
  '{n} 자리 정리하는 날. 상자는 못 치운다.',
  '{n이} 주문한 상자가 책상을 차지했다.'
];
const NAMES = ['김부장', '이대리', '이코드', '박그림', '최세일', '강트렌', '정신입', '한과장', '서회계', '하인사', '박야근', '자유영'];
const DAY = ['일', '월', '화', '수', '목', '금', '토'];
const LEVEL = [3, 1, 2, 3, 4, 5, 3]; // 요일별 난이도 1~5 (일~토)

function josa(word, pair) {
  const ch = word.charCodeAt(word.length - 1);
  return word + ((ch - 0xAC00) % 28 > 0 ? pair[0] : pair[1]);
}

// 날짜 글자로 정하는 난수
function seedOf(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}
function rng(seed) {
  let a = seed;
  return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

// 빈 책상을 위에서부터 채우며 물건을 끼워 넣고, 못 넣는 칸은 택배 상자로 막아요.
function layout(key, rand) {
  const { w, h, min, max, irregular } = SPEC[key];
  for (;;) {
    const g = Array.from({ length: h }, () => Array(w).fill(null));
    const sol = [], blocked = [];
    for (let r = 0; r < h; r++) for (let c = 0; c < w; c++) {
      if (g[r][c] !== null) continue;
      if (rand() < 0.12) { g[r][c] = '#'; blocked.push([r, c]); continue; }
      const cands = [];
      itemList.forEach(it => { for (let t = 0; t < 4; t++) cands.push({ id: it.id, t, k: -(it.cells.length + 1) * rand() }); });
      cands.sort((a, b) => a.k - b.k);
      const nIrr = sol.filter(x => IRR.has(x.id)).length;
      let done = false;
      for (const { id, t } of cands) {
        if (IRR.has(id) && nIrr >= irregular) continue;
        if (sol.filter(x => x.id === id).length >= MAX_SAME) continue;
        const cells = rotate(items[id].cells, t), [ar, ac] = cells[0];
        const r0 = r - ar, c0 = c - ac;
        const pts = cells.map(([a, b]) => [r0 + a, c0 + b]);
        if (pts.every(([a, b]) => a >= 0 && a < h && b >= 0 && b < w && g[a][b] === null)) {
          pts.forEach(([a, b]) => { g[a][b] = sol.length; });
          sol.push({ id, rot: t, r: r0, c: c0, pts });
          done = true; break;
        }
      }
      if (!done) { g[r][c] = '#'; blocked.push([r, c]); }
    }
    const ratio = blocked.length / (w * h);
    if (sol.filter(x => IRR.has(x.id)).length === irregular && sol.length >= min && sol.length <= max && ratio >= 0.12 && ratio <= 0.35) {
      return { key, w, h, blocked, pieces: sol.map(x => x.id).sort(), solution: sol };
    }
  }
}

// 퇴근 책상에 붙일 조건 카드: 정답은 지키고, 지키지 않는 풀이도 있어서 카드가 의미 있는 것
function pickRule(st, rand) {
  const ok = RULES.filter(rule => st.pieces.includes(rule.item) &&
    st.solution.some(x => x.id === rule.item && x.pts.some(([r, c]) => edgeOk(rule.edge, r, c, st))));
  const scored = ok.map(rule => ({ rule, ways: countSolutions(Object.assign({}, st, { rule }), items, CAP, edgeOk) }))
    .filter(x => x.ways < st.waysAll);
  if (!scored.length) return null;
  return scored[Math.floor(rand() * scored.length)];
}

// 힌트 검사: 빈 책상에서도, 정답 첫 물건을 놓은 뒤에도 게임의 풀이 찾기(desk/logic.js solve)가 답을 내야 해요.
// tools/test_desk_logic.js가 같은 것을 검사해요.
function hintOk(st) {
  const d = new Desk(st, items);
  if (!d.solve(st.rule)) return false;
  const a = st.solution[0], ua = d.pieces.find(p => p.id === a.id).uid;
  d.pieces[ua].rot = a.rot;
  if (!d.place(ua, a.r, a.c)) return false;
  return !!d.solve(st.rule);
}

function makeStage(key, level, rand) {
  const cands = [];
  while (cands.length < CANDIDATES) {
    const st = layout(key, rand);
    st.waysAll = countSolutions(st, items, CAP);
    if (key === 'pm') {
      const r = pickRule(st, rand);
      if (!r) continue;
      st.rule = r.rule; st.ways = r.ways;
    } else st.ways = st.waysAll;
    cands.push(st);
  }
  // 풀이 많은 순으로 줄 세우고, 쉬운 날은 앞쪽(풀이 많음), 어려운 날은 뒤쪽(풀이 적음)에서 골라요.
  cands.sort((a, b) => b.ways - a.ways || a.pieces.length - b.pieces.length);
  // 게임의 힌트 버튼이 풀이를 못 찾는 책상은 빼요. 요일에 맞는 자리부터 가까운 후보 순으로 봐요.
  const at = Math.round((level - 1) / 4 * (cands.length - 1));
  const order = cands.map((_, i) => i).sort((a, b) => Math.abs(a - at) - Math.abs(b - at) || a - b);
  const pick = order.find(i => hintOk(cands[i]));
  if (pick === undefined) return makeStage(key, level, rand);
  const st = cands[pick];
  const out = { key, w: st.w, h: st.h, blocked: st.blocked, pieces: st.pieces,
    solution: st.solution.map(x => ({ id: x.id, rot: x.rot, r: x.r, c: x.c })), ways: Math.min(st.ways, CAP) };
  if (st.rule) out.rule = st.rule;
  return out;
}

function dayNumber(date) { return Math.floor(Date.UTC(+date.slice(0, 4), +date.slice(5, 7) - 1, +date.slice(8, 10)) / 86400000); }

// 오늘의 첫 문장. 사람은 5칸씩 건너 고르기(12명과 서로소)라 이틀 연속 같은 사람이 안 나와요.
// 사정은 하루에 3칸, 주가 바뀌면 2칸 더 건너서, 이틀 연속이나 다음 주 같은 요일에 같은 문장이 안 나와요.
function introOf(date) {
  const n = dayNumber(date), dow = (n + 4) % 7; // 1970-01-01은 목요일
  const name = NAMES[(n * 5) % NAMES.length];
  const ev = EVENTS[(n * 3 + Math.floor((n + 3) / 7) * 2) % EVENTS.length].replace('{n이}', josa(name, '이가')).replace('{n}', name);
  return DAY[dow] + '요일 ' + (dow === 0 || dow === 6 ? '출근.' : '아침.') + ' ' + ev;
}

function makePuzzle(date) {
  const dow = (dayNumber(date) + 4) % 7;
  const level = LEVEL[dow];
  const rand = rng(seedOf('deskfine-desk-' + date));
  return { date, level, intro: introOf(date), stages: ['am', 'lunch', 'pm'].map(k => makeStage(k, level, rand)) };
}

// 예비 퍼즐 k번(1부터). 날짜가 없어서 첫 문장은 사정만 넣고, 요일 말은 게임이 앞에 붙여요.
function makeSpare(k) {
  const level = 1 + (k - 1) % 5;
  const name = NAMES[(k * 5) % NAMES.length];
  const intro = EVENTS[k % EVENTS.length].replace('{n이}', josa(name, '이가')).replace('{n}', name);
  const rand = rng(seedOf('deskfine-desk-spare-' + String(k).padStart(2, '0')));
  return { spare: true, level, intro, stages: ['am', 'lunch', 'pm'].map(key => makeStage(key, level, rand)) };
}

function addDays(date, k) {
  const d = new Date((dayNumber(date) + k) * 86400000);
  return d.toISOString().slice(0, 10);
}

if (require.main === module) {
  const args = process.argv.slice(2);
  const force = args.includes('--force');
  if (args.includes('--spare')) {
    const n = +args.filter(a => !a.startsWith('--'))[0] || 30;
    const dir = path.join(ROOT, 'desk/puzzles/spare');
    fs.mkdirSync(dir, { recursive: true });
    for (let k = 1; k <= n; k++) {
      const file = path.join(dir, String(k).padStart(2, '0') + '.json');
      if (fs.existsSync(file) && !force) { console.log('예비', k, '이미 있음'); continue; }
      const p = makeSpare(k);
      fs.writeFileSync(file, JSON.stringify(p, null, 1) + '\n');
      console.log('예비', k, '난이도', p.level, p.stages.map(s => s.key + ' 물건' + s.pieces.length + ' 풀이' + s.ways).join(', '), '|', p.intro);
    }
    process.exit(0);
  }
  const [start, count] = args.filter(a => !a.startsWith('--'));
  if (!/^\d{4}-\d{2}-\d{2}$/.test(start || '')) { console.error('사용법: node tools/gen_desk.js YYYY-MM-DD [며칠치] [--force]'); process.exit(1); }
  for (let i = 0; i < (+count || 1); i++) {
    const date = addDays(start, i);
    const file = path.join(ROOT, 'desk/puzzles', date + '.json');
    if (fs.existsSync(file) && !force) { console.log(date, '이미 있음'); continue; }
    const p = makePuzzle(date);
    fs.writeFileSync(file, JSON.stringify(p, null, 1) + '\n');
    console.log(date, '난이도', p.level, p.stages.map(s => s.key + ' 물건' + s.pieces.length + ' 풀이' + s.ways).join(', '), '|', p.intro);
  }
}

module.exports = { makePuzzle, makeSpare, introOf, addDays, dayNumber, LEVEL };
