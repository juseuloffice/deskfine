// 책상 퍼즐 검증기
// 사용법: node tools/validate_desk.js desk/puzzles/2026-12-15.json
// 물건 목록(desk/items.json)과 퍼즐 파일 하나를 검사해요. 문제가 없으면 OK, 있으면 FAIL과 이유를 출력해요.
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const items = JSON.parse(fs.readFileSync(path.join(ROOT, 'desk/items.json'), 'utf8'));
const links = JSON.parse(fs.readFileSync(path.join(ROOT, 'links.json'), 'utf8'));
const WHO = ['boss','ace','dev','design','sales','marketer','new','realist','accounting','hr','overtime','freespirit'];
// irregular: 꺾인 모양(네모가 아닌) 물건 수. 단계가 올라갈 때마다 하나씩 늘어요.
const STAGES = { am: { w: 5, h: 5, min: 5, max: 6, irregular: 0 }, lunch: { w: 6, h: 6, min: 7, max: 8, irregular: 1 }, pm: { w: 7, h: 7, min: 9, max: 11, irregular: 2 } };
// 칸 수가 둘러싼 네모 넓이보다 작으면 꺾인 모양이에요.
const isIrregular = it => it.cells.length !== (1 + Math.max(...it.cells.map(c => c[0]))) * (1 + Math.max(...it.cells.map(c => c[1])));
const errs = [];
const byId = {};

// 90도 회전(시계 방향) 후 좌표를 0부터 시작하게 맞춰요.
function rotate(cells, times) {
  let out = cells.map(([r, c]) => [r, c]);
  for (let t = 0; t < ((times % 4) + 4) % 4; t++) out = out.map(([r, c]) => [c, -r]);
  const mr = Math.min(...out.map(p => p[0])), mc = Math.min(...out.map(p => p[1]));
  return out.map(([r, c]) => [r - mr, c - mc]).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
}

function connected(cells) {
  const key = p => p[0] + ',' + p[1];
  const set = new Set(cells.map(key)), seen = new Set([key(cells[0])]), stack = [cells[0]];
  while (stack.length) {
    const [r, c] = stack.pop();
    for (const [dr, dc] of [[1,0],[-1,0],[0,1],[0,-1]]) {
      const k = (r + dr) + ',' + (c + dc);
      if (set.has(k) && !seen.has(k)) { seen.add(k); stack.push([r + dr, c + dc]); }
    }
  }
  return seen.size === cells.length;
}

// 1) 물건 목록 검사
(items.items || []).forEach((it, i) => {
  if (!/^[a-z]+$/.test(it.id || '') || byId[it.id]) errs.push('item id ' + i);
  byId[it.id] = it;
  if (!it.name || !it.en) errs.push('item name ' + it.id);
  if (!Array.isArray(it.cells) || !it.cells.length || !connected(it.cells)) errs.push('item cells ' + it.id);
  if (it.link !== null && typeof links[it.link] !== 'string') errs.push('item link ' + it.id + ' (links.json에 없음)');
  // 그림 파일: desk/img/<id>.svg, 크기는 칸 수 x 100
  const svgPath = path.join(ROOT, 'desk/img', it.id + '.svg');
  if (!fs.existsSync(svgPath)) { errs.push('item img ' + it.id + ' (그림 없음)'); return; }
  const m = fs.readFileSync(svgPath, 'utf8').match(/viewBox="0 0 (\d+) (\d+)"/);
  const w = 100 * (1 + Math.max(...it.cells.map(c => c[1]))), h = 100 * (1 + Math.max(...it.cells.map(c => c[0])));
  if (!m || +m[1] !== w || +m[2] !== h) errs.push('item img ' + it.id + ' (크기가 칸과 다름)');
});
if (Object.keys(byId).length !== 10) errs.push('items != 10');

// 2) 퍼즐 파일 검사
const file = process.argv[2];
if (file) {
  const p = JSON.parse(fs.readFileSync(file, 'utf8'));
  const base = path.basename(file, '.json');
  if (p.spare) {
    // 예비 퍼즐: 날짜가 없고, 게임이 첫 문장 앞에 "월요일 아침. "(8자)을 붙여요.
    if (p.date !== undefined) errs.push('예비 퍼즐에는 date가 없어야 함');
    if (!/^\d{2}$/.test(base)) errs.push('예비 퍼즐 파일 이름은 01.json 꼴');
    if (![1, 2, 3, 4, 5].includes(p.level)) errs.push('예비 퍼즐 level은 1~5 필수');
    if (!p.intro || p.intro.length > 32) errs.push('intro 길이 (예비는 32자 안쪽)');
  } else {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(p.date || '')) errs.push('date');
    if (/^\d{4}-\d{2}-\d{2}$/.test(base) && base !== p.date) errs.push('파일 이름과 date가 다름');
    if (p.level !== undefined && ![1, 2, 3, 4, 5].includes(p.level)) errs.push('level은 1~5');
    if (!p.intro || p.intro.length > 40) errs.push('intro 길이');
  }
  const keys = (p.stages || []).map(s => s.key);
  if (keys.join(',') !== 'am,lunch,pm') errs.push('stages 순서는 am,lunch,pm');
  (p.stages || []).forEach(s => {
    const spec = STAGES[s.key];
    if (!spec) return;
    const tag = '[' + s.key + '] ';
    if (s.w !== spec.w || s.h !== spec.h) errs.push(tag + '책상 크기');
    if (s.ways !== undefined && !(Number.isInteger(s.ways) && s.ways >= 1)) errs.push(tag + 'ways는 1 이상');
    if (!Array.isArray(s.pieces) || s.pieces.length < spec.min || s.pieces.length > spec.max) errs.push(tag + '물건 수');
    (s.pieces || []).forEach(id => { if (!byId[id]) errs.push(tag + '없는 물건 ' + id); });
    const same = {}; (s.pieces || []).forEach(id => { same[id] = (same[id] || 0) + 1; });
    Object.keys(same).forEach(id => { if (same[id] > 2) errs.push(tag + '같은 물건 ' + id + ' ' + same[id] + '개 (2개까지)'); });
    const nIrr = (s.pieces || []).filter(id => byId[id] && isIrregular(byId[id])).length;
    if (nIrr !== spec.irregular) errs.push(tag + '꺾인 모양 물건 수 ' + nIrr + ' (' + spec.irregular + '개여야 함)');
    const grid = Array.from({ length: s.h }, () => Array(s.w).fill(null));
    (s.blocked || []).forEach(([r, c]) => {
      if (r < 0 || c < 0 || r >= s.h || c >= s.w) errs.push(tag + '막힌 칸 범위');
      else grid[r][c] = '#';
    });
    // 정답이 서랍 물건과 정확히 같은지
    const want = (s.pieces || []).slice().sort().join(','), got = (s.solution || []).map(x => x.id).sort().join(',');
    if (want !== got) errs.push(tag + '정답 물건이 서랍과 다름');
    const placed = {};
    (s.solution || []).forEach((x, i) => {
      const it = byId[x.id];
      if (!it) return;
      const cells = rotate(it.cells, x.rot || 0).map(([r, c]) => [r + x.r, c + x.c]);
      placed[i] = cells;
      cells.forEach(([r, c]) => {
        if (r < 0 || c < 0 || r >= s.h || c >= s.w) errs.push(tag + x.id + ' 책상 밖');
        else if (grid[r][c] !== null) errs.push(tag + x.id + ' 겹침');
        else grid[r][c] = i;
      });
    });
    grid.forEach((row, r) => row.forEach((v, c) => { if (v === null) errs.push(tag + '빈칸 ' + r + ',' + c); }));
    // 조건 카드: 퇴근 단계만, 정답이 조건을 지켜야 해요
    if (s.key === 'pm') {
      const rule = s.rule;
      if (!rule || !items.rules.edges[rule.edge] || !byId[rule.item] || !WHO.includes(rule.who) || !rule.line || rule.line.length > 30) errs.push(tag + '조건 카드 형식');
      else {
        const ok = (s.solution || []).some((x, i) => x.id === rule.item && (placed[i] || []).some(([r, c]) =>
          (rule.edge === 'top' && r === 0) || (rule.edge === 'bottom' && r === s.h - 1) ||
          (rule.edge === 'left' && c === 0) || (rule.edge === 'right' && c === s.w - 1)));
        if (!ok) errs.push(tag + '정답이 조건을 안 지킴');
      }
    } else if (s.rule) errs.push(tag + '조건 카드는 퇴근 단계에만');
  });
}

console.log(errs.length ? 'FAIL ' + errs.join(' / ') : 'OK');
process.exit(errs.length ? 1 : 0);
