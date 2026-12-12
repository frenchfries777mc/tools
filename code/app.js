/* Fry Code (was Fry Python): write Python (run in the browser by worker.js + Pyodide, turtle pictures, graphs, AI error help) or JavaScript, Java, HTML, JSON and BeaconScript (langs.js).
   Files live in this browser (localStorage); each file remembers its language (f.lang). */
(function(){
'use strict';
var T=function(s){ return window.FFT&&FFT.T?FFT.T(s):s; }, F=function(s){ var a=arguments; s=T(s); return s.replace(/\{(\d)\}/g,function(m,i){ return a[+i+1]; }); };
function $(id){ return document.getElementById(id); }
var code=$('code'), hl=$('hl'), gut=$('gut'), out=$('out'), LS='ffpy.v1', FILE='ffpy.file.';
var toastT=null, curLang='python', IN='    ', FC=window.FCODE||{langs:{python:{id:'python',name:'Python',ext:'py',indent:'    ',tabs:[['out','결과']]}},order:['python']};
function LG(){ return FC.langs[curLang]||FC.langs.python; }
function trCode(src){ return String(src).split('\n').map(function(l){ if(!/[\uAC00-\uD7A3]/.test(l)) return l; var m=/^(\s*)([\s\S]*)$/.exec(l); return m[1]+T(m[2]); }).join('\n'); }
function trErr(e){ return String(e).split('\n').map(function(l){ if(!/[\uAC00-\uD7A3]/.test(l)) return l; var q=l.replace(/<코드>/g,'\u0001'); var m=/^(\s*[A-Za-z]*Error: )(.*)$/.exec(q); var xy=m&&/^x와 y의 개수가 달라요 \(x (\d+)개, y (\d+)개\)$/.exec(m[2]); q=xy?m[1]+F('x와 y의 개수가 달라요 (x {0}개, y {1}개)',xy[1],xy[2]):m?m[1]+T(m[2]):q; return q.replace(/\u0001/g,T('<코드>')); }).join('\n'); }
function toast(m){ var t=$('toast'); t.textContent=T(m); t.classList.add('on'); clearTimeout(toastT); toastT=setTimeout(function(){ t.classList.remove('on'); },2600); }
function esc(s){ return String(s).replace(/[&<>]/g,function(c){ return {'&':'&amp;','<':'&lt;','>':'&gt;'}[c]; }); }


/* ---------- code folding (gutter arrows) ---------- */
var VAL=Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value'), fold={on:false,full:'',col:{},vis:null,end:null};
function rawVal(){ return VAL.get.call(code); }
Object.defineProperty(code,'value',{configurable:true,get:function(){ return fold.on?fold.full:VAL.get.call(code); },set:function(v){ if(fold.on){ fold.on=false; fold.col={}; fold.vis=null; code.readOnly=false; } VAL.set.call(code,v); }});
function fdIndent(l){ var n=0; for(var i=0;i<l.length;i++){ var c=l.charCodeAt(i); if(c===32) n++; else if(c===9) n+=4; else break; } return n; }
function fdEnds(lines){ var n=lines.length, ind=[], end=[], i, j, last; for(i=0;i<n;i++) ind.push(/\S/.test(lines[i])?fdIndent(lines[i]):-1);
  for(i=0;i<n;i++){ end.push(-1); if(ind[i]<0) continue; j=i+1; while(j<n&&ind[j]<0) j++; if(j>=n||ind[j]<=ind[i]) continue; last=j; while(j<n&&(ind[j]<0||ind[j]>ind[i])){ if(ind[j]>=0) last=j; j++; } end[i]=last; }
  return end; }
function fdBuild(){ var lines=fold.full.split('\n'), end=fold.end=fdEnds(lines), vis=[], out=[], i=0; while(i<lines.length){ vis.push(i); if(fold.col[i]&&end[i]>i){ out.push(lines[i]+'  ⋯ '+F('{0}줄',end[i]-i)); i=end[i]+1; } else { out.push(lines[i]); i++; } }
  fold.vis=vis; var st=code.scrollTop; fold.on=true; code.readOnly=true; VAL.set.call(code,out.join('\n')); code.scrollTop=st; }
function fdUnfold(keepCaret){ if(!fold.on) return false; var ln=0; try{ ln=rawVal().slice(0,code.selectionStart).split('\n').length-1; }catch(e){} var orig=fold.vis&&fold.vis[ln]!=null?fold.vis[ln]:ln, full=fold.full, st=code.scrollTop;
  fold.on=false; fold.col={}; fold.vis=null; code.readOnly=false; VAL.set.call(code,full); var pos=0; for(var k=0;k<orig;k++) pos=full.indexOf('\n',pos)+1; if(keepCaret!==false){ try{ code.setSelectionRange(pos,pos); }catch(e){} } code.scrollTop=st; paint(); caretPos(); return true; }
window.fdUnfold=function(){ return fdUnfold(); };
function fdToggle(orig){ var full=fold.on?fold.full:rawVal(); if(!fold.on){ fold.full=full; fold.col={}; } var end=fdEnds(full.split('\n')); if(!(end[orig]>orig)) return; if(fold.col[orig]) delete fold.col[orig]; else fold.col[orig]=true;
  if(!Object.keys(fold.col).length){ var st=code.scrollTop; fold.on=false; fold.vis=null; code.readOnly=false; VAL.set.call(code,full); code.scrollTop=st; paint(); return; }
  fdBuild(); paint(); }
gut.addEventListener('click',function(e){ var t=e.target; if(t&&t.getAttribute&&t.getAttribute('data-fd')!=null){ e.preventDefault(); fdToggle(+t.getAttribute('data-fd')); } });
code.addEventListener('keydown',function(e){ if(!fold.on) return; var k=e.key; if(/^(Arrow|Page|Home$|End$|Shift$|Control$|Meta$|Alt$|F\d)/.test(k)||k==='Escape'||((e.ctrlKey||e.metaKey)&&/^[acf]$/i.test(k))||((e.ctrlKey||e.metaKey)&&k==='Enter')) return; e.preventDefault(); e.stopPropagation(); fdUnfold(); toast('접힌 부분을 펼쳤어요'); },true);
['beforeinput','paste','cut','drop'].forEach(function(ev){ code.addEventListener(ev,function(e){ if(!fold.on) return; e.preventDefault(); fdUnfold(); toast('접힌 부분을 펼쳤어요'); }); });

/* ---------- highlighting ---------- */
var KW=/^(False|None|True|and|as|assert|async|await|break|class|continue|def|del|elif|else|except|finally|for|from|global|if|import|in|is|lambda|nonlocal|not|or|pass|raise|return|try|while|with|yield|match|case)$/;
var BI=/^(print|input|len|range|int|float|str|list|dict|set|tuple|bool|abs|min|max|sum|round|sorted|reversed|enumerate|zip|map|filter|open|type|isinstance|any|all|chr|ord|divmod|pow|super|self|format|help|id|iter|next|hex|bin|oct)$/;
var TOK=/(#[^\n]*)|([rRbBfFuU]{0,2}(?:"""[\s\S]*?(?:"""|$)|'''[\s\S]*?(?:'''|$)|"(?:\\.|[^"\\\n])*"?|'(?:\\.|[^'\\\n])*'?))|(\b\d[\d_]*(?:\.\d*)?(?:[eE][+-]?\d+)?j?\b|\b0[xXoObB][\da-fA-F_]+\b)|([A-Za-z_À-￿][\wÀ-￿]*)/g;
var errLine=0;
function paint(){
  if(fold.on&&errLine) fdUnfold(false);
  var src=rawVal(), h='', last=0, m, prevDef=false; TOK.lastIndex=0;
  if(curLang!=='python'&&LG().hl){ h=LG().hl(src); last=src.length; TOK.lastIndex=src.length; }
  while((m=TOK.exec(src))){ h+=esc(src.slice(last,m.index)); last=TOK.lastIndex; var t=m[0];
    if(m[1]) h+='<span class="c">'+esc(t)+'</span>';
    else if(m[2]) h+='<span class="s">'+esc(t)+'</span>';
    else if(m[3]) h+='<span class="n">'+esc(t)+'</span>';
    else if(KW.test(t)){ h+='<span class="k">'+t+'</span>'; prevDef=(t==='def'||t==='class'); continue; }
    else if(prevDef) h+='<span class="f">'+esc(t)+'</span>';
    else if(BI.test(t)) h+='<span class="b">'+t+'</span>';
    else h+=esc(t);
    prevDef=false; }
  if(last<src.length) h+=esc(src.slice(last));
  if(errLine){ var ls=h.split('\n'); if(ls[errLine-1]!=null) ls[errLine-1]='<span class="eline">'+(ls[errLine-1]||' ')+'</span>'; h=ls.join('\n'); }
  hl.innerHTML=h+'\n ';
  var n=src.split('\n').length, g='', fe=fold.on?fold.end:fdEnds(src.split('\n')), fv=fold.on?fold.vis:null; for(var i=0;i<n;i++){ var o=fv?fv[i]:i, ar=fe[o]>o?'<span class="fd'+(fold.on&&fold.col[o]?' cl':'')+'" data-fd="'+o+'">'+(fold.on&&fold.col[o]?'▸':'▾')+'</span>':''; g+='<div'+(o+1===errLine?' class="bad"':'')+'>'+ar+(o+1)+'</div>'; } gut.innerHTML=g;
  scrollSync(); if(window.fRefresh) window.fRefresh(); }
function scrollSync(){ hl.scrollTop=code.scrollTop; hl.scrollLeft=code.scrollLeft; gut.scrollTop=code.scrollTop; var fh=$('fhl'); if(fh){ fh.scrollTop=code.scrollTop; fh.scrollLeft=code.scrollLeft; } }
code.addEventListener('scroll',scrollSync);
function caretPos(){ var v=rawVal().slice(0,code.selectionStart).split('\n'), ln=fold.on&&fold.vis&&fold.vis[v.length-1]!=null?fold.vis[v.length-1]+1:v.length; $('pos').textContent=F('{0}줄 {1}칸',ln,v[v.length-1].length+1); }
code.addEventListener('input',function(e){ if(errLine){ errLine=0; } paint(); saveSoon(); caretPos(); if(e.isComposing||/^delete/.test(e.inputType||'')||e.inputType==='insertLineBreak') acHide(); else acUpdate(); if(LG().live) liveSoon(); });
['keyup','click','select'].forEach(function(e){ code.addEventListener(e,caretPos); });
function ins(t){ code.focus(); if(!document.execCommand('insertText',false,t)){ var a=code.selectionStart,b=code.selectionEnd; code.setRangeText(t,a,b,'end'); code.dispatchEvent(new Event('input')); } }
code.addEventListener('keydown',function(e){
  if(ac.open){
    if(e.key==='ArrowDown'||e.key==='ArrowUp'){ e.preventDefault(); ac.sel=(ac.sel+(e.key==='ArrowDown'?1:ac.items.length-1))%ac.items.length; acMove(); return; }
    if(e.key==='Tab'&&!e.shiftKey&&!e.ctrlKey&&!e.altKey){ e.preventDefault(); acPick(); return; }
    if(e.key==='Escape'){ e.preventDefault(); e.stopPropagation(); acHide(); return; }
    if(e.key==='Enter'||e.key==='ArrowLeft'||e.key==='ArrowRight'||e.key==='Home'||e.key==='End') acHide();
  }
  if((e.ctrlKey||e.metaKey)&&e.code==='Space'){ e.preventDefault(); acUpdate(true); return; }
  if((e.ctrlKey||e.metaKey)&&e.key==='Enter'){ e.preventDefault(); run(); return; }
  if(e.key==='Tab'&&!e.altKey&&!e.ctrlKey&&!e.metaKey){ e.preventDefault(); var v=code.value, a=code.selectionStart, b=code.selectionEnd;
    if(a===b&&!e.shiftKey){ ins(IN); return; }
    var ls=v.lastIndexOf('\n',a-1)+1, le=v.indexOf('\n',b-(b>a&&v[b-1]==='\n'?1:0)); if(le<0) le=v.length;
    var block=v.slice(ls,le), nb=e.shiftKey?block.replace(new RegExp('^( {1,'+IN.length+'}|\\t)','gm'),''):block.replace(/^/gm,IN);
    code.setSelectionRange(ls,le); ins(nb); code.setSelectionRange(ls,ls+nb.length); return; }
  if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing){ var v2=code.value, p=code.selectionStart, line=v2.slice(v2.lastIndexOf('\n',p-1)+1,p), ind=/^\s*/.exec(line)[0];
    if(curLang==='python'){ if(/:\s*(#.*)?$/.test(line)) ind+=IN; else if(/^\s*(return|break|continue|pass|raise)\b/.test(line)) ind=ind.slice(0,Math.max(0,ind.length-4)); }
    else { var op=LG().open; if(op&&op.test(line)){ ind+=IN; var nx0=v2[p], cl={'{':'}','[':']','(':')'}[line.trim().slice(-1)];
      if(cl&&nx0===cl&&curLang!=='beaconscript'){ e.preventDefault(); ins('\n'+ind+'\n'+ind.slice(0,ind.length-IN.length)); var np0=p+1+ind.length; code.setSelectionRange(np0,np0); return; } } }
    e.preventDefault(); ins('\n'+ind); return; }
  if(e.key==='Backspace'&&code.selectionStart===code.selectionEnd){ var v3=code.value, q=code.selectionStart, lb=v3.slice(v3.lastIndexOf('\n',q-1)+1,q);
    if(lb.length&&/^ +$/.test(lb)&&lb.length%IN.length===0){ e.preventDefault(); code.setSelectionRange(q-IN.length,q); ins(''); } }
  var pairs={'(':')','[':']','{':'}','"':'"',"'":"'"};
  if(pairs[e.key]&&!e.ctrlKey&&!e.metaKey&&code.selectionStart===code.selectionEnd){ var nx=code.value[code.selectionStart]||'';
    if((e.key==='"'||e.key==="'")&&nx===e.key){ e.preventDefault(); code.setSelectionRange(code.selectionStart+1,code.selectionStart+1); return; }
    if(!nx||/[\s)\]}:,]/.test(nx)){ if((e.key==='"'||e.key==="'")&&/\w/.test(code.value[code.selectionStart-1]||'')) return; e.preventDefault(); ins(e.key+pairs[e.key]); code.setSelectionRange(code.selectionStart-1,code.selectionStart-1); } return; }
  if(/^[)\]}]$/.test(e.key)&&code.value[code.selectionStart]===e.key&&code.selectionStart===code.selectionEnd){ e.preventDefault(); code.setSelectionRange(code.selectionStart+1,code.selectionStart+1); }
});

/* ---------- auto-complete (Tab to accept) ---------- */
var D=window.FPY_DICT||{cats:[],list:[]}, ac={open:false, items:[], sel:0, start:0};
var KWS=D.list.filter(function(x){ return x.c==='syntax'; }), BIS=D.list.filter(function(x){ return x.c==='basic'; });
function byCat(c){ return D.list.filter(function(x){ return x.c===c; }); }
var acBox=document.createElement('div'); acBox.id='ac'; acBox.hidden=true; document.body.appendChild(acBox);
var mir=document.createElement('div'); mir.id='mir'; mir.setAttribute('aria-hidden','true'); document.body.appendChild(mir);
function acHide(){ ac.open=false; acBox.hidden=true; }
function inStrOrComment(line){ var q=null, i=0; for(;i<line.length;i++){ var c=line[i]; if(q){ if(c==='\\') i++; else if(c===q) q=null; } else if(c==='#') return true; else if(c==='"'||c==="'") q=c; } return !!q; }
function userNames(src){ var set={}, m, re;
  [/\bdef\s+([A-Za-z_À-￿][\wÀ-￿]*)/g, /\bclass\s+([A-Za-z_À-￿][\wÀ-￿]*)/g].forEach(function(r){ while((m=r.exec(src))) set[m[1]]=m[0].indexOf('def')===0?'함수':'클래스'; });
  re=/^[ \t]*([A-Za-z_À-￿][\wÀ-￿]*(?:\s*,\s*[A-Za-z_À-￿][\wÀ-￿]*)*)\s*(?:[-+*\/%]|\/\/|\*\*)?=(?!=)/gm; while((m=re.exec(src))) m[1].split(/\s*,\s*/).forEach(function(n){ set[n]=set[n]||'변수'; });
  re=/\bfor\s+([A-Za-z_À-￿][\wÀ-￿]*(?:\s*,\s*[A-Za-z_À-￿][\wÀ-￿]*)*)\s+in\b/g; while((m=re.exec(src))) m[1].split(/\s*,\s*/).forEach(function(n){ set[n]=set[n]||'변수'; });
  re=/\bdef\s+[\wÀ-￿]+\s*\(([^)]*)\)/g; while((m=re.exec(src))) m[1].split(',').forEach(function(a){ a=a.trim().split(/[=:]/)[0].replace(/^\*+/,'').trim(); if(/^[A-Za-z_À-￿][\wÀ-￿]*$/.test(a)) set[a]=set[a]||'변수'; });
  re=/\bas\s+([A-Za-z_À-￿][\wÀ-￿]*)/g; while((m=re.exec(src))) set[m[1]]=set[m[1]]||'변수';
  return set; }
function modules(src){ var mods={}, star={}, m, re=/^[ \t]*import\s+(.+)$/gm;
  while((m=re.exec(src))) m[1].split(',').forEach(function(part){ var mm=/^\s*([\w.]+)(?:\s+as\s+(\w+))?/.exec(part); if(!mm) return; var base=mm[1]==='matplotlib.pyplot'?'plot':mm[1].split('.')[0]; mods[mm[2]||(mm[1]==='matplotlib.pyplot'?'matplotlib':mm[1].split('.')[0])]=base; if(mm[1]==='matplotlib.pyplot'&&!mm[2]) mods['matplotlib.pyplot']='plot'; });
  re=/^[ \t]*from\s+([\w.]+)\s+import\s+(.+)$/gm; while((m=re.exec(src))){ var mod=m[1]==='matplotlib'||m[1]==='matplotlib.pyplot'?'plot':m[1]; if(m[2].trim()==='*') star[mod]=1; else m[2].split(',').forEach(function(n){ var nn=/^\s*(\w+)(?:\s+as\s+(\w+))?/.exec(n); if(nn){ star['name:'+(nn[2]||nn[1])]=mod; } }); }
  return {mods:mods, star:star}; }
function turtleVars(src){ var set={}, m, re=/([A-Za-z_]\w*)\s*=\s*(?:turtle\.)?(?:Turtle|Pen|RawTurtle)\(/g; while((m=re.exec(src))) set[m[1]]=1; return set; }
function rank(list,pre,keyf){ var lo=pre.toLowerCase(), a=[], b=[]; list.forEach(function(x){ var n=keyf(x), l=n.toLowerCase(); if(l.indexOf(lo)===0) a.push(x); else if(lo.length>1&&l.indexOf(lo)>0) b.push(x); }); return a.concat(b); }
function acOther(force){ var pos=code.selectionStart; if(pos!==code.selectionEnd) return null; var src=code.value, ls=src.lastIndexOf('\n',pos-1)+1, line=src.slice(ls,pos), L=LG();
  var wm=/([A-Za-z_$\u00c0-\uffff][\w$\u00c0-\uffff-]*)$/.exec(line), pre=wm?wm[1]:''; if(L.sug){ var before=line.slice(0,line.length-pre.length); var cx=src.slice(0,ls); if(!pre&&!force&&(!before.trim()||!/\s$/.test(before))) return null; if(/^\d/.test(pre)) return null; var its=rank(L.sug(before,pre,cx).map(function(w){ return w; }),pre,function(x){ return x.n; }); if(!pre) its=L.sug(before,pre,cx); if(!its.length||(its.length===1&&its[0].n===pre&&!force)) return null; return {items:its.slice(0,2000), start:pos-pre.length, pre:pre}; }
  if((!pre&&!force)||/^\d/.test(pre)) return null;
  if(curLang==='json'||(curLang!=='html'&&/(^|[^\\])"[^"]*$/.test(line))) return null;
  var pool=(L.words||[]).map(function(w){ return {n:w[0],i:w[1],d:w[2]}; }), seen={}; pool.forEach(function(x){ seen[x.n]=1; });
  if(curLang!=='html'){ var mm, re=/[A-Za-z_$][\w$]{2,}/g, cnt=0; while((mm=re.exec(src))&&cnt<400){ cnt++; if(!seen[mm[0]]&&mm.index!==pos-pre.length){ seen[mm[0]]=1; pool.push({n:mm[0],i:mm[0],d:'쓴 이름'}); } } }
  var items=rank(pool,pre,function(x){ return x.n; }); if(!items.length) return null; if(!force&&items.length===1&&items[0].n===pre) return null;
  return {items:items.slice(0,8), start:pos-pre.length, pre:pre}; }
function acItems(force){
  if(curLang!=='python') return acOther(force);
  var pos=code.selectionStart; if(pos!==code.selectionEnd) return null;
  var src=code.value, ls=src.lastIndexOf('\n',pos-1)+1, line=src.slice(ls,pos);
  if(inStrOrComment(line)) return null;
  var mm=/([A-Za-z_][\w.]*)\.([A-Za-z_À-￿][\wÀ-￿]*)?$/.exec(line), items=[], start, pre;
  if(mm){ pre=mm[2]||''; start=pos-pre.length; var owner=mm[1], info=modules(src), base=info.mods[owner], tv=turtleVars(src), pool;
    if(base==='turtle') pool=byCat('turtle').map(function(x){ return x.n==='turtle.Turtle'?{c:'turtle',n:'Turtle',i:'Turtle()',d:x.d,e:x.e}:x; }).filter(function(x){ return x.n!=='bgcolor'||true; });
    else if(base==='math') pool=byCat('math'); else if(base==='random') pool=byCat('random'); else if(base==='plot') pool=byCat('plot');
    else if(tv[owner]) pool=byCat('turtle').filter(function(x){ return x.n!=='turtle.Turtle'&&x.n!=='bgcolor'; });
    else { var seen={}; pool=byCat('str').concat(byCat('list'),byCat('dict')).filter(function(x){ if(seen[x.n]) return false; seen[x.n]=1; return true; }); }
    items=rank(pool,pre,function(x){ return x.n; }); if(!pre&&!force&&!items.length) return null; }
  else { var wm=/([A-Za-z_À-￿][\wÀ-￿]*)$/.exec(line); pre=wm?wm[1]:''; start=pos-pre.length;
    if(!pre&&!force) return null; if(/^\d/.test(pre)) return null;
    var names=userNames(src), info2=modules(src), pool2=KWS.concat(BIS), seenN={};
    Object.keys(info2.mods).forEach(function(k){ if(k.indexOf('.')<0) pool2.push({c:'mod',n:k,i:k,d:'불러온 모듈'}); });
    ['turtle','math','random','plot'].forEach(function(mod){ if(info2.star[mod]) byCat(mod==='plot'?'plot':mod).forEach(function(x){ pool2.push({c:mod,n:x.n.replace(/^turtle\./,''),i:x.i.replace(/^turtle\./,''),d:x.d,e:x.e}); }); });
    Object.keys(names).forEach(function(n){ pool2.push({c:'user',n:n,i:n,d:names[n]}); });
    var seenK={}; pool2=pool2.filter(function(x){ var k=x.n; if(seenK[k]) return false; seenK[k]=1; return true; });
    items=rank(pool2,pre,function(x){ return x.n; });
    var ex=items.filter(function(x){ return x.n===pre; }); if(!force&&items.length===1&&ex.length===1) return null; }
  if(!items.length) return null; return {items:items.slice(0,8), start:start, pre:pre}; }
function caretXY(){ var cs=getComputedStyle(code); mir.style.cssText='position:fixed;left:-9999px;top:0;visibility:hidden;white-space:pre;overflow:hidden;font:'+cs.font+';letter-spacing:0;tab-size:4;padding:'+cs.padding+';width:'+code.clientWidth+'px;line-height:'+cs.lineHeight;
  mir.textContent=code.value.slice(0,code.selectionStart); var sp=document.createElement('span'); sp.textContent='​'; mir.appendChild(sp);
  var r=code.getBoundingClientRect(), lh=parseFloat(cs.lineHeight)||21;
  return {x:r.left+sp.offsetLeft-code.scrollLeft, y:r.top+sp.offsetTop-code.scrollTop+lh}; }
function acMove(){ var o=acBox.querySelector('.aci.on'); if(o) o.classList.remove('on'); var n=acBox.children[ac.sel]; if(n&&n.classList.contains('aci')){ n.classList.add('on'); if(n.scrollIntoView) n.scrollIntoView({block:'nearest'}); } else acRender(); }
function acRender(){ acBox.innerHTML=''; ac.items.forEach(function(x,i){ var d=document.createElement('div'); d.className='aci'+(i===ac.sel?' on':'');
    var n=document.createElement('b'); n.textContent=x.n; var s=document.createElement('span'); s.textContent=T(x.d||''); d.appendChild(n); d.appendChild(s);
    d.onmousedown=function(e){ e.preventDefault(); ac.sel=i; acPick(); }; acBox.appendChild(d); });
  var h=document.createElement('div'); h.className='ach'; h.textContent=T('Tab 키로 넣기 · ↑↓ 고르기 · Esc 닫기'); acBox.appendChild(h);
  var p=caretXY(); acBox.hidden=false; var w=acBox.offsetWidth, hh=acBox.offsetHeight, x=Math.max(6,Math.min(innerWidth-w-6,p.x)), y=p.y+4;
  if(y+hh>innerHeight-6){ y=p.y-(parseFloat(getComputedStyle(code).lineHeight)||21)-hh-4; if(y<6) y=6; } acBox.style.left=x+'px'; acBox.style.top=y+'px'; var se=acBox.querySelector('.aci.on'); if(se&&se.scrollIntoView) se.scrollIntoView({block:'nearest'}); }
function acUpdate(force){ var r=acItems(force); if(!r){ acHide(); return; } ac.items=r.items; ac.start=r.start; ac.sel=0; ac.open=true; acRender(); }
function acPick(){ var x=ac.items[ac.sel]; if(!x){ acHide(); return; } var pos=code.selectionStart, line=code.value.slice(code.value.lastIndexOf('\n',pos-1)+1,pos), ind=/^\s*/.exec(line)[0];
  var txt=x.i.replace(/\n/g,'\n'+ind), at=txt.indexOf('$0'); txt=txt.replace('$0','');
  code.setSelectionRange(ac.start,pos); acHide(); ins(txt); if(at>=0){ var np=ac.start+at; code.setSelectionRange(np,np); } caretPos(); if(LG().sug&&at<0&&/ $/.test(txt)) acUpdate(); }
code.addEventListener('blur',function(){ setTimeout(acHide,120); });
code.addEventListener('scroll',acHide); code.addEventListener('mousedown',acHide);
window.addEventListener('resize',acHide);

/* ---------- dictionary (사전) ---------- */
var dictCat='all', PFX={turtle:'t.',plot:'plt.',math:'math.',random:'random.',str:'.',list:'.',dict:'.'};
function drawDict(){ var q=$('dictQ').value.trim().toLowerCase(), box=$('dictList'); box.innerHTML='';
  var chips=$('dictCats'); if(!chips.children.length){ [['all','전체']].concat(D.cats).forEach(function(c){ var b=document.createElement('button'); b.type='button'; b.dataset.c=c[0]; b.textContent=T(c[1]); b.onclick=function(){ dictCat=c[0]; drawDict(); }; chips.appendChild(b); }); }
  Array.prototype.forEach.call(chips.children,function(b){ b.classList.toggle('on',b.dataset.c===dictCat); });
  var n=0; D.list.forEach(function(x){ if(dictCat!=='all'&&x.c!==dictCat) return;
    if(q&&(x.n+' '+x.d+' '+T(x.d)+' '+(PFX[x.c]||'')+x.n).toLowerCase().indexOf(q)<0) return; n++;
    var row=document.createElement('button'); row.type='button'; row.className='drow'; var p=(x.n==='turtle.Turtle')?'':(PFX[x.c]||'');
    var h=document.createElement('code'); h.textContent=p+x.n; var d=document.createElement('span'); d.textContent=T(x.d); row.appendChild(h); row.appendChild(d);
    if(x.e){ var e=document.createElement('pre'); e.textContent=trCode(x.e); row.appendChild(e); }
    row.onclick=function(){ closeDlg('dictDlg'); var t=p+x.i.replace(/\n/g,'\n'), at=t.indexOf('$0'); t=t.replace('$0',''); var base=code.selectionStart; code.focus(); ins(t); if(at>=0) code.setSelectionRange(base+at,base+at); caretPos(); };
    box.appendChild(row); });
  if(!n){ var e2=document.createElement('p'); e2.className='none'; e2.textContent=T('찾는 명령이 없어요'); box.appendChild(e2); } }
$('dictBtn').onclick=function(){ $('dictDlg').classList.add('open'); drawDict(); setTimeout(function(){ $('dictQ').focus(); },30); };
$('dictQ').addEventListener('input',drawDict);

/* ---------- files ---------- */
function uid(){ return Date.now().toString(36)+Math.random().toString(36).slice(2,6); }
function loadIdx(){ try{ var o=JSON.parse(localStorage.getItem(LS)||'null'); if(o&&Array.isArray(o.files)) return o; }catch(e){} return {v:1,last:null,files:[]}; }
var idx=loadIdx(), file=null, saveT=null;
function readFile(id){ try{ return localStorage.getItem(FILE+id); }catch(e){ return null; } }
function writeIdx(){ try{ localStorage.setItem(LS,JSON.stringify(idx)); }catch(e){} }
function snap(){ return JSON.stringify({n:file.name, c:code.value, i:$('stdin').value, l:curLang}); }
function saveNow(){ clearTimeout(saveT); saveT=null; if(!file) return; file.t=Date.now(); file.name=$('fileName').value.trim()||T('새 파일'); file.stdin=$('stdin').value; file.lang=curLang; idx.last=file.id;
  if(idx.files.indexOf(file)<0) idx.files.unshift(file);
  try{ localStorage.setItem(FILE+file.id,code.value); localStorage.setItem(LS,JSON.stringify(idx)); $('saved').textContent=T('저장됨'); }catch(e){ toast('저장 공간이 부족해서 저장하지 못했어요'); }
  if(window.FFVer) FFVer.tick('python.'+file.id,snap); if(window.FFCo) FFCo.touch(); }
/* while 같이 고치기 is on, only the file of the room stays open */
var coFile=null, coLoad=false;
function coBlock(f){ if(coLoad||!window.FFCo||!FFCo.active()){ coFile=null; return false; } if(!coFile) coFile=file; if(f===coFile) return false; toast('같이 고치는 동안에는 다른 파일로 바꿀 수 없어요'); return true; }
function saveSoon(){ $('saved').textContent=''; clearTimeout(saveT); saveT=setTimeout(saveNow,600); if(window.FFCo) FFCo.touch(); }
function openFile(f){ if(coBlock(f)) return; if(file&&file!==f) saveNow(); file=f; if(idx.files.indexOf(f)<0) idx.files.unshift(f);
  $('fileName').value=f.name||''; code.value=readFile(f.id)||''; $('stdin').value=f.stdin||''; $('stdinBox').open=!!f.stdin; setLang(f.lang||'python',true); errLine=0; paint(); caretPos(); code.scrollTop=0; saveNow(); }
function newFile(name,src,stdin,lang){ if(coBlock(null)) return null; var f={id:uid(), name:name||T('새 파일'), t:Date.now(), stdin:stdin||'', lang:lang||'python'}; try{ localStorage.setItem(FILE+f.id,src||''); }catch(e){} idx.files.unshift(f); openFile(f); return f; }
$('fileName').addEventListener('input',saveSoon);
$('fileName').addEventListener('keydown',function(e){ if(e.key==='Enter'){ e.preventDefault(); code.focus(); } });
$('stdin').addEventListener('input',saveSoon);

function ago(t){ return window.FFVer?T(FFVer.ago(t)):new Date(t).toLocaleString(); }
function closeDlg(id){ $(id).classList.remove('open'); }
Array.prototype.forEach.call(document.querySelectorAll('.ov'),function(ov){ ov.addEventListener('mousedown',function(e){ if(e.target===ov) ov.classList.remove('open'); });
  Array.prototype.forEach.call(ov.querySelectorAll('[data-close]'),function(b){ b.onclick=function(){ ov.classList.remove('open'); }; }); });
function drawMgr(){ var ul=$('fileList'); ul.innerHTML='';
  idx.files.slice().sort(function(a,b){ return (b.t||0)-(a.t||0); }).forEach(function(f){ var li=document.createElement('li'); if(f===file) li.className='on';
    var nm=document.createElement('div'); nm.className='dn'; nm.setAttribute('data-notr',''); var b=document.createElement('b'); b.textContent=f.name; var sm=document.createElement('small'); sm.innerHTML=lgi(f.lang||'python')+esc(((FC.langs[f.lang||'python']||{}).name||'Python')+' · '+ago(f.t||Date.now())); nm.appendChild(b); nm.appendChild(sm);
    nm.onclick=function(){ openFile(f); closeDlg('mgrDlg'); };
    var rn=document.createElement('button'); rn.className='ib'; rn.title=T('이름 바꾸기'); rn.setAttribute('aria-label',T('이름 바꾸기')); rn.textContent='✏️';
    rn.onclick=function(){ var inp=document.createElement('input'); inp.value=f.name; inp.setAttribute('data-notr',''); li.replaceChild(inp,nm); inp.focus(); inp.select();
      function done(){ var v=inp.value.trim(); if(v){ f.name=v; if(f===file) $('fileName').value=v; writeIdx(); } drawMgr(); }
      inp.onkeydown=function(e){ if(e.key==='Enter') done(); if(e.key==='Escape'){ e.stopPropagation(); drawMgr(); } }; inp.onblur=done; };
    var del=document.createElement('button'); del.className='ib'; del.title=T('지우기'); del.setAttribute('aria-label',T('지우기')); del.textContent='🗑️';
    del.onclick=function(){ if(delFile(f)) drawMgr(); };
    li.appendChild(nm); li.appendChild(rn); li.appendChild(del); ul.appendChild(li); }); }
$('newBtn').onclick=function(){ var L=LG(); newFile(T('새 파일'),curLang==='python'?'':(L.starter||''),'',curLang); closeDlg('mgrDlg'); code.focus(); };
$('verBtn').onclick=function(){ if(!window.FFVer||!file) return; saveNow(); FFVer.open({key:'python.'+file.id,title:'버전 기록',get:snap,toast:toast,
  put:function(s){ var o=JSON.parse(s); if(o.l&&o.l!==curLang) setLang(o.l,true); code.value=o.c||''; $('fileName').value=o.n||''; $('stdin').value=o.i||''; errLine=0; paint(); saveNow(); },
  describe:function(s){ var o=JSON.parse(s); return F('{0}줄',(o.c||'').split('\n').length); }}); };

/* ---------- menus ---------- */
function closeMenus(){ Array.prototype.forEach.call(document.querySelectorAll('.menu.open'),function(m){ m.classList.remove('open'); }); }
function popMenu(menu,btn){ var open=menu.classList.contains('open'); closeMenus(); if(open) return; menu.classList.add('open');
  var r=btn.getBoundingClientRect(), w=menu.offsetWidth; menu.style.top=(r.bottom+6)+'px'; menu.style.left=Math.max(8,Math.min(innerWidth-w-8,r.right-w))+'px'; }
document.addEventListener('mousedown',function(e){ if(!e.target.closest('.menu')&&!e.target.closest('#exBtn')&&!e.target.closest('#langBtn')&&!e.target.closest('#fileBtn')) closeMenus(); });
function buildEx(){ var m=$('exMenu'); m.innerHTML=''; var h=document.createElement('div'); h.className='mh'; h.textContent=T('예제를 지금 파일에 불러와요 (원래 코드는 되돌리기로 살려요)'); m.appendChild(h);
  (curLang==='python'?(window.FPY_EX||[]):(LG().ex||[])).forEach(function(ex){ var b=document.createElement('button'); b.textContent=T(ex[0]);
    b.onclick=function(){ closeMenus(); var prev={c:code.value, i:$('stdin').value};
      code.value=curLang==='python'?trCode(ex[1]):ex[1]; $('stdin').value=ex[2]||''; $('stdinBox').open=!!ex[2]; errLine=0; paint(); caretPos(); code.scrollTop=0; saveNow(); if(LG().live) liveSoon();
      if(window.FFUndo) FFUndo.show(T('예제를 이 파일에 불러왔어요. ▶ 실행을 눌러 보세요'),function(){ code.value=prev.c; $('stdin').value=prev.i; errLine=0; paint(); saveNow(); }); else toast('예제를 이 파일에 불러왔어요'); };
    m.appendChild(b); }); }
$('exBtn').onclick=function(){ popMenu($('exMenu'),this); };
function fm(k){ document.querySelector('#fileMenu [data-f="'+k+'"]').click(); }
/* 지우기: the file goes to the 휴지통 of the 파일 window (../ffile.js FFTrash) for 30 days; 되돌리기 and 되살리기 both take it out of there */
function delFile(f){ if(f===file&&window.FFCo&&FFCo.active()){ toast('같이 고치는 동안에는 이 파일을 지울 수 없어요'); return false; } if(f===file) saveNow();
  var tid=window.FFTrash?FFTrash.move('code',f.name,[FILE+f.id],f):'-'; if(!tid){ toast('휴지통에 넣지 못해서 지우지 않았어요. 서버 연결을 확인하거나, 저장 공간이 꽉 찼다면 휴지통부터 비워 주세요'); return false; }
  if(!window.FFTrash) try{ localStorage.removeItem(FILE+f.id); }catch(e){}
  idx.files.splice(idx.files.indexOf(f),1);
  if(f===file){ file=null; if(idx.files.length) openFile(idx.files[0]); else newFile(); } writeIdx();
  if(window.FFUndo&&window.FFTrash) FFUndo.show(F('"{0}" 파일을 지웠어요',f.name),function(){ var back=null; if(FFTrash.restore(tid,function(m){ back=unDel(m); return !!back; })){ openFile(back); if($('mgrDlg').classList.contains('open')) drawMgr(); } else toast('되살리지 못했어요. 서버 연결과 남은 저장 공간을 확인해 주세요'); });
  return true; }
function unDel(m){ if(!m||!m.id) return false; var f=idx.files.filter(function(x){ return x.id===m.id; })[0], add=!f; if(add){ f=m; f.t=Date.now(); idx.files.push(f); } try{ localStorage.setItem(LS,JSON.stringify(idx)); }catch(e){ if(add) idx.files.splice(idx.files.indexOf(f),1); return false; } return f; }
$('fileBtn').onclick=function(){ saveNow(); FFFile.open({
  items:function(){ return idx.files.slice().sort(function(a,b){ return (b.t||0)-(a.t||0); }).map(function(f){ return {id:f.id,name:f.name,sub:ago(f.t||Date.now()),current:f===file}; }); },
  onOpen:function(id,cur){ var f=idx.files.filter(function(x){ return x.id===id; })[0]; if(f&&!cur) openFile(f); },
  onNew:function(){ var L=LG(); newFile(T('새 파일'),curLang==='python'?'':(L.starter||''),'',curLang); code.focus(); },
  onRename:function(id,v){ var f=idx.files.filter(function(x){ return x.id===id; })[0]; if(!f) return; f.name=v; if(f===file) $('fileName').value=v; writeIdx(); },
  onDel:function(id){ var f=idx.files.filter(function(x){ return x.id===id; })[0]; if(f) delFile(f); }, trash:{tool:'code',restore:unDel},
  actions:[{label:'파일 열기',sub:'내 컴퓨터의 코드 파일',run:function(){ fm('open'); }},{label:'파일로 받기',sub:'지금 코드를 파일로 저장해요',run:function(){ fm('save'); }},{label:'AI 설정',run:function(){ fm('ai'); }}],
  foot:[{label:'📊 현재 사용량 보기',run:function(){ fm('usage'); }}] }); };
Array.prototype.forEach.call(document.querySelectorAll('[data-f]'),function(b){ b.onclick=function(){ closeMenus(); var k=b.dataset.f;
  if(k==='usage'){ if(window.FFUsage) FFUsage.open(); }
  else if(k==='open'){ $('openFile').value=''; $('openFile').click(); }
  else if(k==='save'){ saveNow(); var a=document.createElement('a'), u=URL.createObjectURL(new Blob([code.value],{type:LG().mime||'text/plain'})); a.href=u; a.download=(file.name.replace(/[\\/:*?"<>|]+/g,' ').trim()||'main').replace(new RegExp('\\.'+LG().ext+'$'),'')+'.'+LG().ext; document.body.appendChild(a); a.click(); a.remove(); setTimeout(function(){ URL.revokeObjectURL(u); },4000); }
  else if(k==='ai'&&window.FFAI) FFAI.settings(); }; });
$('openFile').onchange=function(){ var f=this.files[0]; if(!f) return; f.text().then(function(t){ var em=/\.([A-Za-z0-9]+)$/.exec(f.name), ex=em?em[1].toLowerCase():'', lg='python'; FC.order.forEach(function(k){ if(FC.langs[k].ext===ex||(k==='javascript'&&(ex==='mjs'))||(k==='html'&&ex==='htm')) lg=k; }); newFile(f.name.replace(/\.[A-Za-z0-9]+$/,''),t,'',lg); toast('파일을 열었어요'); }); };

/* ---------- output ---------- */
var atBottom=true;
out.addEventListener('scroll',function(){ atBottom=out.scrollTop+out.clientHeight>=out.scrollHeight-30; });
function stick(){ if(atBottom) out.scrollTop=out.scrollHeight; }
var lastPre=null, outChars=0;
function write(t,cls){ if(outChars>200000){ if(outChars<1e9){ outChars=1e9; sys(T('결과가 너무 길어서 나머지는 보여 주지 않아요')); } return; } outChars+=t.length;
  if(!lastPre||lastPre.dataset.c!==(cls||'')){ lastPre=document.createElement('pre'); lastPre.dataset.c=cls||''; if(cls) lastPre.className=cls; out.appendChild(lastPre); }
  lastPre.appendChild(document.createTextNode(t)); stick(); }
function sys(t,cls){ var d=document.createElement('div'); d.className='sys'+(cls?' '+cls:''); d.textContent=t; out.appendChild(d); lastPre=null; stick(); return d; }
$('clearBtn').onclick=function(){ out.innerHTML=''; lastPre=null; outChars=0; tur=null; if(curLang!=='python') $('pv').innerHTML=''; };

/* ---------- turtle canvas ---------- */
var tur=null, TW=600, TH=500;
function turtleCanvas(){ if(tur) return tur;
  var cv=document.createElement('canvas'), dpr=Math.min(2,window.devicePixelRatio||1); cv.width=TW*dpr; cv.height=TH*dpr; cv.style.width=TW+'px';
  var base=document.createElement('canvas'); base.width=cv.width; base.height=cv.height;
  out.appendChild(cv); lastPre=null; stick();
  tur={cv:cv, g:cv.getContext('2d'), base:base, b:base.getContext('2d'), dpr:dpr, bg:'#ffffff', q:[], ts:{}, raf:0};
  [tur.g,tur.b].forEach(function(g){ g.setTransform(dpr,0,0,-dpr,TW*dpr/2,TH*dpr/2); g.lineCap='round'; g.lineJoin='round'; });
  return tur; }
function tdraw(c){ var b=tur.b;
  if(c[0]==='l'){ b.strokeStyle=c[5]; b.lineWidth=Math.max(.5,c[6]); b.beginPath(); b.moveTo(c[1],c[2]); b.lineTo(c[3],c[4]); b.stroke(); }
  else if(c[0]==='f'){ b.fillStyle=c[2]; b.beginPath(); c[1].forEach(function(p,i){ if(i) b.lineTo(p[0],p[1]); else b.moveTo(p[0],p[1]); }); b.closePath(); b.fill('evenodd'); }
  else if(c[0]==='d'){ b.fillStyle=c[4]; b.beginPath(); b.arc(c[1],c[2],c[3]/2,0,Math.PI*2); b.fill(); }
  else if(c[0]==='w'){ b.save(); b.scale(1,-1); b.fillStyle=c[4]; b.font=Math.round(c[5]*1.4)+'px "Noto Sans KR",sans-serif'; b.textAlign=c[6]==='center'?'center':c[6]==='right'?'right':'left'; b.fillText(c[3],c[1],-c[2]-3); b.restore(); }
  else if(c[0]==='s'){ arrow(b,c[1],c[2],c[3],c[4]); }
  else if(c[0]==='b'){ tur.bg=c[1]; }
  else if(c[0]==='c'){ b.save(); b.setTransform(1,0,0,1,0,0); b.clearRect(0,0,tur.base.width,tur.base.height); b.restore(); }
  else if(c[0]==='t'){ tur.ts[c[1]]={x:c[2],y:c[3],h:c[4],v:c[5],c:c[6]}; } }
function arrow(g,x,y,h,col){ g.save(); g.translate(x,y); g.rotate(h*Math.PI/180); g.fillStyle=col||'#000'; g.strokeStyle='rgba(0,0,0,.55)'; g.lineWidth=1;
  g.beginPath(); g.moveTo(10,0); g.lineTo(-6,6.5); g.lineTo(-3,0); g.lineTo(-6,-6.5); g.closePath(); g.fill(); g.stroke(); g.restore(); }
function tshow(){ var g=tur.g; g.save(); g.setTransform(1,0,0,1,0,0); g.fillStyle=tur.bg; g.fillRect(0,0,tur.cv.width,tur.cv.height); g.drawImage(tur.base,0,0); g.restore();
  for(var k in tur.ts){ var t=tur.ts[k]; if(t.v) arrow(g,t.x,t.y,t.h,t.c); } }
function tpump(){ tur.raf=0; var budget=0, q=tur.q, n=0;
  while(q.length){ var c=q[0], sp=c[0]==='l'?c[7]:c[0]==='t'?c[7]:null;
    if(c[0]==='l'){ var cost=sp===0?0:1/Math.max(1,Math.round(Math.pow(sp,1.7)/2)); if(budget+cost>1&&n) break; budget+=cost; n++; }
    tdraw(q.shift()); if(budget>=1) break; }
  tshow(); if(q.length) tur.raf=requestAnimationFrame(tpump); else checkDone(); }
var drew=false;
function emptyHint(){ if(outChars===0&&!drew&&!(tur&&tur.q&&tur.q.length)&&!$('pv').children.length) sys(T('(출력이 없어요 — print나 console.log가 한 번도 실행되지 않았어요)')); }
function onTurtle(j){ drew=true; var cmds; try{ cmds=JSON.parse(j); }catch(e){ return; } var t=turtleCanvas(); Array.prototype.push.apply(t.q,cmds); if(!t.raf) t.raf=requestAnimationFrame(tpump); }

/* a picture from the real matplotlib (plt.show(), or figures left at the end of a run) */
function onImage(u){ if(!/^data:image\/png;base64,/.test(u)) return; drew=true; var im=new Image(); im.src=u; im.alt=T('그래프'); im.style.cssText='display:block;max-width:100%;background:#fff;margin:6px 0'; im.onload=stick; out.appendChild(im); lastPre=null; stick(); }
function pkgFail(f){ if(f.net&&f.net.length) sys(F('{0}: 패키지를 내려받지 못했어요. 인터넷 연결을 확인하고 다시 실행해 주세요.',f.net.join(', ')),'err');
  if(f.pip&&f.pip.length) sys(F('{0}: 브라우저에서 설치하지 못한 패키지예요. 파이썬만으로 된 패키지(PyPI)만 설치할 수 있어요. 이름이 맞는지, 인터넷이 연결됐는지 확인해 주세요.',f.pip.join(', ')),'err'); }
/* ---------- graphs ---------- */
function nice(lo,hi,n){ var span=hi-lo||1, step=Math.pow(10,Math.floor(Math.log10(span/n))), err=span/n/step; step*=err>=7.5?10:err>=3.5?5:err>=1.5?2:1;
  var a=Math.floor(lo/step)*step, ticks=[]; for(var v=a;v<=hi+step*1e-9;v+=step) if(v>=lo-step*1e-9) ticks.push(+v.toFixed(10)); return ticks; }
function fmtN(v){ var a=Math.abs(v); return a!==0&&(a>=1e6||a<1e-3)?v.toExponential(1):String(+v.toFixed(4)); }
function onPlot(j){ drew=true; var f; try{ f=JSON.parse(j); }catch(e){ return; }
  var W=Math.round(Math.max(3,Math.min(12,f.w||6.4))*100), H=Math.round(Math.max(2,Math.min(10,f.h||4.8))*100), dpr=Math.min(2,window.devicePixelRatio||1);
  var cv=document.createElement('canvas'); cv.width=W*dpr; cv.height=H*dpr; cv.style.width=W+'px'; out.appendChild(cv); lastPre=null;
  var g=cv.getContext('2d'); g.scale(dpr,dpr); g.fillStyle='#fff'; g.fillRect(0,0,W,H); var FONT='"Noto Sans KR",sans-serif';
  var pies=f.series.filter(function(s){ return s.type==='pie'; });
  if(f.title){ g.fillStyle='#111'; g.font='600 16px '+FONT; g.textAlign='center'; g.fillText(f.title,W/2,24); }
  if(pies.length){ var p=pies[0], tot=p.y.reduce(function(a,b){ return a+b; },0)||1, cx=W/2, cy=H/2+(f.title?10:0), r=Math.min(W,H)/2-50, a0=-Math.PI/2;
    p.y.forEach(function(v,i){ var a1=a0+v/tot*Math.PI*2; g.fillStyle=p.colors[i%p.colors.length]; g.beginPath(); g.moveTo(cx,cy); g.arc(cx,cy,r,a0,a1); g.closePath(); g.fill(); g.strokeStyle='#fff'; g.lineWidth=2; g.stroke();
      var m=(a0+a1)/2; g.fillStyle='#222'; g.font='13px '+FONT; g.textAlign=Math.cos(m)>0.1?'left':Math.cos(m)<-0.1?'right':'center';
      if(p.labels&&p.labels[i]!=null) g.fillText(p.labels[i],cx+Math.cos(m)*(r+12),cy+Math.sin(m)*(r+12)+4);
      if(p.pct){ g.fillStyle='#fff'; g.textAlign='center'; g.font='600 12px '+FONT; g.fillText((v/tot*100).toFixed(1)+'%',cx+Math.cos(m)*r*.62,cy+Math.sin(m)*r*.62+4); }
      a0=a1; }); stick(); return; }
  // category axis when any bar uses names
  var cats=[]; f.series.forEach(function(s){ if((s.type==='bar'||s.type==='barh')&&s.x.some(function(v){ return typeof v==='string'; })) s.x.forEach(function(v){ if(cats.indexOf(String(v))<0) cats.push(String(v)); }); });
  function xs(s){ return (s.x||[]).map(function(v,i){ return cats.length&&(s.type==='bar'||s.type==='barh')?cats.indexOf(String(v)):+v; }); }
  var X=[],Y=[]; f.series.forEach(function(s){ var x=xs(s);
    if(s.type==='bar'){ x.forEach(function(v){ X.push(v-s.width/2,v+s.width/2); }); s.y.forEach(function(v){ Y.push(v,0); }); }
    else if(s.type==='barh'){ x.forEach(function(v){ Y.push(v-s.width/2,v+s.width/2); }); s.y.forEach(function(v){ X.push(v,0); }); }
    else if(s.type==='hist'){ X.push(s.edges[0],s.edges[s.edges.length-1]); s.y.forEach(function(v){ Y.push(v,0); }); }
    else { X=X.concat(x); Y=Y.concat(s.y); } });
  (f.lines||[]).forEach(function(l){ if(l.h!=null) Y.push(l.h); if(l.v!=null) X.push(l.v); });
  X=X.filter(isFinite); Y=Y.filter(isFinite); if(!X.length) X=[0,1]; if(!Y.length) Y=[0,1];
  var x0=Math.min.apply(0,X), x1=Math.max.apply(0,X), y0=Math.min.apply(0,Y), y1=Math.max.apply(0,Y);
  if(x0===x1){ x0-=1; x1+=1; } if(y0===y1){ y0-=1; y1+=1; }
  var px=(x1-x0)*.04, py=(y1-y0)*.06; if(!f.series.some(function(s){ return s.type==='hist'||s.type==='barh'; })){ x0-=px; x1+=px; } y1+=py; if(y0<0||!f.series.some(function(s){ return /bar|hist/.test(s.type); })) y0-=py;
  if(f.xlim){ x0=f.xlim[0]; x1=f.xlim[1]; } if(f.ylim){ y0=f.ylim[0]; y1=f.ylim[1]; }
  var L=58, R=18, Tp=f.title?40:18, B=f.xlabel?52:36, pw=W-L-R, ph=H-Tp-B;
  function sx(v){ return L+(v-x0)/(x1-x0)*pw; } function sy(v){ return Tp+ph-(v-y0)/(y1-y0)*ph; }
  g.font='12px '+FONT; g.fillStyle='#444'; g.strokeStyle='#e6e6e6'; g.lineWidth=1;
  var yt=f.yticks?f.yticks[0]:nice(y0,y1,6), xt=f.xticks?f.xticks[0]:cats.length?cats.map(function(c,i){ return i; }):nice(x0,x1,7);
  g.textAlign='right'; yt.forEach(function(v,i){ var y=sy(v); if(y<Tp-1||y>Tp+ph+1) return; if(f.grid){ g.beginPath(); g.moveTo(L,y); g.lineTo(L+pw,y); g.stroke(); } g.fillText(f.yticks&&f.yticks[1]?f.yticks[1][i]:fmtN(v),L-6,y+4); });
  g.textAlign='center'; xt.forEach(function(v,i){ var x=sx(v); if(x<L-1||x>L+pw+1) return; if(f.grid){ g.beginPath(); g.moveTo(x,Tp); g.lineTo(x,Tp+ph); g.stroke(); } g.fillText(f.xticks&&f.xticks[1]?f.xticks[1][i]:cats.length?cats[v]:fmtN(v),x,Tp+ph+16); });
  g.save(); g.beginPath(); g.rect(L,Tp,pw,ph); g.clip();
  (f.lines||[]).forEach(function(l){ g.strokeStyle=l.color; g.lineWidth=1.2; g.setLineDash([5,4]); g.beginPath(); if(l.h!=null){ g.moveTo(L,sy(l.h)); g.lineTo(L+pw,sy(l.h)); } else { g.moveTo(sx(l.v),Tp); g.lineTo(sx(l.v),Tp+ph); } g.stroke(); g.setLineDash([]); });
  var bars=f.series.filter(function(s){ return s.type==='bar'; }).length, bi=0;
  f.series.forEach(function(s){ var x=xs(s);
    if(s.type==='bar'){ var off=bars>1&&cats.length?(bi-(bars-1)/2)*s.width/bars:0, w=bars>1&&cats.length?s.width/bars:s.width; bi++;
      x.forEach(function(v,i){ g.fillStyle=s.colors?s.colors[i]:s.color; var a=sx(v+off-w/2), b=sx(v+off+w/2), top=sy(Math.max(0,s.y[i])), bot=sy(Math.min(0,s.y[i])); g.fillRect(a,top,Math.max(1,b-a),bot-top); }); }
    else if(s.type==='barh'){ x.forEach(function(v,i){ g.fillStyle=s.colors?s.colors[i]:s.color; var a=sy(v+s.width/2), b=sy(v-s.width/2), l=sx(Math.min(0,s.y[i])), r=sx(Math.max(0,s.y[i])); g.fillRect(l,a,r-l,Math.max(1,b-a)); }); }
    else if(s.type==='hist'){ g.fillStyle=s.color; s.y.forEach(function(v,i){ var a=sx(s.edges[i]), b=sx(s.edges[i+1]); g.fillRect(a,sy(v),Math.max(1,b-a-1),sy(0)-sy(v)); }); }
    else { g.strokeStyle=g.fillStyle=s.color;
      if(s.type==='line'&&s.ls&&s.ls!=='None'&&s.ls!==''){ g.lineWidth=s.width||2; g.setLineDash(s.ls==='--'?[7,5]:s.ls===':'?[2,4]:s.ls==='-.'?[8,4,2,4]:[]); g.beginPath();
        x.forEach(function(v,i){ var X2=sx(v), Y2=sy(s.y[i]); if(i) g.lineTo(X2,Y2); else g.moveTo(X2,Y2); }); g.stroke(); g.setLineDash([]); }
      var mk=s.type==='scatter'?(s.marker||'o'):s.marker, r=s.type==='scatter'?Math.sqrt(s.size||36)/2:3.5;
      if(mk) x.forEach(function(v,i){ var X3=sx(v), Y3=sy(s.y[i]); g.beginPath();
        if(mk==='s'){ g.rect(X3-r,Y3-r,2*r,2*r); g.fill(); } else if(mk==='^'){ g.moveTo(X3,Y3-r); g.lineTo(X3+r,Y3+r); g.lineTo(X3-r,Y3+r); g.closePath(); g.fill(); }
        else if(mk==='x'||mk==='+'){ g.lineWidth=2; if(mk==='x'){ g.moveTo(X3-r,Y3-r); g.lineTo(X3+r,Y3+r); g.moveTo(X3+r,Y3-r); g.lineTo(X3-r,Y3+r); } else { g.moveTo(X3-r,Y3); g.lineTo(X3+r,Y3); g.moveTo(X3,Y3-r); g.lineTo(X3,Y3+r); } g.stroke(); }
        else { g.arc(X3,Y3,mk==='.'?2:r,0,Math.PI*2); g.globalAlpha=s.type==='scatter'?.8:1; g.fill(); g.globalAlpha=1; } }); } });
  g.restore();
  g.strokeStyle='#333'; g.lineWidth=1; g.strokeRect(L+.5,Tp+.5,pw,ph);
  g.fillStyle='#222'; g.font='13px '+FONT; g.textAlign='center'; if(f.xlabel) g.fillText(f.xlabel,L+pw/2,H-12);
  if(f.ylabel){ g.save(); g.translate(16,Tp+ph/2); g.rotate(-Math.PI/2); g.fillText(f.ylabel,0,0); g.restore(); }
  var lab=f.series.filter(function(s){ return s.label; });
  if(f.legend&&lab.length){ g.font='12px '+FONT; var lw=Math.max.apply(0,lab.map(function(s){ return g.measureText(s.label).width; }))+40, lh=lab.length*18+10, lx=L+pw-lw-8, ly=Tp+8;
    g.fillStyle='rgba(255,255,255,.9)'; g.strokeStyle='#ccc'; g.fillRect(lx,ly,lw,lh); g.strokeRect(lx+.5,ly+.5,lw,lh);
    lab.forEach(function(s,i){ var y=ly+14+i*18; g.strokeStyle=g.fillStyle=s.color||'#333'; if(s.type==='line'){ g.lineWidth=2; g.beginPath(); g.moveTo(lx+8,y); g.lineTo(lx+26,y); g.stroke(); } else g.fillRect(lx+10,y-5,14,10);
      g.fillStyle='#222'; g.textAlign='left'; g.fillText(s.label,lx+32,y+4); }); }
  stick(); }

/* ---------- running ---------- */
var worker=null, ready=false, running=false, runId=0, pendingDone=null, lastErr=null;
function state(t,spin){ $('state').innerHTML=t?(spin?'<span class="spin"></span> ':'')+esc(T(t)):''; }
function mkWorker(){ worker=new Worker('worker.js?v=p2'); ready=false;
  worker.onmessage=function(e){ var m=e.data;
    if(m.loading!=null){ if(running||!ready) state(m.loading||(running?'실행 중…':''),!!m.loading||running); }
    else if(m.ready){ ready=true; if(!running) state(''); else state('실행 중…',true); }
    else if(m.fail){ running=false; ui(); state(''); sys(T('파이썬을 불러오지 못했어요. 인터넷 연결을 확인하고 다시 실행해 주세요.'),'err'); worker.terminate(); worker=null; }
    else if(m.out!=null) write(m.out,m.err?'err':'');
    else if(m.turtle) onTurtle(m.turtle);
    else if(m.plot) onPlot(m.plot);
    else if(m.image) onImage(m.image);
    else if(m.pkgFail) pkgFail(m.pkgFail);
    else if(m.done&&m.done.id===runId){ pendingDone=m.done; checkDone(); } };
  worker.onerror=function(e){ console.error(e); };
  worker.postMessage({boot:true}); }
function checkDone(){ var d=pendingDone; if(!d||(tur&&tur.q.length)) return; pendingDone=null; running=false; ui(); state('');
  if(d.ok){ emptyHint(); sys(F('✔ 끝났어요 ({0}초)',((Date.now()-t0)/1000).toFixed(1)),'ok'); return; }
  write(trErr(d.error)+'\n','err'); errLine=d.line||0; paint();
  if(errLine){ var lh=parseFloat(getComputedStyle(code).lineHeight)||21; if(errLine*lh<code.scrollTop||errLine*lh>code.scrollTop+code.clientHeight) code.scrollTop=Math.max(0,(errLine-4)*lh); }
  lastErr={code:code.value, error:d.error, last:d.last, line:d.line}; whyBox(lastErr); }
var t0=0;
function run(){ if(running) return; if(curLang!=='python') return runOther(false); saveNow(); errLine=0; paint();
  out.innerHTML=''; lastPre=null; outChars=0; drew=false; tur=null; atBottom=true; pendingDone=null;
  if(!worker) mkWorker();
  running=true; ui(); runId++; t0=Date.now(); state(ready?'실행 중…':'파이썬을 불러오는 중…',true);
  var stdin=$('stdin').value.replace(/\r/g,''), lines=stdin?stdin.split('\n'):[];
  worker.postMessage({run:{code:code.value, stdin:lines, id:runId}}); }
function stop(){ if(!running) return; if(curLang!=='python'){ stopOther(); return; } if(worker){ worker.terminate(); worker=null; } running=false; pendingDone=null; if(tur){ cancelAnimationFrame(tur.raf); tur.q=[]; } ui(); state(''); sys(T('■ 멈췄어요'),'err'); setTimeout(mkWorker,50); }
function ui(){ $('runBtn').hidden=running; $('stopBtn').hidden=!running; }
$('runBtn').onclick=run; $('stopBtn').onclick=stop;
document.addEventListener('keydown',function(e){ if((e.ctrlKey||e.metaKey)&&e.key==='Enter'){ e.preventDefault(); run(); } else if(e.key==='Escape'){ closeMenus(); if(running) stop(); }
  else if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='s'){ e.preventDefault(); saveNow(); toast('저장했어요'); } });
/* the shared shortcut window (Ctrl+/ anywhere, ? outside the editor; ../ff-a11y.js): the same keys as the handlers in this file */
if(window.FFKeys) FFKeys.set(['실행',['Ctrl+Enter','코드 실행'],['Esc','실행 멈추기 · 메뉴 닫기'],['Ctrl+S','지금 저장'],
  '편집',['Tab · Shift+Tab','들여쓰기 · 내어쓰기 (자동 완성 목록이 떠 있으면 Tab은 후보 넣기)'],['Ctrl+Space','자동 완성 보기'],['Enter','줄 바꾸고 들여쓰기 맞추기'],['( [ { " \'','짝 괄호 · 따옴표 같이 넣기'],
  '찾기',['Ctrl+F','찾기'],['Enter · Shift+Enter','(찾기 칸) 다음 · 이전'],['F3 · Shift+F3','다음 · 이전 찾기'],['? · Ctrl+/','이 단축키 목록 (글 쓰는 중에는 Ctrl+/)']]);

/* ---------- AI: what does this error mean? ---------- */
var LANGN={ko:'Korean',en:'English',es:'Spanish',fr:'French',de:'German',ja:'Japanese',zh:'Chinese',pt:'Portuguese',ru:'Russian',tr:'Turkish',it:'Italian',pl:'Polish',ar:'Arabic'};
function whyBox(er){ var box=document.createElement('div'); box.className='why';
  var b=document.createElement('button'); b.className='tbtn aib'; b.type='button'; b.textContent='✨ '+T('AI에게 오류 설명 듣기 (시험)');
  var ans=document.createElement('div'); ans.className='ans'; ans.hidden=true; var note=document.createElement('small'); note.textContent=T('AI 설명은 틀릴 수 있어요. 고친 다음 다시 실행해 확인하세요.'); note.hidden=true;
  box.appendChild(b); box.appendChild(ans); box.appendChild(note); out.appendChild(box); lastPre=null; stick();
  b.onclick=function(){ if(!window.FFAI){ toast('AI를 불러오지 못했어요'); return; } b.disabled=true; ans.hidden=false; note.hidden=false; ans.textContent=T('AI가 읽는 중…');
    var lang=(window.FFT&&FFT.lang)||'ko', ln=LANGN[lang]||(lang==='au'||lang==='nw'?'English':'Korean');
    FFAI.ask({system:FFP.pySys(ln),
      prompt:FFP.pyPrompt(er.code,er.error), prose:true, maxTokens:450, onText:function(t){ ans.textContent=t; stick(); }})
      .then(function(t){ ans.textContent=String(t||ans.textContent).trim(); b.hidden=true; stick(); },
        function(e){ ans.textContent=(e&&e.message)||T('AI가 답하지 못했어요'); b.disabled=false; }); }; }

/* ---------- other languages (langs.js) ---------- */
var stopFn=null, liveT=0, otherGen=0;
function stopOther(){ if(stopFn){ try{ stopFn(); }catch(e){} stopFn=null; } otherGen++; running=false; ui(); state(''); sys(T('■ 멈췄어요'),'err'); }
function showTab(id){ if(id!=='wd'&&wdFrame) wdOff(true); out.hidden=(id!=='out'); $('aiPane').hidden=(id!=='ai'); $('stdinBox').style.display=(id==='ai'?'none':''); $('pv').hidden=(id!=='pv'); $('wd').hidden=(id!=='wd'); $('st').hidden=(id!=='st'); if(id==='st') stDraw(); if(wdBtn) wdBtn.classList.toggle('lvon',!!wdFrame&&id==='wd'); if(stBtn) stBtn.classList.toggle('on',id==='st'); Array.prototype.forEach.call($('rtabs').children,function(b){ b.classList.toggle('on',b.dataset.t===id); }); }
function runOther(live){ var L=LG(); if(!L.run) return; if(!live) saveNow(); errLine=0; paint(); out.innerHTML=''; $('pv').innerHTML=''; lastPre=null; outChars=0; drew=false;
  if(stopFn){ try{ stopFn(); }catch(e){} stopFn=null; } var gen=++otherGen; running=!live; ui(); var t1=Date.now();
  var ctx={code:code.value, out:out, pv:$('pv'), write:write, sys:sys, show:function(id){ if(wdFrame) return; if(!live||gen===otherGen) showTab(id); }, T:T,
    errLine:function(n){ errLine=n; paint(); },
    setCode:function(t){ code.focus(); code.select(); ins(t); },
    onStop:function(fn){ var old=stopFn; stopFn=function(){ if(old) old(); fn(); }; },
    done:function(ok){ if(gen!==otherGen) return; running=false; ui(); if(!live&&ok&&curLang==='javascript'){ emptyHint(); sys(F('✔ 끝났어요 ({0}초)',((Date.now()-t1)/1000).toFixed(1)),'ok'); } }};
  try{ L.run(ctx); }catch(e){ write(String((e&&e.message)||e)+'\n','err'); ctx.done(false); } }

/* ---------- BeaconScript: 바로 적용 (Beaconfall world in an iframe) ---------- */
var BS_GAME='/games/beaconfall/BEACONFALL-v0.6.html?bstest=1', wdFrame=null, wdReady=false, wdRetry=0, wdLive=0, wdTab=null, wdBtn=null;
function wdButtons(tb){ wdBtn=document.createElement('button'); wdBtn.type='button'; wdBtn.className='rt lv'; wdBtn.textContent=T('바로 적용'); wdBtn.title=T('Beaconfall 월드를 이 안에서 바로 실행해요 (로그인·로비 없음). 껐다 켜면 새 월드로 초기화돼요'); wdBtn.setAttribute('aria-pressed','false'); wdBtn.onclick=function(){ if(wdFrame) wdOff(); else wdOn(); }; tb.appendChild(wdBtn);
  stBtn=document.createElement('button'); stBtn.type='button'; stBtn.className='rt st'; stBtn.textContent=T('설정'); stBtn.title=T('바로 적용에서 켜고 끌 API를 골라요'); stBtn.onclick=function(){ showTab('st'); }; tb.appendChild(stBtn); }
var stBtn=null, BS_APIS=[['potato','Potato API','%player_name% · %player_hp% 같은 값을 쓸 수 있게 해요']];
function stGet(){ var o={}; try{ o=JSON.parse(localStorage.getItem('fc.bs.api')||'{}')||{}; }catch(e){} return o; }
function stOn(id){ var o=stGet(); return o[id]!==false; }
function stSb(){ return stGet().sandbox===true; }
function stList(){ return BS_APIS.filter(function(a){ return stOn(a[0]); }).map(function(a){ return a[0]; }); }
function stDraw(){ var b=$('st'); b.innerHTML=''; var h=document.createElement('div'); h.className='sth'; h.textContent=T('API'); b.appendChild(h); var hint=document.createElement('div'); hint.className='sts'; hint.textContent=T('켜 둔 API가 바로 적용 월드에 적용돼요'); b.appendChild(hint);
  function row(key,name,desc,on){ var r=document.createElement('label'); r.className='strow'; var c=document.createElement('input'); c.type='checkbox'; c.checked=on; c.onchange=function(){ var o=stGet(); o[key]=c.checked; try{ localStorage.setItem('fc.bs.api',JSON.stringify(o)); }catch(e){} wdSend(false); }; var t=document.createElement('span'); t.className='stt'; var n=document.createElement('b'); n.textContent=name; var d=document.createElement('small'); d.textContent=T(desc); t.appendChild(n); t.appendChild(d); r.appendChild(c); r.appendChild(t); b.appendChild(r); }
  BS_APIS.forEach(function(a){ row(a[0],a[1],a[2],stOn(a[0])); });
  var h2=document.createElement('div'); h2.className='sth'; h2.style.marginTop='14px'; h2.textContent=T('플레이어'); b.appendChild(h2);
  row('sandbox',T('샌드박스 모드'),'어디든 이동하고 날 수 있는 테스트용 모드예요 (새로 시작한 월드부터 적용돼요)',stSb()); }
var BS_POTATO_UUID='6b2b1a90-c35e-4484-934a-c21f14ce791c';
function wdCode(){ var c=code.value; if(stList().indexOf('potato')<0||c.indexOf(BS_POTATO_UUID)>=0) return c; var ls=c.split('\n'), at=0; for(var i=0;i<ls.length;i++){ var t=ls[i].trim(); if(!t||t[0]==='#') continue; if(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(t)) at=i+1; break; } ls.splice(at,0,'use_mod_uuid: '+BS_POTATO_UUID); return ls.join('\n'); }
function wdSend(reset){ if(!wdFrame||!wdFrame.contentWindow) return; try{ wdFrame.contentWindow.postMessage({type:'bs-apply',code:wdCode(),reset:!!reset,apis:stList(),sandbox:stSb()},location.origin); }catch(e){} }
function wdOn(){ if(wdFrame||curLang!=='beaconscript') return; var f=document.createElement('iframe'); f.setAttribute('title','Beaconfall'); f.setAttribute('allow','fullscreen'); f.setAttribute('sandbox','allow-scripts allow-same-origin allow-pointer-lock allow-forms allow-downloads'); wdFrame=f; wdReady=false; $('wd').innerHTML=''; $('wd').appendChild(f); f.src=BS_GAME+'&v='+Date.now();
  if(wdBtn){ wdBtn.classList.add('lvon'); wdBtn.setAttribute('aria-pressed','true'); } showTab('wd');
  var n=0; clearInterval(wdRetry); wdRetry=setInterval(function(){ if(wdReady||!wdFrame||++n>60){ clearInterval(wdRetry); if(!wdReady&&wdFrame) sys(T('월드가 아직 준비되지 않았어요'),'err'); return; } wdSend(true); },500); }
function wdOff(quiet){ clearInterval(wdRetry); clearTimeout(wdLive); if(wdFrame){ try{ wdFrame.src='about:blank'; }catch(e){} wdFrame=null; } wdReady=false; var w=$('wd'); if(w){ w.innerHTML=''; }
  if(wdBtn){ wdBtn.classList.remove('lvon'); wdBtn.setAttribute('aria-pressed','false'); }
  if(!quiet&&curLang==='beaconscript') showTab('pv'); }
function wdErr(m){ var w=$('wd'); if(!w) return; var e=w.querySelector('.wderr'); if(!m){ if(e) e.remove(); return; } if(!e){ e=document.createElement('div'); e.className='wderr'; w.appendChild(e); } e.textContent=T('코드 오류')+' · '+m; }
function wdSoon(){ if(!wdFrame||!wdReady) return; clearTimeout(wdLive); wdLive=setTimeout(function(){ wdSend(false); },600); }
window.addEventListener('message',function(e){ if(!wdFrame||e.source!==wdFrame.contentWindow||e.origin!==location.origin) return; var d=e.data||{};
  if(d.type==='bs-boot'){ wdSend(true); } else if(d.type==='bs-ready'){ wdReady=true; clearInterval(wdRetry); wdErr(''); }
  else if(d.type==='bs-error'){ write('월드: '+String(d.msg||'')+'\n','err'); wdErr(String(d.msg||'')); } });
function liveSoon(){ wdSoon(); clearTimeout(liveT); liveT=setTimeout(function(){ if(LG().live&&!running) runOther(true); },500); }
function aiTab(tb){ if(!(window.FFAI&&window.FFC&&FFAI.cloud)) return; var b=document.createElement('button'); b.type='button'; b.className='rt'; b.dataset.t='ai'; b.textContent='AI'; b.title=T('AI에게 코드를 물어봐요'); b.onclick=function(){ showTab('ai'); setTimeout(function(){ try{ $('aiAsk').focus(); }catch(e){} },30); }; tb.appendChild(b); }
function setLang(l,silent){ if(!FC.langs[l]) l='python'; var changed=l!==curLang; if(changed&&stopFn){ try{ stopFn(); }catch(e){} stopFn=null; } otherGen++; running=false; ui();
  curLang=l; var L=LG(); IN=L.indent||'    '; $('langPick').value=l; langBtn(); var py=(l==='python');
  $('dictBtn').hidden=!py; $('stdinBox').hidden=!py; $('exBtn').hidden=false; code.setAttribute('aria-label',T(L.name+' 코드'));
  var tb=$('rtabs'); tb.innerHTML=''; (L.tabs||[]).forEach(function(t){ var b=document.createElement('button'); b.type='button'; b.className='rt'; b.dataset.t=t[0]; b.textContent=T(t[1]); b.onclick=function(){ showTab(t[0]); }; tb.appendChild(b); });
  wdOff(true); if(l==='beaconscript') wdButtons(tb); aiTab(tb);
  tb.hidden=false; $('pv').hidden=true; out.hidden=false; $('resTitle').hidden=true; showTab(L.tabs[0][0]);
  $('runBtn').title=py||l==='javascript'?T('실행 (Ctrl+Enter)'):T('검사하고 미리보기 (Ctrl+Enter)'); acHide();
  if(changed){ out.innerHTML=''; $('pv').innerHTML=''; lastPre=null; outChars=0; tur=null; errLine=0; if(py&&!worker) setTimeout(function(){ if(!worker&&curLang==='python') mkWorker(); },300); }
  buildEx(); if(!silent){ paint(); saveNow(); } if(L.live) liveSoon(); }
function lgi(k){ return '<span class="lgi" aria-hidden="true">'+((FC.logos||{})[k]||'')+'</span>'; }
function langBtn(){ var b=$('langBtn'); if(!b) return; b.innerHTML=lgi(curLang)+'<span>'+esc((FC.langs[curLang]||{}).name||'')+'</span><span class="cv">▾</span>'; }
function langMenu(){ var m=$('langMenu'); m.innerHTML=''; FC.order.forEach(function(k){ var b=document.createElement('button'); b.type='button'; b.className=k===curLang?'on':''; b.innerHTML=lgi(k)+'<span>'+esc(FC.langs[k].name)+(FC.langs[k].ext?' <small style="color:var(--dim)">.'+FC.langs[k].ext+'</small>':'')+'</span>';
    b.onclick=function(){ closeMenus(); if(k!==curLang){ var sel=$('langPick'); sel.value=k; sel.onchange(); } }; m.appendChild(b); }); }
$('langBtn').onclick=function(){ langMenu(); popMenu($('langMenu'),this); };
(function(){ var sel=$('langPick'); FC.order.forEach(function(k){ var o=document.createElement('option'); o.value=k; o.textContent=(FC.langs[k].icon||'')+' '+FC.langs[k].name; sel.appendChild(o); });
  sel.onchange=function(){ setLang(sel.value,false); toast(F('{0} 로 바꿨어요',FC.langs[sel.value].name)); }; })();

/* ---------- start ---------- */
(function(){ var op=/^#open=([a-z0-9]{4,40})$/.exec(location.hash||'');   // ../code/#open=<id>: the usage window opens a file in a new window
  if(op){ try{ history.replaceState(null,'',location.pathname+location.search); }catch(e){} if(idx.files.some(function(x){ return x.id===op[1]; })) idx.last=op[1]; }
  var f=idx.files.filter(function(x){ return x.id===idx.last; })[0]||idx.files[0];
  if(f) openFile(f); else { var ex=(window.FPY_EX||[])[0]; newFile(T('첫 파일'),ex?trCode(ex[1]):T('print("안녕하세요!")')+'\n'); } })();
if(curLang==='python'){ sys(T('▶ 실행(Ctrl+Enter)을 누르면 여기에 결과가 나와요. 처음 실행할 때는 파이썬(약 10MB)을 받느라 조금 걸려요.')); setTimeout(function(){ if(!worker&&curLang==='python') mkWorker(); },600); }
/* ---- find (Ctrl+F) ---- */
(function(){ var fb=$('fbar'), fq=$('fq'), fcnt=$('fcnt'), fhl=$('fhl'), fcase=false, list=[], idx=-1, q='';
  function esc2(t){ return t.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;'); }
  function scan(){ list=[]; q=fq.value; if(!q) return; var src=code.value, hay=fcase?src:src.toLowerCase(), nd=fcase?q:q.toLowerCase(), i=0; while((i=hay.indexOf(nd,i))>=0&&list.length<5000){ list.push(i); i+=nd.length; } }
  function paintF(){ if(!list.length){ fhl.innerHTML=''; return; } var src=code.value, h='', last=0; list.forEach(function(p,k){ h+=esc2(src.slice(last,p))+'<mark'+(k===idx?' class="cur"':'')+'>'+esc2(src.substr(p,q.length))+'</mark>'; last=p+q.length; }); h+=esc2(src.slice(last)); fhl.innerHTML=h+'\n '; fhl.scrollTop=code.scrollTop; fhl.scrollLeft=code.scrollLeft; }
  function count(){ fcnt.textContent=!q?'':(list.length?(idx+1)+'/'+list.length+(list.length>=5000?'+':''):T('없음')); fcnt.style.color=(q&&!list.length)?'#e5534b':''; }
  function reveal(){ if(idx<0) return; var p=list[idx], before=code.value.slice(0,p), line=before.split('\n').length-1, lh=parseFloat(getComputedStyle(code).lineHeight)||21.6, top=12+line*lh;
    if(top<code.scrollTop+lh||top>code.scrollTop+code.clientHeight-lh*3) code.scrollTop=Math.max(0,top-code.clientHeight/2);
    var col=before.length-(before.lastIndexOf('\n')+1), cw=parseFloat(getComputedStyle(code).fontSize)*0.6, left=14+col*cw;
    if(left<code.scrollLeft||left>code.scrollLeft+code.clientWidth-80) code.scrollLeft=Math.max(0,left-code.clientWidth/3);
    try{ code.setSelectionRange(p,p+q.length); }catch(e){} scrollSync(); }
  function go(dir){ scan(); if(!list.length){ idx=-1; paintF(); count(); return; } if(idx<0||dir===0){ var c=code.selectionStart, k=0; while(k<list.length&&list[k]<c) k++; idx=(dir<0)?((k-1+list.length)%list.length):(k%list.length); } else idx=(idx+dir+list.length)%list.length; paintF(); count(); reveal(); }
  function refresh(){ if(fb.hidden) return; var cur=idx>=0?list[idx]:-1; scan(); idx=-1; if(cur>=0){ for(var k=0;k<list.length;k++){ if(list[k]>=cur){ idx=k; break; } } } paintF(); count(); }
  window.fRefresh=refresh;
  function open(){ if(window.fdUnfold) window.fdUnfold(); var a=code.selectionStart, b=code.selectionEnd, sel=a!==b?code.value.slice(a,b):''; fb.hidden=false; if(sel&&sel.indexOf('\n')<0&&sel.length<=80) fq.value=sel; fq.focus(); fq.select(); idx=-1; if(fq.value) go(0); else { scan(); paintF(); count(); } }
  function close(){ if(fb.hidden) return; fb.hidden=true; fhl.innerHTML=''; list=[]; idx=-1; code.focus(); }
  fq.addEventListener('input',function(){ idx=-1; go(0); });
  fq.addEventListener('keydown',function(e){ if(e.key==='Enter'){ e.preventDefault(); go(e.shiftKey?-1:1); } else if(e.key==='Escape'){ e.preventDefault(); e.stopPropagation(); close(); } });
  $('fnext').onclick=function(){ go(1); fq.focus(); }; $('fprev').onclick=function(){ go(-1); fq.focus(); }; $('fclose').onclick=close;
  $('fcase').onclick=function(){ fcase=!fcase; this.classList.toggle('on',fcase); idx=-1; go(0); fq.focus(); };
  $('findBtn').onclick=function(){ if(fb.hidden) open(); else close(); };
  document.addEventListener('keydown',function(e){ if((e.ctrlKey||e.metaKey)&&!e.shiftKey&&!e.altKey&&e.key.toLowerCase()==='f'){ e.preventDefault(); open(); } else if(e.key==='F3'&&!fb.hidden){ e.preventDefault(); go(e.shiftKey?-1:1); } },true);
})();
/* ---------- AI 도우미: 하고 싶은 걸 적고 Enter로 보내면 Taloric이 코드를 보고 답해요 ---------- */
(function(){
  if(!window.FFC) return;
  var TAL='https://taloric-knowledge.frenchfries777mc.workers.dev', Q_MAX=600;
  var aout=$('aiOut'), row=$('aiApplyRow'), apply=$('aiApply'), ask=$('aiAsk'), stopB=$('aiStop'), sendB=$('aiSend'), busy=false, got=null, ctl=null;
  ask.placeholder=T('하고 싶은 걸 적어 주세요 (Enter로 보내요, 줄 바꿈은 Shift+Enter)');
  aout.setAttribute('data-empty',T('하고 싶은 걸 편하게 적어 보세요. Taloric이 지금 코드를 보고 답해 줘요. 아무것도 안 적고 보내면 지금 코드를 봐 줘요.'));
  function setBusy(b){ busy=b; sendB.disabled=b; stopB.hidden=!b; }
  function visibleOutput(){ if(lastErr&&lastErr.error&&curLang==='python') return String(lastErr.error).slice(-1500); return (out.textContent||'').slice(-1500); }
  function token(){ try{ for(var i=0;i<localStorage.length;i++){ var k=localStorage.key(i); if(!/^sb-[\w-]+-auth-token$/.test(k)) continue; var j=JSON.parse(localStorage.getItem(k)||'null'), t=j&&(j.access_token?j:(j.currentSession||null)); if(t&&typeof t.access_token==='string'&&/^[\w.\-]{20,16000}$/.test(t.access_token)&&(!t.expires_at||t.expires_at>Date.now()/1000+20)) return t.access_token; } }catch(e){} return ''; }
  function line(cls,text){ var d=document.createElement('div'); d.className=cls; d.textContent=text; if(cls==='q'){ d.style.cssText='color:var(--dim);margin:8px 0 2px'; } if(cls==='err'){ d.style.color='#ff8a80'; } aout.appendChild(d); aout.scrollTop=aout.scrollHeight; return d; }
  function post(t,body){ var h={'content-type':'application/json'}; if(t) h.authorization='Bearer '+t; ctl=new AbortController(); var tm=setTimeout(function(){ ctl.abort(); },60000);
    return fetch(TAL+'/site/ask',{method:'POST',headers:h,body:JSON.stringify(body),signal:ctl.signal}).then(function(r){ clearTimeout(tm); return r.json().catch(function(){ return {}; }).then(function(j){ return {status:r.status,j:j||{}}; }); },function(e){ clearTimeout(tm); return {status:0,j:{error:e&&e.name==='AbortError'?'stop':'net'}}; }); }
  function errText(c){ return c==='daily_limit'?T('오늘 쓸 수 있는 양을 다 썼어요. 내일 다시 해 주세요.'):c==='net'?T('인터넷 연결이 끊겼어요.'):c==='big'?T('질문이 너무 길어요. 줄여서 다시 해 주세요.'):T('AI가 답하지 못했어요'); }
  function send(){ if(busy) return; var q=ask.value.replace(/\s+/g,' ').trim(), c=code.value, L=LG().name;
    if(!c.trim()&&!q){ toast('설명할 코드가 없어요. 만들 내용을 적어 주세요'); ask.focus(); return; }
    if(q.length>Q_MAX){ toast(errText('big')); return; }
    var shown=q||T('지금 코드를 봐 주세요'), body={q:(q||'지금 코드를 봐 주세요'),tool:'Fry Code',context:{언어:L,코드:c.slice(0,2300),실행결과:visibleOutput().slice(-400)}};
    got=null; row.hidden=true; ask.value=''; setBusy(true); line('q','› '+shown); var wait=line('',T('Taloric이 읽는 중…')); var t=token();
    post(t,body).then(function(r){ if(r.status===401&&t) return post('',body); return r; }).then(function(r){
      wait.remove();
      if(r.status===200&&r.j.answer){ var ans=String(r.j.answer), sp=FFC.splitCode(ans); line('',ans);
        if(sp.code&&!sp.open){ got={code:sp.code,mode:code.value.trim()?'fix':'write'}; apply.textContent=got.mode==='fix'?T('이 코드로 바꾸기'):T('코드에 넣기'); row.hidden=false; } }
      else if(r.j.error==='stop') line('',T('■ 멈췄어요'));
      else line('err',errText(r.j.error));
    }).then(function(){ setBusy(false); ask.focus(); }); }
  sendB.onclick=send; ask.addEventListener('keydown',function(e){ if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing){ e.preventDefault(); send(); } });
  stopB.onclick=function(){ if(ctl) ctl.abort(); };
  apply.onclick=function(){ if(!got) return; var c=got.code; code.focus();
    if(got.mode==='fix'){ code.select(); ins(c); } else if(!code.value.trim()){ ins(c); } else { ins('\n'+c+'\n'); }
    errLine=0; paint(); saveNow(); row.hidden=true; got=null; toast('적용했어요. ▶ 실행을 눌러 확인하세요'); };
})();
/* ---------- 줄 설명: 코드 줄 위에 마우스를 올리면 그 명령이 무엇인지 알려 줘요 (모든 언어, 설명은 고른 언어로) ---------- */
(function(){
  var tip=document.createElement('div'); tip.id='ctip'; tip.hidden=true; tip.setAttribute('role','tooltip'); document.body.appendChild(tip);
  var timer=0, shownKey='', ctx=document.createElement('canvas').getContext('2d'), cache={};
  var BSX=[['set variable','변수 값 정하기'],['add','변수에 더하기'],['subtract','변수에서 빼기'],['multiply variable','변수 곱하기'],['divide variable','변수 나누기'],['reset variable','변수를 처음 값으로'],['every','몇 초에 한 번'],['set time','시간 바꾸기'],['set weather','날씨 바꾸기'],['give effect','효과 주기'],['loop','여러 번 반복'],['else','아니면'],['define','새로 만들기'],['mod','모드 이름']];
  function keyOf(label){ return String(label).toLowerCase().split('\n')[0].replace(/\$0.*$/,'').replace(/[\s:;{(]+$/,'').replace(/\(\)$/,'').trim(); }
  /* every language: [key, label shown, Korean description] from its word list (Python: the dictionary) */
  function index(){ var id=curLang; if(cache[id]) return cache[id]; var L=LG(), list=[], map={};
    if(id==='beaconscript') BSX.forEach(function(x){ list.push(x); });
    if(id==='python') D.list.forEach(function(x){ list.push([x.n,x.d]); }); else (L.words||[]).forEach(function(w){ if(w&&w.length>=2) list.push([w[0],w[w.length-1]]); });
    var keys=[]; list.forEach(function(x){ var k=keyOf(x[0]); if(!k||!x[1]||/^\$/.test(k)||map[k]) return; map[k]={n:x[0].split('\n')[0].replace(/\$0/g,'').replace(/[\s:]+$/,''),d:x[1]}; keys.push(k); });
    keys.sort(function(a,b){ return b.length-a.length; });
    return cache[id]={map:map,keys:keys}; }
  function at(e){ var cs=getComputedStyle(code), r=code.getBoundingClientRect(), pl=parseFloat(cs.paddingLeft)||14, pt=parseFloat(cs.paddingTop)||12, lh=parseFloat(cs.lineHeight)||21.6;
    var y=e.clientY-r.top-pt+code.scrollTop, x=e.clientX-r.left-pl+code.scrollLeft; if(y<0||x<0||e.clientX>r.left+code.clientWidth) return null;
    var lines=rawVal().split('\n'), ln=Math.floor(y/lh); if(ln>=lines.length) return null; var s=lines[ln]; ctx.font=cs.font; var sw=ctx.measureText(' ').width||8, w=0, col=-1;
    for(var i=0;i<s.length;i++){ var cw=s[i]==='\t'?sw*(4-Math.round(w/sw)%4):ctx.measureText(s[i]).width; if(x<w+cw){ col=i; break; } w+=cw; }
    if(col<0||!/\S/.test(s)) return null; return {ln:ln,line:s,col:col,y:r.top+pt+(ln+1)*lh-code.scrollTop}; }
  function tokenAt(s,c){ var re=curLang==='html'?/[A-Za-z0-9_!-]/:/[A-Za-z0-9_.$가-힣]/; if(!re.test(s[c]||'')) return ''; var a=c, b=c; while(a>0&&re.test(s[a-1])) a--; while(b<s.length-1&&re.test(s[b+1])) b++; return s.slice(a,b+1).replace(/^\.+|\.+$/g,''); }
  function find(h){ var I=index(), t=h.line.trim(), low=t.toLowerCase(); if(/^(#|\/\/|--|\/\*|\*)/.test(t)&&curLang!=='html') return null;
    if(curLang==='html') low=low.replace(/^<\/?/,''); if(curLang==='php') low=low.replace(/^\$\S*\s*=\s*/,'');
    var line=null, tok=null, k, i;
    for(i=0;i<I.keys.length;i++){ k=I.keys[i]; if(low.indexOf(k)===0&&!(/[A-Za-z0-9_]$/.test(k)&&/[A-Za-z0-9_]/.test(low.charAt(k.length)||''))){ line=k; break; } }
    var tk=tokenAt(h.line,h.col).toLowerCase(); if(tk){ if(I.map[tk]) tok=tk; else { var last=tk.split('.').pop(); if(I.map[last]) tok=last; else if(I.map[tk+'()']) tok=tk+'()'; } }
    if(tok===line||(line&&tok&&(line+' ').indexOf(tok.replace(/\(\)$/,'')+' ')===0)) tok=null; if(!line&&!tok&&curLang!=='beaconscript') return null; return {line:line,tok:tok,I:I}; }
  function row(it){ var d=document.createElement('div'); d.className='cti'; var b=document.createElement('b'); b.textContent=it.n; var sp=document.createElement('span'); sp.textContent=T(it.d); d.appendChild(b); d.appendChild(sp); return d; }
  function hide(){ clearTimeout(timer); timer=0; tip.hidden=true; shownKey=''; }
  function show(h,f,e){ tip.innerHTML=''; if(f.line) tip.appendChild(row(f.I.map[f.line])); if(f.tok) tip.appendChild(row(f.I.map[f.tok]));
    if(curLang==='beaconscript'&&FC.bsChips&&!/^\s*#/.test(h.line)){ try{ var ch=FC.bsChips(h.line.trim()); var kl=(window.FFT&&FFT.lang)||'ko'; ch.querySelectorAll('small').forEach(function(m){ var v=T(m.textContent); if(kl!=='ko'&&kl!=='gk'&&/[\uAC00-\uD7A3]/.test(v)) v=T('아이템'); m.textContent=v; }); var wrap=document.createElement('div'); wrap.className='ctc'; wrap.appendChild(ch); tip.appendChild(wrap); }catch(err){} }
    if(!tip.firstChild) return; tip.hidden=false; var w=tip.offsetWidth, hh=tip.offsetHeight, x=Math.max(6,Math.min(innerWidth-w-6,e.clientX+10)), y=h.y+4; if(y+hh>innerHeight-6) y=Math.max(6,h.y-(parseFloat(getComputedStyle(code).lineHeight)||21.6)-hh-6); tip.style.left=x+'px'; tip.style.top=y+'px'; }
  code.addEventListener('mousemove',function(e){ if(e.buttons||!acBox.hidden){ hide(); return; } var h=at(e), f=h&&find(h), key=f?h.ln+'|'+f.line+'|'+f.tok:'';
    if(key===shownKey&&!tip.hidden) return; hide(); if(!f) return; shownKey=key; timer=setTimeout(function(){ show(h,f,e); },450); });
  ['mouseleave','mousedown','keydown','scroll','blur'].forEach(function(ev){ code.addEventListener(ev,hide); });
})();
window.addEventListener('pagehide',saveNow);
document.addEventListener('visibilitychange',function(){ if(document.hidden) saveNow(); });
/* 같이 고치기: the open file (code, input, language) over ../ffco.js */
if(window.FFCo){ var coComp=false;
  ['code','stdin','fileName'].forEach(function(i){ $(i).addEventListener('compositionstart',function(){ coComp=true; }); $(i).addEventListener('compositionend',function(){ coComp=false; }); });
  var moveTo=function(v,a,p){ if(!a) return Math.min(p,v.length); if(p<=a.at) return p; if(p>=a.at+a.del) return p+a.ins-a.del; return a.at+a.ins; };
  var setTx=function(el,v,a){ if(el.value===v) return false; var f=document.activeElement===el, s=el.selectionStart, e=el.selectionEnd, y=el.scrollTop; el.value=v; if(f) el.setSelectionRange(moveTo(v,a,s),moveTo(v,a,e)); el.scrollTop=y; return true; };
  FFCo.init({app:'code',noun:'파일',note:'다른 사람이 고치면 되돌리기(Ctrl+Z) 기록이 새로 시작돼요',busy:function(){ return coComp; },
    read:function(){ if(!file) return null; return {meta:{lang:curLang},items:{code:code.value,stdin:$('stdin').value},order:null}; },
    name:function(){ return $('fileName').value.trim()||T('새 파일'); },
    write:function(c){ if(c.meta&&c.meta.lang&&c.meta.lang!==curLang&&FC.langs[c.meta.lang]) setLang(c.meta.lang,true);
      if('code' in c.set&&setTx(code,String(c.set.code),c.at.code)){ errLine=0; paint(); caretPos(); }
      if('stdin' in c.set&&setTx($('stdin'),String(c.set.stdin),c.at.stdin)&&c.set.stdin) $('stdinBox').open=true;
      saveNow(); if(LG().live) liveSoon(); },
    copy:function(st,nm){ coLoad=true; try{ coFile=newFile(nm,String(st.items.code||''),String(st.items.stdin||''),st.meta.lang||'python'); }finally{ coLoad=false; } return !!coFile; },
    before:function(){ saveNow(); },
    left:function(){ coFile=null; },
    mount:function(b){ var f=$('fileBtn'); f.parentNode.insertBefore(b,f); } });
}
})();
/* start hint (empty file, or only the starter code of the language) */
window.addEventListener('load',function(){ if(window.FFStartHint) FFStartHint({id:'code',isEmpty:function(){ var c=document.getElementById('code'), p=document.getElementById('langPick'), L=window.FCODE&&FCODE.langs&&p?FCODE.langs[p.value]:null, v=c?c.value.trim():'x'; return !v||!!(L&&L.starter&&v===String(L.starter).trim()); },
  buttons:[['예제 고르기',function(){ document.getElementById('exBtn').click(); },['Pick an example','Elegir un ejemplo','Choisir un exemple','Beispiel wählen','例を選ぶ','选择示例','Escolher um exemplo','Выбрать пример','Örnek seç','Pick an example','예제 고르기','Scegli un esempio','Wybierz przykład','اختر مثالًا']],['파일 열기',function(){ var f=document.getElementById('openFile'); f.value=''; f.click(); },['Open a file','Abrir un archivo','Ouvrir un fichier','Datei öffnen','ファイルを開く','打开文件','Abrir um arquivo','Открыть файл','Dosya aç','Open a file','파일 열기','Apri un file','Otwórz plik','افتح ملفًا']]]}); });
