/* Small comfort helpers shared by the Tools programs.
   1) A mouse wheel over a toolbar that is wider than the screen scrolls it sideways (before, only a trackpad or Shift+wheel could).
   2) Fry Draw: the right-hand panel sections fold when their title is pressed, and the choice is remembered. */
(function(){
  var BARS='.ribbon,.rbar,#bar,.tlbar,.tools,.tabs,.ptabs';
  document.addEventListener('wheel',function(e){
    if(e.ctrlKey||Math.abs(e.deltaX)>Math.abs(e.deltaY)) return;
    var el=e.target&&e.target.closest?e.target.closest(BARS):null; if(!el) return;
    if(getComputedStyle(el).overflowX==='visible'||el.scrollWidth<=el.clientWidth+2) return;
    if(el.scrollHeight>el.clientHeight+2&&getComputedStyle(el).overflowY!=='hidden') return;
    var before=el.scrollLeft; el.scrollLeft+=e.deltaY; if(el.scrollLeft!==before) e.preventDefault();
  },{passive:false});

/* Start hint: while a document is empty, a small bar at the bottom offers the ways to begin. It is not a popup: it never blocks the page,
   disappears as soon as anything is typed, drawn or opened, and the X hides it for good. window.FFStartHint({id, isEmpty, buttons:[[label,fn,translations],...]}); translations is the English text or a full FFT row [en,es,fr,de,ja,zh,pt,ru,tr,nw,gk,it,pl,ar] */
window.FFStartHint=function(o){
  var hid=false; try{ hid=localStorage.getItem('ffstart.'+o.id)==='1'; }catch(e){}
  if(hid) return;
  var T=function(x){ return window.FFT&&FFT.T?FFT.T(x):x; };
  if(window.FFT&&FFT.add){ try{ var add={}; add['처음이세요? 이렇게 시작해요']=['First time? Ways to start','¿Primera vez? Así puedes empezar','Première fois ? Voici comment commencer','Zum ersten Mal hier? So fängst du an','初めてですか？ここから始めましょう','第一次用？这样开始','Primeira vez? Comece assim','Впервые здесь? Начните так','İlk kez mi? Böyle başla','First time? Ways to start','처음이세요? 이렇게 시작해요','Prima volta? Ecco come iniziare','Pierwszy raz? Zacznij tak','أول مرة؟ ابدأ هكذا']; add['이 안내 닫기']=['Close this hint','Cerrar esta ayuda','Fermer cette aide','Hinweis schließen','この案内を閉じる','关闭此提示','Fechar esta dica','Закрыть подсказку','Bu ipucunu kapat','Close this hint','이 안내 닫기','Chiudi questo suggerimento','Zamknij tę wskazówkę','إغلاق هذا التلميح']; o.buttons.forEach(function(b){ if(b[2]) add[b[0]]=typeof b[2]==='string'?[b[2]]:b[2]; }); FFT.add(add); }catch(e){} }
  var bar=document.createElement('div'); bar.className='ffstart'; bar.setAttribute('role','region'); bar.hidden=true;
  var t=document.createElement('span'); t.className='ffs-t'; t.textContent=T('처음이세요? 이렇게 시작해요'); bar.appendChild(t);
  o.buttons.forEach(function(b){ var x=document.createElement('button'); x.type='button'; x.className='tbtn'; x.textContent=T(b[0]); x.onclick=function(){ try{ b[1](); }catch(e){} }; bar.appendChild(x); });
  var c=document.createElement('button'); c.type='button'; c.className='ffs-x'; c.textContent='\u2715'; c.setAttribute('aria-label',T('이 안내 닫기')); c.title=T('이 안내 닫기');
  c.onclick=function(){ try{ localStorage.setItem('ffstart.'+o.id,'1'); }catch(e){} clearInterval(iv); bar.remove(); }; bar.appendChild(c);
  var st=document.createElement('style');
  st.textContent='.ffstart{position:fixed;left:50%;bottom:calc(54px + env(safe-area-inset-bottom,0px));transform:translateX(-50%);z-index:40;display:flex;align-items:center;gap:8px;flex-wrap:wrap;justify-content:center;max-width:calc(100vw - 24px);padding:8px 10px 8px 16px;border-radius:99px;background:var(--bg);color:var(--text);border:1px solid var(--ffl,#3a3834);box-shadow:0 6px 24px rgba(0,0,0,.35);font-size:13px}.ffstart[hidden]{display:none}.ffstart .ffs-t{color:var(--dim)}.ffstart .tbtn{min-height:32px}.ffs-x{border:0;background:transparent;color:var(--dim);font-size:14px;cursor:pointer;padding:4px 8px;border-radius:99px}.ffs-x:hover{color:var(--text)}@media(max-width:600px){.ffstart{border-radius:16px}}';
  document.head.appendChild(st); document.body.appendChild(bar);
  var iv=setInterval(function(){ var e=false; try{ e=!!o.isEmpty(); }catch(x){} bar.hidden=!e; },900);
};

  if((document.documentElement.getAttribute('data-tool')||'')!=='draw') return;
  if(window.FFT&&FFT.add) FFT.add({'눌러서 접고 펴기':["Press to fold or unfold", "Pulsa para contraer o expandir", "Appuie pour replier ou déplier", "Drücken zum Ein- oder Ausklappen", "押して折りたたむ・展開", "点击折叠或展开", "Toque para recolher ou expandir", "Нажми, чтобы свернуть или развернуть", "Katlamak veya açmak için bas", "Press to fold or unfold", "눌러서 접고 펴기", "Premi per comprimere o espandere", "Naciśnij, aby zwinąć lub rozwinąć", "اضغط للطي أو التوسيع"]});
  var KEY='ffdraw.fold', fold={};
  try{ fold=JSON.parse(localStorage.getItem(KEY)||'{}')||{}; }catch(e){}
  function save(){ try{ localStorage.setItem(KEY,JSON.stringify(fold)); }catch(e){} }
  function apply(root){
    (root||document).querySelectorAll('.panel .sec').forEach(function(s){
      var h=s.querySelector(':scope>h4'); if(!h) return;
      if(!h.dataset.fold){ h.dataset.fold='1'; h.setAttribute('role','button'); h.tabIndex=0; h.title='눌러서 접고 펴기'; }
      var k=h.textContent.trim(); s.classList.toggle('cl',!!fold[k]); h.setAttribute('aria-expanded',fold[k]?'false':'true');
    });
  }
  function toggle(h){ var s=h.parentNode, k=h.textContent.trim(); fold[k]=!fold[k]; if(!fold[k]) delete fold[k]; save(); apply(s.parentNode); }
  document.addEventListener('click',function(e){ var h=e.target.closest&&e.target.closest('.panel .sec>h4'); if(h) toggle(h); });
  document.addEventListener('keydown',function(e){ if((e.key==='Enter'||e.key===' ')&&e.target.matches&&e.target.matches('.panel .sec>h4')){ e.preventDefault(); toggle(e.target); } });
  var st=document.createElement('style');
  st.textContent='.panel .sec>h4{cursor:pointer;user-select:none}.panel .sec>h4::after{content:"▾";float:right;font-size:13px;line-height:1;opacity:.7}.panel .sec.cl>h4::after{content:"▸"}.panel .sec.cl>*:not(h4){display:none!important}';
  document.head.appendChild(st);
  var t=0, mo=new MutationObserver(function(){ clearTimeout(t); t=setTimeout(function(){ apply(); },40); });
  function start(){ apply(); var p=document.querySelector('.panel'); if(p) mo.observe(p,{childList:true,subtree:true}); }
  if(document.readyState==='loading') document.addEventListener('DOMContentLoaded',start); else start();
})();
