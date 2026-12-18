const d=JSON.parse(require('fs').readFileSync(process.argv[2],'utf8'));
const W=['boss','ace','dev','design','sales','marketer','new','realist','accounting','hr','overtime','freespirit'],errs=[];
if(!/^\d{4}-\d{2}-\d{2}$/.test(d.date))errs.push('date');
if(!Array.isArray(d.cards)||d.cards.length!==32)errs.push('cards!=32');
const titles=new Set();
(d.cards||[]).forEach((c,i)=>{
  if(!c.t||titles.has(c.t))errs.push('title'+i);titles.add(c.t);
  if(!c.x)errs.push('x'+i);
  if(!W.concat(['hr']).includes(c.who))errs.push('who'+i);
  if(!c.line||c.line.length>60)errs.push('line'+i);
  if(!Array.isArray(c.c)||c.c.length!==3)errs.push('choices'+i);
  else c.c.forEach((o,j)=>{if(!(o[0]&&Array.isArray(o[1])&&o[1].length===3&&o[1].every(v=>Number.isInteger(v)&&Math.abs(v)<=16)&&o[2]))errs.push('opt'+i+'_'+j)});
});
// 일본어판 전용: 제목·상황·대사·선택지에 히라가나나 가타카나가 들어 있어야 함 (번역이 빠진 카드 찾기)
const KANA=/[\u3040-\u30ff]/;
(d.cards||[]).forEach((c,i)=>{if(![c.t+c.x,c.line].every(v=>KANA.test(v||'')))errs.push('ja'+i);(c.c||[]).forEach((o,j)=>{if(!KANA.test((o[0]||'')+(o[2]||'')))errs.push('ja'+i+'_'+j)})});
const net=(d.cards||[]).flatMap(c=>(c.c||[]).map(o=>o[1].reduce((a,b)=>a+b,0)));
const avg=net.reduce((a,b)=>a+b,0)/(net.length||1);
if(avg<-3||avg>3)errs.push('balance avg '+avg.toFixed(1));
const cnt={};(d.cards||[]).forEach(c=>cnt[c.who]=(cnt[c.who]||0)+1);
W.forEach(w=>{if((cnt[w]||0)<2)errs.push('who dist '+w)});
['burnout','fired','broke','promo','calm'].forEach(k=>{const e=(d.endings||{})[k];if(!e||!e.t||!e.x||!e.i||!W.includes(e.who)||!e.line)errs.push('ending '+k);
  const f=e&&e.fortune;if(!f||!f.t||!f.tip||!f.item||!f.color||!Number.isInteger(f.num)||f.num<1||f.num>99)errs.push('fortune '+k)});
console.log(errs.length?'FAIL '+errs.join(','):'OK avg '+avg.toFixed(1));
process.exit(errs.length?1:0);
