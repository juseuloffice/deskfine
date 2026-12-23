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
  let items = {}, edges = {}, puzzle = null, stages = [], desk = null, stageIdx = 0, sel = null, cell = 48, finished = false;
  let cellEls = [], drag = null, justDragged = false;
  // 오늘 기록: 단계별 걸린 시간(ms)과 힌트 수. 이 브라우저에 날짜별로 저장해요.
  let rec = { done: {}, acc: {}, hints: {}, backs: {}, layout: {} }, running = null, ticker = null;
  let links = {};
  const KEYS = ['am', 'lunch', 'pm'];
  const SITE = 'https://www.deskfine.com/desk/';
  // 연속 참여: 이 브라우저에만 저장해요. 서버로는 아무것도 보내지 않아요.
  const STREAK_KEY = 'deskfine_desk_streak';
  const REAL = k => k !== 'tut';
  // GA4: 태그가 없으면 조용히 넘어가요.
  function track(ev, p) { try { if (window.gtag) window.gtag('event', ev, p); } catch (e) { /* 태그 없음 */ } }
  const DRAG_START = 8; // 손가락이 이만큼(px) 움직여야 끌기로 봐요. 그보다 적으면 그냥 누르기.
  const cleared = new Set();
  // 닉네임 순위표는 오늘의 퍼즐을 이 기기에서 시작할 때만 써요.
  // ?d=오늘(공유 주소)은 퍼즐 날짜가 오늘이라 허용, 지난 날짜(?d=어제)와 연습 책상(window.DESK_DATA)은 제외
  let lbStarting = false, lbtopCard = null, lbtopOpen = false;
  function lbOn() {
    return !window.DESK_DATA && !!puzzle && puzzle.date === today() && !!(window.DeskLB && DeskLB.enabled);
  }
  if (window.DeskLB && DeskLB.setTracker) DeskLB.setTracker(track);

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
      links = window.DESK_DATA.links || {};
      const all = window.DESK_DATA.puzzles || {}, spares = window.DESK_DATA.spares || {};
      const sp = spares[DeskLogic.spareFor(want).file];
      puzzle = all[want] || (sp ? DeskLogic.fromSpare(sp, want) : window.DESK_DATA.puzzle); start();
      return Promise.resolve();
    }
    return fetch('items.json').then(r => r.json()).then(data => {
      data.items.forEach(it => { items[it.id] = it; });
      edges = data.rules.edges;
      fetch('../links.json').then(r => r.json()).then(l => { links = l; }).catch(() => { /* 링크 없이도 결과는 보여요 */ });
      // 그날 파일이 없으면 요일 난이도에 맞는 예비 퍼즐, 그것도 없으면 견본을 열어요.
      const sample = () => fetch('puzzles/sample-2026-12-15.json').then(r => r.json());
      const spare = () => fetch('puzzles/spare/' + DeskLogic.spareFor(want).file + '.json')
        .then(r => r.ok ? r.json().then(sp => DeskLogic.fromSpare(sp, want)) : sample()).catch(sample);
      return fetch('puzzles/' + want + '.json').then(r => r.ok ? r.json() : spare(), spare);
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
    try { const v = JSON.parse(localStorage.getItem(recKey()) || 'null'); if (v && v.done) rec = Object.assign({ acc: {}, hints: {}, backs: {}, layout: {} }, v); } catch (e) { /* 기록 없이 시작 */ }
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
    // 순위표 판 시작: 이 퍼즐의 첫 실제 단계를 시작할 때 한 번만 시작해요.
    // 단계 탭을 옮기거나 돌아올 때도 startClock이 불리므로 rec.lbRound가 비어 있을 때만 불러요.
    if (REAL(key) && !rec.done[key] && !rec.lbRound && !lbStarting && lbOn()) lbStartRound();
  }
  function lbStartRound() {
    lbStarting = true;
    try {
      DeskLB.start('desk').then(id => {
        lbStarting = false;
        if (id && !rec.lbRound) { rec.lbRound = id; saveRec(); }
      }, () => { lbStarting = false; });
    } catch (e) { lbStarting = false; }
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
    updateStreakBadge();
    initLbTop();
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
    finished = false;
    pauseClock();
    if (REAL(s.key) && !rec.done[s.key]) startClock(s.key);
    if (s.key === 'tut') coach();
    else if (rec.done[s.key]) say('오늘 이미 정리한 책상이에요. 다시 해도 기록은 그대로예요.');
    else say('물건을 책상으로 끌어다 놓거나 고른 뒤 칸을 눌러 놓아요.');
    draw();
    showClock();
    updateEnd();
  }

  function updateEnd() {
    const n = KEYS.filter(k => rec.done[k]).length;
    $('resbtn').hidden = n < 3;
    $('quit').hidden = n === 0 || n === 3;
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
    else say('잘했어요. 놓은 물건은 끌어서 옮기거나 누르면 서랍으로 돌아와요.');
  }

  function fitCell() {
    const avail = Math.min($('game').clientWidth, 560) - 16;
    // 360px 폰에서 7칸 책상이 그림자까지 화면 안에 들어오게 최소 36px로 둬요.
    cell = Math.max(36, Math.min(64, Math.floor(avail / desk.w)));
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
    // 끝낸 책상에서 물건을 다시 빼면 끝 화면을 접고 원래 버튼들을 다시 보여 줘요.
    if (finished && !desk.done()) { finished = false; $('next').hidden = true; }
    $('play').classList.toggle('fin', finished);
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
      desk.pickUp(here); sel = here; countBack();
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

  // 놓은 물건을 다시 든 횟수(결과 유형에 써요)
  function countBack() {
    const k = stages[stageIdx].key;
    if (REAL(k) && !rec.done[k]) { rec.backs[k] = (rec.backs[k] || 0) + 1; saveRec(); }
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

  // ---- 결과 화면 ----
  function stats() {
    const done = KEYS.filter(k => rec.done[k]);
    return {
      finished: done.length === 3,
      ms: done.reduce((n, k) => n + rec.done[k].ms, 0),
      hints: KEYS.reduce((n, k) => n + (rec.done[k] ? rec.done[k].hints : (rec.hints[k] || 0)), 0),
      backs: KEYS.reduce((n, k) => n + (rec.done[k] ? (rec.done[k].backs || 0) : (rec.backs[k] || 0)), 0)
    };
  }

  function dayBefore(iso) {
    const [y, m, d] = iso.split('-').map(Number);
    const t = new Date(Date.UTC(y, m - 1, d));
    t.setUTCDate(t.getUTCDate() - 1);
    return t.toISOString().slice(0, 10);
  }

  function readStreak() {
    try {
      const v = JSON.parse(localStorage.getItem(STREAK_KEY) || 'null');
      if (v && typeof v.last === 'string' && typeof v.count === 'number' && v.count > 0) return v;
    } catch (e) { /* 저장값이 깨져 있으면 새로 시작해요 */ }
    return { last: '', count: 0 };
  }

  // 오늘 퍼즐 날짜 기준으로 연속 일수를 셉니다. 하루를 건너뛰면 1부터 다시 세요.
  function markStreak() {
    const pdate = puzzle && puzzle.date;
    if (!pdate || pdate !== today()) return readStreak();
    const st = readStreak();
    if (st.last === pdate) return st;
    const count = st.last === dayBefore(pdate) ? st.count + 1 : 1;
    const next = { last: pdate, count };
    try { localStorage.setItem(STREAK_KEY, JSON.stringify(next)); } catch (e) { /* 저장 못 해도 게임은 그대로 */ }
    return next;
  }

  function updateStreakBadge() {
    const el2 = $('streak');
    if (!el2) return;
    const st = readStreak();
    if (puzzle && st.last === puzzle.date && st.count >= 2) {
      el2.textContent = '🔥 ' + st.count + '일 연속 참여 중';
      el2.hidden = false;
    } else {
      el2.textContent = '';
      el2.hidden = true;
    }
  }

  // ---- 순위표: 첫 화면 오늘의 1위 + 순위 보기 ----
  function initLbTop() {
    const bar = $('lbtop'), wrap = $('lbtopboard');
    if (!bar || !wrap || !lbOn()) return;
    loadLbTop();
  }
  function loadLbTop() {
    const bar = $('lbtop');
    if (!bar || !lbOn()) return;
    DeskLB.list('desk', DeskLB.currentPeriod('desk'), 1).then(d => {
      const top = d && d.rows && d.rows[0];
      if (!top) { bar.hidden = true; return; }
      bar.textContent = '';
      bar.appendChild(el('span', 'lbtop-text', '오늘의 1위 ' + top.nick + ' · ' + DeskLB.fmtTime(top.ms)));
      const b = el('button', 'lbtop-btn', lbtopOpen ? '순위 닫기' : '순위 보기');
      b.type = 'button';
      b.addEventListener('click', toggleLbTop);
      bar.appendChild(b);
      bar.hidden = false;
    }).catch(() => { bar.hidden = true; }); // 못 불러와도 게임은 그대로
  }
  function toggleLbTop() {
    const bar = $('lbtop'), wrap = $('lbtopboard');
    if (!wrap) return;
    lbtopOpen = !lbtopOpen;
    if (lbtopOpen) {
      if (!lbtopCard) lbtopCard = DeskLB.card(wrap, { game: 'desk', viewOnly: true });
      else lbtopCard.load(true);
      wrap.hidden = false;
      if (lbtopCard && lbtopCard.el && lbtopCard.el.scrollIntoView) lbtopCard.el.scrollIntoView({ block: 'nearest' });
    } else {
      wrap.hidden = true;
    }
    const btn = bar && bar.querySelector ? bar.querySelector('.lbtop-btn') : null;
    if (btn) btn.textContent = lbtopOpen ? '순위 닫기' : '순위 보기';
  }
  // 순위표를 불러올 때마다 오늘 탭의 내 기록을 rec에 기억해 공유 문구 '오늘 {r}위'에 써요.
  function onLbLoad(d, periodKey) {
    if (!d || !lbOn()) return;
    if (periodKey !== DeskLB.currentPeriod('desk')) return;
    if (d.my_row) {
      const r = d.my_row.rank;
      if (!rec.lb || rec.lb.rank !== r || rec.lb.total !== d.total) { rec.lb = { rank: r, total: d.total }; saveRec(); }
    } else if (rec.lb) { delete rec.lb; saveRec(); }
    loadLbTop();
  }

  function dateLabel() {
    const [y, m, d] = puzzle.date.split('-').map(Number);
    const dow = '일월화수목금토'[new Date(Date.UTC(y, m - 1, d)).getUTCDay()];
    return { long: m + '월 ' + d + '일 ' + dow + '요일', short: m + '/' + d };
  }

  function timesLine() {
    return KEYS.map(k => STAGE_NAME[k] + ' ' + (rec.done[k] ? fmt(rec.done[k].ms) : '못 함')).join(' ');
  }

  // 결과 그림에 쓸 책상: 퇴근 책상을 끝냈으면 퇴근, 아니면 마지막으로 끝낸 책상
  function shownStage() {
    const k = ['pm', 'lunch', 'am'].find(x => rec.done[x] && rec.layout[x]);
    return k ? { stage: stages.find(s => s.key === k), layout: rec.layout[k] } : null;
  }

  function el(tag, cls, text) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined) e.textContent = text;
    return e;
  }

  function miniDesk(stage, layout, size) {
    const b = el('div', 'board mini');
    b.style.width = stage.w * size + 'px'; b.style.height = stage.h * size + 'px';
    (stage.blocked || []).forEach(([r, c]) => {
      const d = el('div', 'cell box');
      d.style.cssText = 'left:' + c * size + 'px;top:' + r * size + 'px;width:' + size + 'px;height:' + size + 'px';
      b.appendChild(d);
    });
    layout.forEach(p => {
      const n = artNode(p.id, p.rot, size); n.className = 'piece';
      n.style.left = p.c * size + 'px'; n.style.top = p.r * size + 'px';
      b.appendChild(n);
    });
    return b;
  }

  // ---- 결과 아래 광고 한 칸 ----
  // AdSense에서 만든 디스플레이 광고 단위의 번호(data-ad-slot)를 AD_SLOT에 넣으면 나와요.
  // 비어 있거나 미리보기 페이지면 자리를 숨겨요. 버튼과 붙지 않게 위에 여백을 둬요(game.css .adslot).
  const AD_CLIENT = 'ca-pub-3280019622538809';
  const AD_SLOT = '';
  let adEl = null;
  function adBox() {
    if (adEl) return adEl; // 결과를 다시 열어도 같은 칸을 써요(광고를 두 번 부르면 오류가 나요)
    adEl = el('div', 'adslot');
    if (!AD_SLOT || window.DESK_DATA) { adEl.hidden = true; return adEl; }
    adEl.appendChild(el('span', 'adlabel', '광고'));
    const ins = document.createElement('ins');
    ins.className = 'adsbygoogle';
    ins.style.display = 'block';
    ins.setAttribute('data-ad-client', AD_CLIENT);
    ins.setAttribute('data-ad-slot', AD_SLOT);
    ins.setAttribute('data-ad-format', 'auto');
    ins.setAttribute('data-full-width-responsive', 'true');
    adEl.appendChild(ins);
    setTimeout(() => { try { (window.adsbygoogle = window.adsbygoogle || []).push({}); } catch (err) { adEl.hidden = true; } }, 0);
    return adEl;
  }

  function showResult() {
    pauseClock();
    const st = stats(), ty = DeskLogic.resultType(st), dl = dateLabel();
    const box = $('result');
    box.textContent = '';
    box.appendChild(el('p', 'rdate', dl.long + ' 자리 맞추기'));
    box.appendChild(el('h2', 'rtype', ty.name));
    box.appendChild(el('p', 'rline', ty.line));
    const times = el('div', 'rtimes');
    KEYS.forEach(k => {
      const c = el('div', 'rcell' + (rec.done[k] ? '' : ' miss'));
      c.appendChild(el('span', '', STAGE_NAME[k]));
      c.appendChild(el('b', '', rec.done[k] ? fmt(rec.done[k].ms) : '못 함'));
      times.appendChild(c);
    });
    if (st.finished) {
      const c = el('div', 'rcell total');
      c.appendChild(el('span', '', '합계')); c.appendChild(el('b', '', fmt(st.ms)));
      times.appendChild(c);
    }
    box.appendChild(times);
    box.appendChild(el('p', 'rsub', '힌트 ' + st.hints + '번, 놓은 물건 다시 든 횟수 ' + st.backs + '번'));
    const sh = shownStage();
    if (sh) {
      const size = Math.max(28, Math.min(44, Math.floor((Math.min($('game').clientWidth, 560) - 40) / sh.stage.w)));
      const wrap = el('div', 'boardwrap'); wrap.appendChild(miniDesk(sh.stage, sh.layout, size));
      box.appendChild(wrap);
    }
    const share = el('div', 'tools rshare');
    const b1 = el('button', 'go', '결과 이미지 공유'); b1.type = 'button'; b1.id = 'shimg';
    const b2 = el('button', '', '기록 보내기'); b2.type = 'button'; b2.id = 'shtxt';
    b1.addEventListener('click', () => shareImage(b1));
    b2.addEventListener('click', () => shareText(b2));
    share.appendChild(b1); share.appendChild(b2);
    box.appendChild(share);
    // 3단계를 다 끝냈고 오늘 퍼즐이면 순위표 등록 카드 + [오늘]/[어제] 순위
    if (st.finished && lbOn()) {
      try {
        DeskLB.card(box, { game: 'desk', round: rec.lbRound || null, result: { ms: st.ms, hints: st.hints }, onLoad: onLbLoad });
      } catch (e) { /* 순위표가 실패해도 결과 화면은 그대로 */ }
    }
    // 오늘 퍼즐에 나온 물건 중 상점에 있는 것
    const seen = new Set();
    const shop = [];
    puzzle.stages.forEach(s => s.pieces.forEach(id => {
      const it = items[id];
      if (seen.has(id) || !it || !it.link || !links[it.link]) return;
      seen.add(id); shop.push(it);
    }));
    if (shop.length) {
      box.appendChild(el('h3', 'rh', '오늘 책상에 올라간 물건'));
      const ul = el('ul', 'ritems');
      shop.forEach(it => {
        const li = el('li'), a = el('a', '', it.link);
        a.href = links[it.link]; a.target = '_blank'; a.rel = 'sponsored noopener';
        const art = artNode(it.id, 0, 22); art.className = 'art';
        a.insertBefore ? a.insertBefore(art, a.firstChild) : a.appendChild(art);
        li.appendChild(a); ul.appendChild(li);
      });
      box.appendChild(ul);
      box.appendChild(el('p', 'disc', '이 포스팅은 쿠팡 파트너스 활동의 일환으로, 이에 따른 일정액의 수수료를 제공받습니다.'));
    }
    const more = el('div', 'tools rmore');
    const g = el('a', 'btn', '직장인 생존기도 해보기'); g.href = '../game.html';
    const e = el('a', 'btn alt', '부장님 몰래 칼퇴하기'); e.href = '../escape.html';
    const back = el('button', 'alt', '책상으로 돌아가기'); back.type = 'button';
    back.addEventListener('click', () => { box.hidden = true; $('play').hidden = false; });
    more.appendChild(g); more.appendChild(e); more.appendChild(back);
    box.appendChild(more);
    box.appendChild(adBox());
    $('play').hidden = true;
    box.hidden = false;
    if (box.scrollIntoView) box.scrollIntoView({ block: 'start' });
  }

  function shareText(btn) {
    const ty = DeskLogic.resultType(stats()), url = SITE + '?d=' + puzzle.date;
    const rankLine = (lbOn() && rec.lb && rec.lb.rank) ? '\n오늘 ' + rec.lb.rank + '위' : '';
    const text = 'deskfine 자리 맞추기 ' + dateLabel().short + '\n' + timesLine() + '\n' + ty.name + rankLine + '\n같은 책상으로 도전해 봐요';
    const old = btn.textContent;
    const done = t => { btn.textContent = t; setTimeout(() => { btn.textContent = old; }, 2500); };
    Promise.resolve().then(() => {
      if (navigator.share) {
        return navigator.share({ title: '자리 맞추기', text, url }).then(() => {
          track('share', { game: 'desk', method: 'web_share', content_type: 'desk_result', item_id: 'desk' });
          return true;
        });
      }
      return false;
    }).catch(err => (err && err.name === 'AbortError') ? true : false).then(shared => {
      if (shared) return;
      const all = text + '\n' + url;
      (navigator.clipboard ? navigator.clipboard.writeText(all) : Promise.reject())
        .then(() => {
          track('share', { game: 'desk', method: 'clipboard', content_type: 'desk_result', item_id: 'desk' });
          done('기록을 복사했어요');
        }, () => done('복사가 안 돼요. 화면을 캡처해 주세요'));
    });
  }

  // 결과 이미지: 생존기 결과 공유와 같은 방식(캔버스 → 파일 공유, 안 되면 저장)
  function loadImg(src) {
    return new Promise(res => { const i = new Image(); i.onload = () => res(i); i.onerror = () => res(null); i.src = src; });
  }
  function rr(g, x, y, w, h, r) { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); }
  function wrapText(g, t, x, y, mw, lh) {
    let line = '';
    for (const ch of t) { const tt = line + ch; if (g.measureText(tt).width > mw && line) { g.fillText(line, x, y); y += lh; line = ch; } else line = tt; }
    g.fillText(line, x, y); return y + lh;
  }

  function resultCanvas() {
    const st = stats(), ty = DeskLogic.resultType(st), dl = dateLabel(), sh = shownStage();
    const W = 720, H = 1080, c = document.createElement('canvas');
    c.width = W; c.height = H;
    const g = c.getContext('2d'), F = '"맑은 고딕","Malgun Gothic",sans-serif', INK = '#1d1d1f';
    g.fillStyle = '#eccf56'; g.fillRect(0, 0, W, H);
    g.fillStyle = INK; rr(g, 38, 38, W - 68, H - 68, 26); g.fill();
    g.fillStyle = '#fff'; rr(g, 30, 30, W - 68, H - 68, 26); g.fill(); g.lineWidth = 5; g.strokeStyle = INK; g.stroke();
    g.textAlign = 'center'; g.fillStyle = INK;
    g.font = '900 46px ' + F; g.fillText('자리 맞추기', W / 2, 108);
    g.font = '700 24px ' + F; g.fillStyle = '#555'; g.fillText(dl.long, W / 2, 148);
    let y = 180;
    const jobs = [];
    if (sh) {
      const S = Math.floor(Math.min(500 / sh.stage.w, 460 / sh.stage.h));
      const bw = sh.stage.w * S, bh = sh.stage.h * S, x0 = (W - bw) / 2;
      g.fillStyle = INK; rr(g, x0 + 3, y + 7, bw + 6, bh + 6, 12); g.fill();
      g.fillStyle = '#fbf0c4'; rr(g, x0 - 3, y + 1, bw + 6, bh + 6, 12); g.fill(); g.lineWidth = 4; g.stroke();
      const top = y + 4;
      g.strokeStyle = '#e6d58f'; g.lineWidth = 1;
      for (let r = 0; r < sh.stage.h; r++) for (let cc = 0; cc < sh.stage.w; cc++) g.strokeRect(x0 + cc * S, top + r * S, S, S);
      (sh.stage.blocked || []).forEach(([r, cc]) => {
        g.fillStyle = '#c89b63'; rr(g, x0 + cc * S + 2, top + r * S + 2, S - 4, S - 4, 6); g.fill();
        g.fillStyle = '#e9c58f'; g.fillRect(x0 + cc * S + S * 0.44, top + r * S + 2, S * 0.12, S - 4);
        g.strokeStyle = INK; g.lineWidth = 3; rr(g, x0 + cc * S + 2, top + r * S + 2, S - 4, S - 4, 6); g.stroke();
      });
      sh.layout.forEach(p => {
        const it = items[p.id];
        const rows = 1 + Math.max(...it.cells.map(q => q[0])), cols = 1 + Math.max(...it.cells.map(q => q[1]));
        jobs.push(loadImg((window.DESK_ART && window.DESK_ART[p.id]) || 'img/' + p.id + '.svg').then(img => ({ img, rows, cols, rot: p.rot, x: x0 + p.c * S, y: top + p.r * S })));
      });
      y = top + bh + 64;
      return Promise.all(jobs).then(list => {
        g.shadowColor = INK; g.shadowOffsetX = 4; g.shadowOffsetY = 4; g.shadowBlur = 0;
        list.forEach(a => {
          if (!a.img) return;
          g.save(); g.translate(a.x, a.y);
          if (a.rot === 1) { g.translate(a.rows * S, 0); g.rotate(Math.PI / 2); }
          else if (a.rot === 2) { g.translate(a.cols * S, a.rows * S); g.rotate(Math.PI); }
          else if (a.rot === 3) { g.translate(0, a.cols * S); g.rotate(-Math.PI / 2); }
          g.drawImage(a.img, 0, 0, a.cols * S, a.rows * S);
          g.restore();
        });
        g.shadowColor = 'transparent';
        return finish(y);
      });
    }
    return Promise.resolve(finish(y + 20));

    function finish(yy) {
      g.textAlign = 'center'; g.fillStyle = INK;
      g.font = '900 44px ' + F; g.fillText(ty.name, W / 2, yy);
      g.font = '600 24px ' + F; g.fillStyle = '#444';
      yy = wrapText(g, ty.line, W / 2, yy + 44, W - 160, 34);
      g.fillStyle = INK; g.font = '800 28px ' + F; g.fillText(timesLine(), W / 2, yy + 14);
      if (st.finished) { g.font = '700 22px ' + F; g.fillStyle = '#555'; g.fillText('합계 ' + fmt(st.ms) + ', 힌트 ' + st.hints + '번', W / 2, yy + 52); }
      g.fillStyle = '#777'; g.font = '700 20px ' + F; g.fillText('같은 책상으로 도전: deskfine.com/desk', W / 2, H - 70);
      return c;
    }
  }

  function shareImage(btn) {
    const old = btn.textContent;
    const back = t => { btn.textContent = t; setTimeout(() => { btn.textContent = old; }, 2500); };
    btn.textContent = '이미지 만드는 중...';
    resultCanvas().then(c => new Promise(r => c.toBlob(r, 'image/png'))).then(blob => {
      const name = '자리맞추기_' + puzzle.date + '.png';
      const file = new File([blob], name, { type: 'image/png' });
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        return navigator.share({ files: [file], title: '자리 맞추기', text: '오늘 책상 정리 결과예요' }).then(() => {
          track('share', { game: 'desk', method: 'web_share', content_type: 'desk_image', item_id: 'desk' });
          back(old);
        }, () => back(old));
      }
      // 공유가 안 되는 화면은 저장. 미리보기 페이지에서는 Claude 저장 기능을 써요.
      const cl = window.claude && window.claude.use ? Promise.resolve().then(() => window.claude.use('downloads')).catch(() => null) : Promise.resolve(null);
      return cl.then(dl => {
        if (dl) return dl.save({ filename: name, data: blob }).then(() => back('이미지를 저장했어요'), () => back('저장이 취소됐어요'));
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob); a.download = name;
        document.body.appendChild(a); a.click(); a.remove();
        back('이미지를 저장했어요');
      });
    }).catch(() => back('이미지를 못 만들었어요. 화면을 캡처해 주세요'));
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
    if (drag.from === 'board') { desk.pickUp(drag.uid); countBack(); }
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
      rec.done[s.key] = { ms: rec.acc[s.key] || 0, hints: rec.hints[s.key] || 0, backs: rec.backs[s.key] || 0 };
      rec.layout[s.key] = desk.pieces.map(p => ({ id: p.id, rot: p.rot, r: p.placed[0], c: p.placed[1] }));
      saveRec();
      markStreak();
      updateStreakBadge();
      updateEnd();
      const d = rec.done[s.key];
      const keys = ['am', 'lunch', 'pm'];
      track('game_finish', {
        game: 'desk', stage: s.key, seconds: +(d.ms / 1000).toFixed(1), hints: d.hints,
        daily_done: keys.every(k2 => rec.done[k2])
      });
      if (keys.every(k => rec.done[k])) {
        const total = keys.reduce((n, k) => n + rec.done[k].ms, 0), hints = keys.reduce((n, k) => n + rec.done[k].hints, 0);
        say('오늘 책상 셋 다 정리했어요. 합계 ' + fmt(total) + (hints ? ', 힌트 ' + hints + '번' : ', 힌트 없이') + '.', true);
        setTimeout(() => showResult(), 900);
      } else say(STAGE_NAME[s.key] + ' 책상 정리 끝! ' + fmt(d.ms) + (d.hints ? ', 힌트 ' + d.hints + '번' : ''), true);
      showClock();
    }
    finished = true;
    $('play').classList.toggle('fin', true);
    if (nxt) {
      $('next').textContent = STAGE_NAME[nxt.key] + ' 책상으로 →';
      $('next').hidden = false;
    }
    showNext(nxt ? $('next') : $('resbtn'));
  }

  // 끝난 뒤 다음 버튼이 화면 가운데 오게 내려 줘요.
  function showNext(btn) {
    if (!btn || btn.hidden || !btn.scrollIntoView) return;
    const calm = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    setTimeout(() => {
      btn.scrollIntoView({ block: 'center', behavior: calm ? 'auto' : 'smooth' });
      if (btn.focus) btn.focus({ preventScroll: true });
    }, 120);
  }

  $('board').addEventListener('click', onBoard);
  $('turn').addEventListener('click', () => {
    if (sel === null) return;
    desk.turn(sel);
    if (stages[stageIdx].key === 'tut') coach();
    draw();
  });
  $('reset').addEventListener('click', () => {
    desk.reset(); sel = null; $('next').hidden = true; finished = false;
    if (stages[stageIdx].key === 'tut') coach(); else say('처음부터 다시 해요.');
    draw();
  });
  $('next').addEventListener('click', () => { if (stageIdx + 1 < stages.length) openStage(stageIdx + 1); });
  $('hint').addEventListener('click', hint);
  $('resbtn').addEventListener('click', () => showResult());
  $('quit').addEventListener('click', () => showResult());
  document.addEventListener && document.addEventListener('visibilitychange', () => {
    const k = stages[stageIdx] && stages[stageIdx].key;
    if (document.hidden) pauseClock();
    else if (k && REAL(k) && !rec.done[k]) startClock(k);
  });
  let rt;
  window.addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(() => desk && draw(), 150); });
  load();
})();
