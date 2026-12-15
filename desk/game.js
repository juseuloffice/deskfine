// 자리 맞추기 화면. 놓기 규칙은 logic.js(DeskLogic)에 있어요.
(function () {
  const STAGE_NAME = { tut: '연습', am: '출근', lunch: '점심', pm: '퇴근' };
  // 처음 하는 사람용 연습 책상. 2칸 x 3줄이라 팜레스트와 달력을 세워야만 들어가요.
  const TUT = { key: 'tut', w: 2, h: 3, blocked: [], pieces: ['palmrest', 'calendar', 'mug'] };
  const TUT_KEY = 'deskfine_desk_tut_done';
  const WHO = { boss: '김부장', ace: '이대리', dev: '이코드', design: '박그림', sales: '최세일', marketer: '강트렌', new: '정신입', realist: '한과장', accounting: '서회계', hr: '하인사', overtime: '박야근', freespirit: '자유영' };
  const EDGE_CHECK = {
    top: (r, c, d) => r === 0, bottom: (r, c, d) => r === d.h - 1,
    left: (r, c, d) => c === 0, right: (r, c, d) => c === d.w - 1
  };
  const $ = id => document.getElementById(id);
  let items = {}, edges = {}, puzzle = null, stages = [], desk = null, stageIdx = 0, sel = null, cell = 48;
  let cellEls = [], drag = null, justDragged = false;
  // 오늘 기록: 단계별 걸린 시간(ms)과 힌트 수. 이 브라우저에 날짜별로 저장해요.
  let rec = { done: {}, acc: {}, hints: {} }, running = null, ticker = null;
  const REAL = k => k !== 'tut';
  const DRAG_START = 8; // 손가락이 이만큼(px) 움직여야 끌기로 봐요. 그보다 적으면 그냥 누르기.
  const cleared = new Set();

  // 받침에 따라 을/를, 이/가
  function josa(word, pair) {
    const ch = word.charCodeAt(word.length - 1);
    const has = ch >= 0xAC00 && ch <= 0xD7A3 && (ch - 0xAC00) % 28 > 0;
    return word + (has ? pair[0] : pair[1]);
  }

  function today() {
    const d = new Date();
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }

  function load() {
    const q = new URLSearchParams(location.search).get('d');
    const want = /^\d{4}-\d{2}-\d{2}$/.test(q || '') ? q : today();
    // 미리보기용 한 장짜리 페이지는 물건과 퍼즐을 window.DESK_DATA로 넣어 둬요.
    if (window.DESK_DATA) {
      window.DESK_DATA.items.items.forEach(it => { items[it.id] = it; });
      edges = window.DESK_DATA.items.rules.edges;
      const all = window.DESK_DATA.puzzles || {};
      puzzle = all[want] || window.DESK_DATA.puzzle; start();
      return Promise.resolve();
    }
    return fetch('items.json').then(r => r.json()).then(data => {
      data.items.forEach(it => { items[it.id] = it; });
      edges = data.rules.edges;
      return fetch('puzzles/' + want + '.json').then(r => r.ok ? r.json() : fetch('puzzles/sample-2026-12-15.json').then(r2 => r2.json()));
    }).then(p => { puzzle = p; start(); })
      .catch(() => { $('intro').textContent = '책상을 불러오지 못했어요. 잠시 뒤에 다시 열어 주세요.'; });
  }

  // 원래 그림(가로 cols, 세로 rows)을 rot번 시계 방향으로 돌려 놓는 CSS
  function artTransform(rows, cols, rot, size) {
    return ['', 'translateX(' + rows * size + 'px) rotate(90deg)', 'translate(' + cols * size + 'px,' + rows * size + 'px) rotate(180deg)', 'translateY(' + cols * size + 'px) rotate(270deg)'][rot];
  }

  function artNode(id, rot, size) {
    const it = items[id];
    const rows = 1 + Math.max(...it.cells.map(c => c[0])), cols = 1 + Math.max(...it.cells.map(c => c[1]));
    const turned = rot % 2 === 1;
    const box = document.createElement('div');
    box.style.width = (turned ? rows : cols) * size + 'px';
    box.style.height = (turned ? cols : rows) * size + 'px';
    const img = new Image();
    img.src = (window.DESK_ART && window.DESK_ART[id]) || 'img/' + id + '.svg'; img.alt = '';
    img.width = cols * size; img.height = rows * size;
    // 그림은 상자 왼쪽 위를 기준으로 돌려요. 서랍(.tray .art)과 책상(.piece) 모두 상자가 기준점이에요.
    img.style.cssText = 'position:absolute;left:0;top:0;max-width:none;transform-origin:0 0;transform:' + (artTransform(rows, cols, rot, size) || 'none');
    box.appendChild(img);
    return box;
  }

  function tutDone() {
    try { return localStorage.getItem(TUT_KEY) === '1'; } catch (e) { return false; }
  }

  function recKey() { return 'deskfine_desk_' + puzzle.date; }
  function loadRec() {
    try { const v = JSON.parse(localStorage.getItem(recKey()) || 'null'); if (v && v.done) rec = Object.assign({ acc: {}, hints: {} }, v); } catch (e) { /* 기록 없이 시작 */ }
    Object.keys(rec.done).forEach(k => cleared.add(k));
  }
  function saveRec() {
    try { localStorage.setItem(recKey(), JSON.stringify(rec)); } catch (e) { /* 저장 못 해도 게임은 그대로 */ }
  }

  // ---- 시간 재기 ----
  // 단계를 열면 재기 시작, 다 채우면 멈춰요. 다른 탭으로 가 있는 동안은 멈춰 둬요.
  function fmt(ms) {
    const t = Math.floor(ms / 1000);
    return Math.floor(t / 60) + ':' + String(t % 60).padStart(2, '0');
  }
  function elapsed(key) {
    return (rec.acc[key] || 0) + (running && running.key === key ? Date.now() - running.since : 0);
  }
  function pauseClock() {
    if (!running) return;
    rec.acc[running.key] = elapsed(running.key);
    running = null;
    saveRec();
  }
  function startClock(key) {
    pauseClock();
    running = { key, since: Date.now() };
    if (!ticker) ticker = setInterval(showClock, 1000);
  }
  function showClock() {
    const key = stages[stageIdx] && stages[stageIdx].key;
    const meta = $('meta');
    if (!key || !REAL(key)) { meta.hidden = true; return; }
    meta.hidden = false;
    const d = rec.done[key];
    $('clock').textContent = d ? '기록 ' + fmt(d.ms) : '시간 ' + fmt(elapsed(key));
    const n = d ? d.hints : (rec.hints[key] || 0);
    $('hintcount').textContent = n ? '힌트 ' + n + '번' : '';
  }

  function start() {
    loadRec();
    $('intro').textContent = puzzle.intro;
    stages = [TUT].concat(puzzle.stages);
    const tabs = $('stages');
    tabs.textContent = '';
    stages.forEach((s, i) => {
      const b = document.createElement('button');
      b.type = 'button'; b.setAttribute('role', 'tab');
      b.textContent = STAGE_NAME[s.key] || s.key;
      b.addEventListener('click', () => openStage(i));
      tabs.appendChild(b);
    });
    // 처음 온 사람은 연습부터, 해 본 사람은 출근 책상부터
    openStage(tutDone() ? 1 : 0);
  }

  function openStage(i) {
    stageIdx = i; sel = null;
    const s = stages[i];
    desk = new DeskLogic.Desk(s, items);
    [...$('stages').children].forEach((b, k) => {
      b.setAttribute('aria-selected', k === i ? 'true' : 'false');
      b.classList.toggle('clear', cleared.has(stages[k].key));
    });
    const rule = $('rule');
    if (s.rule) {
      rule.hidden = false;
      rule.textContent = (WHO[s.rule.who] || '') + ': ' + s.rule.line;
    } else rule.hidden = true;
    $('next').hidden = true;
    pauseClock();
    if (REAL(s.key) && !rec.done[s.key]) startClock(s.key);
    if (s.key === 'tut') coach();
    else if (rec.done[s.key]) say('오늘 이미 정리한 책상이에요. 다시 해도 기록은 그대로예요.');
    else say('물건을 책상으로 끌어다 놓거나, 고른 뒤 칸을 눌러 놓아요.');
    draw();
    showClock();
  }

  // 고른 물건이 지금 방향으로 책상 어딘가에 들어가는지
  function fitsAnywhere(uid) {
    for (let r = 0; r < desk.h; r++) for (let c = 0; c < desk.w; c++) if (desk.fits(uid, r, c)) return true;
    return false;
  }

  // 연습 책상에서만 쓰는 안내. 지금 상태를 보고 다음에 할 일 하나만 알려 줘요.
  function fitsSomeTurn(uid) {
    const p = desk.pieces[uid], keep = p.rot;
    let ok = false;
    for (let k = 0; k < 4 && !ok; k++) { p.rot = k; ok = fitsAnywhere(uid); }
    p.rot = keep;
    return ok;
  }

  function coach() {
    const placed = desk.pieces.filter(p => p.placed).length;
    if (sel !== null && !fitsSomeTurn(sel)) say('남은 자리가 모자라요. 놓은 물건을 눌러 서랍으로 돌려 보내고 다시 놓아 봐요.');
    else if (sel !== null && !fitsAnywhere(sel)) say('이대로는 안 들어가요. 고른 물건을 한 번 더 눌러 돌려요.');
    else if (sel !== null) say('이제 책상으로 끌어다 놓거나 칸을 눌러요. 물건 윗부분이 누른 칸에 와요.');
    else if (!placed) say('연습이에요. 서랍에서 물건 하나를 눌러 골라요.');
    else say('잘했어요. 놓은 물건은 끌어서 옮기거나, 누르면 서랍으로 돌아와요.');
  }

  function fitCell() {
    const avail = Math.min($('game').clientWidth, 560) - 16;
    cell = Math.max(44, Math.min(64, Math.floor(avail / desk.w)));
  }

  function draw() {
    fitCell();
    const b = $('board');
    b.textContent = '';
    b.style.width = desk.w * cell + 'px';
    b.style.height = desk.h * cell + 'px';
    cellEls = [];
    for (let r = 0; r < desk.h; r++) {
      cellEls.push([]);
      for (let c = 0; c < desk.w; c++) {
        const d = document.createElement('div');
        d.className = 'cell' + (desk.isBlocked(r, c) ? ' box' : '');
        d.style.cssText = 'left:' + c * cell + 'px;top:' + r * cell + 'px;width:' + cell + 'px;height:' + cell + 'px';
        b.appendChild(d);
        cellEls[r].push(d);
      }
    }
    desk.pieces.forEach(p => {
      if (!p.placed) return;
      const n = artNode(p.id, p.rot, cell);
      n.className = 'piece';
      n.style.left = p.placed[1] * cell + 'px';
      n.style.top = p.placed[0] * cell + 'px';
      b.appendChild(n);
    });
    drawTray();
    $('turn').disabled = sel === null;
  }

  function drawTray() {
    const t = $('tray');
    t.textContent = '';
    const left = desk.pieces.filter(p => !p.placed);
    if (!left.length) {
      const e = document.createElement('span'); e.className = 'empty'; e.textContent = '서랍이 비었어요.';
      t.appendChild(e); return;
    }
    left.forEach(p => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.setAttribute('aria-pressed', sel === p.uid ? 'true' : 'false');
      btn.setAttribute('aria-label', items[p.id].name + (sel === p.uid ? ', 고름. 한 번 더 누르면 돌려요' : ''));
      const a = artNode(p.id, p.rot, 22); a.className = 'art';
      btn.appendChild(a);
      const label = document.createElement('span'); label.textContent = items[p.id].name;
      btn.appendChild(label);
      btn.addEventListener('pointerdown', e => dragPrepare(e, p.uid, 'tray'));
      btn.addEventListener('click', () => {
        if (justDragged) { justDragged = false; return; }
        if (sel === p.uid) { desk.turn(p.uid); } else { sel = p.uid; }
        if (stages[stageIdx].key === 'tut') coach();
        else say(items[p.id].name + '. 놓을 칸을 눌러요. 한 번 더 누르면 돌려요.');
        draw();
      });
      t.appendChild(btn);
    });
  }

  function say(text, done) {
    const m = $('msg');
    m.textContent = text;
    m.classList.toggle('done', !!done);
  }

  function ruleOk() {
    const rule = stages[stageIdx].rule;
    if (!rule) return true;
    return desk.pieces.some(p => p.id === rule.item && p.placed &&
      desk.shape(p.uid).some(([dr, dc]) => EDGE_CHECK[rule.edge](p.placed[0] + dr, p.placed[1] + dc, desk)));
  }

  function onBoard(e) {
    if (justDragged) { justDragged = false; return; }
    const rect = $('board').getBoundingClientRect();
    const c = Math.floor((e.clientX - rect.left - 3) / cell), r = Math.floor((e.clientY - rect.top - 3) / cell);
    if (r < 0 || c < 0 || r >= desk.h || c >= desk.w) return;
    const here = desk.at(r, c);
    if (here !== null) {
      // 놓인 물건을 누르면 서랍으로 돌아가고, 바로 다시 고른 상태가 돼요.
      desk.pickUp(here); sel = here;
      say(josa(items[desk.pieces[here].id].name, '을를') + ' 다시 집었어요. 다른 칸을 누르거나 돌려 봐요.');
      draw(); return;
    }
    if (desk.isBlocked(r, c)) { say('택배 상자 자리는 비워 둬야 해요.'); return; }
    if (sel === null) { say('먼저 서랍에서 물건을 골라요.'); return; }
    const [r0, c0] = desk.spotFor(sel, r, c);
    if (!desk.place(sel, r0, c0)) { say('여기는 안 들어가요. 돌려 보거나 다른 칸을 눌러요.'); return; }
    sel = null;
    afterPlace();
  }

  function afterPlace() {
    draw();
    if (desk.done()) {
      if (ruleOk()) clear();
      else {
        const rule = stages[stageIdx].rule;
        say('다 채웠는데 ' + josa(items[rule.item].name, '이가') + ' ' + edges[rule.edge] + '에 없어요.');
      }
    } else if (stages[stageIdx].key === 'tut') coach();
    else say('좋아요. 다음 물건을 골라요.');
  }

  // ---- 힌트 ----
  // 지금 놓인 물건은 그대로 두고 풀이를 찾아, 맨 위 왼쪽 빈칸에 들어갈 물건 하나를 알려 줘요.
  // 지금 상태로 안 풀리면 자리를 바꿔야 할 물건을 알려 줘요.
  function showCells(uid, r0, c0, cls) {
    desk.shape(uid).forEach(([dr, dc]) => { const row = cellEls[r0 + dr]; if (row && row[c0 + dc]) row[c0 + dc].classList.add(cls); });
  }

  function hint() {
    if (desk.done()) return;
    const s = stages[stageIdx];
    if (REAL(s.key) && !rec.done[s.key]) { rec.hints[s.key] = (rec.hints[s.key] || 0) + 1; saveRec(); }
    const sol = desk.solve(s.rule);
    if (sol) {
      const x = sol[0], p = desk.pieces[x.uid];
      sel = x.uid; p.rot = x.rot;
      draw(); showClock();
      showCells(x.uid, x.r, x.c, 'hint');
      say(josa(items[p.id].name, '을를') + ' 서랍에 보이는 방향 그대로 분홍 칸에 놓아 봐요.');
      return;
    }
    if (sol === null) {
      // 놓인 물건을 하나씩 빼 보며, 빼면 풀리는 물건을 찾아요.
      const placed = desk.pieces.filter(p => p.placed);
      for (const p of placed) {
        const at = p.placed.slice();
        desk.pickUp(p.uid);
        const ok = desk.solve(s.rule, 50000);
        desk.place(p.uid, at[0], at[1]);
        if (ok) {
          sel = null; draw(); showClock();
          showCells(p.uid, at[0], at[1], 'bad');
          say(josa(items[p.id].name, '이가') + ' 자리를 바꿔야 해요. 끌어서 옮기거나 눌러서 서랍에 넣어요.');
          return;
        }
      }
      draw(); showClock();
      say('놓은 물건 몇 개를 서랍으로 돌려 보내야 풀려요. 처음부터 다시 해도 돼요.');
      return;
    }
    draw(); showClock();
    say('지금은 힌트를 못 찾았어요. 놓은 물건을 하나 빼고 다시 눌러 봐요.');
  }

  // ---- 끌어다 놓기 ----
  // 서랍의 물건이나 책상에 놓인 물건을 손가락(마우스)으로 끌어 책상 칸에 놓아요.
  // 조금만 움직이고 떼면 지금처럼 '누르기'로 처리해요.
  function dragPrepare(e, uid, from) {
    if (e.button !== undefined && e.button !== 0) return;
    drag = { uid, from, pid: e.pointerId, x: e.clientX, y: e.clientY, touch: e.pointerType === 'touch', on: false, ghost: null, spot: null };
    // 놓인 물건을 잡았을 때는 잡은 자리가 물건 안에서 그대로 유지되게 해요.
    if (from === 'board') {
      const p = desk.pieces[uid], rect = boardRect();
      drag.dx = e.clientX - (rect.left + p.placed[1] * cell);
      drag.dy = e.clientY - (rect.top + p.placed[0] * cell);
    }
  }

  function boardRect() {
    const r = $('board').getBoundingClientRect();
    return { left: r.left + 3, top: r.top + 3 }; // 테두리 3px 안쪽이 칸의 시작
  }

  function dragBegin() {
    const p = desk.pieces[drag.uid];
    if (drag.from === 'board') desk.pickUp(drag.uid);
    sel = drag.uid;
    if (drag.from === 'tray') {
      // 서랍에서 꺼낼 때는 물건 첫 칸 가운데를 손가락에 맞추고, 손가락에 가리지 않게 조금 위로 띄워요.
      const [ar, ac] = desk.shape(drag.uid)[0];
      drag.dx = (ac + 0.5) * cell;
      drag.dy = (ar + 0.5) * cell + (drag.touch ? cell * 0.7 : 0);
    }
    drag.on = true;
    // 끄는 동안 손가락 움직임을 계속 받도록 잡아 둬요. 서랍과 책상은 다시 그려도 그대로 남는 요소예요.
    try { $(drag.from === 'board' ? 'board' : 'tray').setPointerCapture(drag.pid); } catch (err) { /* 못 잡아도 window에서 받아요 */ }
    draw();
    const g = artNode(p.id, p.rot, cell);
    g.className = 'ghost';
    document.body.appendChild(g);
    drag.ghost = g;
  }

  function dragMove(e) {
    if (!drag) return;
    if (!drag.on) {
      if (Math.abs(e.clientX - drag.x) + Math.abs(e.clientY - drag.y) < DRAG_START) return;
      dragBegin();
    }
    if (e.cancelable) e.preventDefault();
    const gx = e.clientX - drag.dx, gy = e.clientY - drag.dy;
    drag.ghost.style.left = gx + 'px';
    drag.ghost.style.top = gy + 'px';
    // 그림의 왼쪽 위가 가장 가까운 칸에 놓인다고 보고, 들어가는 자리면 분홍, 아니면 회색으로 보여 줘요.
    const rect = boardRect();
    const r0 = Math.round((gy - rect.top) / cell), c0 = Math.round((gx - rect.left) / cell);
    drag.spot = [r0, c0];
    mark(r0, c0);
  }

  function mark(r0, c0) {
    cellEls.forEach(row => row.forEach(d => { d.classList.remove('hint'); d.classList.remove('bad'); }));
    if (r0 === null) return;
    const shape = desk.shape(drag.uid);
    const inside = shape.some(([dr, dc]) => r0 + dr >= 0 && c0 + dc >= 0 && r0 + dr < desk.h && c0 + dc < desk.w);
    if (!inside) { drag.spot = null; return; }
    const cls = desk.fits(drag.uid, r0, c0) ? 'hint' : 'bad';
    shape.forEach(([dr, dc]) => { const row = cellEls[r0 + dr]; if (row && row[c0 + dc]) row[c0 + dc].classList.add(cls); });
  }

  function dragEnd(e, cancel) {
    if (!drag) return;
    const d = drag;
    drag = null;
    if (!d.on) {
      // 거의 안 움직였으면 누르기예요. 책상 위 물건은 click으로 처리돼요.
      return;
    }
    justDragged = true;
    setTimeout(() => { justDragged = false; }, 400);
    if (d.ghost && d.ghost.parentNode) d.ghost.parentNode.removeChild(d.ghost);
    const name = items[desk.pieces[d.uid].id].name;
    if (!cancel && d.spot && desk.place(d.uid, d.spot[0], d.spot[1])) {
      sel = null;
      afterPlace();
      return;
    }
    // 못 놓으면 서랍으로 돌아가고 고른 상태로 남아요. 돌리기 버튼으로 돌린 뒤 다시 끌면 돼요.
    draw();
    say(d.spot && !cancel ? '여기는 안 들어가요. ' + josa(name, '을를') + ' 돌려 보거나 다른 자리로 끌어 봐요.'
      : josa(name, '을를') + ' 서랍에 넣어 뒀어요. 책상 칸 위에서 손을 떼면 놓여요.');
  }

  $('board').addEventListener('pointerdown', e => {
    const rect = boardRect();
    const c = Math.floor((e.clientX - rect.left) / cell), r = Math.floor((e.clientY - rect.top) / cell);
    if (r < 0 || c < 0 || r >= desk.h || c >= desk.w) return;
    const here = desk.at(r, c);
    if (here !== null) dragPrepare(e, here, 'board');
  });
  window.addEventListener('pointermove', dragMove, { passive: false });
  window.addEventListener('pointerup', e => dragEnd(e, false));
  window.addEventListener('pointercancel', e => dragEnd(e, true));

  function clear() {
    const s = stages[stageIdx], nxt = stages[stageIdx + 1];
    cleared.add(s.key);
    [...$('stages').children][stageIdx].classList.add('clear');
    if (s.key === 'tut') {
      try { localStorage.setItem(TUT_KEY, '1'); } catch (e) { /* 저장 못 해도 게임은 그대로 */ }
      say('연습 끝! 상자 칸만 빼고 빈칸 없이 채우면 한 단계 끝이에요.', true);
    } else if (rec.done[s.key]) {
      say('다시 정리 끝! 기록은 처음 것 ' + fmt(rec.done[s.key].ms) + ' 그대로예요.', true);
    } else {
      pauseClock();
      rec.done[s.key] = { ms: rec.acc[s.key] || 0, hints: rec.hints[s.key] || 0 };
      saveRec();
      const d = rec.done[s.key];
      const keys = ['am', 'lunch', 'pm'];
      if (keys.every(k => rec.done[k])) {
        const total = keys.reduce((n, k) => n + rec.done[k].ms, 0), hints = keys.reduce((n, k) => n + rec.done[k].hints, 0);
        say('오늘 책상 셋 다 정리했어요. 합계 ' + fmt(total) + (hints ? ', 힌트 ' + hints + '번' : ', 힌트 없이') + '.', true);
      } else say(STAGE_NAME[s.key] + ' 책상 정리 끝! ' + fmt(d.ms) + (d.hints ? ', 힌트 ' + d.hints + '번' : ''), true);
      showClock();
    }
    if (nxt) {
      $('next').textContent = STAGE_NAME[nxt.key] + ' 책상으로';
      $('next').hidden = false;
    }
  }

  $('board').addEventListener('click', onBoard);
  $('turn').addEventListener('click', () => {
    if (sel === null) return;
    desk.turn(sel);
    if (stages[stageIdx].key === 'tut') coach();
    draw();
  });
  $('reset').addEventListener('click', () => {
    desk.reset(); sel = null; $('next').hidden = true;
    if (stages[stageIdx].key === 'tut') coach(); else say('처음부터 다시 해요.');
    draw();
  });
  $('next').addEventListener('click', () => { if (stageIdx + 1 < stages.length) openStage(stageIdx + 1); });
  $('hint').addEventListener('click', hint);
  document.addEventListener && document.addEventListener('visibilitychange', () => {
    const k = stages[stageIdx] && stages[stageIdx].key;
    if (document.hidden) pauseClock();
    else if (k && REAL(k) && !rec.done[k]) startClock(k);
  });
  let rt;
  window.addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(() => desk && draw(), 150); });
  load();
})();
