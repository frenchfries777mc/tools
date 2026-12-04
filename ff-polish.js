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

  if((document.documentElement.getAttribute('data-tool')||'')!=='draw') return;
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
