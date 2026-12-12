/* Frenchfries777: Tools 접속 신호. 신호는 공용 ff-presence.js 가 보내요 (로그인한 사람은 'tools' 사이트로, 손님은 손님으로 허브 "지금 접속 중"에 따로 잡혀요). */
(function(){
'use strict';
try{ if(!window.FFPresence){ var ps=document.createElement('script'); ps.src='https://frenchfries777.com/games/ff-presence.js?v=20261126b'; ps.async=true; (document.head||document.documentElement).appendChild(ps); } }catch(e){}
})();

/* Taloric 질문창: Tools의 프로그램 화면에만 붙어요(오른쪽 아래 「Taloric」 단추). 허브 계정이면 그 계정의 오늘 몫으로, 아니면 무료 답이에요. 프로그램이 아는 정보를 같이 보내려면 window.FF_TALORIC_CONTEXT=function(){ return {…}; } 를 정해요(비밀번호·토큰·이메일은 넣지 않아요). 끄기: TaloricBox.setEnabled(false) */
(function(){ try{
  if(window.__ffTaloricBox||window.top!==window||!/^(.+\.)?frenchfries777\.com$/.test(location.hostname)) return;
  if(/\/(claude-key|patchnotes)(\/|$)/.test(location.pathname)||/^(\/tools)?\/(index\.html)?$/.test(location.pathname)) return;
  var tool=String(document.title||'Tools').split(' · ')[0].replace(/\s+/g,' ').trim().slice(0,60)||'Tools';
  window.__ffTaloricBox=1; var s=document.createElement('script'); s.src='https://taloric.frenchfries777.com/embed/taloric-box.js'; s.defer=true; s.setAttribute('data-tool',tool);
  s.onload=function(){ try{ if(window.TaloricBox&&TaloricBox.setContext) TaloricBox.setContext(function(){ try{ return typeof window.FF_TALORIC_CONTEXT==='function'?(window.FF_TALORIC_CONTEXT()||{}):{}; }catch(e){ return {}; } }); }catch(e){} };
  (document.body||document.documentElement).appendChild(s);
}catch(e){} })();
