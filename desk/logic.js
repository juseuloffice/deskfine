// 자리 맞추기 놓기 규칙. 화면 없이 계산만 해요. 브라우저와 node 둘 다에서 써요.
// 칸 좌표는 [줄, 칸]. 돌리기는 시계 방향 90도씩, 뒤집기는 없어요.
(function (root) {
  function normalize(cells) {
    const r0 = Math.min(...cells.map(c => c[0])), c0 = Math.min(...cells.map(c => c[1]));
    return cells.map(([r, c]) => [r - r0, c - c0]).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  }

  function rotate(cells, times) {
    let out = cells.map(c => c.slice());
    for (let i = 0; i < ((times % 4) + 4) % 4; i++) out = out.map(([r, c]) => [c, -r]);
    return normalize(out);
  }

  // 책상 하나. pieces는 물건 id 목록(같은 물건이 여러 개일 수 있어요).
  function Desk(stage, items) {
    this.w = stage.w; this.h = stage.h;
    this.items = items;
    this.blocked = new Set((stage.blocked || []).map(([r, c]) => r + ',' + c));
    this.pieces = stage.pieces.map((id, uid) => ({ uid, id, rot: 0, placed: null }));
    this.grid = {}; // "r,c" -> uid
  }

  Desk.prototype.shape = function (uid, rot) {
    const p = this.pieces[uid];
    return rotate(this.items[p.id].cells, rot === undefined ? p.rot : rot);
  };

  Desk.prototype.turn = function (uid) {
    const p = this.pieces[uid];
    if (p.placed) return false;
    p.rot = (p.rot + 1) % 4;
    return true;
  };

  // 누른 칸에 물건의 첫 칸(맨 윗줄의 맨 왼쪽)이 오도록 놓아요.
  Desk.prototype.spotFor = function (uid, r, c) {
    const first = this.shape(uid)[0];
    return [r - first[0], c - first[1]];
  };

  Desk.prototype.fits = function (uid, r0, c0) {
    return this.shape(uid).every(([dr, dc]) => {
      const r = r0 + dr, c = c0 + dc, k = r + ',' + c;
      return r >= 0 && c >= 0 && r < this.h && c < this.w && !this.blocked.has(k) && this.grid[k] === undefined;
    });
  };

  Desk.prototype.place = function (uid, r0, c0) {
    const p = this.pieces[uid];
    if (p.placed || !this.fits(uid, r0, c0)) return false;
    this.shape(uid).forEach(([dr, dc]) => { this.grid[(r0 + dr) + ',' + (c0 + dc)] = uid; });
    p.placed = [r0, c0];
    return true;
  };

  Desk.prototype.pickUp = function (uid) {
    const p = this.pieces[uid];
    if (!p.placed) return false;
    Object.keys(this.grid).forEach(k => { if (this.grid[k] === uid) delete this.grid[k]; });
    p.placed = null;
    return true;
  };

  Desk.prototype.at = function (r, c) {
    const u = this.grid[r + ',' + c];
    return u === undefined ? null : u;
  };

  Desk.prototype.isBlocked = function (r, c) { return this.blocked.has(r + ',' + c); };

  Desk.prototype.done = function () {
    return this.pieces.every(p => p.placed) &&
      Object.keys(this.grid).length + this.blocked.size === this.w * this.h;
  };

  Desk.prototype.reset = function () {
    this.grid = {};
    this.pieces.forEach(p => { p.placed = null; p.rot = 0; });
  };

  function onEdge(edge, r, c, w, h) {
    return (edge === 'top' && r === 0) || (edge === 'bottom' && r === h - 1) || (edge === 'left' && c === 0) || (edge === 'right' && c === w - 1);
  }

  // 지금 놓인 물건은 그대로 두고, 남은 물건으로 빈칸을 다 채우는 방법을 하나 찾아요(힌트용).
  // rule이 있으면 그 물건이 그 줄에 닿아야 해요. 돌려주는 값:
  //   [{ uid, rot, r, c }, ...] 찾음 / null 지금 상태로는 불가능 / undefined 너무 오래 걸려 모름
  Desk.prototype.solve = function (rule, limit) {
    const w = this.w, h = this.h, max = limit || 200000;
    const filled = new Uint8Array(w * h);
    this.blocked.forEach(k => { const [r, c] = k.split(',').map(Number); filled[r * w + c] = 1; });
    Object.keys(this.grid).forEach(k => { const [r, c] = k.split(',').map(Number); filled[r * w + c] = 1; });
    const left = this.pieces.filter(p => !p.placed);
    let ruleMet = !rule || this.pieces.some(p => p.placed && p.id === rule.item &&
      this.shape(p.uid).some(([dr, dc]) => onEdge(rule.edge, p.placed[0] + dr, p.placed[1] + dc, w, h)));
    // 같은 물건 여러 개는 한 묶음으로 봐서 같은 풀이를 여러 번 찾지 않아요.
    const groups = {};
    left.forEach(p => { (groups[p.id] = groups[p.id] || []).push(p.uid); });
    const ids = Object.keys(groups);
    const shapes = {};
    ids.forEach(id => {
      const seen = {}; shapes[id] = [];
      for (let t = 0; t < 4; t++) {
        const s = rotate(this.items[id].cells, t), key = JSON.stringify(s);
        if (!seen[key]) { seen[key] = 1; shapes[id].push({ rot: t, cells: s }); }
      }
    });
    const used = {}; ids.forEach(id => { used[id] = 0; });
    const out = [];
    let steps = 0, gaveUp = false;
    function go(pos, met) {
      if (++steps > max) { gaveUp = true; return false; }
      while (pos < w * h && filled[pos]) pos++;
      if (pos === w * h) return met;
      const r = (pos / w) | 0, c = pos % w;
      // 조건이 아직 안 지켜졌는데 지킬 방법이 없으면 더 찾지 않아요.
      // 조건 물건이 서랍에 안 남았거나, 맨 윗줄 조건인데 이미 둘째 줄부터 채우는 중이면(이제 놓는 물건은 이 줄 아래에만 놓여요) 불가능.
      if (!met && rule && (!groups[rule.item] || used[rule.item] >= groups[rule.item].length || (rule.edge === 'top' && r > 0))) return false;
      for (const id of ids) {
        if (used[id] >= groups[id].length) continue;
        for (const s of shapes[id]) {
          const r0 = r - s.cells[0][0], c0 = c - s.cells[0][1];
          let ok = true, edge = false;
          for (const [dr, dc] of s.cells) {
            const rr = r0 + dr, cc = c0 + dc;
            if (rr < 0 || cc < 0 || rr >= h || cc >= w || filled[rr * w + cc]) { ok = false; break; }
            if (rule && id === rule.item && onEdge(rule.edge, rr, cc, w, h)) edge = true;
          }
          if (!ok) continue;
          s.cells.forEach(([dr, dc]) => { filled[(r0 + dr) * w + c0 + dc] = 1; });
          out.push({ uid: groups[id][used[id]], rot: s.rot, r: r0, c: c0 });
          used[id]++;
          if (go(pos + 1, met || edge)) return true;
          used[id]--; out.pop();
          s.cells.forEach(([dr, dc]) => { filled[(r0 + dr) * w + c0 + dc] = 0; });
          if (gaveUp) return false;
        }
      }
      return false;
    }
    // 서랍에 남은 물건 칸 수가 빈칸 수와 다르면 바로 불가능
    const need = left.reduce((n, p) => n + this.items[p.id].cells.length, 0);
    let empty = 0; for (let i = 0; i < w * h; i++) if (!filled[i]) empty++;
    if (need !== empty) return null;
    const found = go(0, ruleMet);
    if (found) return out;
    return gaveUp ? undefined : null;
  };

  // 결과 정리 유형 (기획서 1차 5개). stats: { finished: 세 책상 다 했는지, ms: 합계, hints, backs: 놓은 물건을 다시 든 횟수 }
  const TYPES = {
    tomorrow: { name: '내일 정리할 형', line: '오늘은 여기까지. 책상은 내일의 내가 치운다.' },
    hint: { name: '힌트 애용형', line: '모르면 묻는다. 그래서 일이 빨리 끝난다.' },
    knife: { name: '칼정리러', line: '물건을 한 번 놓으면 다시 안 든다. 서랍도 이렇게 정리돼 있을 것 같다.' },
    stubborn: { name: '끝까지 붙잡는 형', line: '힌트를 안 쓰고 버텼다. 퇴근 시간은 조금 넘겼다.' },
    pileup: { name: '일단 올리는 형', line: '일단 다 올려놓고 나중에 옮긴다. 회의록도 이렇게 쓴다.' }
  };
  function resultType(st) {
    let key;
    if (!st.finished) key = 'tomorrow';
    else if (st.hints >= 2) key = 'hint';
    else if (st.backs <= 2 && st.hints <= 1) key = 'knife';
    else if (st.hints === 0 && st.ms >= 5 * 60 * 1000) key = 'stubborn';
    else key = 'pileup';
    return Object.assign({ key }, TYPES[key]);
  }

  // 그날 퍼즐 파일이 없을 때 열 예비 퍼즐. tools/gen_desk.js의 LEVEL, makeSpare와 맞춰야 해요.
  // 예비 k번의 난이도는 1 + (k-1)%5라서, 난이도 L은 L, L+5, ... L+25번(6개)이에요.
  // 난이도 3인 수·토·일은 한 주에 서로 다른 것을, 주가 바뀌면 다음 것을 써서
  // 같은 주 안이나 다음 주 같은 요일에 같은 예비 퍼즐이 나오지 않게 해요.
  const LEVEL = [3, 1, 2, 3, 4, 5, 3];
  const DAYS = ['일', '월', '화', '수', '목', '금', '토'];
  const WEEK = [1, 2, 3, 4, 5, 6, 0]; // 월요일부터
  function spareFor(date) {
    const n = Math.floor(Date.UTC(+date.slice(0, 4), +date.slice(5, 7) - 1, +date.slice(8, 10)) / 86400000);
    const dow = (n + 4) % 7; // 1970-01-01은 목요일
    const week = Math.floor((n + 3) / 7); // 월요일에 바뀌는 주 번호
    const same = WEEK.filter(d => LEVEL[d] === LEVEL[dow]);
    const slot = (week * same.length + same.indexOf(dow)) % 6;
    const k = LEVEL[dow] + 5 * slot;
    return { file: String(k).padStart(2, '0'), level: LEVEL[dow],
      prefix: DAYS[dow] + '요일 ' + (dow === 0 || dow === 6 ? '출근.' : '아침.') + ' ' };
  }
  // 예비 퍼즐을 그날 퍼즐처럼 쓰도록 날짜와 첫 문장을 채워요. 원본은 건드리지 않아요.
  function fromSpare(spare, date) {
    const s = spareFor(date);
    return Object.assign({}, spare, { date, intro: s.prefix + spare.intro, spareFile: s.file });
  }

  const api = { normalize, rotate, onEdge, Desk, resultType, TYPES, spareFor, fromSpare };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.DeskLogic = api;
})(this);
