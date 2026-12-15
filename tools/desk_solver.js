// 자리 맞추기 풀이 개수 세기. 퍼즐 만들기(gen_desk.js)와 검사에서 같이 써요.
// 빈칸을 위에서부터 채우며 가능한 배치를 모두 세요. 같은 물건 두 개는 구별하지 않아요.
const { rotate } = require('../desk/logic.js');

// 물건마다 서로 다른 방향 모양 목록 (돌려서 같은 모양은 한 번만)
function shapesOf(item) {
  const seen = new Set(), out = [];
  for (let t = 0; t < 4; t++) {
    const s = rotate(item.cells, t), k = JSON.stringify(s);
    if (!seen.has(k)) { seen.add(k); out.push({ rot: t, cells: s }); }
  }
  return out;
}

// stage: { w, h, blocked, pieces, rule? }, items: { id: item }
// edgeOk(rule, r, c, stage)가 있으면 조건 카드를 지키는 풀이만 세요. cap개에서 멈춰요.
function countSolutions(stage, items, cap, edgeOk) {
  const { w, h } = stage;
  const grid = new Uint8Array(w * h);
  (stage.blocked || []).forEach(([r, c]) => { grid[r * w + c] = 1; });
  const left = {};
  stage.pieces.forEach(id => { left[id] = (left[id] || 0) + 1; });
  const ids = Object.keys(left);
  const shapes = {};
  ids.forEach(id => {
    shapes[id] = shapesOf(items[id]).map(s => ({ rot: s.rot, cells: s.cells, a: s.cells[0] }));
  });
  const rule = stage.rule && edgeOk ? stage.rule : null;
  let count = 0, ruleHit = 0;
  function go(pos) {
    while (pos < w * h && grid[pos]) pos++;
    if (pos === w * h) { if (!rule || ruleHit > 0) count++; return; }
    const r = (pos / w) | 0, c = pos % w;
    for (const id of ids) {
      if (!left[id]) continue;
      for (const s of shapes[id]) {
        const r0 = r - s.a[0], c0 = c - s.a[1];
        let fit = true;
        for (const [dr, dc] of s.cells) {
          const rr = r0 + dr, cc = c0 + dc;
          if (rr < 0 || cc < 0 || rr >= h || cc >= w || grid[rr * w + cc]) { fit = false; break; }
        }
        if (!fit) continue;
        let hit = 0;
        if (rule && id === rule.item && s.cells.some(([dr, dc]) => edgeOk(rule.edge, r0 + dr, c0 + dc, stage))) hit = 1;
        for (const [dr, dc] of s.cells) grid[(r0 + dr) * w + c0 + dc] = 2;
        left[id]--; ruleHit += hit;
        go(pos + 1);
        left[id]++; ruleHit -= hit;
        for (const [dr, dc] of s.cells) grid[(r0 + dr) * w + c0 + dc] = 0;
        if (count >= cap) return;
      }
    }
  }
  go(0);
  return count;
}

const edgeOk = (edge, r, c, s) => (edge === 'top' && r === 0) || (edge === 'bottom' && r === s.h - 1) ||
  (edge === 'left' && c === 0) || (edge === 'right' && c === s.w - 1);

module.exports = { countSolutions, shapesOf, edgeOk };
