// links.json 의 { "상품명": "링크" } 를 읽어 상점 카드의 "링크 준비 중"을 구매 버튼으로 바꿔요.
(function(){
  fetch("links.json",{cache:"no-store"}).then(function(r){return r.ok?r.json():{}}).then(function(L){
    document.querySelectorAll(".item").forEach(function(it){
      var b=it.querySelector("b");if(!b)return;
      var u=L[b.textContent.trim()];
      if(typeof u!=="string"||u.indexOf("https://")!==0)return;
      var st=it.querySelector(".st");
      var cat=st?st.textContent.split("·")[0].trim():"";
      var a=document.createElement("a");
      a.className="buy";a.href=u;a.target="_blank";a.rel="noopener nofollow sponsored";
      a.textContent="구매하러 가기 →";
      if(st){st.textContent=cat;st.after(a);}else{it.appendChild(a);}
    });
  }).catch(function(){});
})();
