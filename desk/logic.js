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

  const api = { normalize, rotate, Desk };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.DeskLogic = api;
})(this);
