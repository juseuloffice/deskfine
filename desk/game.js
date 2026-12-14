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
      puzzle = window.DESK_DATA.puzzle; start();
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

  function start() {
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
    if (s.key === 'tut') coach();
    else say('서랍에서 물건을 고르고, 책상 칸을 눌러 놓아요.');
    draw();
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
    else if (sel !== null) say('이제 책상 칸을 눌러요. 물건 윗부분이 누른 칸에 와요.');
    else if (!placed) say('연습이에요. 서랍에서 물건 하나를 눌러 골라요.');
    else say('잘했어요. 놓은 물건을 누르면 서랍으로 돌아와요. 남은 물건도 놓아 봐요.');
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
    for (let r = 0; r < desk.h; r++) for (let c = 0; c < desk.w; c++) {
      const d = document.createElement('div');
      d.className = 'cell' + (desk.isBlocked(r, c) ? ' box' : '');
      d.style.cssText = 'left:' + c * cell + 'px;top:' + r * cell + 'px;width:' + cell + 'px;height:' + cell + 'px';
      b.appendChild(d);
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
      btn.addEventListener('click', () => {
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

  function clear() {
    const s = stages[stageIdx], nxt = stages[stageIdx + 1];
    cleared.add(s.key);
    [...$('stages').children][stageIdx].classList.add('clear');
    if (s.key === 'tut') {
      try { localStorage.setItem(TUT_KEY, '1'); } catch (e) { /* 저장 못 해도 게임은 그대로 */ }
      say('연습 끝! 상자 칸만 빼고 빈칸 없이 채우면 한 단계 끝이에요.', true);
    } else say(STAGE_NAME[s.key] + ' 책상 정리 끝!', true);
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
  let rt;
  window.addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(() => desk && draw(), 150); });
  load();
})();
