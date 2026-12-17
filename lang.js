/* 헤더 언어 선택(지구본 드롭다운): 바깥을 누르거나 Esc를 누르면 닫힘 */
(function(){
  function closeAll(except,focus){
    document.querySelectorAll('details.lang[open]').forEach(function(d){
      if(d!==except){d.removeAttribute('open');if(focus){var s=d.querySelector('summary');if(s)s.focus();}}
    });
  }
  document.addEventListener('click',function(e){
    var d=e.target.closest&&e.target.closest('details.lang');closeAll(d,false);
  });
  document.addEventListener('keydown',function(e){if(e.key==='Escape')closeAll(null,true);});
})();
