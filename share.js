/* deskfine 공유 공통 스크립트
   - 결과 공유: Web Share API로 보내고, 안 되는 화면은 클립보드 복사로 넘어가요.
   - GA4: gtag가 있으면 share 이벤트를 보내고, 없으면 조용히 넘어가요.
   쓰는 법: <script src="share.js"></script>
     DeskShare.share({ btn: 버튼, title: '게임 이름', text: '공유 문구', url: '주소',
                       meta: { game: 'escape', content_type: 'escape_result', item_id: 'escape' } })
     DeskShare.track('game_finish', { ... })
*/
(function (w, d) {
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
    var isEn = (((d.documentElement && d.documentElement.lang) || '').toLowerCase().indexOf('en') === 0);
    var copiedMsg = opts.copied || (isEn ? 'Link copied' : '링크가 복사됐어요');
    var failMsg = opts.failed || (isEn ? "Couldn't copy. Press and hold the address to copy." : '복사가 안 돼요. 주소를 길게 눌러 복사해 주세요');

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

  w.DeskShare = { share: share, copy: copy, track: track, flash: flash };
})(window, document);
