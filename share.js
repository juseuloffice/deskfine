/* deskfine 공유 공통 스크립트
   - 결과 공유: Web Share API로 보내고, 안 되는 화면은 클립보드 복사로 넘어가요.
   - GA4: gtag가 있으면 share 이벤트를 보내고, 없으면 조용히 넘어가요.
   쓰는 법: <script src="share.js"></script>
     DeskShare.share({ btn: 버튼, title: '게임 이름', text: '공유 문구', url: '주소',
                       meta: { game: 'escape', content_type: 'escape_result', item_id: 'escape' } })
     DeskShare.track('game_finish', { ... })
     DeskShare.shareImage({ btn: 버튼, filename: '파일.png', title: '게임 이름', text: '공유 문구',
                            card: { kicker: '게임 이름', title: '결과 제목', sub: '한 줄', rows: [['라벨', '값'], ...],
                                    foot: 'deskfine.com/...', bg: '#eccf56' },
                            meta: { game: 'escape', content_type: 'escape_image', item_id: 'escape' } })
       결과 카드 이미지를 만들어 공유 시트로 보내고, 파일 공유가 안 되는 화면은 이미지를 저장해요.
*/
(function (w, d) {
  // 안내 문구는 페이지 언어(ko / en / ja)에 맞춰요.
  var dlang = ((d.documentElement && d.documentElement.lang) || '').toLowerCase();
  var isEn = dlang.indexOf('en') === 0;
  var isJa = dlang.indexOf('ja') === 0;
  function pick(ko, en, ja) { return isEn ? en : (isJa ? ja : ko); }

  function track(event, params) {
    try { if (typeof w.gtag === 'function') w.gtag('event', event, params || {}); } catch (e) { /* 태그가 없어도 게임은 그대로 */ }
  }

  function copy(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) return navigator.clipboard.writeText(text);
    return new Promise(function (resolve, reject) {
      try {
        var ta = d.createElement('textarea');
        ta.value = text;
        ta.setAttribute('readonly', '');
        ta.style.position = 'fixed';
        ta.style.top = '-1000px';
        ta.style.opacity = '0';
        d.body.appendChild(ta);
        ta.select();
        var ok = d.execCommand ? d.execCommand('copy') : false;
        d.body.removeChild(ta);
        if (ok) resolve(); else reject(new Error('copy_failed'));
      } catch (e) { reject(e); }
    });
  }

  // 버튼 글자를 잠깐 바꿔 결과를 알려 줘요.
  function flash(btn, msg, ms) {
    if (!btn) return;
    if (!btn.dataset.label) btn.dataset.label = btn.textContent;
    btn.textContent = msg;
    setTimeout(function () {
      if (btn.dataset.label) btn.textContent = btn.dataset.label;
    }, ms || 2400);
  }

  // 공유 시트를 닫은 경우(AbortError)는 실패로 보지 않고, 이벤트도 보내지 않아요.
  function share(opts) {
    opts = opts || {};
    var btn = opts.btn || null;
    var title = opts.title || 'deskfine';
    var text = opts.text || '';
    var url = opts.url || location.href;
    var meta = opts.meta || {};
    var copiedMsg = opts.copied || pick('링크가 복사됐어요', 'Link copied', 'リンクをコピーしました');
    var failMsg = opts.failed || pick('복사가 안 돼요. 주소를 길게 눌러 복사해 주세요', "Couldn't copy. Press and hold the address to copy.", 'コピーできません。アドレスを長押しでコピーしてください');

    function done(method) {
      var p = { method: method };
      for (var k in meta) if (Object.prototype.hasOwnProperty.call(meta, k)) p[k] = meta[k];
      track('share', p);
    }

    function viaClipboard() {
      return copy(text + (url ? '\n' + url : '')).then(function () {
        done('clipboard');
        flash(btn, copiedMsg);
      }).catch(function () {
        flash(btn, failMsg, 4000);
      });
    }

    if (navigator.share) {
      return navigator.share({ title: title, text: text, url: url }).then(function () {
        done('web_share');
      }).catch(function (err) {
        if (err && err.name === 'AbortError') return;
        return viaClipboard();
      });
    }
    return viaClipboard();
  }

  // ---- 결과 카드 이미지 ----
  function rr(g, x, y, w2, h, r) { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w2, y, x + w2, y + h, r); g.arcTo(x + w2, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w2, y, r); g.closePath(); }
  // 띄어쓰기 단위로 줄을 바꾸고, 한 낱말이 너무 길면 글자 단위로 나눠요.
  function wrapText(g, t, x, y, mw, lh, draw) {
    var words = String(t || '').split(/\s+/).filter(Boolean), line = '';
    function out(l) { if (draw) g.fillText(l, x, y); y += lh; }
    words.forEach(function (wd) {
      var tt = line ? line + ' ' + wd : wd;
      if (g.measureText(tt).width <= mw) { line = tt; return; }
      if (line) out(line);
      line = '';
      Array.from(wd).forEach(function (ch) {
        if (g.measureText(line + ch).width > mw && line) { out(line); line = ch; } else line += ch;
      });
    });
    if (line) out(line);
    return y;
  }
  function cardCanvas(o) {
    var W = 720, c = d.createElement('canvas');
    var F = '"맑은 고딕","Malgun Gothic",sans-serif', INK = '#1d1d1f';
    var rows = (o.rows || []).filter(function (r) { return r && r[1]; }).slice(0, 5);
    function layout(g, H, draw) {
      if (draw) {
        g.fillStyle = o.bg || '#eccf56'; g.fillRect(0, 0, W, H);
        g.fillStyle = INK; rr(g, 38, 38, W - 68, H - 68, 26); g.fill();
        g.fillStyle = '#fff'; rr(g, 30, 30, W - 68, H - 68, 26); g.fill(); g.lineWidth = 5; g.strokeStyle = INK; g.stroke();
      }
      g.textAlign = 'center';
      g.fillStyle = '#555'; g.font = '800 26px ' + F; if (draw) g.fillText(o.kicker || 'deskfine', W / 2, 104);
      g.fillStyle = INK; g.font = '900 46px ' + F;
      var y = wrapText(g, o.title || '', W / 2, 186, W - 140, 58, draw);
      if (o.sub) { g.fillStyle = '#444'; g.font = '600 26px ' + F; y = wrapText(g, o.sub, W / 2, y + 12, W - 160, 38, draw); }
      if (rows.length) {
        y += 20;
        var bh = rows.length * 76 + 24;
        if (draw) { g.fillStyle = '#fff6e8'; rr(g, 70, y, W - 140, bh, 18); g.fill(); g.lineWidth = 3; g.strokeStyle = INK; g.stroke(); }
        rows.forEach(function (r, i) {
          var ry = y + 50 + i * 76;
          g.textAlign = 'left'; g.fillStyle = '#666'; g.font = '700 22px ' + F;
          var lw = g.measureText(r[0]).width;
          if (draw) g.fillText(r[0], 100, ry);
          g.textAlign = 'right'; g.fillStyle = INK; g.font = '800 26px ' + F;
          var v = String(r[1]), room = W - 200 - lw - 28;
          while (g.measureText(v).width > room && v.length > 2) v = v.slice(0, -2) + '…';
          if (draw) g.fillText(v, W - 100, ry);
        });
        g.textAlign = 'center';
        y += bh;
      }
      if (draw) { g.fillStyle = '#777'; g.font = '700 22px ' + F; g.fillText(o.foot || 'deskfine.com', W / 2, H - 76); }
      return y;
    }
    c.width = W; c.height = 1400;
    var H = Math.max(820, Math.ceil(layout(c.getContext('2d'), 1400, false)) + 150);
    c.height = H;
    layout(c.getContext('2d'), H, true);
    return c;
  }
  function shareImage(opts) {
    opts = opts || {};
    var btn = opts.btn || null, old = btn ? btn.textContent : '';
    var name = opts.filename || 'deskfine_결과.png';
    function back(t) { if (!btn) return; btn.textContent = t; setTimeout(function () { btn.textContent = old; }, 2500); }
    if (btn) btn.textContent = pick('이미지 만드는 중...', 'Making the image...', '画像を作っています…');
    var meta = opts.meta || {};
    function done(method) {
      var p = { method: method };
      for (var k in meta) if (Object.prototype.hasOwnProperty.call(meta, k)) p[k] = meta[k];
      track('share', p);
    }
    return new Promise(function (r) { cardCanvas(opts.card || {}).toBlob(r, 'image/png'); }).then(function (blob) {
      if (!blob) throw new Error('no_blob');
      var file = new File([blob], name, { type: 'image/png' });
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        return navigator.share({ files: [file], title: opts.title || 'deskfine', text: opts.text || '' }).then(function () {
          done('image'); back(old);
        }, function () { back(old); });
      }
      var cl = (w.claude && w.claude.use) ? Promise.resolve().then(function () { return w.claude.use('downloads'); }).catch(function () { return null; }) : Promise.resolve(null);
      return cl.then(function (dl) {
        if (dl) return dl.save({ filename: name, data: blob }).then(function () { done('image_save'); back(pick('이미지를 저장했어요', 'Image saved', '画像を保存しました')); }, function () { back(pick('저장이 취소됐어요', 'Save cancelled', '保存をやめました')); });
        var a = d.createElement('a');
        a.href = URL.createObjectURL(blob); a.download = name;
        d.body.appendChild(a); a.click(); a.remove();
        done('image_save'); back(pick('이미지를 저장했어요', 'Image saved', '画像を保存しました'));
      });
    }).catch(function () { back(pick('이미지를 못 만들었어요. 화면을 캡처해 주세요', "Couldn't make the image. Please take a screenshot instead.", '画像を作れませんでした。スクリーンショットでシェアしてください')); });
  }

  w.DeskShare = { share: share, shareImage: shareImage, copy: copy, track: track, flash: flash };
})(window, document);
