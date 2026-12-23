/* deskfine 닉네임 순위표 공통 스크립트
 * - config.js의 DESKFINE.LEADERBOARD가 true일 때만 동작해요. (supabase_leaderboard.sql 실행 전에는 false라 UI가 안 보여요)
 * - 기기 구분용 임의 값(client_id)은 브라우저(localStorage 'deskfine_cid')에만 두고, 순위 목록 응답에는 돌아오지 않아요.
 * - 게임 화면(PR 2)에서 window.DeskLB를 호출해 씁니다.
 *     DeskLB.start('desk')                         판 시작 -> round id (Promise)
 *     DeskLB.submit({round, nick, score, ms, hints, pairs})   기록 등록
 *     DeskLB.list('desk', '2026-12-23', 10)        순위 목록
 *     DeskLB.report(scoreId)                       닉네임 신고
 *     DeskLB.rename('desk', '2026-12-23', nick)    신고로 숨겨진 기록 닉네임 다시 등록
 *     DeskLB.card(el, { game:'desk', round, result:{ ms, hints } })   결과 화면 등록 카드 + 순위 목록
 *     DeskLB.card(el, { game:'desk', viewOnly:true })                 등록 칸 없이 순위 목록만 (첫 화면 '순위 보기')
 *     DeskLB.card(el, { ..., onLoad: fn })         목록을 불러올 때마다 fn(data, periodKey) 호출
 *     DeskLB.setTracker(fn)                        GA4 연결: fn('lb_view'|'lb_submit'|'lb_report', params)
 *   짝맞추기는 result:{ score, ms, pairs }, round는 startGame에서 받아 둔 값.
 *   같은 round는 한 번만 쓰이고, 응답이 유실돼 같은 round로 다시 보내면 서버가 이미 저장된 결과를 그대로 돌려줘요.
 */
(function () {
  'use strict';

  var C = window.DESKFINE || {};
  var URL = String(C.SUPABASE_URL || '').replace(/\/$/, '');
  var KEY = String(C.SUPABASE_KEY || '');
  var ON = C.LEADERBOARD === true && !!URL && !!KEY;

  var CID_KEY = 'deskfine_cid';
  var NICK_KEY = 'deskfine_lb_nick';

  var L = String((document.documentElement && document.documentElement.lang) || 'ko').slice(0, 2).toLowerCase();
  if (L !== 'ko' && L !== 'en' && L !== 'ja') L = 'ko';

  // ---------- 문구 (ko / en / ja) ----------
  var T = {
    ko: {
      title: '순위표',
      submit: '순위표에 올리기',
      resubmit: '다시 등록',
      nick_hint: '닉네임 (최대 12자)',
      rank_day: '오늘 {n}명 중 {r}위예요',
      rank_week: '이번 주 {n}명 중 {r}위예요',
      kept_best: '이번 주 최고 기록 {v}이 그대로 남아요',
      already: '오늘은 이미 등록했어요',
      tabs_today: '오늘',
      tabs_yesterday: '어제',
      tabs_week: '이번 주',
      tabs_lastweek: '지난주',
      empty: '아직 아무도 없어요. 첫 기록을 남겨 보세요.',
      bad_nick: '쓸 수 없는 닉네임이에요',
      too_fast: '잠시 뒤에 다시 등록해 주세요',
      bad_record: '확인할 수 없는 기록이라 올리지 못했어요',
      load_fail: '순위를 불러오지 못했어요',
      report: '닉네임 신고',
      reported: '신고했어요',
      hidden_mine: '닉네임이 신고로 숨겨졌어요. 다른 닉네임으로 다시 등록할 수 있어요.',
      reset_day: '매일 0시(한국 시간) 초기화',
      reset_week: '매주 월요일 0시(한국 시간) 초기화',
      my_rank: '내 순위',
      submitting: '올리는 중…',
      server_err: '지금은 등록할 수 없어요. 잠시 뒤에 다시 시도해 주세요.',
      pts: '점'
    },
    en: {
      title: 'Leaderboard',
      submit: 'Add to leaderboard',
      resubmit: 'Submit again',
      nick_hint: 'Nickname (up to 12)',
      rank_day: "You're #{r} of {n} today",
      rank_week: "You're #{r} of {n} this week",
      kept_best: 'Your best this week ({v}) stays',
      already: "You've already added today's record",
      tabs_today: 'Today',
      tabs_yesterday: 'Yesterday',
      tabs_week: 'This week',
      tabs_lastweek: 'Last week',
      empty: 'No one yet. Be the first!',
      bad_nick: "That nickname can't be used",
      too_fast: 'Please try again in a few seconds',
      bad_record: "We couldn't verify this record",
      load_fail: "Couldn't load the leaderboard",
      report: 'Report nickname',
      reported: 'Reported',
      hidden_mine: 'Your nickname was hidden after reports. You can submit again with another one.',
      reset_day: 'Resets daily at 00:00 KST',
      reset_week: 'Resets every Monday 00:00 KST',
      my_rank: 'Your rank',
      submitting: 'Adding…',
      server_err: "Couldn't add right now. Please try again later.",
      pts: ' pts'
    },
    ja: {
      title: 'ランキング',
      submit: 'ランキングに登録',
      resubmit: 'もう一度登録',
      nick_hint: 'ニックネーム（12文字まで）',
      rank_day: '今日{n}人中{r}位です',
      rank_week: '今週{n}人中{r}位です',
      kept_best: '今週のベスト（{v}）はそのまま残ります',
      already: '今日はもう登録済みです',
      tabs_today: '今日',
      tabs_yesterday: '昨日',
      tabs_week: '今週',
      tabs_lastweek: '先週',
      empty: 'まだ誰もいません。最初の記録を残しましょう。',
      bad_nick: 'このニックネームは使えません',
      too_fast: '少し待ってからもう一度登録してください',
      bad_record: '記録を確認できなかったため登録できませんでした',
      load_fail: 'ランキングを読み込めませんでした',
      report: 'ニックネームを報告',
      reported: '報告しました',
      hidden_mine: '報告によりニックネームが非表示になりました。別のニックネームで再登録できます。',
      reset_day: '毎日0時（日本時間）にリセット',
      reset_week: '毎週月曜0時（日本時間）にリセット',
      my_rank: '自分の順位',
      submitting: '登録中…',
      server_err: '今は登録できません。しばらくしてからもう一度お試しください。',
      pts: '点'
    }
  };

  function t(key) {
    var v = T[L] && T[L][key];
    return v != null ? v : (T.ko[key] != null ? T.ko[key] : key);
  }

  // ---------- 작은 도우미 ----------
  function pad2(n) { return (n < 10 ? '0' : '') + n; }

  // 브라우저 시간대와 상관없이 KST(+9h) 날짜를 UTC 필드로 다룸
  function kstDate() { return new Date(Date.now() + 9 * 3600 * 1000); }
  function ymd(d) { return d.getUTCFullYear() + '-' + pad2(d.getUTCMonth() + 1) + '-' + pad2(d.getUTCDate()); }
  function isoWeek(d) {
    var x = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
    var day = x.getUTCDay() || 7;
    x.setUTCDate(x.getUTCDate() + 4 - day); // 그 주의 목요일
    var y = x.getUTCFullYear();
    var w = Math.ceil((((x - new Date(Date.UTC(y, 0, 1))) / 86400000) + 1) / 7);
    return y + '-W' + pad2(w);
  }
  // [이번 기간, 지난 기간] 키
  function periodKeys(game) {
    var d = kstDate();
    if (game === 'desk') return [ymd(d), ymd(new Date(d.getTime() - 86400000))];
    return [isoWeek(d), isoWeek(new Date(d.getTime() - 7 * 86400000))];
  }
  function currentPeriod(game) { return periodKeys(game)[0]; }

  function fmtTime(ms) {
    var total = Math.max(0, Math.round(Number(ms || 0) / 1000));
    var m = Math.floor(total / 60), s = total % 60;
    if (L === 'en') return m + ':' + pad2(s);
    if (L === 'ja') return (m > 0 ? m + '分' : '') + s + '秒';
    return (m > 0 ? m + '분 ' : '') + s + '초';
  }
  function fmtScore(n) {
    var num = Number(n || 0);
    var out = null;
    try { out = num.toLocaleString(L === 'en' ? 'en-US' : (L === 'ja' ? 'ja-JP' : 'ko-KR')); } catch (e) { out = null; }
    if (!out) out = String(num);
    // toLocaleString이 구분 기호를 넣지 않는 환경이면 직접 넣음 (9,840)
    if (Math.abs(num) >= 1000 && out.indexOf(',') < 0) out = String(num).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    return out;
  }

  function newUuid() {
    try { if (window.crypto && crypto.randomUUID) return crypto.randomUUID(); } catch (e) { /* 아래 대체 */ }
    var b = new Uint8Array(16);
    if (window.crypto && crypto.getRandomValues) crypto.getRandomValues(b);
    else for (var i = 0; i < 16; i++) b[i] = Math.floor(Math.random() * 256);
    b[6] = (b[6] & 0x0f) | 0x40;
    b[8] = (b[8] & 0x3f) | 0x80;
    var h = [];
    for (var k = 0; k < 16; k++) h.push((b[k] + 256).toString(16).slice(1));
    return h.slice(0, 4).join('') + '-' + h.slice(4, 6).join('') + '-' + h.slice(6, 8).join('') + '-' + h.slice(8, 10).join('') + '-' + h.slice(10, 16).join('');
  }

  // 기기 구분용 임의 값 (이름·연락처와 무관). 브라우저에만 저장.
  function cid() {
    var v = null;
    try { v = localStorage.getItem(CID_KEY); } catch (e) { /* 저장 못 해도 진행 */ }
    if (v && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v)) return v.toLowerCase();
    v = newUuid();
    try { localStorage.setItem(CID_KEY, v); } catch (e) { /* 저장 못 해도 진행 */ }
    return v;
  }

  // stories.html과 같은 RPC 호출 (apikey 헤더만, sb_publishable_ 키는 Authorization에 넣지 않음)
  function rpc(fn, args) {
    return fetch(URL + '/rest/v1/rpc/' + fn, {
      method: 'POST',
      headers: Object.assign(
        { 'apikey': KEY, 'Content-Type': 'application/json' },
        /^eyJ/.test(KEY) ? { 'Authorization': 'Bearer ' + KEY } : {}
      ),
      body: JSON.stringify(args || {})
    }).then(function (r) {
      return r.text().then(function (tx) {
        var j = null;
        try { j = tx ? JSON.parse(tx) : null; } catch (e) { /* 본문 없음 */ }
        if (!r.ok) {
          var err = new Error((j && (j.message || j.hint)) || ('http_' + r.status));
          err.status = r.status;
          throw err;
        }
        return j;
      });
    });
  }

  // GA4 이벤트 훅: 게임 화면의 기존 track 헬퍼를 setTracker로 넘겨받아 씁니다. (없으면 조용히 넘어감)
  var tracker = null;
  function trackEv(ev, p) {
    if (!tracker) return;
    try { tracker(ev, p); } catch (e) { /* 태그 없음 */ }
  }
  function setTracker(fn) { tracker = typeof fn === 'function' ? fn : null; }

  var ERR_CODES = ['bad_nick', 'too_fast', 'too_many', 'bad_record', 'already', 'bad_period', 'bad_game', 'not_found', 'not_hidden', 'self', 'bad_request'];
  function errCode(e) {
    var m = String((e && e.message) || '');
    for (var i = 0; i < ERR_CODES.length; i++) if (m.indexOf(ERR_CODES[i]) >= 0) return ERR_CODES[i];
    return '';
  }
  function errText(code) {
    if (code === 'bad_nick') return t('bad_nick');
    if (code === 'too_fast' || code === 'too_many') return t('too_fast');
    if (code === 'bad_record') return t('bad_record');
    if (code === 'already') return t('already');
    return t('server_err');
  }

  // ---------- 공개 API ----------
  function start(game) {
    if (!ON) return Promise.resolve(null);
    return rpc('lb_start', { p_game: game, p_client: cid() });
  }
  function submit(o) {
    if (!ON) return Promise.resolve(null);
    o = o || {};
    return rpc('lb_submit', {
      p_round: o.round, p_client: cid(), p_nick: String(o.nick || ''),
      p_score: o.score || 0, p_ms: o.ms || 0, p_hints: o.hints || 0,
      p_pairs: o.pairs != null ? o.pairs : 0, p_lang: o.lang || L
    });
  }
  function list(game, periodKey, limit) {
    if (!ON) return Promise.reject(new Error('leaderboard_off'));
    return rpc('lb_list', { p_game: game, p_period_key: periodKey, p_limit: limit || 10, p_client: cid() });
  }
  function report(scoreId) {
    if (!ON) return Promise.reject(new Error('leaderboard_off'));
    return rpc('lb_report', { p_score_id: scoreId, p_client: cid() });
  }
  function rename(game, periodKey, nick) {
    if (!ON) return Promise.reject(new Error('leaderboard_off'));
    return rpc('lb_rename', { p_game: game, p_period_key: periodKey, p_client: cid(), p_nick: String(nick || '') });
  }

  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }

  // ---------- 결과 화면 카드: 등록 폼 + 순위 목록 + 신고 + 숨김 재등록 ----------
  function card(container, opts) {
    if (!container || !ON) return null;
    opts = opts || {};
    var game = opts.game === 'match' ? 'match' : 'desk';
    var round = opts.round || null;
    var result = opts.result || {};
    var keys = periodKeys(game);
    var state = { keys: keys, period: keys[0], data: null, hiddenMine: false, busy: false };
    var viewOnly = !!opts.viewOnly;
    var onLoad = typeof opts.onLoad === 'function' ? opts.onLoad : null;
    function periodName(key) {
      var i = state.keys.indexOf(key);
      if (game === 'desk') return i === 1 ? 'yesterday' : 'today';
      return i === 1 ? 'last_week' : 'this_week';
    }

    var root = el('section', 'lb');
    root.setAttribute('data-game', game);

    var head = el('div', 'lb-head');
    head.appendChild(el('h3', 'lb-title', t('title')));
    head.appendChild(el('p', 'lb-note', game === 'desk' ? t('reset_day') : t('reset_week')));
    root.appendChild(head);

    var form = el('div', 'lb-form');
    var input = el('input', 'lb-input');
    input.type = 'text';
    input.maxLength = 12;
    input.autocomplete = 'off';
    input.placeholder = t('nick_hint');
    input.setAttribute('aria-label', t('nick_hint'));
    try { input.value = localStorage.getItem(NICK_KEY) || ''; } catch (e) { /* 기억 값 없음 */ }
    var btn = el('button', 'lb-btn lb-submit', t('submit'));
    btn.type = 'button';
    form.appendChild(input);
    form.appendChild(btn);
    if (!viewOnly) root.appendChild(form);

    var msg = el('p', 'lb-msg');
    msg.setAttribute('role', 'status');
    root.appendChild(msg);

    var tabs = el('div', 'lb-tabs');
    var listEl = el('ul', 'lb-list');
    root.appendChild(tabs);
    root.appendChild(listEl);
    container.appendChild(root);

    function showMsg(text, kind) {
      msg.textContent = text || '';
      msg.className = 'lb-msg' + (kind ? ' ' + kind : '');
    }

    function tabLabel(i) {
      if (game === 'desk') return i === 0 ? t('tabs_today') : t('tabs_yesterday');
      return i === 0 ? t('tabs_week') : t('tabs_lastweek');
    }
    function renderTabs() {
      tabs.textContent = '';
      state.keys.forEach(function (k, i) {
        var b = el('button', 'lb-tab' + (k === state.period ? ' on' : ''), tabLabel(i));
        b.type = 'button';
        b.onclick = function () {
          if (state.period === k) return;
          state.period = k;
          renderTabs();
          load(true);
        };
        tabs.appendChild(b);
      });
    }

    function valText(r) {
      if (game === 'match') return fmtScore(r.score) + t('pts') + ' · ' + fmtTime(r.ms);
      return fmtTime(r.ms);
    }

    function reportBtn(id) {
      var b = el('button', 'lb-report', '⋯');
      b.type = 'button';
      b.setAttribute('aria-label', t('report'));
      var armed = false;
      b.onclick = function () {
        if (b.disabled) return;
        if (!armed) {
          armed = true;
          b.textContent = t('report');
          b.classList.add('armed');
          return;
        }
        b.disabled = true;
        report(id).then(function () {
          trackEv('lb_report', { game: game });
          b.textContent = t('reported');
          b.classList.add('done');
          b.classList.remove('armed');
          setTimeout(load, 600);
        }).catch(function () {
          armed = false;
          b.disabled = false;
          b.classList.remove('armed');
          b.textContent = '⋯';
          showMsg(t('server_err'), 'err');
        });
      };
      return b;
    }

    function rowEl(r) {
      var medal = ['🥇', '🥈', '🥉'];
      var li = el('li', 'lb-item' + (r.is_me ? ' me' : '') + (r.rank <= 3 ? ' top' + r.rank : ''));
      var rk = el('span', 'lb-rank', r.rank <= 3 ? medal[r.rank - 1] : String(r.rank));
      rk.setAttribute('aria-label', String(r.rank));
      li.appendChild(rk);
      li.appendChild(el('span', 'lb-nick', r.nick));
      li.appendChild(el('span', 'lb-val', valText(r)));
      if (!r.is_me) li.appendChild(reportBtn(r.id));
      return li;
    }

    function renderList() {
      var d = state.data || {};
      var rows = d.rows || [];
      listEl.textContent = '';
      if (!rows.length && !d.my_row) {
        listEl.appendChild(el('li', 'lb-empty', t('empty')));
      } else {
        rows.forEach(function (r) { listEl.appendChild(rowEl(r)); });
        var inList = rows.some(function (r) { return r.is_me; });
        if (d.my_row && !inList) {
          listEl.appendChild(el('li', 'lb-sep', t('my_rank')));
          listEl.appendChild(rowEl(d.my_row));
        }
      }
      var hidden = !!(d && d.hidden_mine);
      if (hidden) {
        btn.textContent = t('resubmit');
        showMsg(t('hidden_mine'), 'warn');
      } else {
        if (state.hiddenMine) btn.textContent = t('submit');
        // 자리 맞추기는 이미 등록된 본인 기록이 있으면 그 순위를 보여 줌
        if (game === 'desk' && d.my_row && !msg.textContent) {
          showMsg(t('rank_day').replace('{n}', d.total).replace('{r}', d.my_row.rank), 'ok');
        }
      }
      state.hiddenMine = hidden;
    }

    function load(isView) {
      if (isView) trackEv('lb_view', { game: game, period: periodName(state.period) });
      listEl.textContent = '';
      listEl.appendChild(el('li', 'lb-empty', '…'));
      return list(game, state.period, 10).then(function (d) {
        state.data = d || {};
        renderList();
        if (onLoad) { try { onLoad(state.data, state.period); } catch (e) { /* 결과 화면은 그대로 */ } }
      }).catch(function () {
        listEl.textContent = '';
        listEl.appendChild(el('li', 'lb-empty', t('load_fail')));
      });
    }

    function onSubmit() {
      if (state.busy) return;
      var nick = String(input.value || '').trim();
      if (!nick) { input.focus(); showMsg(t('bad_nick'), 'err'); return; }

      var p;
      if (state.hiddenMine) {
        p = rename(game, state.period, nick);
      } else {
        if (!round) { trackEv('lb_submit', { game: game, result: 'rejected' }); showMsg(t('bad_record'), 'err'); return; }
        var o = { round: round, nick: nick, lang: L, score: 0, ms: 0, hints: 0, pairs: 0 };
        if (game === 'match') {
          o.score = Number(result.score) || 0;
          o.ms = Number(result.ms) || 0;
          o.pairs = Number(result.pairs) || 0;
        } else {
          o.ms = Number(result.ms) || 0;
          o.hints = Number(result.hints) || 0;
        }
        p = submit(o);
      }

      state.busy = true;
      btn.disabled = true;
      showMsg(t('submitting'), '');
      p.then(function (d) {
        trackEv('lb_submit', { game: game, result: (d && d.kept) ? 'kept' : 'ok' });
        try { localStorage.setItem(NICK_KEY, nick); } catch (e) { /* 저장 못 해도 등록은 됨 */ }
        state.hiddenMine = false;
        if (d && d.period_key && state.keys.indexOf(d.period_key) >= 0) {
          state.period = d.period_key;
          renderTabs();
        }
        if (d && d.kept) {
          var best = game === 'match' ? (fmtScore(d.score) + t('pts')) : fmtTime(d.ms);
          showMsg(t('kept_best').replace('{v}', best), 'warn');
        } else if (d && d.rank && d.total) {
          var k = game === 'desk' ? 'rank_day' : 'rank_week';
          showMsg(t(k).replace('{n}', d.total).replace('{r}', d.rank), 'ok');
        } else {
          showMsg('', '');
        }
        btn.textContent = t('submit');
        return load();
      }).catch(function (e) {
        trackEv('lb_submit', { game: game, result: 'rejected' });
        var code = errCode(e);
        if (code === 'already') {
          showMsg(t('already'), 'warn');
          return load();
        }
        showMsg(errText(code), 'err');
      }).then(function () {
        state.busy = false;
        btn.disabled = false;
      });
    }

    btn.onclick = onSubmit;
    input.addEventListener('keydown', function (ev) {
      if (ev.key === 'Enter') { ev.preventDefault(); onSubmit(); }
    });

    renderTabs();
    load(true);
    return { load: load, el: root };
  }

  window.DeskLB = {
    enabled: ON,
    lang: L,
    setTracker: setTracker,
    start: start,
    submit: submit,
    list: list,
    report: report,
    rename: rename,
    card: card,
    periodKeys: periodKeys,
    currentPeriod: currentPeriod,
    fmtTime: fmtTime,
    fmtScore: fmtScore,
    text: t
  };
})();
