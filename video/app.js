/* Fry Video: a small browser video editor. Preview is drawn on a canvas; the final video is recorded from that canvas (real time). */
(function(){
'use strict';
var KEY='ffvideo.v1', DB='ffvideo-media';
var $=function(id){ return document.getElementById(id); };
var cv=$('cv'), g=cv.getContext('2d');
var AR={'16:9':[1280,720],'9:16':[720,1280],'1:1':[1080,1080],'4:3':[960,720],'21:9':[1260,540],'4:5':[864,1080],'3:4':[810,1080],'3:2':[1080,720]};
var proj={name:'이름 없는 영상',ar:'16:9',bg:'#000000',media:[],clips:[],uid:1,markers:[],lanes:{},mkNames:{}};
var media={}, elems={}, gains={}, sel=null, t=0, playing=false, wall0=0, t0=0, pxs=60, hist=[], hi=-1, ptab='clip';
var pns={}, mAn=null, mBuf=null, mPk=0, actx=null, master=null, streamDest=null, monitor=true, exporting=null;
function esc(s){ return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;'); }
function f(n){ return +(+n).toFixed(2); }
function toast(m){ var d=document.createElement('div'); d.className='toast'; d.textContent=m; document.body.appendChild(d); setTimeout(function(){ d.remove(); },2800); }
function tcs(x){ x=Math.max(0,x); var m=Math.floor(x/60), s=x-m*60; return m+':'+(s<10?'0':'')+s.toFixed(1); }
function clipById(id){ for(var i=0;i<proj.clips.length;i++) if(proj.clips[i].id===id) return proj.clips[i]; }
function endOf(c){ return c.start+c.dur; }
function total(){ var e=0; proj.clips.forEach(function(c){ e=Math.max(e,endOf(c)); }); return e; }
function laneOff(tr){ return !!(proj.lanes[tr]&&proj.lanes[tr].off); }
function laneLock(tr){ return !!(proj.lanes[tr]&&proj.lanes[tr].lock); }
function curClip(){ return sel!=null?clipById(sel):null; }

/* ---------- media store (IndexedDB so files survive a reload) ---------- */
function idb(){ return new Promise(function(res,rej){ try{ var r=indexedDB.open(DB,1); r.onupgradeneeded=function(){ r.result.createObjectStore('m'); }; r.onsuccess=function(){ res(r.result); }; r.onerror=function(){ rej(r.error); }; }catch(e){ rej(e); } }); }
function idbPut(id,blob){ return idb().then(function(d){ return new Promise(function(res){ var tx=d.transaction('m','readwrite'); tx.objectStore('m').put(blob,id); tx.oncomplete=function(){ res(true); }; tx.onerror=function(){ res(false); }; }); }).catch(function(){ return false; }); }
function idbGet(id){ return idb().then(function(d){ return new Promise(function(res){ var q=d.transaction('m').objectStore('m').get(id); q.onsuccess=function(){ res(q.result); }; q.onerror=function(){ res(null); }; }); }).catch(function(){ return null; }); }
/* ---------- account copy of media (ff-files, login only) ---------- */
var FFB='https://ff-files.frenchfries777mc.workers.dev';
function ffTok(){ try{ var o=JSON.parse(localStorage.getItem('sb-kebsbuvuutilitwlvxzv-auth-token')||'null'); return o&&o.access_token||''; }catch(e){ return ''; } }
function remoteUp(id,file){ var tk=ffTok(); if(!tk) return; if(file.size>50*1048576){ toast('파일이 50MB를 넘어서 계정에는 올리지 않았어요. 이 기기에만 남아요'); return; }
  fetch(FFB+'/upload?name='+encodeURIComponent(file.name||id),{method:'POST',headers:{authorization:'Bearer '+tk,'content-type':file.type||'application/octet-stream'},body:file}).then(function(r){ return r.json().then(function(j){ return {ok:r.ok,j:j}; }); }).then(function(x){
    if(x.ok&&x.j.id){ var m=proj.media.filter(function(q){ return q.id===id; })[0]; if(m){ m.rid=x.j.id; commit(true); } }
    else if(x.j&&/quota/.test(x.j.error||'')) toast('계정 저장 공간(500MB)이 가득 찼어요. 이 기기에만 남아요'); }).catch(function(){}); }
function remoteGet(rid){ var tk=ffTok(); if(!tk||!rid) return Promise.resolve(null); return fetch(FFB+'/file/'+rid,{headers:{authorization:'Bearer '+tk}}).then(function(r){ return r.ok?r.blob():null; }).catch(function(){ return null; }); }
function remoteDel(rid){ var tk=ffTok(); if(!tk||!rid) return; fetch(FFB+'/file/'+rid,{method:'DELETE',headers:{authorization:'Bearer '+tk}}).catch(function(){}); }
function idbDel(id){ return idb().then(function(d){ d.transaction('m','readwrite').objectStore('m').delete(id); }).catch(function(){}); }

/* ---------- history / save ---------- */
function snap(){ return JSON.stringify({name:proj.name,ar:proj.ar,bg:proj.bg,media:proj.media,clips:proj.clips,uid:proj.uid,markers:proj.markers,lanes:proj.lanes,mkNames:proj.mkNames,cine:proj.cine||0,trail:proj.trail||0,fin:proj.fin||0,fout:proj.fout||0}); }
function loadSnap(s){ var o=JSON.parse(s); proj.name=o.name; proj.ar=o.ar; proj.bg=o.bg; proj.media=o.media||[]; proj.clips=o.clips||[]; proj.uid=o.uid||1; proj.markers=o.markers||[]; proj.lanes=o.lanes||{}; proj.mkNames=o.mkNames||{}; proj.cine=o.cine||0; proj.trail=o.trail||0; proj.fin=o.fin||0; proj.fout=o.fout||0; }
var saveT;
function commit(keep){ hist=hist.slice(0,hi+1); hist.push(snap()); if(hist.length>80) hist.shift(); hi=hist.length-1; clearTimeout(saveT); saveT=setTimeout(persist,300); sizeCanvas(); drawTl(); drawBin(); if(!keep) panel(); }
function persist(){ try{ localStorage.setItem(KEY,snap()); }catch(e){} }
function undo(){ if(hi>0){ hi--; loadSnap(hist[hi]); cleanElems(); drawTl(); drawBin(); panel(); sizeCanvas(); persist(); } }
function redo(){ if(hi<hist.length-1){ hi++; loadSnap(hist[hi]); cleanElems(); drawTl(); drawBin(); panel(); sizeCanvas(); persist(); } }
function sizeCanvas(){ var a=AR[proj.ar]||AR['16:9']; if(cv.width!==a[0]||cv.height!==a[1]){ cv.width=a[0]; cv.height=a[1]; } $('dname').value=proj.name; }

/* ---------- importing ---------- */
function addFiles(files,cb){
  Array.prototype.forEach.call(files,function(file){
    var ext=(file.name.match(/\.([a-z0-9]+)$/i)||[])[1]; ext=ext?ext.toLowerCase():'';
    var AEXT={mp3:'audio/mpeg',m4a:'audio/mp4',aac:'audio/aac',wav:'audio/wav',ogg:'audio/ogg',oga:'audio/ogg',opus:'audio/ogg',flac:'audio/flac',weba:'audio/webm'}, VEXT={mp4:'video/mp4',m4v:'video/mp4',mov:'video/quicktime',webm:'video/webm',ogv:'video/ogg',mkv:'video/x-matroska'};
    var type=/^video/.test(file.type)?'video':/^image/.test(file.type)?'image':/^audio/.test(file.type)?'audio':AEXT[ext]?'audio':VEXT[ext]?'video':null;
    if(type&&!/^(video|image|audio)\//.test(file.type)){ try{ file=new File([file],file.name,{type:type==='audio'?AEXT[ext]:VEXT[ext]}); }catch(e){} }
    if(!type){ toast(file.name+' 은(는) 지원하지 않는 파일이에요'); return; }
    var id='m'+(proj.uid++)+'_'+Math.random().toString(36).slice(2,6), url=URL.createObjectURL(file), m={id:id,name:file.name,type:type,dur:5,w:0,h:0,url:url,thumb:''};
    function done(){ media[id]=m; proj.media.push({id:id,name:m.name,type:type,dur:m.dur,w:m.w,h:m.h,thumb:m.thumb}); idbPut(id,file); commit(); remoteUp(id,file); if(cb) cb(id); ensurePeaks(m); }
    if(type==='image'){ var im=new Image(); im.onload=function(){ m.w=im.naturalWidth||512; m.h=im.naturalHeight||512; m.thumb=thumbOf(im,m.w,m.h); m.img=im; done(); }; im.onerror=function(){ toast('그림을 열지 못했어요'); }; im.src=url; }
    else { var v=document.createElement(type==='video'?'video':'audio'); v.preload='auto'; v.onloadedmetadata=function(){ m.dur=v.duration||5; m.w=v.videoWidth||0; m.h=v.videoHeight||0;
        if(type==='video'){ v.currentTime=Math.min(.2,m.dur/2); v.onseeked=function(){ v.onseeked=null; m.thumb=thumbOf(v,v.videoWidth,v.videoHeight); done(); }; } else done(); };
      v.onerror=function(){ toast(file.name+' 을(를) 열지 못했어요. 브라우저가 못 읽는 형식일 수 있어요'); }; v.src=url; }
  });
}
function thumbOf(src,w,h){ try{ var c=document.createElement('canvas'); c.width=108; c.height=72; var x=c.getContext('2d'); x.fillStyle='#000'; x.fillRect(0,0,108,72); var r=Math.min(108/w,72/h); x.drawImage(src,(108-w*r)/2,(72-h*r)/2,w*r,h*r); return c.toDataURL('image/jpeg',.6); }catch(e){ return ''; } }
function restoreMedia(){
  var all=proj.media.map(function(m){ return idbGet(m.id).then(function(b){ if(b||!m.rid) return b; return remoteGet(m.rid).then(function(rb){ if(rb) idbPut(m.id,rb); return rb; }); }).then(function(b){ if(b){ var mm=Object.assign({},m,{url:URL.createObjectURL(b)}); if(m.type==='image'){ var im=new Image(); im.src=mm.url; mm.img=im; } media[m.id]=mm; } else media[m.id]={id:m.id,name:m.name,type:m.type,dur:m.dur,missing:true}; }); });
  return Promise.all(all);
}
var replId=null;
$('replIn').addEventListener('change',function(){ var f=Array.prototype.slice.call(this.files), cid=replId; this.value=''; replId=null; var c=cid&&clipById(cid); if(!c||!f||!f[0]) return; var want=c.type;
  addFiles(f,function(mid){ var m=media[mid], c2=clipById(cid); if(!c2||!m) return; if(m.type!==want){ toast('같은 종류의 파일로만 바꿀 수 있어요 (영상은 영상으로)'); return; }
    c2.mid=mid; if(m.type!=='image'&&c2.in+c2.dur*c2.speed>m.dur+.05){ c2.in=0; c2.dur=Math.min(c2.dur,m.dur/c2.speed); } delete elems[cid]; cleanElems(); commit(); toast('파일을 바꿨어요. 자르기·효과는 그대로예요'); }); });
$('bAdd').onclick=function(){ $('fileIn').click(); };
$('fileIn').addEventListener('change',function(){ addFiles(this.files); this.value=''; });
document.addEventListener('dragover',function(e){ e.preventDefault(); });
document.addEventListener('drop',function(e){ e.preventDefault(); if(e.dataTransfer&&e.dataTransfer.files.length) addFiles(e.dataTransfer.files); });

function drawBin(){
  var b=$('bin'); if(!proj.media.length){ b.innerHTML='<div class="hint">오른쪽 위 <b>+ 파일 넣기</b>를 누르거나 파일을 끌어다 놓으세요. 영상·그림·소리를 쓸 수 있어요.<br><br>파일은 이 기기 안에서만 쓰이고 서버로 올라가지 않아요.</div>'; return; }
  var useN={}; proj.clips.forEach(function(o){ if(o.mid) useN[o.mid]=(useN[o.mid]||0)+1; });
  b.innerHTML=proj.media.map(function(m){ var mm=media[m.id]||m; return '<div class="it" data-m="'+m.id+'" title="눌러서 재생 막대 위치에 넣기"><'+(m.thumb?'img src="'+m.thumb+'" alt=""':'div class="ph"')+'>'+(m.thumb?'':(m.type==='audio'?'🎵':'🎬')+'</div>')+(m.thumb?'':'')+'<div class="nm"><b>'+esc(m.name)+'</b><span>'+(m.type==='image'?'그림':(m.type==='audio'?'소리':'영상'))+(m.type!=='image'?' · '+tcs(m.dur):'')+(mm.missing?' · 파일 없음':'')+' · ×'+(useN[m.id]||0)+'</span></div><button type="button" class="rm" data-rm="'+m.id+'" title="이 파일 지우기" aria-label="이 파일 지우기">✕</button></div>'; }).join('');
}
var rmArm=null;
function removeMedia(id){ var m=proj.media.filter(function(x){ return x.id===id; })[0]; if(!m) return; var cl=proj.clips.filter(function(o){ return o.mid===id; });
  for(var i=0;i<cl.length;i++) if(lockedMsg(cl[i])) return;
  proj.clips=proj.clips.filter(function(o){ return o.mid!==id; }); if(sel&&!clipById(sel)) sel=null; msel={};
  idbDel(id); remoteDel(m.rid); delete media[id]; proj.media=proj.media.filter(function(x){ return x.id!==id; }); cleanElems(); commit(); toast(cl.length?fmtN('파일을 지웠어요 (타임라인 클립 {0}개도 같이)',cl.length):fmtN('파일을 지웠어요')); }
function fmtN(t,n){ return window.FFT&&FFT.F?FFT.F(t,n):String(t).replace('{0}',n==null?'':n); }
$('bin').addEventListener('click',function(e){ var rb=e.target.closest('.rm'); if(rb){ e.stopPropagation(); var id=rb.dataset.rm;
    if(rmArm&&rmArm.id===id){ clearTimeout(rmArm.t); rmArm=null; removeMedia(id); return; }
    if(rmArm){ clearTimeout(rmArm.t); } var n=proj.clips.filter(function(o){ return o.mid===id; }).length; rb.textContent=n?fmtN('클립 {0}개도 지워요',n):'지울까요?'; rb.classList.add('arm');
    rmArm={id:id,t:setTimeout(function(){ rmArm=null; if(rb.isConnected){ rb.textContent='✕'; rb.classList.remove('arm'); } },3000)}; return; }
  var it=e.target.closest('.it'); if(!it) return; addClipFromMedia(it.dataset.m); });
function addClipFromMedia(mid){
  var m=media[mid]; if(!m||m.missing){ toast('이 파일이 이 기기에 남아 있지 않아요. 다시 넣어 주세요'); return; }
  var track=m.type==='audio'?'A':'V1', start=t, c={id:'c'+(proj.uid++),mid:mid,type:m.type,track:track,start:0,in:0,dur:m.type==='image'?5:m.dur,speed:1,vol:100,fadeIn:0,fadeOut:0,op:100,scale:100,x:0,y:0,rot:0,flip:false,fit:'fit',filt:{br:100,ct:100,sat:100,gray:0,sepia:0,blur:0,hue:0},anim:'none'};
  // place at playhead; if the track is busy there, go to its end
  var busy=proj.clips.some(function(o){ return o.track===track&&start<endOf(o)-.01&&start+c.dur>o.start+.01; });
  if(busy){ var e=0; proj.clips.forEach(function(o){ if(o.track===track) e=Math.max(e,endOf(o)); }); start=e; }
  c.start=start; proj.clips.push(c); sel=c.id; commit(); seek(c.start);
}
$('bText').onclick=function(){
  var c={id:'c'+(proj.uid++),type:'text',track:'T',start:t,in:0,dur:3,speed:1,vol:0,fadeIn:0,fadeOut:0,op:100,scale:100,x:0,y:0,rot:0,flip:false,fit:'fit',filt:null,anim:'fade',
    txt:{s:'여기에 글자를 쓰세요',size:9,color:'#ffffff',bg:false,bgc:'#000000',w:'700',ox:50,oy:84,stroke:true}};
  proj.clips.push(c); sel=c.id; commit();
};

/* ---------- elements & audio graph ---------- */
function getEl(c){
  if(elems[c.id]) return elems[c.id]; var m=media[c.mid]; if(!m||m.missing||c.type==='image'||c.type==='text') return null;
  var el=document.createElement(c.type==='video'?'video':'audio'); el.preload='auto'; el.playsInline=true; el.src=m.url; elems[c.id]=el; return el;
}
function ensureAudio(){ if(!actx){ var A=window.AudioContext||window.webkitAudioContext; actx=new A(); master=actx.createGain(); master.gain.value=1; streamDest=actx.createMediaStreamDestination(); master.connect(streamDest); mAn=actx.createAnalyser(); mAn.fftSize=512; master.connect(mAn); if(monitor) master.connect(actx.destination); } if(actx.state==='suspended') actx.resume(); }
var EQP={voice:{ls:-4,pk:5,pkf:3000,lp:22000,hp:90},bass:{ls:9,pk:0,pkf:2500,lp:22000,hp:10},bright:{ls:-2,pk:4,pkf:7000,lp:22000,hp:10},phone:{ls:-12,pk:6,pkf:1500,lp:3400,hp:400},muffled:{ls:0,pk:-3,pkf:3000,lp:900,hp:10}}, eqs={}, hpfs={}, ans={}, gateSt={}, gbuf=null, fxs={}, impBuf=null;
function impulse(){ if(impBuf) return impBuf; var n=Math.floor(actx.sampleRate*1.8); impBuf=actx.createBuffer(2,n,actx.sampleRate); for(var ch=0;ch<2;ch++){ var d=impBuf.getChannelData(ch); for(var i=0;i<n;i++) d[i]=(Math.random()*2-1)*Math.pow(1-i/n,2.6); } return impBuf; }
function gateK(c){ var an=ans[c.id]; if(!an) return 1; if(!gbuf) gbuf=new Float32Array(1024); an.getFloatTimeDomainData(gbuf); var sum=0; for(var i=0;i<gbuf.length;i++) sum+=gbuf[i]*gbuf[i]; var rms=Math.sqrt(sum/gbuf.length), th=c.gate/100*.08, st=gateSt[c.id]||(gateSt[c.id]={open:true,hold:0}), now=performance.now(); if(rms>th){ st.open=true; st.hold=now+260; } else if(now>st.hold) st.open=false; return st.open?1:0; }
function wire(c,el){ if(gains[c.id]||!actx||!el) return; try{ var s=actx.createMediaElementSource(el), hp=actx.createBiquadFilter(), gn=actx.createGain(); hp.type='highpass'; hp.frequency.value=10; var an=actx.createAnalyser(); an.fftSize=1024; var ls=actx.createBiquadFilter(), pk=actx.createBiquadFilter(), lp=actx.createBiquadFilter(); ls.type='lowshelf'; ls.frequency.value=200; pk.type='peaking'; pk.Q.value=.9; pk.frequency.value=2500; lp.type='lowpass'; lp.frequency.value=22000; eqs[c.id]={ls:ls,pk:pk,lp:lp}; s.connect(hp); hp.connect(ls); ls.connect(pk); pk.connect(lp); lp.connect(an); an.connect(gn); var pn=actx.createStereoPanner?actx.createStereoPanner():null; if(pn){ gn.connect(pn); pn.connect(master); pns[c.id]=pn; } else gn.connect(master); gains[c.id]=gn; hpfs[c.id]=hp; ans[c.id]=an;
    }catch(e){} }
/* echo and reverb are built only for clips that use them (an idle convolver per clip made weak devices stutter), and linked only while they are on */
function fxFor(c){ var f=fxs[c.id], gn=gains[c.id]; if(!gn) return null; if(f) return f;
  var es=actx.createGain(), dl=actx.createDelay(1), fb=actx.createGain(), rs=actx.createGain(), cv2=actx.createConvolver(); es.gain.value=0; rs.gain.value=0; dl.delayTime.value=.3; fb.gain.value=.45; cv2.buffer=impulse(); es.connect(dl); dl.connect(fb); fb.connect(dl); dl.connect(master); rs.connect(cv2); cv2.connect(master);
  return fxs[c.id]={e:es,r:rs,eOn:false,rOn:false,g:gn}; }
function fxSet(c,lv){ var ev=(c.echo||0)>0, rv=(c.reverb||0)>0, f=fxs[c.id]; if(!f&&!ev&&!rv) return; f=fxFor(c); if(!f) return;
  if(ev&&!f.eOn){ f.g.connect(f.e); f.eOn=true; } else if(!ev&&f.eOn){ try{ f.g.disconnect(f.e); }catch(e){} f.eOn=false; }
  if(rv&&!f.rOn){ f.g.connect(f.r); f.rOn=true; } else if(!rv&&f.rOn){ try{ f.g.disconnect(f.r); }catch(e){} f.rOn=false; }
  f.e.gain.value=(c.echo||0)/100*.9*lv; f.r.gain.value=(c.reverb||0)/100*1.4*lv; }
function cleanElems(){ Object.keys(elems).forEach(function(id){ if(!clipById(id)){ try{ elems[id].pause(); }catch(e){} delete elems[id]; delete gains[id]; delete hpfs[id]; delete ans[id]; delete gateSt[id]; delete fxs[id]; delete pns[id]; delete eqs[id]; } }); }
function setMonitor(on){ monitor=on; if(!master) return; try{ master.disconnect(actx.destination); }catch(e){} if(on) master.connect(actx.destination); }

/* ---------- playback ---------- */
function active(c,tt){ return tt>=c.start-0.0001&&tt<endOf(c)-0.0001; }
function fadeOf(c,tt){ var a=1, r=tt-c.start, l=endOf(c)-tt; if(c.fadeIn>0&&r<c.fadeIn) a*=r/c.fadeIn; if(c.fadeOut>0&&l<c.fadeOut) a*=l/c.fadeOut; return Math.max(0,Math.min(1,a)); }
function volAt(c,tt){ var v=c.vol; if(c.vkfs&&c.vkfs.length){ var u0=Math.max(0,Math.min(1,(tt-c.start)/Math.max(.01,c.dur))), P=c.vkfs.slice().sort(function(a,b){ return a.u-b.u; }); v=P[P.length-1].v; if(u0<=P[0].u) v=P[0].v; else for(var i=0;i<P.length-1;i++) if(u0<P[i+1].u){ v=P[i].v+(P[i+1].v-P[i].v)*(u0-P[i].u)/Math.max(.0001,P[i+1].u-P[i].u); break; } } else if(c.vol2!=null){ var u=Math.max(0,Math.min(1,(tt-c.start)/Math.max(.01,c.dur))); v=c.vol+(c.vol2-c.vol)*u; } var L=proj.lanes[c.track]; if(L&&L.vol!=null) v*=L.vol/100; return v; }
function duckK(c,tt){ var d=(c.duckAmt==null?70:c.duckAmt)/100; var on=proj.clips.some(function(o){ return o!==c&&!o.duck&&(o.type==='video'||o.type==='audio')&&o.vol>0&&!laneOff(o.track)&&active(o,tt)&&(o.type==='audio'||media[o.mid]&&media[o.mid].hasAudio!==false); }); return on?1-d:1; }
function avgSp(c){ return c.speed2!=null?(c.speed+c.speed2)/2:c.speed; }
function spAt(c,r){ return c.speed2!=null?c.speed+(c.speed2-c.speed)*Math.max(0,Math.min(1,r/Math.max(.01,c.dur))):c.speed; }
function srcOff(c,x){ x=Math.max(0,Math.min(c.dur,x)); return c.speed2!=null?c.speed*x+(c.speed2-c.speed)*x*x/(2*Math.max(.01,c.dur)):c.speed*x; }
function wantAt(c,tt){ var r=tt-c.start; return c.rev?c.in+srcOff(c,c.dur-r):c.in+srcOff(c,r); }
function syncMedia(tt,run){
  proj.clips.forEach(function(c){
    if(c.type==='image'||c.type==='text') return; var el=getEl(c); if(!el) return;
    if(actx) wire(c,el);
    var on=active(c,tt), want=wantAt(c,tt), gn=gains[c.id], rv=!!c.rev;
    var lv=laneOff(c.track)?0:1, dk=c.duck?duckK(c,tt):1; var vv=rv?0:volAt(c,tt)/100; var eqv=EQP[c.eq]||null; if(hpfs[c.id]) hpfs[c.id].frequency.value=Math.max(c.hp||10,eqv?eqv.hp:10); if(eqs[c.id]){ var E=eqs[c.id]; E.ls.gain.value=eqv?eqv.ls:0; E.pk.gain.value=eqv?eqv.pk:0; E.pk.frequency.value=eqv?eqv.pkf:2500; E.lp.frequency.value=eqv?eqv.lp:22000; } if(pns[c.id]) pns[c.id].pan.value=Math.max(-1,Math.min(1,(c.pan||0)/100)); fxSet(c,lv); if(gn&&(c.duck||c.gate>0)&&actx) gn.gain.setTargetAtTime(vv*fadeOf(c,tt)*lv*dk*(c.gate>0?gateK(c):1),actx.currentTime,c.gate>0?.03:.12); else if(gn) gn.gain.value=vv*fadeOf(c,tt)*lv; else el.volume=Math.max(0,Math.min(1,vv*fadeOf(c,tt)*lv));
    if(on){ var rate=Math.max(.0625,Math.min(16,spAt(c,tt-c.start)*(exporting?1:prevRate))); if(Math.abs(el.playbackRate-rate)>.001) el.playbackRate=rate; if(run&&!rv){ if(el.paused){ if(Math.abs(el.currentTime-want)>.05) try{ el.currentTime=want; }catch(e){} var p=el.play(); if(p&&p.catch) p.catch(function(){}); } else if(Math.abs(el.currentTime-want)>.35&&performance.now()-(el._sk||0)>1500){ el._sk=performance.now(); try{ el.currentTime=want; }catch(e){} } }
      else { if(!el.paused) el.pause(); if(Math.abs(el.currentTime-want)>(rv?.05:.03)) try{ el.currentTime=want; }catch(e){} } }
    else if(!el.paused) el.pause();
  });
}
function seek(x){ t=Math.max(0,x); if(playing){ wall0=performance.now(); t0=t; } syncMedia(t,playing); drawTl(true); }
function play(){ if(playing) return; ensureAudio(); var tot=total(); if(t>=tot-.05) t=0; playing=true; wall0=performance.now(); t0=t; $('bPlay').textContent='⏸'; }
function pause(){ playing=false; $('bPlay').textContent='▶'; Object.keys(elems).forEach(function(id){ try{ elems[id].pause(); }catch(e){} }); }
$('bPlay').onclick=function(){ if(playing) pause(); else play(); };
$('bLoop').onclick=function(){ loopOn=!loopOn; this.classList.toggle('on',loopOn); };
$('bRate').onclick=function(){ var L=[1,1.5,2,.5], i=L.indexOf(prevRate); prevRate=L[(i+1)%L.length]; this.textContent=prevRate+'x'; if(playing){ t0=t; wall0=performance.now(); } toast('미리보기 속도 '+prevRate+'배 (내보낼 때는 항상 1배)'); };
$('bBack').onclick=function(){ seek(0); };
function meterTick(){ var el=$('meterI'); if(!el) return; var v=0; if(mAn&&playing){ if(!mBuf) mBuf=new Uint8Array(mAn.fftSize); mAn.getByteTimeDomainData(mBuf); for(var i=0;i<mBuf.length;i++){ var d=Math.abs(mBuf[i]-128)/128; if(d>v) v=d; } }
  mPk=Math.max(v,mPk*.9); el.style.width=Math.min(100,Math.sqrt(mPk)*100)+'%'; el.className=mPk>.97?'clip':mPk>.7?'hot':''; }
/* one step of playback + drawing. loop() runs it every animation frame; while exporting, a timer also runs it whenever the browser
   stops sending animation frames (a covered window or a background tab), so later subtitles still reach the recording */
var lastTick=0;
function loop(){ tick(); requestAnimationFrame(loop); }
function tick(){
  lastTick=performance.now();
  if(playing){ t=t0+(performance.now()-wall0)/1000*(exporting?1:prevRate); var tot=exporting&&exporting.to!=null?exporting.to:total(); if(t>=tot){ if(loopOn&&!exporting&&tot>0){ t=0; t0=0; wall0=performance.now(); } else { t=tot; pause(); if(exporting) finishExport(); } } syncMedia(t,playing); }
  else if(!exporting){ /* keep stills in step while scrubbing */ }
  if(master&&(proj.fin>0||proj.fout>0)) master.gain.value=projFade(t); else if(master&&master.gain.value!==1) master.gain.value=1;
  render(t); updateHead(); meterTick();
}

/* ---------- rendering ---------- */
var gradeCache={};
function gradeUrl(fl){
  var key=[fl.gam||0,fl.shc||'',fl.sha||0,fl.hic||'',fl.hia||0,fl.shp||0].join('|'); if(gradeCache[key]) return gradeCache[key];
  function hx(c,i){ return c&&c.length>6?parseInt(c.slice(1+i*2,3+i*2),16)/255:.5; }
  var gm=Math.pow(2,-(fl.gam||0)/40), sa=(fl.sha||0)/100, ha=(fl.hia||0)/100, sp=(fl.shp||0)/100*1.2, f=['R','G','B'].map(function(ch,ci){ var v=[]; for(var i=0;i<5;i++){ var x=i/4, y=Math.pow(x,gm); y+=(hx(fl.shc,ci)-.5)*sa*.5*(1-x)*(1-x); y+=(hx(fl.hic,ci)-.5)*ha*.5*x*x; v.push(Math.max(0,Math.min(1,y)).toFixed(3)); } return '<feFunc'+ch+' type="table" tableValues="'+v.join(' ')+'"/>'; }).join('');
  var svg='<svg xmlns="http://www.w3.org/2000/svg"><filter id="f" color-interpolation-filters="sRGB">'+(sp?'<feConvolveMatrix order="3" kernelMatrix="0 '+(-sp).toFixed(3)+' 0 '+(-sp).toFixed(3)+' '+(1+4*sp).toFixed(3)+' '+(-sp).toFixed(3)+' 0 '+(-sp).toFixed(3)+' 0" preserveAlpha="true"/>':'')+'<feComponentTransfer>'+f+'</feComponentTransfer></filter></svg>';
  return gradeCache[key]='url("data:image/svg+xml;utf8,'+encodeURIComponent(svg)+'#f")'; }
function filterStr(fl){ if(!fl) return 'none'; var a=[]; if(fl.gam||fl.sha||fl.hia||fl.shp) a.push(gradeUrl(fl)); if(fl.br!==100) a.push('brightness('+fl.br+'%)'); if(fl.ct!==100) a.push('contrast('+fl.ct+'%)'); if(fl.sat!==100) a.push('saturate('+fl.sat+'%)'); if(fl.gray) a.push('grayscale('+fl.gray+'%)'); if(fl.sepia) a.push('sepia('+fl.sepia+'%)'); if(fl.hue) a.push('hue-rotate('+fl.hue+'deg)'); if(fl.blur) a.push('blur('+fl.blur+'px)'); return a.length?a.join(' '):'none'; }
function srcOf(c){ var m=media[c.mid]; if(!m||m.missing) return null; if(c.type==='image') return m.img&&m.img.complete?m.img:null; var el=elems[c.id]; return el&&el.readyState>=2?el:null; }
function projFade(tt){ var k=1; if(proj.fin>0&&tt<proj.fin) k=Math.min(k,tt/proj.fin); if(proj.fout>0){ var rem=total()-tt; if(rem<proj.fout) k=Math.min(k,Math.max(0,rem)/proj.fout); } return Math.max(0,Math.min(1,k)); }
function render(tt){
  var W=cv.width, H=cv.height; g.setTransform(1,0,0,1,0,0); g.globalAlpha=1; g.filter='none'; g.fillStyle=proj.bg; if(proj.trail>0&&playing){ g.globalAlpha=Math.max(.04,1-proj.trail/100*.96); } g.fillRect(0,0,W,H); g.globalAlpha=1;
  var srt=proj.clips.slice().sort(function(a,b){ return a.start-b.start; });
  ['V1','V2'].forEach(function(tr){ srt.forEach(function(c){ if(c.track!==tr||!active(c,tt)||laneOff(tr)) return; drawVisual(c,tt,W,H); }); });
  srt.forEach(function(c){ if(!active(c,tt)||laneOff(c.track)) return; if(c.type==='text') drawText(c,tt,W,H); else if(c.type==='shape') drawShape(c,tt,W,H); });
  g.globalAlpha=1; g.filter='none'; g.globalCompositeOperation='source-over';
  var pf=projFade(tt); if(pf<1){ g.fillStyle='rgba(0,0,0,'+(1-pf).toFixed(3)+')'; g.fillRect(0,0,W,H); }
  if(proj.cine>0){ var bh=(H-W/proj.cine)/2; if(bh>1){ g.fillStyle='#000'; g.fillRect(0,0,W,bh); g.fillRect(0,H-bh,W,bh); } }
  if(!exporting&&!overlayOff) drawGuides(W,H);
  if(!exporting&&!overlayOff) drawSelBox(tt);
}
function drawGuides(W,H){ if(!guideMode) return; g.save(); g.lineWidth=Math.max(1,W/700); g.strokeStyle='rgba(255,255,255,.75)'; g.setLineDash([W/80,W/120]); g.beginPath();
  if(guideMode===1){ for(var i=1;i<3;i++){ g.moveTo(W*i/3,0); g.lineTo(W*i/3,H); g.moveTo(0,H*i/3); g.lineTo(W,H*i/3); } }
  else if(guideMode===2){ g.rect(W*.05,H*.05,W*.9,H*.9); g.rect(W*.1,H*.1,W*.8,H*.8); }
  else if(guideMode===3){ g.moveTo(W/2,0); g.lineTo(W/2,H); g.moveTo(0,H/2); g.lineTo(W,H/2); }
  g.stroke(); g.restore(); }
var bbs={}, overlayOff=false, cdrag=null;
function volCurveUi(c){ var V=c.vkfs||[]; return '<div class="btns"><button class="tbtn" data-vkadd="1">소리 곡선 지점 추가 (재생 막대 위치)</button>'+(V.length?'<button class="tbtn" data-vkclear="1">곡선 지우기</button>':'')+'</div>'+V.map(function(k,i){ return '<div class="row"><span class="v" style="flex:0 0 18px">'+(i+1)+'</span>'+'<input type="number" class="nv" data-k="vkfs.'+i+'.p" min="0" max="100" step="1" value="'+Math.round(k.u*100)+'" title="위치(%)"><span class="u">%</span><input type="range" data-k="vkfs.'+i+'.v" min="0" max="200" value="'+k.v+'"><input type="number" class="nv" data-k="vkfs.'+i+'.v" min="0" max="200" value="'+Math.round(k.v)+'"><button class="tbtn" data-vkdel="'+i+'" style="height:26px;padding:0 8px">×</button></div>'; }).join('')+(V.length?'<div class="note">곡선이 있으면 위의 소리 크기·변화 대신 이 곡선을 써요. 앞에서부터 위치(%)와 크기예요.</div>':''); }
function drawSelBox(tt){ var c=curClip(); if(!c||!active(c,tt)) return; var b=bbs[c.id]; if(!b) return; var ds=Math.min(cv.clientWidth/cv.width,cv.clientHeight/cv.height)||1, hx=Math.max(b.w/2,12), hy=Math.max(b.h/2,12);
  g.save(); g.translate(b.x,b.y); g.rotate((b.r||0)*Math.PI/180); g.lineWidth=2/ds; g.strokeStyle='#ffc93c'; g.setLineDash([6/ds,4/ds]); g.strokeRect(-hx,-hy,hx*2,hy*2); g.setLineDash([]); g.fillStyle='#ffc93c'; var hs=12/ds; g.fillRect(hx-hs/2,hy-hs/2,hs,hs); g.restore(); }
function cvPt(e){ var r=cv.getBoundingClientRect(), sc=Math.min(r.width/cv.width,r.height/cv.height); return {x:(e.clientX-r.left-(r.width-cv.width*sc)/2)/sc,y:(e.clientY-r.top-(r.height-cv.height*sc)/2)/sc,sc:sc}; }
function bbHit(b,p,pad){ var a=-(b.r||0)*Math.PI/180, dx=p.x-b.x, dy=p.y-b.y, lx=dx*Math.cos(a)-dy*Math.sin(a), ly=dx*Math.sin(a)+dy*Math.cos(a); return Math.abs(lx)<=Math.max(b.w/2,12)+pad&&Math.abs(ly)<=Math.max(b.h/2,12)+pad; }
function handlePt(b){ var a=(b.r||0)*Math.PI/180, hx=Math.max(b.w/2,12), hy=Math.max(b.h/2,12); return {x:b.x+hx*Math.cos(a)-hy*Math.sin(a),y:b.y+hx*Math.sin(a)+hy*Math.cos(a)}; }
function ancGrid(){ var xs=[15,50,85], ys=[12,50,88], o='<div class="note" style="margin:0 0 4px">위치 맞추기</div><div class="ancg" style="display:grid;grid-template-columns:repeat(3,26px);gap:3px;margin-bottom:8px">'; ys.forEach(function(y){ xs.forEach(function(x){ o+='<button class="tbtn" data-anc="'+x+','+y+'" style="width:26px;height:22px;padding:0" aria-label="위치"></button>'; }); }); return o+'</div>'; }
function posGet(c){ return c.type==='text'?[c.txt.ox,c.txt.oy]:c.type==='shape'?[c.shp.ox,c.shp.oy]:[c.x,c.y]; }
cv.addEventListener('pointerdown',function(e){
  if(exporting) return; var p=cvPt(e), c=curClip(), b=c&&bbs[c.id]&&active(c,t)?bbs[c.id]:null, mode=null;
  if(b){ var hp=handlePt(b); if(Math.hypot(hp.x-p.x,hp.y-p.y)<18/p.sc) mode='s'; else if(bbHit(b,p,4/p.sc)) mode='m'; }
  if(!mode){ var cand=proj.clips.filter(function(o){ return active(o,t)&&bbs[o.id]&&!laneOff(o.track)&&bbHit(bbs[o.id],p,0); }); if(!cand.length) return;
    var rank=function(o){ return (o.type==='text'||o.type==='shape'?10:o.track==='V2'?5:0)+o.start*1e-6; }; cand.sort(function(a,b2){ return rank(a)-rank(b2); }); c=cand[cand.length-1]; b=bbs[c.id]; sel=c.id; msel={}; mode='m'; drawTl(); panel(); }
  if(laneLock(c.track)){ toast('잠긴 줄이에요. 줄 이름을 눌러 잠금을 풀어 주세요'); return; }
  var kfo=(c.kfs&&c.kfs.length)?JSON.parse(JSON.stringify(c.kfs)):null;
  cdrag={mode:mode,c:c,x0:p.x,y0:p.y,pos:posGet(c),scale:c.scale,kfs:kfo,d0:Math.max(8,Math.hypot(p.x-b.x,p.y-b.y)),b:b,moved:false}; try{ cv.setPointerCapture(e.pointerId); }catch(er){} e.preventDefault(); });
cv.addEventListener('pointermove',function(e){
  if(!cdrag) return; var p=cvPt(e), d=cdrag, c=d.c, W=cv.width, H=cv.height; if(!d.moved&&Math.hypot(p.x-d.x0,p.y-d.y0)*p.sc<3) return; d.moved=true;
  if(d.mode==='m'){ var dx=(p.x-d.x0)/W*100, dy=(p.y-d.y0)/H*100;
    if((c.type==='text'||c.type==='shape')&&d.kfs){ c.kfs.forEach(function(k,i){ k.x=f(Math.max(-20,Math.min(120,d.kfs[i].x+dx))); k.y=f(Math.max(-20,Math.min(120,d.kfs[i].y+dy))); }); }   // 글자·도형 키프레임: every point moves together
    else if(c.type==='text'){ c.txt.ox=f(Math.max(-20,Math.min(120,d.pos[0]+dx))); c.txt.oy=f(Math.max(-20,Math.min(120,d.pos[1]+dy))); }
    else if(c.type==='shape'){ c.shp.ox=f(Math.max(-20,Math.min(120,d.pos[0]+dx))); c.shp.oy=f(Math.max(-20,Math.min(120,d.pos[1]+dy))); }
    else if(d.kfs){ c.kfs.forEach(function(k,i){ k.x=f(d.kfs[i].x+dx); k.y=f(d.kfs[i].y+dy); }); }
    else { c.x=f(Math.max(-150,Math.min(150,d.pos[0]+dx))); c.y=f(Math.max(-150,Math.min(150,d.pos[1]+dy))); } }
  else { var fct=Math.max(.1,Math.hypot(p.x-d.b.x,p.y-d.b.y)/d.d0), lo=(c.type==='text'||c.type==='shape')?20:10, hi=(c.type==='text'||c.type==='shape')?300:400;
    if(d.kfs){ c.kfs.forEach(function(k,i){ k.s=Math.round(Math.max(lo,Math.min(hi,d.kfs[i].s*fct))); }); } else c.scale=Math.round(Math.max(lo,Math.min(hi,d.scale*fct))); }
});
function cvUp(){ if(!cdrag) return; var d=cdrag; cdrag=null; if(d.moved) commit(); }
cv.addEventListener('pointerup',cvUp); cv.addEventListener('pointercancel',cvUp);
function sdirRow(c){ if(c.anim!=='slide') return ''; var sd=c.sdir||'left'; return '<div class="row"><label>들어오는 쪽</label><select data-k="sdir">'+[['left','왼쪽에서'],['right','오른쪽에서'],['up','위에서'],['down','아래에서']].map(function(a){ return '<option value="'+a[0]+'"'+(sd===a[0]?' selected':'')+'>'+a[1]+'</option>'; }).join('')+'</select></div>'; }
function animOf(c,tt){ var r=tt-c.start, d=Math.min(.6,c.dur/2), k=r<d?r/d:1, o={a:1,dx:0,dy:0,s:1}; if(c.anim==='fade') o.a=k; else if(c.anim==='slide'){ var sd=c.sdir||'left'; if(sd==='left') o.dx=(1-k)*-.25; else if(sd==='right') o.dx=(1-k)*.25; else if(sd==='up') o.dy=(1-k)*-.2; else o.dy=(1-k)*.2; o.a=k; } else if(c.anim==='rise'){ o.dy=(1-k)*.12; o.a=k; } else if(c.anim==='zoom'){ o.s=.7+.3*k; o.a=k; } else if(c.anim==='bounce'){ o.dy=-Math.abs(Math.sin(r*5))*.05; } else if(c.anim==='pulse'){ o.s=1+.08*Math.sin(r*6); } else if(c.anim==='shake'){ o.dx=Math.sin(r*70)*.005; o.dy=Math.cos(r*61)*.005; } else if(c.anim==='elastic'){ o.s=k>=1?1:Math.max(0,1-Math.exp(-6*k)*Math.cos(11*k)); o.a=Math.min(1,k*3); } else if(c.anim==='scroll'){ var uu=Math.max(0,Math.min(1,r/Math.max(.1,c.dur))); o.dy=.72-1.44*uu; o.a=1; } else if(c.anim==='pop'){ o.s=k<1?(.4+.6*k)+(Math.sin(k*Math.PI)*.15):1; o.a=Math.min(1,k*2); } return o; }
var tcv=document.createElement('canvas'), tg=tcv.getContext('2d');
function keyed(s,w,h,ck){
  var tw=Math.max(8,Math.min(640,Math.round(w))), th=Math.max(8,Math.round(tw*h/w)); tcv.width=tw; tcv.height=th; tg.clearRect(0,0,tw,th); try{ tg.drawImage(s,0,0,tw,th); }catch(e){ return s; }
  var im=tg.getImageData(0,0,tw,th), d=im.data, r=parseInt(ck.col.slice(1,3),16), gg=parseInt(ck.col.slice(3,5),16), bb=parseInt(ck.col.slice(5,7),16), tol=ck.tol*4.4, soft=ck.soft!=null?ck.soft*2.2+1:tol*.3+1, spill=!!ck.spill&&gg>r&&gg>bb;
  for(var i=0;i<d.length;i+=4){ var dist=Math.sqrt((d[i]-r)*(d[i]-r)+(d[i+1]-gg)*(d[i+1]-gg)+(d[i+2]-bb)*(d[i+2]-bb)); if(dist<tol) d[i+3]=0; else { if(dist<tol+soft) d[i+3]=d[i+3]*(dist-tol)/soft; if(spill){ var av=(d[i]+d[i+2])/2; if(d[i+1]>av) d[i+1]=av; } } }
  tg.putImageData(im,0,0); return tcv;
}
function lerp(a,b,u){ return a+(b-a)*u; }
function easeK(e,k){ return e==='hold'?0:e==='lin'?k:e==='in'?k*k:e==='out'?1-(1-k)*(1-k):k*k*(3-2*k); }
function tfAt(c,u){   // size, position, rotation and opacity (o, 0-100) at u (0-1) of the clip; keyframes without o use the clip's 투명도
  var P=c.kfs&&c.kfs.length?c.kfs.slice().sort(function(a,b){ return a.u-b.u; }):null, ov=function(k){ return k.o!=null?k.o:c.op; }, at=function(k){ return {s:k.s,x:k.x,y:k.y,r:k.r,o:ov(k)}; };
  if(P){ if(u<=P[0].u) return at(P[0]); var L=P[P.length-1]; if(u>=L.u) return at(L); for(var i=0;i<P.length-1;i++) if(u<P[i+1].u){ var a=P[i], b=P[i+1], k=easeK(a.e,(u-a.u)/Math.max(.0001,b.u-a.u)); return {s:lerp(a.s,b.s,k),x:lerp(a.x,b.x,k),y:lerp(a.y,b.y,k),r:lerp(a.r,b.r,k),o:lerp(ov(a),ov(b),k)}; } return at(L); }
  if(c.type==='text'||c.type==='shape'){ var q=posGet(c); return {s:c.scale,x:q[0],y:q[1],r:c.rot,o:c.op}; }   // 글자·도형: x, y are the 가로/세로 위치 (0-100%)
  var kf=c.kf&&c.kf.on?c.kf:null, e=u*u*(3-2*u); return kf?{s:lerp(c.scale,kf.s,e),x:lerp(c.x,kf.x,e),y:lerp(c.y,kf.y,e),r:lerp(c.rot,kf.r,e),o:c.op}:{s:c.scale,x:c.x,y:c.y,r:c.rot,o:c.op}; }
function uOf(c,tt){ return Math.max(0,Math.min(1,(tt-c.start)/Math.max(.01,c.dur))); }
function stabAt(c,tt){ var S=c.stab; if(!S||!S.on||!S.pts||!S.pts.length) return null; var x=(wantAt(c,tt)-S.t0)*S.fps; if(x<=0) return S.pts[0]; if(x>=S.pts.length-1) return S.pts[S.pts.length-1]; var i=Math.floor(x), f=x-i, a=S.pts[i], b=S.pts[i+1]; return [a[0]+(b[0]-a[0])*f,a[1]+(b[1]-a[1])*f]; }
var TRS=[['none','없음'],['dissolve','부드럽게 겹치기'],['slideL','오른쪽에서 밀기'],['slideR','왼쪽에서 밀기'],['slideU','아래서 밀기'],['wipe','왼쪽에서 닦기'],['wipeR','오른쪽에서 닦기'],['dipB','검정을 거쳐서'],['dipW','하얗게 번쩍'],['blur','뭉개졌다 또렷해짐'],['flip','뒤집히며'],['glitch','지직거리며'],['iris','동그랗게 열리며'],['slideD','위에서 밀기'],['zoom','확대하며 나타남'],['spin','돌며 나타남'],['wipeD','위에서 닦기'],['split','가운데에서 갈라지며'],['blinds','블라인드처럼'],['pixel','네모 알갱이로 또렷해짐'],['pop','통통 튀며 나타남'],['whip','휙 스치며']];
var pixA=null, pixB=null, grainPat=null;
function pixelate(src,p){ var vw=src.videoWidth||src.naturalWidth||src.width, vh=src.videoHeight||src.naturalHeight||src.height; if(!vw) return src; var k=Math.min(1,960/vw), bw=Math.max(8,Math.round(vw*k)), bh=Math.max(8,Math.round(vh*k)), blk=1+p*.45, sw=Math.max(2,Math.round(bw/blk)), sh=Math.max(2,Math.round(bh/blk));
  if(!pixA){ pixA=document.createElement('canvas'); pixB=document.createElement('canvas'); } pixA.width=sw; pixA.height=sh; pixB.width=bw; pixB.height=bh; var a=pixA.getContext('2d'), b2=pixB.getContext('2d'); a.drawImage(src,0,0,sw,sh); b2.imageSmoothingEnabled=false; b2.drawImage(pixA,0,0,sw,sh,0,0,bw,bh); return pixB; }
function grainFill(dx0,dy0,dw,dh,amt,tt){ if(!grainPat){ var nc=document.createElement('canvas'); nc.width=nc.height=160; var nx=nc.getContext('2d'), id=nx.createImageData(160,160); for(var i=0;i<id.data.length;i+=4){ var v=Math.random()*255; id.data[i]=id.data[i+1]=id.data[i+2]=v; id.data[i+3]=255; } nx.putImageData(id,0,0); grainPat=g.createPattern(nc,'repeat'); }
  var fr=Math.floor(tt*24), rx=(fr*73)%160, ry=(fr*131)%160; g.save(); g.globalCompositeOperation='overlay'; g.globalAlpha=Math.min(1,amt/100*.9); g.translate(rx,ry); g.fillStyle=grainPat; g.fillRect(dx0-rx,dy0-ry,dw,dh); g.restore(); }
function drawVisual(c,tt,W,H){
  var s=srcOf(c); if(!s) return; var sw=s.videoWidth||s.naturalWidth, sh=s.videoHeight||s.naturalHeight; if(!sw) return;
  var fit=c.fit==='fill'?Math.max(W/sw,H/sh):Math.min(W/sw,H/sh), an=animOf(c,tt);
  var u=Math.max(0,Math.min(1,(tt-c.start)/Math.max(.01,c.dur))), tf=tfAt(c,u), scV=tf.s, xV=tf.x, yV=tf.y, rV=tf.r, opV=tf.o;
  var pixT=0, blurPx=0, zx=1, glitch=0, clipMode='', al=1, dx=0, dy=0, zs=1, clipK=1, tr=c.tr&&c.tr.t&&c.tr.t!=='none'?c.tr:null;
  if(tr){ var rr=tt-c.start; if(rr<tr.d){ var k=rr/tr.d; k=k*k*(3-2*k); if(tr.t==='dissolve') al=k; else if(tr.t==='slideL') dx=(1-k)*W; else if(tr.t==='slideR') dx=-(1-k)*W; else if(tr.t==='slideU') dy=(1-k)*H; else if(tr.t==='wipe') clipK=k; else if(tr.t==='wipeR'){ clipK=k; clipMode='r'; } else if(tr.t==='iris'){ clipK=k; clipMode='i'; } else if(tr.t==='slideD') dy=-(1-k)*H; else if(tr.t==='zoom'){ zs=1.5-.5*k; al=k; } else if(tr.t==='spin'){ rV+= (1-k)*90; zs=k; al=k; } else if(tr.t==='dipB'||tr.t==='dipW'){ var ov=k<.5?2*k:1; g.save(); g.globalAlpha=ov; g.fillStyle=tr.t==='dipB'?'#000':'#fff'; g.fillRect(0,0,W,H); g.restore(); al=k<.5?0:2*k-1; } else if(tr.t==='blur'){ al=Math.min(1,k*1.6); blurPx=(1-k)*24; } else if(tr.t==='flip'){ zx=Math.max(.02,k); al=Math.min(1,k*2); } else if(tr.t==='wipeD'){ clipK=k; clipMode='d'; } else if(tr.t==='split'){ clipK=k; clipMode='s'; } else if(tr.t==='blinds'){ clipK=k; clipMode='b'; } else if(tr.t==='pixel'){ pixT=(1-k)*70; al=Math.min(1,k*1.8); } else if(tr.t==='pop'){ zs=Math.max(0,1-Math.exp(-6*k)*Math.cos(11*k)); al=Math.min(1,k*3); } else if(tr.t==='whip'){ dx=(1-k)*W*.6; blurPx=(1-k)*18; al=Math.min(1,k*3); } else if(tr.t==='glitch'){ dx=Math.sin(k*47)*(1-k)*W*.07; al=(Math.floor(k*14)%2)?1:.55; blurPx=0; glitch=(1-k); } } }
  var stb=stabAt(c,tt), sz=stb?(c.stab.z||108)/100:1, sc=fit*(scV/100)*an.s*zs*sz, w=sw*sc, h=sh*sc; bbs[c.id]={x:W/2+(xV/100)*W+an.dx*W+dx,y:H/2+(yV/100)*H+an.dy*H+dy,w:w,h:h,r:rV};
  if(c.bgb&&fit<Math.max(W/sw,H/sh)-.001){ g.save(); g.globalAlpha=fadeOf(c,tt)*(c.anim==='none'?1:an.a)*al*(opV/100); g.filter='blur(26px) brightness(.62)'; var cvr=Math.max(W/sw,H/sh)*1.12; try{ g.drawImage(s,(W-sw*cvr)/2,(H-sh*cvr)/2,sw*cvr,sh*cvr); }catch(e){} g.restore(); }
  g.save(); if(clipK<1){ g.beginPath(); if(clipMode==='r') g.rect(W*(1-clipK),0,W*clipK,H); else if(clipMode==='i') g.arc(W/2,H/2,Math.hypot(W,H)/2*clipK,0,Math.PI*2); else if(clipMode==='d') g.rect(0,0,W,H*clipK); else if(clipMode==='s') g.rect(W/2*(1-clipK),0,W*clipK,H); else if(clipMode==='b'){ for(var bi=0;bi<8;bi++) g.rect(0,bi*H/8,W,H/8*clipK); } else g.rect(0,0,W*clipK,H); g.clip(); }
  g.globalAlpha=(opV/100)*fadeOf(c,tt)*(c.anim==='none'?1:an.a)*al; g.filter=filterStr(c.filt); if(blurPx>.3){ g.filter=(g.filter==='none'?'':g.filter+' ')+'blur('+blurPx.toFixed(1)+'px)'; }
  var shA=c.shk>0?c.shk/100*W*.02:0, shx=shA?(Math.sin(tt*37)+Math.sin(tt*59.7+1.3))*.5*shA:0, shy=shA?(Math.sin(tt*43+.7)+Math.sin(tt*71.1+2.1))*.5*shA:0;
  g.translate(W/2+(xV/100)*W+an.dx*W+dx+shx,H/2+(yV/100)*H+an.dy*H+dy+shy); if(rV) g.rotate(rV*Math.PI/180); if(stb) g.translate(stb[0]*w/sz,stb[1]*h/sz); if(zx<1) g.scale(zx,1); if(c.flip) g.scale(-1,1); if(c.flipV) g.scale(1,-1);
  if(c.blend&&c.blend!=='none') g.globalCompositeOperation=c.blend;
  var src=s; if(c.ck&&c.ck.on) src=keyed(s,w,h,c.ck); var pxv=Math.max(c.filt&&c.filt.pix>0?c.filt.pix:0,pixT); if(pxv>0) src=pixelate(src,pxv);
  var cr=c.crop||null, cl=cr?cr.l/100:0, cR=cr?cr.r/100:0, ct=cr?cr.t/100:0, cb=cr?cr.b/100:0; if(cl+cR>.95){ cR=.95-cl; } if(ct+cb>.95){ cb=.95-ct; }
  var dw=w*(1-cl-cR), dh=h*(1-ct-cb), dx0=-w/2+w*cl, dy0=-h/2+h*ct, vw=src.videoWidth||src.naturalWidth||src.width, vh=src.videoHeight||src.naturalHeight||src.height;
  if(c.mask==='circle'){ g.beginPath(); g.ellipse(dx0+dw/2,dy0+dh/2,dw/2,dh/2,0,0,Math.PI*2); g.clip(); } else if(c.mask==='round'){ var rr=Math.min(dw,dh)*.18; g.beginPath(); g.moveTo(dx0+rr,dy0); g.arcTo(dx0+dw,dy0,dx0+dw,dy0+dh,rr); g.arcTo(dx0+dw,dy0+dh,dx0,dy0+dh,rr); g.arcTo(dx0,dy0+dh,dx0,dy0,rr); g.arcTo(dx0,dy0,dx0+dw,dy0,rr); g.closePath(); g.clip(); }
  try{ g.drawImage(src,vw*cl,vh*ct,vw*(1-cl-cR),vh*(1-ct-cb),dx0,dy0,dw,dh); if(glitch>.02){ var sl=7; for(var gi=0;gi<sl;gi++){ var gy=Math.floor(((Math.sin(gi*12.9+tt*30)+1)/2)*dh*.9), gh=Math.max(4,dh/26), off=Math.sin(gi*7.1+tt*41)*dw*.06*glitch; g.drawImage(src,vw*cl,vh*ct+(gy/dh)*vh*(1-ct-cb),vw*(1-cl-cR),(gh/dh)*vh*(1-ct-cb),dx0+off,dy0+gy,dw,gh); } } }catch(e){}
  if(c.sym){ try{ var hw=vw*(1-cl-cR)/2, hh=vh*(1-ct-cb)/2; if(c.sym==='h'||c.sym==='hv'){ g.save(); g.translate(dx0+dw,dy0); g.scale(-1,1); g.drawImage(src,vw*cl,vh*ct,hw,vh*(1-ct-cb),0,0,dw/2,dh); g.restore(); } if(c.sym==='v'||c.sym==='hv'){ g.save(); g.translate(dx0,dy0+dh); g.scale(1,-1); g.drawImage(src,vw*cl,vh*ct,vw*(1-cl-cR),hh,0,0,dw,dh/2); g.restore(); } }catch(e){} }
  var fl=c.filt||{}; g.filter='none';
  if(fl.temp){ g.globalCompositeOperation='soft-light'; g.globalAlpha*=Math.min(1,Math.abs(fl.temp)/100*.8); g.fillStyle=fl.temp>0?'#ff9a1e':'#2e8bff'; g.fillRect(dx0,dy0,dw,dh); g.globalAlpha=(opV/100)*fadeOf(c,tt)*(c.anim==='none'?1:an.a)*al; g.globalCompositeOperation=(c.blend&&c.blend!=='none')?c.blend:'source-over'; }
  if(fl.tint>0){ g.save(); g.globalCompositeOperation='color'; g.globalAlpha=Math.min(1,fl.tint/100)*(opV/100)*fadeOf(c,tt)*(c.anim==='none'?1:an.a)*al; g.fillStyle=fl.tintc||'#2e8bff'; g.fillRect(dx0,dy0,dw,dh); g.restore(); }
  if(fl.vig){ var rg=g.createRadialGradient(dx0+dw/2,dy0+dh/2,Math.min(dw,dh)*.2,dx0+dw/2,dy0+dh/2,Math.max(dw,dh)*.72); rg.addColorStop(0,'rgba(0,0,0,0)'); rg.addColorStop(1,'rgba(0,0,0,'+(fl.vig/100*.9)+')'); g.fillStyle=rg; g.globalCompositeOperation='source-over'; g.fillRect(dx0,dy0,dw,dh); }
  if(fl.grain>0) grainFill(dx0,dy0,dw,dh,fl.grain,tt);
  g.restore();
}
function drawShape(c,tt,W,H){
  var S=c.shp, an=animOf(c,tt), tf=tfAt(c,uOf(c,tt)), sz=S.size/100*H*(tf.s/100)*an.s, w=sz*S.asp/100, h=sz;
  bbs[c.id]={x:tf.x/100*W+an.dx*W,y:tf.y/100*H+an.dy*H,w:w,h:h,r:tf.r};
  g.save(); g.globalAlpha=(tf.o/100)*fadeOf(c,tt)*(c.anim==='none'?1:an.a); g.filter='none'; g.translate(tf.x/100*W+an.dx*W,tf.y/100*H+an.dy*H); if(tf.r) g.rotate(tf.r*Math.PI/180);
  if(S.prog){ var pu=Math.max(0,Math.min(1,(tt-c.start)/Math.max(.01,c.dur))), fw=w; w=fw*pu; g.translate(-(fw-w)/2,0); }
  g.beginPath(); var k=S.k;
  if(k==='rect') g.rect(-w/2,-h/2,w,h); else if(k==='round'){ var r=Math.min(w,h)*.22; g.moveTo(-w/2+r,-h/2); g.arcTo(w/2,-h/2,w/2,h/2,r); g.arcTo(w/2,h/2,-w/2,h/2,r); g.arcTo(-w/2,h/2,-w/2,-h/2,r); g.arcTo(-w/2,-h/2,w/2,-h/2,r); g.closePath(); }
  else if(k==='circle') g.ellipse(0,0,w/2,h/2,0,0,Math.PI*2);
  else if(k==='star'){ for(var i=0;i<10;i++){ var a=-Math.PI/2+i*Math.PI/5, rr=i%2?.42:1; g[i?'lineTo':'moveTo'](Math.cos(a)*w/2*rr,Math.sin(a)*h/2*rr); } g.closePath(); }
  else if(k==='heart'){ g.moveTo(0,h*.38); g.bezierCurveTo(-w*.62,-h*.02,-w*.36,-h*.55,0,-h*.18); g.bezierCurveTo(w*.36,-h*.55,w*.62,-h*.02,0,h*.38); g.closePath(); }
  else if(k==='arrow'){ g.moveTo(-w/2,-h*.18); g.lineTo(w*.1,-h*.18); g.lineTo(w*.1,-h*.5); g.lineTo(w/2,0); g.lineTo(w*.1,h*.5); g.lineTo(w*.1,h*.18); g.lineTo(-w/2,h*.18); g.closePath(); }
  else if(k==='line'){ g.moveTo(-w/2,0); g.lineTo(w/2,0); }
  if(S.fill&&k!=='line'){ var fs=S.color; if(S.gon){ var ga=(S.ga||0)*Math.PI/180, gl=Math.hypot(w,h)/2, gr2=g.createLinearGradient(-Math.cos(ga)*gl,-Math.sin(ga)*gl,Math.cos(ga)*gl,Math.sin(ga)*gl); gr2.addColorStop(0,S.color); gr2.addColorStop(1,S.g2||'#ffffff'); fs=gr2; } g.fillStyle=fs; g.fill(); }
  if(S.sw>0||k==='line'){ g.lineWidth=Math.max(1,(S.sw||2)/100*H); g.strokeStyle=k==='line'?S.color:S.stroke; g.lineJoin='round'; g.lineCap='round'; g.stroke(); }
  g.restore();
}
var TFONTS=[['gothic','고딕'],['serif','명조'],['hand','손글씨'],['mono','고정폭'],['impact','굵은 제목'],['round','둥근 글씨']], TFAM={gothic:'"Noto Sans KR","Apple SD Gothic Neo","Malgun Gothic",sans-serif',serif:'"Nanum Myeongjo","Noto Serif KR","Batang",serif',hand:'"Nanum Pen Script","Comic Sans MS","Brush Script MT",cursive',mono:'"D2Coding",Consolas,"Courier New",monospace',impact:'Impact,"Arial Black",sans-serif',round:'"Arial Rounded MT Bold","Nanum Gothic","Noto Sans KR",sans-serif'};
var TSTY={'자막':{size:7,color:'#ffffff',bg:true,bgc:'#000000',w:'700',oy:88,ox:50,stroke:true,sw:14,sc:'#000000',font:'gothic'},'큰 제목':{size:16,color:'#ffd23c',bg:false,w:'900',oy:50,ox:50,stroke:true,sc:'#000000',sw:18,sh:true,font:'impact'},'네온':{size:12,color:'#ffffff',bg:false,w:'700',oy:50,ox:50,stroke:false,glow:true,glowc:'#00e5ff',font:'round'},'메모지':{size:10,color:'#2b2b2b',bg:true,bgc:'#fff3a0',w:'400',oy:50,ox:50,stroke:false,font:'hand'},'만화풍':{size:11,color:'#ffffff',bg:false,w:'900',oy:50,ox:50,stroke:true,sc:'#e8312f',sw:22,sh:true,font:'round'}};
function drawText(c,tt,W,H){
  var T=c.txt, an=animOf(c,tt), tf=tfAt(c,uOf(c,tt)), size=T.size/100*H*(tf.s/100)*an.s; var lines=String(T.cd?Math.max(0,Math.ceil(c.dur-(tt-c.start)-.0001)):T.s).split('\n'), shown=lines; var wrapN=T.mw>0?T.mw/100*W:0;
  if(c.anim==='type'){ var k=Math.min(1,(tt-c.start)/Math.max(.3,Math.min(2,c.dur*.6))), n=Math.floor(lines.join('\n').length*k); shown=lines.join('\n').slice(0,n).split('\n'); }
  g.save(); g.globalAlpha=(tf.o/100)*fadeOf(c,tt)*((c.anim==='none'||c.anim==='type')?1:an.a); g.filter='none';
  g.translate(tf.x/100*W+an.dx*W,tf.y/100*H+an.dy*H); if(tf.r) g.rotate(tf.r*Math.PI/180);
  g.font=(T.it?'italic ':'')+T.w+' '+size+'px '+(TFAM[T.font||'gothic']||TFAM.gothic); g.textAlign='center'; g.textBaseline='middle'; try{ g.letterSpacing=((T.ls||0)*size/100)+'px'; }catch(e){}
  if(wrapN>0){ var wl=[]; lines.forEach(function(ln){ if(g.measureText(ln).width<=wrapN){ wl.push(ln); return; } var cur='', words=ln.indexOf(' ')>=0?ln.split(' '):ln.split(''), sep=ln.indexOf(' ')>=0?' ':''; words.forEach(function(wd){ var tst=cur?cur+sep+wd:wd; if(cur&&g.measureText(tst).width>wrapN){ wl.push(cur); cur=wd; } else cur=tst; }); if(cur) wl.push(cur); }); lines=wl; if(c.anim==='type'){ var k2=Math.min(1,(tt-c.start)/Math.max(.3,Math.min(2,c.dur*.6))), n2=Math.floor(lines.join('\n').length*k2); shown=lines.join('\n').slice(0,n2).split('\n'); } else shown=lines; }
  var lh=size*1.25, y0=-(lines.length-1)*lh/2;
  if(T.bg){ var mw=0; lines.forEach(function(l){ mw=Math.max(mw,g.measureText(l).width); }); g.fillStyle=T.bgc; g.globalAlpha*=.7; var pad=size*.4, bx=-mw/2-pad, by=y0-lh/2-pad*.5, bw=mw+pad*2, bh=lines.length*lh+pad; if(T.br>0&&g.roundRect){ g.beginPath(); g.roundRect(bx,by,bw,bh,Math.min(bw,bh)/2*T.br/50); g.fill(); } else g.fillRect(bx,by,bw,bh); g.globalAlpha=(tf.o/100)*fadeOf(c,tt)*((c.anim==='none'||c.anim==='type')?1:an.a); }
  var fw=0; lines.forEach(function(l){ fw=Math.max(fw,g.measureText(l).width); }); var fillS=T.color; bbs[c.id]={x:tf.x/100*W+an.dx*W,y:tf.y/100*H+an.dy*H,w:fw+size*.4,h:lines.length*lh,r:tf.r};
  if(T.gon&&!T.rainbow){ var tg2=g.createLinearGradient(0,y0-lh/2,0,y0+(lines.length-.5)*lh); tg2.addColorStop(0,T.color); tg2.addColorStop(1,T.g2||'#ff6a8a'); fillS=tg2; }
  if(T.rainbow){ var gr=g.createLinearGradient(-fw/2,0,fw/2,0); for(var q=0;q<=6;q++) gr.addColorStop(q/6,'hsl('+Math.round((q*60+tt*90)%360)+',90%,60%)'); fillS=gr; }
  if(T.blink&&Math.floor(tt*3)%2) g.globalAlpha*=.2;
  if(T.sh){ g.shadowColor=T.shc||'rgba(0,0,0,.65)'; g.shadowBlur=size*(T.shb==null?18:T.shb)/100; g.shadowOffsetX=size*.07; g.shadowOffsetY=size*.07; }
  if(T.glow){ g.shadowColor=T.glowc||'#ffe66d'; g.shadowBlur=size*.45; g.shadowOffsetX=0; g.shadowOffsetY=0; }
  shown.forEach(function(l,i){ var y=y0+i*lh;
    if(c.anim==='wave'||c.anim==='letters'){ var tw=g.measureText(l).width, x0=-tw/2, ba=g.globalAlpha, kk=Math.min(1,(tt-c.start)/Math.max(.3,Math.min(1.6,c.dur*.6))); g.textAlign='left'; for(var j=0;j<l.length;j++){ var xj=x0+g.measureText(l.slice(0,j)).width, yy=y+Math.sin(tt*6+j*.6)*size*.12; if(c.anim==='letters'){ var la=Math.max(0,Math.min(1,(kk*(l.length+3)-j)/3)); yy=y+(1-la)*size*.4; g.globalAlpha=ba*la; } if(T.stroke){ g.lineWidth=size*(T.sw==null?14:T.sw)/100; g.strokeStyle=T.sc?T.sc:'rgba(0,0,0,.85)'; g.lineJoin='round'; g.strokeText(l[j],xj,yy); } g.fillStyle=fillS; g.fillText(l[j],xj,yy); } g.globalAlpha=ba; g.textAlign='center'; return; }
    var al2=T.al||'center', xo=al2==='left'?-fw/2:al2==='right'?fw/2:0; g.textAlign=al2;
    if(T.stroke){ g.lineWidth=size*(T.sw==null?14:T.sw)/100; g.strokeStyle=T.sc?T.sc:'rgba(0,0,0,.85)'; g.lineJoin='round'; g.strokeText(l,xo,y); } g.fillStyle=fillS; g.fillText(l,xo,y); });
  g.restore();
}


/* ---------- waveform ---------- */
var stripCss=null;
function ensureStrip(m){
  if(!m||m.strip||m.stripTry||m.missing||m.type!=='video'||!m.url||!(m.dur>0)) return; m.stripTry=true;
  var v=document.createElement('video'); v.muted=true; v.preload='auto'; v.playsInline=true; v.src=m.url; var N=Math.max(4,Math.min(24,Math.ceil(m.dur/2))), FW=64, FH=36, cc=document.createElement('canvas'); cc.width=N*FW; cc.height=FH; var x=cc.getContext('2d'), i=0; x.fillStyle='#000'; x.fillRect(0,0,cc.width,FH);
  function seekTo(tm){ return new Promise(function(res){ var d=false; function f1(){ if(!d){ d=true; v.removeEventListener('seeked',f1); res(); } } v.addEventListener('seeked',f1); setTimeout(f1,1200); try{ v.currentTime=Math.min(tm,Math.max(0,v.duration-.05)); }catch(e){ f1(); } }); }
  function step(){ if(i>=N){ try{ m.strip=cc.toDataURL('image/jpeg',.55); m.stripN=N; }catch(e){} v.removeAttribute('src'); v.load(); if(m.strip){ if(!stripCss){ stripCss=document.createElement('style'); document.head.appendChild(stripCss); } stripCss.textContent+='.clip.st-'+m.id+'{background-image:linear-gradient(rgba(0,0,0,.28),rgba(0,0,0,.28)),url('+m.strip+');background-repeat:no-repeat;}'; drawTl(true); } return; }
    seekTo((i+.5)/N*m.dur).then(function(){ var vw=v.videoWidth||FW, vh=v.videoHeight||FH, r=Math.max(FW/vw,FH/vh); try{ x.drawImage(v,i*FW+(FW-vw*r)/2,(FH-vh*r)/2,vw*r,vh*r); }catch(e){} i++; setTimeout(step,0); }); }
  v.onloadeddata=function(){ v.onloadeddata=null; step(); }; v.onerror=function(){};
}
function ensurePeaks(m){ ensureStrip(m);
  if(!m||m.peaks||m.peaksTry||m.missing||m.type==='image'||!m.url||m.dur>1200) return; m.peaksTry=true;
  fetch(m.url).then(function(r){ return r.arrayBuffer(); }).then(function(ab){ var oc=new (window.OfflineAudioContext||window.webkitOfflineAudioContext)(1,1,44100); return new Promise(function(res,rej){ var p=oc.decodeAudioData(ab,res,rej); if(p&&p.catch) p.catch(rej); }); })
  .then(function(buf){ var d=buf.getChannelData(0), N=600, step=Math.max(1,Math.floor(d.length/N)), pk=[]; for(var i=0;i<N;i++){ var mx=0, a=i*step, b=Math.min(d.length,a+step); for(var j=a;j<b;j+=Math.max(1,Math.floor(step/40))){ var v=Math.abs(d[j]); if(v>mx) mx=v; } pk.push(+Math.min(1,mx*1.6).toFixed(2)); } m.peaks=pk; drawTl(); })
  .catch(function(){});
}
function stripStyle(c,m){ if(c.type!=='video'||!m||!m.strip) return ''; var span=Math.max(.05,c.dur*c.speed), wpx=Math.max(6,c.dur*pxs), iw=wpx*(m.dur/span), off=-(c.in/span)*wpx; return 'background-size:auto,'+iw.toFixed(1)+'px 100%;background-position:0 0,'+off.toFixed(1)+'px 0;'; }
var LABS=['#e8453c','#ff9a1e','#ffd23c','#3fbf6a','#3b8cf0','#a05be8'];
/* 키프레임 (여러 지점): size, position, rotation and opacity of 영상·그림 (x, y = 옮기기) and 글자·도형 (x, y = 위치) clips over time */
function kfSec(c){ var ts=c.type==='text'||c.type==='shape'; return '<div class="sec"><h4>키프레임 (여러 지점)</h4><div class="btns"><button class="tbtn" data-kfadd="1">재생 막대 위치에 추가</button>'+((c.kfs&&c.kfs.length)?'<button class="tbtn" data-kfclear="1">모두 지우기</button>':'')+'</div>'+(c.kfs||[]).map(function(k,i){ var p='kfs.'+i+'.'; return '<div style="border:1px solid var(--line);border-radius:8px;padding:4px 8px;margin:6px 0"><div class="row"><b style="flex:0 0 auto">◆ '+(i+1)+'</b><span class="sp"></span><button class="tbtn" data-kfdel="'+i+'" style="height:26px;padding:0 8px">지우기</button></div>'+rng('위치',p+'p',0,100,k.u*100,1,'%')+(ts?rng('크기 배율',p+'s',20,300,k.s,1,'%')+rng('가로 위치',p+'x',0,100,k.x,1,'%')+rng('세로 위치',p+'y',0,100,k.y,1,'%'):rng('크기',p+'s',10,400,k.s,1,'%')+rng('가로',p+'x',-100,100,k.x,1,'%')+rng('세로',p+'y',-100,100,k.y,1,'%'))+rng('돌리기',p+'r',-180,180,k.r,1,'°')+rng('투명도',p+'o',0,100,k.o!=null?k.o:c.op,1,'%')+'<div class="row"><label>다음 지점까지</label><select data-k="'+p+'e">'+[['smooth','부드럽게'],['lin','일정하게'],['in','천천히 시작'],['out','천천히 끝'],['hold','딱 바꾸기']].map(function(a){ return '<option value="'+a[0]+'"'+((k.e||'smooth')===a[0]?' selected':'')+'>'+a[1]+'</option>'; }).join('')+'</select></div></div>'; }).join('')+'<div class="note">'+(ts?'재생 막대를 옮기고 추가한 뒤 값을 바꾸면 그 지점에서 그 값이 돼요. 타임라인 클립 위의 ◆가 키프레임이에요. 키프레임이 있으면 위의 위치·크기 배율·돌리기·투명도 대신 써요.':'재생 막대를 옮기고 추가한 뒤 값을 바꾸면 그 지점에서 그 값이 돼요. 타임라인 클립 위의 ◆가 키프레임이에요. 키프레임이 있으면 위의 크기·옮기기·돌리기·투명도와 시작·끝 값 대신 써요.')+'</div></div>'; }
function kfDots(c){ return (c.kfs||[]).map(function(k){ return '<i class="kd" style="left:'+(k.u*100)+'%"></i>'; }).join(''); }
function waveSvg(c,m,wpx){
  if(!m||!m.peaks||c.type==='text'||c.type==='shape'||c.type==='image') return ''; var N=m.peaks.length, i0=Math.floor(c.in/m.dur*N), i1=Math.min(N,Math.ceil((c.in+c.dur*c.speed)/m.dur*N)); if(i1<=i0) return '';
  var d='', span=i1-i0; for(var i=i0;i<i1;i++){ var x=(i-i0)/span*100, a=m.peaks[i]*18; d+='M'+f(x)+' '+f(20-a)+'V'+f(20+a); }
  return '<svg class="wf" viewBox="0 0 100 40" preserveAspectRatio="none"><path d="'+d+'" stroke="rgba(255,255,255,.55)" stroke-width="1" vector-effect="non-scaling-stroke" fill="none"/></svg>';
}

/* ---------- timeline ---------- */
var LANES=[['V2',0],['V1',1],['T',2],['A',3]], LH=46, RH=24, LBL=34;
function laneY(tr){ for(var i=0;i<LANES.length;i++) if(LANES[i][0]===tr) return RH+i*LH; return RH; }
function drawTl(keepScroll){
  Object.keys(msel).forEach(function(k){ if(!clipById(k)) delete msel[k]; });
  var tl=$('tlin'), len=Math.max(30,total()+10), wpx=len*pxs+LBL;
  var o='<div class="ruler" style="width:'+wpx+'px">', step=pxs>=80?1:pxs>=40?2:pxs>=20?5:10;
  for(var s=0;s<=len;s+=step) o+='<i style="left:'+(LBL+s*pxs)+'px">'+Math.floor(s/60)+':'+('0'+(s%60)).slice(-2)+'</i>';
  proj.markers.forEach(function(mk,i){ o+='<b class="mk" data-mk="'+i+'" title="표시 '+(i+1)+' · '+tcs(mk)+'" style="left:'+(LBL+mk*pxs-6)+'px"></b>'; }); o+='</div>';
  LANES.forEach(function(l,i){ o+='<div class="lane'+(laneOff(l[0])?' off':'')+(laneLock(l[0])?' lock':'')+'" style="top:'+(RH+i*LH)+'px;width:'+wpx+'px"><span class="lb" data-lane="'+l[0]+'" title="눌러서 줄 설정">'+({V1:'영상',V2:'겹침',T:'글자',A:'소리'}[l[0]])+(laneLock(l[0])?'<small>🔒</small>':'')+(laneOff(l[0])?'<small>'+(l[0]==='A'?'🔇':'🚫')+'</small>':'')+'</span></div>'; });
  proj.clips.forEach(function(c){ var m=media[c.mid], name=c.nm?c.nm:c.type==='text'?'T '+c.txt.s.replace(/\n/g,' '):(c.type==='shape'?'■ 도형':(m?m.name:'?'));
    o+='<div class="clip '+c.track+(c.id===sel?' sel':'')+(msel[c.id]?' sel2':'')+(c.grp?' grp':'')+(laneOff(c.track)?' off':'')+(laneLock(c.track)?' lock':'')+(c.type==='video'&&m&&m.strip?' st-'+m.id:'')+(c.lab?' lab':'')+'" data-c="'+c.id+'" style="'+(c.grp?'--gh:'+grpHue(c.grp)+';':'')+(c.lab?'--lab:'+c.lab+';':'')+stripStyle(c,m)+'left:'+(LBL+c.start*pxs)+'px;top:'+(laneY(c.track)+4)+'px;width:'+Math.max(6,c.dur*pxs)+'px">'+waveSvg(c,m)+kfDots(c)+'<span class="nm">'+esc(name)+'</span><span class="hl"></span><span class="hr"></span></div>'; });
  o+='<div id="phead" style="left:'+(LBL+t*pxs)+'px;height:'+(RH+LANES.length*LH)+'px"></div>';
  var tlc=$('tl'), sl=tlc.scrollLeft, st=tlc.scrollTop; tl.innerHTML=o; tl.style.width=wpx+'px'; tl.style.height=(RH+LANES.length*LH)+'px'; tlc.scrollLeft=sl; tlc.scrollTop=st;
  $('zl').textContent=pxs+'px/초'; markBtn(); $('bUndo').disabled=hi<=0; $('bRedo').disabled=hi>=hist.length-1;
}
function updateHead(){
  markBtn(); var h=$('phead'); if(h) h.style.left=(LBL+t*pxs)+'px'; if(!$('tc').firstElementChild) $('tc').textContent=tcs(t)+' / '+tcs(total());
  if(playing){ var tlc=$('tl'), x=LBL+t*pxs; if(x>tlc.scrollLeft+tlc.clientWidth-40) tlc.scrollLeft=x-60; }
}
function tlX(e){ var tlc=$('tl'), r=tlc.getBoundingClientRect(); return e.clientX-r.left+tlc.scrollLeft; }
var drag=null, msel={}, multiMode=false;
function selClick(c,e){ var mod=e.shiftKey||e.ctrlKey||e.metaKey||multiMode; if(mod){ if(!Object.keys(msel).length&&sel) msel[sel]=true; if(msel[c.id]) delete msel[c.id]; else msel[c.id]=true; var ks=Object.keys(msel); sel=msel[c.id]?c.id:(ks[0]||null); if(ks.length<2&&!multiMode){ msel={}; } return true; } if(!msel[c.id]||Object.keys(msel).length<2){ msel={}; if(c.grp){ proj.clips.forEach(function(o){ if(o.grp===c.grp) msel[o.id]=true; }); if(Object.keys(msel).length<2) msel={}; } } sel=c.id; return false; }
var prevRate=1, guideMode=0, clipBoard=null, loopOn=false, fxBoard=null, snapOn=true;
var FXK=['filt','blend','mask','crop','flip','flipV','op','shk','bgb','eq','echo','reverb','pan','hp','gate','duck','duckAmt'];
function grpHue(g){ var h=0; for(var i=0;i<g.length;i++) h=(h*31+g.charCodeAt(i))%360; return h; }
function regrp(list){ var m={}; list.forEach(function(n){ if(n.grp){ m[n.grp]=m[n.grp]||('g'+(proj.uid++)); n.grp=m[n.grp]; } }); }
function pasteClips(){ if(!clipBoard||!clipBoard.length){ toast('먼저 클립을 복사하세요 (Ctrl+C)'); return; } var mn=Math.min.apply(null,clipBoard.map(function(o){ return o.start; })), nm={}, last=null; clipBoard.forEach(function(c){ var n=JSON.parse(JSON.stringify(c)); n.id='c'+(proj.uid++); n.start=Math.max(0,t+(c.start-mn)); if(laneLock(n.track)) return; proj.clips.push(n); nm[n.id]=true; last=n.id; }); regrp(proj.clips.filter(function(o){ return nm[o.id]; })); if(!last){ toast('붙여 넣을 줄이 잠겨 있어요'); return; } sel=last; msel=Object.keys(nm).length>1?nm:{}; commit(); }
function selList(){ var L=Object.keys(msel).map(clipById).filter(Boolean); if(L.length<2){ var c=curClip(); L=c?[c]:[]; } return L; }
var ptrs={}, pinch=null;
function pinchDist(){ var k=Object.keys(ptrs); if(k.length<2) return 0; var a=ptrs[k[0]], b=ptrs[k[1]]; return Math.hypot(a.x-b.x,a.y-b.y); }
$('tl').addEventListener('pointerdown',function(e){ ptrs[e.pointerId]={x:e.clientX,y:e.clientY}; if(Object.keys(ptrs).length===2){ drag=null; pinch={d:pinchDist(),p:pxs}; } },true);
function pEnd(e){ delete ptrs[e.pointerId]; if(Object.keys(ptrs).length<2) pinch=null; }
$('tl').addEventListener('pointerup',pEnd,true); $('tl').addEventListener('pointercancel',pEnd,true);
$('tl').addEventListener('pointerdown',function(e){ if(pinch) return;
  var el=e.target.closest('.clip'), rul=e.target.closest('.ruler'), lbl=e.target.closest('.lb');
  closeMenu(); if(lbl){ laneMenu(lbl.dataset.lane,e.clientX,e.clientY); return; }
  var mkEl=e.target.closest('.mk'); if(mkEl){ seek(proj.markers[+mkEl.dataset.mk]); return; }
  if(rul&&!el){ drag={k:'seek'}; $('tl').setPointerCapture(e.pointerId); seek((tlX(e)-LBL)/pxs); return; }
  if(!el){ var y=e.clientY-$('tl').getBoundingClientRect().top+$('tl').scrollTop; if(y>RH){ sel=null; msel={}; drawTl(); panel(); seek((tlX(e)-LBL)/pxs); } return; }
  var c=clipById(el.dataset.c); if(selClick(c,e)){ drawTl(); panel(); drag=null; return; } var edge=e.target.classList.contains('hl')?'l':e.target.classList.contains('hr')?'r':'m';
  if(laneLock(c.track)){ drawTl(); panel(); drag=null; return; }
  drag={k:edge,c:c,x:e.clientX,y:e.clientY,start:c.start,dur:c.dur,in:c.in,track:c.track,moved:false,group:(edge==='m'&&Object.keys(msel).length>1)?Object.keys(msel).map(clipById).filter(function(o){ return o&&o!==c&&!laneLock(o.track); }).map(function(o){ return {c:o,start:o.start}; }):null}; $('tl').setPointerCapture(e.pointerId); drawTl(); panel();
});
function snapPts(c){ var p=[0,t].concat(proj.markers); proj.clips.forEach(function(o){ if(o!==c){ p.push(o.start,endOf(o)); } }); return p; }
function snapTo(v,c,thr){ if(!snapOn) return v; var best=v, bd=thr; snapPts(c).forEach(function(p){ if(Math.abs(p-v)<bd){ bd=Math.abs(p-v); best=p; } }); return best; }
$('tl').addEventListener('pointermove',function(e){
  if(ptrs[e.pointerId]) ptrs[e.pointerId]={x:e.clientX,y:e.clientY}; if(pinch){ var d0=pinchDist(); if(d0>10&&pinch.d>10) zoomTo(pinch.p*d0/pinch.d); return; }
  if(!drag) return; if(drag.k==='seek'){ seek((tlX(e)-LBL)/pxs); return; }
  var c=drag.c, dx=(e.clientX-drag.x)/pxs, thr=8/pxs; if(Math.abs(e.clientX-drag.x)+Math.abs(e.clientY-drag.y)>3) drag.moved=true; if(!drag.moved) return;
  var m=media[c.mid], maxSrc=c.type==='text'||c.type==='image'?1e9:(m?m.dur:1e9);
  if(drag.k==='m'){ var ns=Math.max(0,snapTo(drag.start+dx,c,thr)); var ne=snapTo(ns+c.dur,c,thr)-c.dur; if(ne>=0&&Math.abs(ne-ns)>0&&Math.abs(snapTo(ns+c.dur,c,thr)-(ns+c.dur))>0) ns=ne; c.start=Math.max(0,ns); if(drag.group){ var dl0=c.start-drag.start; drag.group.forEach(function(g2){ g2.c.start=Math.max(0,g2.start+dl0); }); }
    var y=e.clientY-$('tl').getBoundingClientRect().top+$('tl').scrollTop, li=Math.floor((y-RH)/LH); if(li>=0&&li<LANES.length){ var tr=LANES[li][0], ok=((c.type==='text'||c.type==='shape')&&tr==='T')||(c.type==='audio'&&tr==='A')||((c.type==='video'||c.type==='image')&&(tr==='V1'||tr==='V2')); if(ok&&!laneLock(tr)&&!drag.group) c.track=tr; } }
  else if(drag.k==='l'){ var ns2=Math.max(0,snapTo(drag.start+dx,c,thr)), d=ns2-drag.start; var ni=drag.in+d*c.speed; if(ni<0){ d=-drag.in/c.speed; ni=0; ns2=drag.start+d; } if(drag.dur-d<.1){ d=drag.dur-.1; ns2=drag.start+d; ni=drag.in+d*c.speed; } c.start=ns2; c.in=ni; c.dur=drag.dur-d; }
  else if(drag.k==='r'){ var nd=snapTo(drag.start+drag.dur+dx,c,thr)-drag.start; nd=Math.max(.1,nd); if(maxSrc<1e8) nd=Math.min(nd,(maxSrc-c.in)/c.speed); c.dur=nd; }
  drawTl(); drag.keep=true;
});
$('tl').addEventListener('pointerup',function(){ if(!drag) return; var d=drag; drag=null; if(d.k!=='seek'&&d.moved) commit(); else if(d.k!=='seek') panel(); });
$('tl').addEventListener('wheel',function(e){ if(e.ctrlKey||e.metaKey){ e.preventDefault(); zoomTo(pxs*(e.deltaY<0?1.15:.87)); } },{passive:false});
function zoomTo(n){ var tlc=$('tl'), old=pxs; pxs=Math.max(4,Math.min(240,Math.round(n))); if(pxs===old) return; var sx=LBL+t*old-tlc.scrollLeft; drawTl(); tlc.scrollLeft=Math.max(0,LBL+t*pxs-sx); }
$('bTp').onclick=function(){ zoomTo(pxs*1.3); }; $('bTm').onclick=function(){ zoomTo(pxs/1.3); };
$('bZSel').onclick=function(){ var L=selList(); if(!L.length){ toast('클립을 먼저 고르세요'); return; } var a=Math.min.apply(null,L.map(function(o){ return o.start; })), b2=Math.max.apply(null,L.map(endOf)); pxs=Math.max(4,Math.min(240,Math.floor(($('tl').clientWidth-LBL-40)/Math.max(.3,b2-a)))); drawTl(); $('tl').scrollLeft=Math.max(0,LBL+a*pxs-20); };
$('bFit').onclick=function(){ var tot=total(); if(!tot){ toast('클립이 없어요'); return; } pxs=Math.max(4,Math.min(240,Math.floor(($('tl').clientWidth-LBL-24)/tot))); drawTl(); $('tl').scrollLeft=0; };
/* lane menu: lock / hide-mute */
var menuEl=null;
function closeMenu(){ if(menuEl){ menuEl.remove(); menuEl=null; } }
function laneMenu(tr,x,y){
  var L=proj.lanes[tr]||(proj.lanes[tr]={}), nm={V1:'영상',V2:'겹침',T:'글자',A:'소리'}[tr], d=document.createElement('div'); d.className='menu';
  d.innerHTML='<div style="padding:6px 10px;font-size:12px;color:var(--dim)">줄 소리 크기 <b id="lvv">'+(L.vol==null?100:L.vol)+'%</b><input type="range" id="lvr" min="0" max="200" value="'+(L.vol==null?100:L.vol)+'" style="width:100%;accent-color:var(--fry)"></div><button data-a="lock">'+(L.lock?'🔓 잠금 풀기':'🔒 잠그기')+' (옮기기·자르기 막기)</button><button data-a="off">'+(L.off?'다시 켜기':(tr==='A'?'🔇 소리 끄기':'🚫 이 줄 숨기기'))+'</button>';
  d.style.left=Math.min(x,innerWidth-230)+'px'; d.style.top=Math.max(4,Math.min(y,innerHeight-110))+'px'; document.body.appendChild(d); menuEl=d;
  d.addEventListener('pointerdown',function(e){ e.stopPropagation(); });
  d.querySelector('#lvr').addEventListener('input',function(){ L.vol=+this.value; if(L.vol===100) delete L.vol; d.querySelector('#lvv').textContent=this.value+'%'; syncMedia(t,playing); });
  d.querySelector('#lvr').addEventListener('change',function(){ if(!L.lock&&!L.off&&L.vol==null) delete proj.lanes[tr]; commit(true); });
  d.addEventListener('click',function(e){ var b=e.target.closest('button'); if(!b) return; L[b.dataset.a]=!L[b.dataset.a]; if(!L.lock&&!L.off&&L.vol==null) delete proj.lanes[tr]; closeMenu(); if(L.lock&&sel){ var c=curClip(); if(c&&c.track===tr&&false) sel=null; } commit(); syncMedia(t,playing); toast(nm+' 줄: '+(b.dataset.a==='lock'?(L.lock?'잠겼어요':'잠금을 풀었어요'):(L.off?'꺼졌어요':'켜졌어요'))); });
}
document.addEventListener('pointerdown',function(e){ if(menuEl&&!menuEl.contains(e.target)) closeMenu(); },true);
/* markers */
function markerAt(){ for(var i=0;i<proj.markers.length;i++) if(Math.abs(proj.markers[i]-t)<.06) return i; return -1; }
function markBtn(){ var tx=markerAt()>=0?'🚩 표시 지우기':'🚩 표시', b=$('bMark'); if(b.textContent!==tx) b.textContent=tx; }
$('tc').style.cursor='pointer'; $('tc').title='눌러서 원하는 시간으로 가기';
$('tc').onclick=function(){ var el=$('tc'); if(el.querySelector('input')) return; var inp=document.createElement('input'); inp.type='text'; inp.value=tcs(t).replace(/\.0$/,''); inp.style.cssText='width:72px;font:inherit;padding:0 4px'; inp.setAttribute('data-notr','1'); el.textContent=''; el.appendChild(inp); inp.focus(); inp.select();
  function go(){ var v=inp.value.trim(), tot=total(), sec=null, m=v.match(/^(\d+):(\d{1,2}(?:\.\d+)?)$/); if(m) sec=+m[1]*60+(+m[2]); else if(/^\d+(\.\d+)?$/.test(v)) sec=+v; el.textContent=''; if(sec==null) toast('시간은 1:23 또는 83 처럼 적어 주세요'); else seek(Math.min(sec,tot)); updateHead(); }
  inp.onkeydown=function(e){ e.stopPropagation(); if(e.key==='Enter'){ go(); } else if(e.key==='Escape'){ el.textContent=''; updateHead(); } }; inp.onblur=function(){ if(el.querySelector('input')){ el.textContent=''; updateHead(); } }; };
$('bSnap').onclick=function(){ snapOn=!snapOn; this.classList.toggle('on',snapOn); toast(snapOn?'자석 켜짐: 클립이 다른 클립·표시에 달라붙어요':'자석 꺼짐: 마음대로 놓을 수 있어요'); };
$('bMark').onclick=function(){ var i=markerAt(); if(i>=0){ delete proj.mkNames[proj.markers[i].toFixed(2)]; proj.markers.splice(i,1); } else { proj.markers.push(+t.toFixed(2)); proj.markers.sort(function(a,b){ return a-b; }); } commit(true); markBtn(); };

/* ---------- clip ops ---------- */
function lockedMsg(c){ if(c&&laneLock(c.track)){ toast('잠긴 줄이에요. 줄 이름을 눌러 잠금을 풀어 주세요'); return true; } return false; }
function split(){ var c=curClip(); if(!c){ // split the clip under the playhead on the lowest video track
    c=proj.clips.filter(function(o){ return active(o,t); })[0]; } if(!c||t<=c.start+.05||t>=endOf(c)-.05){ toast('자를 클립을 고르고 재생 막대를 클립 안쪽에 놓으세요'); return; }
  if(lockedMsg(c)) return;
  var r=t-c.start; if(c.rev&&c.speed2!=null){ toast('거꾸로 + 빠르기 변화 클립은 자를 수 없어요'); return; } var n=JSON.parse(JSON.stringify(c)); n.id='c'+(proj.uid++); n.start=t; n.dur=c.dur-r;
  if(c.rev){ n.in=c.in; c.in=c.in+c.speed*(c.dur-r); } else { n.in=c.in+srcOff(c,r); if(c.speed2!=null){ var sm=spAt(c,r); n.speed=sm; c.speed2=sm; } }
  n.fadeIn=0; c.dur=r; c.fadeOut=0; proj.clips.push(n); sel=n.id; commit(); }
$('bSplit').onclick=split;
function trimHere(side){ var c=curClip()||proj.clips.filter(function(o){ return active(o,t); })[0]; if(!c||t<=c.start+.05||t>=endOf(c)-.05){ toast('자를 클립을 고르고 재생 막대를 클립 안쪽에 놓으세요'); return; } if(lockedMsg(c)) return;
  var n0=proj.clips.length, id=c.id; sel=id; split(); if(proj.clips.length===n0) return; var L=proj.clips.filter(function(o){ return o.id===id; })[0], R=proj.clips.filter(function(o){ return o.id===sel&&o.id!==id; })[0]; if(!L||!R) return;
  proj.clips=proj.clips.filter(function(o){ return o!==(side==='l'?L:R); }); sel=(side==='l'?R:L).id; msel={}; cleanElems(); commit(); }
$('bTrimL').onclick=function(){ trimHere('l'); }; $('bTrimR').onclick=function(){ trimHere('r'); };
function editPts(){ var p=[0,total()].concat(proj.markers); proj.clips.forEach(function(o){ p.push(o.start,endOf(o)); }); return p.sort(function(a,b){ return a-b; }); }
function jumpEdit(dir){ var p=editPts(), r=null; if(dir>0){ for(var i=0;i<p.length;i++) if(p[i]>t+.02){ r=p[i]; break; } if(r==null) r=total(); } else { for(var j=p.length-1;j>=0;j--) if(p[j]<t-.02){ r=p[j]; break; } if(r==null) r=0; } seek(r); }
$('bPrevE').onclick=function(){ jumpEdit(-1); }; $('bNextE').onclick=function(){ jumpEdit(1); };
$('bDup').onclick=function(){ var L=selList(); if(!L.length) return; for(var i=0;i<L.length;i++) if(lockedMsg(L[i])) return; var mn=Math.min.apply(null,L.map(function(o){ return o.start; })), mx=Math.max.apply(null,L.map(endOf)), nm={}, last=null; L.forEach(function(c){ var n=JSON.parse(JSON.stringify(c)); n.id='c'+(proj.uid++); n.start=c.start+(mx-mn); proj.clips.push(n); nm[n.id]=true; last=n.id; }); regrp(proj.clips.filter(function(o){ return nm[o.id]; })); sel=last; msel=L.length>1?nm:{}; commit(); };
function del(ripple){ var L=selList(); if(!L.length) return; for(var i=0;i<L.length;i++) if(lockedMsg(L[i])) return; var c=L[0]; proj.clips=proj.clips.filter(function(o){ return L.indexOf(o)<0; }); if(ripple&&L.length===1) proj.clips.forEach(function(o){ if(o.track===c.track&&o.start>=endOf(c)-.01) o.start=Math.max(0,o.start-c.dur); }); sel=null; msel={}; cleanElems(); commit(); }
$('bDel').onclick=function(){ del(false); };
$('bGroup').onclick=function(){ var L=selList(); if(!L.length){ toast('묶을 클립을 여러 개 고르세요 (여러 개 고르기)'); return; } for(var i=0;i<L.length;i++) if(lockedMsg(L[i])) return;
  var anyG=L.some(function(o){ return o.grp; }); if(anyG){ var gs={}; L.forEach(function(o){ if(o.grp) gs[o.grp]=true; }); proj.clips.forEach(function(o){ if(gs[o.grp]) delete o.grp; }); msel={}; commit(); toast('묶음을 풀었어요'); return; }
  if(L.length<2){ toast('묶을 클립을 여러 개 고르세요 (여러 개 고르기)'); return; } var g='g'+(proj.uid++); L.forEach(function(o){ o.grp=g; }); commit(); toast(L.length+'개 클립을 묶었어요. 하나처럼 옮기고 복제하고 지워요'); };
$('bMulti').onclick=function(){ multiMode=!multiMode; this.classList.toggle('on',multiMode); if(!multiMode&&Object.keys(msel).length<2) msel={}; drawTl(); toast(multiMode?'여러 개 고르기: 클립을 눌러 하나씩 더하거나 빼세요':'여러 개 고르기를 껐어요'); };
$('bRip').onclick=function(){ if(!curClip()){ toast('지울 클립을 먼저 고르세요'); return; } del(true); };
/* freeze frame: stop the picture for 2 seconds at the playhead */
$('bFreeze').onclick=function(){
  var c=curClip(); if(!c||c.type!=='video'||!active(c,t)) c=proj.clips.filter(function(o){ return o.type==='video'&&active(o,t)&&!laneOff(o.track); }).pop();
  if(!c){ toast('영상 클립 위에 재생 막대를 놓아 주세요'); return; } if(lockedMsg(c)) return;
  var s=srcOf(c); if(!s||!s.videoWidth){ toast('이 장면을 아직 읽지 못했어요. 잠시 뒤 다시 눌러 주세요'); return; }
  var fc=document.createElement('canvas'); fc.width=s.videoWidth; fc.height=s.videoHeight; try{ fc.getContext('2d').drawImage(s,0,0); }catch(e){ toast('장면을 가져오지 못했어요'); return; }
  var at=t, cid=c.id; fc.toBlob(function(b){ if(!b) return; var file=new File([b],'멈춘 장면 '+tcs(at)+'.png',{type:'image/png'});
    addFiles([file],function(mid){ var c0=clipById(cid); if(!c0) return; var d=2, r=at-c0.start, ins=at;
      if(r>.05&&r<c0.dur-.05){ var tail=JSON.parse(JSON.stringify(c0)); tail.id='c'+(proj.uid++); tail.start=at; tail.dur=c0.dur-r; tail.in=c0.in+r*c0.speed; tail.fadeIn=0; delete tail.tr; c0.dur=r; c0.fadeOut=0; proj.clips.push(tail); }
      else if(r<=.05) ins=c0.start; else ins=endOf(c0);
      proj.clips.forEach(function(o){ if(o.track===c0.track&&o.start>=ins-.001) o.start+=d; });
      var im={id:'c'+(proj.uid++),mid:mid,type:'image',track:c0.track,start:ins,in:0,dur:d,speed:1,vol:0,fadeIn:0,fadeOut:0,op:c0.op,scale:c0.scale,x:c0.x,y:c0.y,rot:c0.rot,flip:c0.flip,fit:c0.fit,filt:Object.assign({},c0.filt),anim:'none'};
      proj.clips.push(im); sel=im.id; commit(); toast('2초 동안 멈춘 장면을 넣었어요'); }); },'image/png');
};

/* ---------- panel ---------- */
function rng(l,k,min,max,v,step,unit){ return '<div class="row"><label>'+l+'</label><input type="range" data-k="'+k+'" min="'+min+'" max="'+max+'" step="'+(step||1)+'" value="'+v+'"><input type="number" class="nv" data-k="'+k+'" min="'+min+'" max="'+max+'" step="'+(step||1)+'" value="'+f(v)+'"><span class="u">'+(unit||'')+'</span></div>'; }
var PRESETS={'원본':{br:100,ct:100,sat:100,gray:0,sepia:0,blur:0,hue:0},'흑백':{br:100,ct:110,sat:100,gray:100,sepia:0,blur:0,hue:0},'옛날 사진':{br:100,ct:95,sat:80,gray:0,sepia:70,blur:0,hue:0},'선명하게':{br:104,ct:125,sat:130,gray:0,sepia:0,blur:0,hue:0},'따뜻하게':{br:104,ct:100,sat:115,gray:0,sepia:25,blur:0,hue:-10},'차갑게':{br:100,ct:105,sat:95,gray:0,sepia:0,blur:0,hue:18},'흐리게':{br:100,ct:100,sat:100,gray:0,sepia:0,blur:4,hue:0},'시네마':{br:98,ct:122,sat:88,gray:0,sepia:0,blur:0,hue:0,temp:-25,vig:45},'노을':{br:104,ct:108,sat:125,gray:0,sepia:12,blur:0,hue:0,temp:65,vig:25},'따뜻한 필름':{br:102,ct:112,sat:108,gray:0,sepia:18,blur:0,hue:-6,temp:35,vig:30},'청록 영화':{br:100,ct:118,sat:105,gray:0,sepia:0,blur:0,hue:12,temp:-35,vig:35},'빈티지 흑백':{br:104,ct:118,sat:100,gray:100,sepia:35,blur:0,hue:0,vig:55},'쨍한 색':{br:104,ct:115,sat:175,gray:0,sepia:0,blur:0,hue:0},'칙칙한 톤':{br:98,ct:90,sat:55,gray:0,sepia:8,blur:0,hue:0,temp:-10},'틸 앤 오렌지':{br:100,ct:112,sat:112,gray:0,sepia:0,blur:0,hue:0,sha:55,shc:'#1f8a9a',hia:55,hic:'#ff9a3c',vig:20},'푸르스름한 밤':{br:92,ct:115,sat:90,gray:0,sepia:0,blur:0,hue:0,temp:-40,sha:45,shc:'#2a3cb0',gam:-10,vig:40},'새벽':{br:106,ct:95,sat:85,gray:0,sepia:0,blur:0,hue:0,temp:-55,vig:15}};
function panel(){
  var b=$('pbody'), h=''; document.querySelectorAll('#ptabs button').forEach(function(x){ x.classList.toggle('on',x.dataset.p===ptab); });
  if(ptab==='ins'){ h=insPanel(); }
  else if(ptab==='proj'){
    h+='<div class="sec"><h4>화면 비율</h4><div class="row"><select id="arSel">'+Object.keys(AR).map(function(k){ return '<option'+(k===proj.ar?' selected':'')+'>'+k+'</option>'; }).join('')+'</select></div><div class="note">16:9 유튜브, 9:16 쇼츠·릴스, 1:1·4:5 인스타 피드, 3:4 세로 사진, 4:3 옛날 TV, 3:2 사진기, 21:9 영화 같은 와이드예요.</div></div>';
    h+='<div class="sec"><h4>미리보기 보조선</h4><div class="row"><select id="guideSel">'+[[0,'없음'],[1,'3분할 격자'],[2,'안전 영역 (5%·10%)'],[3,'가운데 십자']].map(function(a){ return '<option value="'+a[0]+'"'+(guideMode===a[0]?' selected':'')+'>'+a[1]+'</option>'; }).join('')+'</select></div><div class="note">미리보기에만 보이고 내보낸 영상·PNG에는 안 들어가요.</div></div>';
    h+='<div class="sec"><h4>잔상 (움직임 꼬리)</h4>'+rng('잔상 세기','trail',0,95,proj.trail||0,1,'%').replace(/data-k="trail"/g,'data-pj="trail"')+'<div class="note">재생하거나 내보낼 때 움직이는 것에 꼬리가 남아요. 멈추면 사라져요.</div></div>';
    h+='<div class="sec"><h4>모든 장면 전환 한꺼번에</h4><div class="row"><select id="allTr">'+TRS.slice(1).map(function(a){ return '<option value="'+a[0]+'">'+a[1]+'</option>'; }).join('')+'</select></div><div class="btns"><button class="tbtn" id="allTrGo">영상 1줄 모든 이음새에 넣기</button></div><div class="note">딱 붙어 있는 클립 사이마다 같은 효과를 넣어요.</div></div>';
    h+='<div class="sec"><h4>처음·끝 페이드</h4><div class="row"><label>검정에서 시작</label><input type="number" id="finN" min="0" max="10" step="0.5" value="'+(proj.fin||0)+'"><span class="v">초</span></div><div class="row"><label>검정으로 끝</label><input type="number" id="foutN" min="0" max="10" step="0.5" value="'+(proj.fout||0)+'"><span class="v">초</span></div><div class="note">화면과 소리가 함께 서서히 나타나고 사라져요. 0이면 꺼져요.</div></div>';
    h+='<div class="sec"><h4>이어 붙이기·슬라이드쇼</h4><div class="note">클립을 여러 개 골라 두고 누르세요. 고르지 않으면 영상 1줄의 모든 클립을 써요.</div><div class="row"><label>그림 한 장 길이</label><input type="number" id="joinLen" min="0.5" max="30" step="0.5" value="3"><span class="v">초</span></div><label class="chk"><input type="checkbox" id="joinDis" checked> 부드럽게 넘어가기 (디졸브)</label><div class="btns"><button class="tbtn" id="joinGo">이어 붙이기</button></div></div>';
    h+='<div class="sec"><h4>영화 같은 검은 띠</h4><div class="row"><select id="cineSel">'+[[0,'없음'],[2.39,'2.39 : 1 (영화관)'],[2,'2 : 1'],[1.85,'1.85 : 1']].map(function(a){ return '<option value="'+a[0]+'"'+(+(proj.cine||0)===a[0]?' selected':'')+'>'+a[1]+'</option>'; }).join('')+'</select></div><div class="note">위아래에 검은 띠를 덮어요. 내보내는 영상에도 들어가요.</div></div>';
    h+='<div class="sec"><h4>배경 색</h4><div class="row"><label>빈 곳 색</label><input type="color" id="bgc" value="'+proj.bg+'"></div></div>';
    h+='<div class="sec"><h4>소리</h4><label class="chk"><input type="checkbox" id="monChk"'+(monitor?' checked':'')+'> 재생할 때 소리 듣기</label></div>';
    h+='<div class="sec"><h4>자막 한꺼번에 넣기</h4><textarea id="subTxt" style="min-height:96px" placeholder="한 줄에 하나씩\n0:02-0:05 안녕하세요\n5.5-8 오늘은 영상 편집을 해 볼게요\n10 시작 시간만 쓰면 3초" data-notr></textarea><div class="btns"><button class="tbtn" id="subGo">자막 넣기</button></div><div class="note">시간은 0:05 또는 5.5처럼 쓰고, 끝 시간을 빼면 3초예요.</div><div class="btns"><button class="tbtn" id="subImp">자막 파일 가져오기 (SRT·VTT)</button><button class="tbtn" id="subSrt">SRT로 내보내기</button><button class="tbtn" id="subVtt">VTT로 내보내기</button></div></div><div class="sec"><h4>✨ AI 대본·자막 번역</h4><input type="text" id="aiVTopic" placeholder="영상 주제 (예: 우리 동네 카페 소개)" maxlength="120" data-notr><div class="btns"><button class="tbtn" id="aiVScript">대본 만들기</button></div><div class="row"><label>번역할 언어</label><select id="aiVLang"><option value="en">English</option><option value="ko">한국어</option><option value="ja">日本語</option><option value="zh">中文</option><option value="es">Español</option><option value="fr">Français</option><option value="de">Deutsch</option></select></div><div class="btns"><button class="tbtn" id="aiVTr">지금 자막 번역하기</button></div><div class="note" id="aiVMsg">결과는 위 \'자막 한꺼번에 넣기\' 칸에 시간과 함께 들어가요. 고친 뒤 \'자막 넣기\'를 누르세요.</div></div><div class="row"><label>자막 시간 밀기</label><input type="number" id="subShift" step="0.1" value="0"><span class="v">초</span><button class="tbtn" data-shift="1">모든 글자에</button></div>';
    h+='<div class="sec"><h4>버전 저장 (되돌릴 지점)</h4><div class="row"><input type="text" id="verName" placeholder="이름 (예: 자막 넣기 전)" maxlength="30" style="flex:1;min-width:0"><button class="tbtn" data-versave="1">지금 상태 저장</button></div>'+verGet().map(function(v,i){ return '<div class="row"><span style="flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis" data-notr>'+esc(v.name)+' <span style="opacity:.6">('+new Date(v.at).toLocaleTimeString().slice(0,5)+')</span></span><button class="tbtn" data-verload="'+i+'">열기</button><button class="tbtn" data-verdel="'+i+'">지우기</button></div>'; }).join('')+'<div class="note">이름을 붙여 지금 편집 상태를 저장해 둬요. 영상 파일은 다시 저장하지 않아서 가벼워요. 이 브라우저에만 남아요.</div></div>';
    h+='<div class="sec"><h4>프로젝트 틀</h4><div class="pgrid"><button data-ptpl="16:9">유튜브 가로</button><button data-ptpl="9:16">쇼츠·릴스 세로</button><button data-ptpl="4:5">인스타 피드</button></div>'+tplList()+'<div class="row"><input type="text" id="tplName" placeholder="틀 이름" data-notr><button class="tbtn" data-tplsave="1" style="height:30px">지금 모양 저장</button></div><div class="note">틀은 화면 비율·배경 색과 글자·도형 클립(자막, 이름 띠 등)을 저장해요. 영상·그림·소리 파일은 들어가지 않아요.</div></div>';
    h+='<div class="sec"><h4>단축키</h4><button class="tbtn" type="button" data-ffkeys>단축키 모두 보기 (?)</button></div>';
    h+='<div class="sec"><h4>표시 · 챕터</h4>'+(proj.markers.length?proj.markers.map(function(m,i){ return '<div class="row"><label style="flex:0 0 46px;cursor:pointer" data-gom="'+i+'">'+tcs(m)+'</label><input type="text" data-mkn="'+m.toFixed(2)+'" value="'+esc(proj.mkNames[m.toFixed(2)]||'')+'" placeholder="챕터 이름" data-notr></div>'; }).join(''):'<div class="note">타임라인 아래 🚩 표시 버튼으로 표시를 만들면 여기서 이름을 붙일 수 있어요.</div>')+'<div class="btns"><button class="tbtn" id="bChap">챕터 목록 복사 (유튜브용)</button></div></div>';
    h+='<div class="sec"><h4>프로젝트 파일</h4><div class="btns"><button class="tbtn" id="bSaveP">프로젝트 파일로 저장</button><button class="tbtn" id="bLoadP">프로젝트 파일 열기</button></div><div class="note">영상·그림·소리 파일까지 한 파일에 담겨요. 다른 기기에서 이어서 편집할 수 있어요.</div></div>';
    h+='<div class="sec"><h4>줄 정리</h4><div class="btns"><button class="tbtn" data-gap="V1">영상 줄 틈 없애기</button><button class="tbtn" data-gap="A">소리 줄 틈 없애기</button></div><div class="note">줄 안의 클립들을 순서대로 빈틈 없이 붙여요.</div></div>';
    h+='<div class="sec"><h4>파일 정리</h4><div class="btns"><button class="tbtn" id="binClean">안 쓰는 파일 정리하기</button></div><div class="note">왼쪽 파일 목록에서 타임라인에 한 번도 안 쓴 파일을 지워요.</div></div>';
    h+='<div class="sec"><button class="tbtn" id="bClear">모두 지우고 새로 시작</button></div>';
  } else {
    var c=curClip();
    if(!c) h+='<div class="note">타임라인의 클립을 누르면 여기서 고칠 수 있어요.<br><br><b>쓰는 법</b><br>1. <b>+ 파일 넣기</b>로 영상·그림·소리를 넣고, 왼쪽 목록에서 눌러 타임라인에 올려요.<br>2. 클립을 끌어 옮기고, 양 끝을 끌어 줄여요. 재생 막대를 놓고 <b>✂ 자르기</b>(S)로 나눠요.<br>3. <b>T 글자 넣기</b>로 자막을 넣어요.<br>4. <b>영상 만들기</b>를 누르면 처음부터 끝까지 재생하면서 파일로 녹화해요. 그동안 이 탭을 켜 두세요.</div>';
    else {
      h+='<div class="sec"><h4>'+({video:'영상',image:'그림',audio:'소리',text:'글자',shape:'도형'}[c.type])+' 클립 · '+tcs(c.dur)+'</h4>';
      h+='<div class="row"><label>이름</label><input type="text" data-k="nm" maxlength="40" placeholder="클립 이름 (타임라인에 보여요)" value="'+esc(c.nm||'')+'" style="flex:1;min-width:0"></div><div class="row"><label>시작</label><input type="number" data-k="start" step="0.1" min="0" value="'+f(c.start)+'"><span class="v">초</span></div><div class="row"><label>길이</label><input type="number" data-k="dur" step="0.1" min="0.1" value="'+f(c.dur)+'"><span class="v">초</span></div><div class="row"><label>색 표시</label><div class="btns" style="margin:0">'+LABS.map(function(col){ return '<button class="tbtn" data-lab="'+col+'" style="width:24px;height:24px;padding:0;background:'+col+';'+(c.lab===col?'outline:2px solid var(--text)':'')+'"></button>'; }).join('')+'<button class="tbtn" data-lab="" style="height:24px;padding:0 6px">없음</button></div></div><div class="btns">'+(c.lab?'<button class="tbtn" data-selx="lab">같은 색 표시 모두 고르기</button>':'')+'<button class="tbtn" data-selx="lane">이 줄 클립 모두 고르기</button>'+(c.mid?'<button class="tbtn" data-repl="1">다른 파일로 바꾸기</button>':'')+(c.type==='audio'?'<button class="tbtn" data-mfit="1">영상 끝에 맞춰 자르기</button><button class="tbtn" data-aloop="1">영상 끝까지 반복해서 채우기</button>':'')+((c.type==='text'||c.type==='shape'||c.type==='image')?'<button class="tbtn" data-tend="1">영상 끝까지 늘리기</button>':'')+'</div><div class="btns"><button class="tbtn" data-fxc="1">효과 복사</button><button class="tbtn" data-fxp="1">효과 붙여넣기</button></div><div class="row"><label>반복</label><input type="number" id="repN" min="1" max="50" value="2"><span class="v">번 더</span><button class="tbtn" data-rep="1">이어 붙이기</button>'+'</div></div>';
      if(c.type==='shape'){ var S=c.shp;
        h+='<div class="sec"><h4>도형</h4>'+((c.kfs&&c.kfs.length)?'<div class="note">키프레임이 있어서 여기 위치·크기 배율·돌리기·투명도 대신 아래쪽 키프레임 값을 써요.</div>':'')+ancGrid()+'<div class="row"><select data-sp="k">'+[['rect','네모'],['round','둥근 네모'],['circle','원'],['star','별'],['heart','하트'],['arrow','화살표'],['line','선']].map(function(a){ return '<option value="'+a[0]+'"'+(S.k===a[0]?' selected':'')+'>'+a[1]+'</option>'; }).join('')+'</select></div>'+rng('크기','sp.size',3,120,S.size,1,'%')+rng('가로 세로 비율','sp.asp',20,400,S.asp,1,'%')+rng('가로 위치','sp.ox',0,100,S.ox,1,'%')+rng('세로 위치','sp.oy',0,100,S.oy,1,'%')+'<div class="row"><label>안쪽 색</label><input type="color" data-sp="color" value="'+S.color+'"><label class="chk" style="margin:0 0 0 8px"><input type="checkbox" data-sp="fill"'+(S.fill?' checked':'')+'> 채우기</label></div><div class="row"><label>테두리 색</label><input type="color" data-sp="stroke" value="'+S.stroke+'"></div>'+rng('테두리 굵기','sp.sw',0,10,S.sw,.5,'%')+'<div class="row"><label class="chk" style="margin:0;flex:1"><input type="checkbox" data-sp="gon"'+(S.gon?' checked':'')+'> 그라데이션</label><input type="color" data-sp="g2" value="'+(S.g2||'#ffffff')+'"></div>'+rng('그라데이션 방향','sp.ga',0,360,S.ga||0,5,'°')+'</div>';
        h+='<div class="sec"><h4>나타나는 방식</h4><div class="row"><select data-k="anim">'+[['none','없음'],['fade','서서히'],['rise','아래서 올라옴'],['slide','옆에서 들어옴'],['zoom','커지며'],['pop','톡 튀어나옴']].map(function(a){ return '<option value="'+a[0]+'"'+(c.anim===a[0]?' selected':'')+'>'+a[1]+'</option>'; }).join('')+'</select></div>'+sdirRow(c)+rng('크기 배율','scale',20,300,c.scale,1,'%')+rng('돌리기','rot',-180,180,c.rot,1,'°')+rng('투명도','op',0,100,c.op,1,'%')+rng('나타날 때 서서히','fadeIn',0,3,c.fadeIn,.1,'초')+rng('사라질 때 서서히','fadeOut',0,3,c.fadeOut,.1,'초')+'</div>';
        h+=kfSec(c);
      } else if(c.type==='text'){ var T=c.txt;
        h+='<div class="sec"><h4>글자</h4>'+((c.kfs&&c.kfs.length)?'<div class="note">키프레임이 있어서 여기 위치·크기 배율·돌리기·투명도 대신 아래쪽 키프레임 값을 써요.</div>':'')+ancGrid()+'<textarea data-t="s" style="min-height:70px" data-notr>'+esc(T.s)+'</textarea><div class="btns">'+Object.keys(TSTY).map(function(k){ return '<button class="tbtn" data-tsty="'+k+'">'+k+'</button>'; }).join('')+'</div><div class="btns"><button class="tbtn" data-tall="1">이 글자 모양을 모든 글자 클립에 적용</button></div>'+rng('크기','t.size',2,30,T.size,1,'%')+'<div class="row"><label>글자 색</label><input type="color" data-t="color" value="'+T.color+'"><label class="chk" style="margin:0 0 0 8px"><input type="checkbox" data-t="stroke"'+(T.stroke?' checked':'')+'> 테두리</label></div><div class="row"><label>글자 상자</label><label class="chk" style="margin:0"><input type="checkbox" data-t="bg"'+(T.bg?' checked':'')+'> 쓰기</label><input type="color" data-t="bgc" value="'+T.bgc+'"></div>'+rng('가로 위치','t.ox',0,100,T.ox,1,'%')+rng('세로 위치','t.oy',0,100,T.oy,1,'%')+'<div class="btns">'+['😀','😂','❤️','⭐','🔥','👍','🎉','✨','😢','👏'].map(function(em){ return '<button class="tbtn" data-emo="'+em+'" style="padding:0 8px">'+em+'</button>'; }).join('')+'</div><div class="row"><label>굵기</label><select data-t="w"><option value="400"'+(T.w==='400'?' selected':'')+'>보통</option><option value="700"'+(T.w==='700'?' selected':'')+'>굵게</option><option value="900"'+(T.w==='900'?' selected':'')+'>아주 굵게</option></select></div>'
          +'<div class="row"><label>글자체</label><select data-t="font">'+TFONTS.map(function(x){ return '<option value="'+x[0]+'"'+((T.font||'gothic')===x[0]?' selected':'')+'>'+x[1]+'</option>'; }).join('')+'</select></div><label class="chk"><input type="checkbox" data-t="it"'+(T.it?' checked':'')+'> 기울이기</label><div class="row"><label>줄 맞춤</label><select data-t="al">'+[['center','가운데'],['left','왼쪽'],['right','오른쪽']].map(function(a){ return '<option value="'+a[0]+'"'+((T.al||'center')===a[0]?' selected':'')+'>'+a[1]+'</option>'; }).join('')+'</select></div>'+rng('글자 사이 간격','t.ls',-5,40,T.ls||0,1,'%')+rng('줄바꿈 너비 (0=끔)','t.mw',0,100,T.mw||0,1,'%')+rng('상자 모서리 둥글게','t.br',0,50,T.br||0,1,'%')+'</div>'
          +'<div class="sec"><h4>글자 효과</h4><div class="row"><label>테두리 색</label><input type="color" data-t="sc" value="'+(T.sc||'#000000')+'">'+'</div>'+rng('테두리 굵기','t.sw',0,40,T.sw==null?14:T.sw,1,'%')
          +'<div class="row"><label class="chk" style="margin:0;flex:1"><input type="checkbox" data-t="sh"'+(T.sh?' checked':'')+'> 그림자</label><input type="color" data-t="shc" value="'+(T.shc||'#000000')+'"></div>'+rng('그림자 퍼짐','t.shb',0,100,T.shb==null?18:T.shb,1,'%')+'<div class="row"><label class="chk" style="margin:0;flex:1"><input type="checkbox" data-t="gon"'+(T.gon?' checked':'')+'> 위아래 그라데이션 글자</label><input type="color" data-t="g2" value="'+(T.g2||'#ff6a8a')+'"></div><div class="row"><label class="chk" style="margin:0;flex:1"><input type="checkbox" data-t="glow"'+(T.glow?' checked':'')+'> 빛나기</label><input type="color" data-t="glowc" value="'+(T.glowc||'#ffe66d')+'"></div><label class="chk"><input type="checkbox" data-t="rainbow"'+(T.rainbow?' checked':'')+'> 무지개 색 (움직여요)</label><label class="chk"><input type="checkbox" data-t="cd"'+(T.cd?' checked':'')+'> 남은 초를 세는 숫자로 (카운트다운)</label><label class="chk"><input type="checkbox" data-t="blink"'+(T.blink?' checked':'')+'> 깜빡깜빡</label></div>';
        h+='<div class="sec"><h4>나타나는 방식</h4><div class="row"><select data-k="anim">'+[['none','없음'],['fade','서서히'],['rise','아래서 올라옴'],['slide','옆에서 들어옴'],['zoom','커지며'],['pop','톡 튀어나옴'],['type','한 글자씩'],['bounce','통통 튀기'],['pulse','두근두근'],['shake','덜덜'],['wave','물결 (글자마다)'],['elastic','탱탱 튀어나옴'],['letters','글자 하나씩 떠오름'],['scroll','위로 흘러가기 (엔딩 크레딧)']].map(function(a){ return '<option value="'+a[0]+'"'+(c.anim===a[0]?' selected':'')+'>'+a[1]+'</option>'; }).join('')+'</select></div>'+sdirRow(c)+rng('크기 배율','scale',20,300,c.scale,1,'%')+rng('돌리기','rot',-180,180,c.rot,1,'°')+rng('투명도','op',0,100,c.op,1,'%')+rng('나타날 때 서서히','fadeIn',0,3,c.fadeIn,.1,'초')+rng('사라질 때 서서히','fadeOut',0,3,c.fadeOut,.1,'초')+'</div>';
        h+=kfSec(c);
      } else {
        if(c.type==='video'){ h+='<div class="sec"><h4>장면 나누기</h4><div class="row"><label>바뀜 기준</label><input type="number" id="scnThr" min="5" max="120" step="1" value="28"></div><div class="btns"><button class="tbtn" data-scn="1">장면이 바뀌는 곳에서 자동으로 자르기</button></div><div class="note">숫자가 낮을수록 더 잘게 잘라요.</div></div>'; }
        if(c.type==='video'||c.type==='audio'){ h+='<div class="sec"><h4>박자에 맞춰 편집</h4><div class="row"><label>민감도</label><input type="number" id="beatSens" min="0.3" max="3" step="0.1" value="1"></div><div class="btns"><button class="tbtn" data-beat="1">소리 박자마다 표시 달기</button><button class="tbtn" data-mcut="1">표시마다 자르기</button></div><div class="note">숫자가 낮을수록 표시가 많아져요. 표시를 단 뒤 \'표시마다 자르기\'를 누르면 박자에 맞춰 잘려요.</div></div>'; }
        if(c.type!=='image'){ h+='<div class="sec"><h4>소리</h4>'+rng('소리 크기','vol',0,200,c.vol,1,'%')+rng('시작할 때 서서히','fadeIn',0,5,c.fadeIn,.1,'초')+rng('끝날 때 서서히','fadeOut',0,5,c.fadeOut,.1,'초')+rng(c.speed2!=null?'처음 빠르기':'빠르기','speed',.25,4,c.speed,.05,'x')+'<div class="btns">'+[.5,1,1.5,2,3].map(function(v){ return '<button class="tbtn" data-spd="'+v+'">'+v+'x</button>'; }).join('')+'</div>'+'<label class="chk"><input type="checkbox" data-rampon="1"'+(c.speed2!=null?' checked':'')+'> 빠르기가 흐르며 바뀌기 (천천히→빠르게)</label>'+(c.speed2!=null?rng('끝 빠르기','speed2',.25,4,c.speed2,.05,'x')+'<div class="btns"><button class="tbtn" data-spr="0.4,2">슬로모 → 빠르게</button><button class="tbtn" data-spr="2,0.4">빠르게 → 슬로모</button><button class="tbtn" data-spr="1,3">점점 빨라짐</button><button class="tbtn" data-spr="3,1">점점 느려짐</button></div>':'')+(c.type==='video'?'<label class="chk"><input type="checkbox" data-k="rev"'+(c.rev?' checked':'')+'> 거꾸로 재생 (소리 없음, 미리볼 때 조금 끊길 수 있어요)</label>':'')+'<div class="note">빠르기를 바꾸면 클립 길이가 같이 바뀌어요.</div><label class="chk"><input type="checkbox" data-voion="1"'+(c.vol2!=null?' checked':'')+'> 클립이 흐르며 소리 크기 바꾸기</label>'+(c.vol2!=null?rng('끝 소리 크기','vol2',0,200,c.vol2,1,'%'):'')+'<div class="row"><label>우르릉 줄이기</label><select data-k="hp">'+[[0,'끄기'],[80,'약하게 (바람·에어컨)'],[150,'보통'],[300,'세게 (목소리만)']].map(function(a){ return '<option value="'+a[0]+'"'+((c.hp||0)===a[0]?' selected':'')+'>'+a[1]+'</option>'; }).join('')+'</select></div>'+rng('잡음 끊기 (조용하면 소리 끔)','gate',0,100,c.gate||0,1,'%')+'<div class="note">0이면 꺼져 있어요. 올릴수록 작은 소리(숨소리·잡음)를 더 많이 끊어요. 재생할 때와 내보낼 때 적용돼요.</div>'+rng('에코 (메아리)','echo',0,100,c.echo||0,1,'%')+rng('울림 (리버브)','reverb',0,100,c.reverb||0,1,'%')+rng('왼쪽 ↔ 오른쪽 소리','pan',-100,100,c.pan||0,1,'')+'<div class="row"><label>소리 톤</label><select data-k="eq">'+[['','그대로'],['voice','목소리 또렷하게'],['bass','저음 강조'],['bright','맑고 밝게'],['phone','전화기 소리'],['muffled','먹먹하게 (벽 너머)']].map(function(a){ return '<option value="'+a[0]+'"'+((c.eq||'')===a[0]?' selected':'')+'>'+a[1]+'</option>'; }).join('')+'</select></div>'+volCurveUi(c)+'<div class="sec" style="border:1px solid var(--line);border-radius:8px;padding:6px 8px"><h4>무음 구간 잘라 내기</h4><div class="row"><label>무음 기준</label><input type="range" id="scThr" min="2" max="40" value="8"></div><div class="row"><label>이 길이 넘으면(초)</label><input type="number" id="scLen" value="0.5" step="0.1" min="0.1"></div><div class="btns"><button class="tbtn" data-silcut="1">무음 잘라 내고 붙이기</button></div></div><div class="btns"><button class="tbtn" data-norm="1">소리 크기 자동으로 맞추기</button></div><label class="chk"><input type="checkbox" data-k="duck"'+(c.duck?' checked':'')+'> 다른 소리가 나올 때 이 소리 낮추기 (배경음악용)</label>'+(c.duck?rng('낮추는 정도','duckAmt',10,95,c.duckAmt==null?70:c.duckAmt,1,'%'):'')+'</div>'; }
        if(c.type!=='audio'){
          h+='<div class="sec"><h4>화면</h4>'+((c.kfs&&c.kfs.length)?'<div class="note">키프레임이 있어서 아래 크기·옮기기·돌리기·투명도는 쓰이지 않아요. 아래쪽 키프레임에서 고쳐 주세요.</div>':'')+'<div class="row"><label>맞추기</label><select data-k="fit"><option value="fit"'+(c.fit==='fit'?' selected':'')+'>안 잘리게 (검은 띠)</option><option value="fill"'+(c.fit==='fill'?' selected':'')+'>꽉 채우기 (잘림)</option></select></div><div class="btns"><button class="tbtn" data-rot90="90">↻ 90° 돌리기</button><button class="tbtn" data-rot90="-90">↺ 90° 돌리기</button></div><div class="row"><label>거울처럼 대칭</label><select data-k="sym">'+[['','없음'],['h','왼쪽을 오른쪽에 비춤'],['v','위쪽을 아래쪽에 비춤'],['hv','네 방향 (만화경)']].map(function(a){ return '<option value="'+a[0]+'"'+((c.sym||'')===a[0]?' selected':'')+'>'+a[1]+'</option>'; }).join('')+'</select></div><label class="chk"><input type="checkbox" data-k="bgb"'+(c.bgb?' checked':'')+'> 빈 곳을 흐린 배경으로 채우기</label>'+rng('카메라 흔들림','shk',0,100,c.shk||0,1,'%')+''+rng('크기','scale',10,400,c.scale,1,'%')+rng('가로 옮기기','x',-100,100,c.x,1,'%')+rng('세로 옮기기','y',-100,100,c.y,1,'%')+rng('돌리기','rot',-180,180,c.rot,1,'°')+rng('투명도','op',0,100,c.op,1,'%')+'<div class="btns"><button class="tbtn" data-dupto="1">'+(c.track==='V2'?'영상(V1) 줄로 복사':'겹침(V2) 줄로 복사')+'</button></div><label class="chk"><input type="checkbox" data-k="flip"'+(c.flip?' checked':'')+'> 좌우 뒤집기</label>'+(c.type==='image'?rng('서서히 나타남','fadeIn',0,3,c.fadeIn,.1,'초')+rng('서서히 사라짐','fadeOut',0,3,c.fadeOut,.1,'초'):rng('화면 서서히 나타남','fadeIn',0,5,c.fadeIn,.1,'초')+rng('화면 서서히 사라짐','fadeOut',0,5,c.fadeOut,.1,'초'))+'</div>';
          h+='<div class="sec"><h4>나타나는 방식</h4><div class="row"><select data-k="anim">'+[['none','없음'],['fade','서서히'],['slide','옆에서 들어옴'],['rise','아래서 올라옴'],['zoom','커지며']].map(function(a){ return '<option value="'+a[0]+'"'+(c.anim===a[0]?' selected':'')+'>'+a[1]+'</option>'; }).join('')+'</select></div>'+sdirRow(c)+'</div>';
          if(c.type!=='audio'){
            var TR=c.tr||{t:'none',d:.6}, KF=c.kf||{on:false,s:c.scale*1.2,x:c.x,y:c.y,r:c.rot}, CK=c.ck||{on:false,col:'#00b140',tol:35};
            h+='<div class="sec"><h4>앞 클립과 이어지는 효과</h4><div class="row"><select data-trt="1">'+TRS.map(function(a){ return '<option value="'+a[0]+'"'+(TR.t===a[0]?' selected':'')+'>'+a[1]+'</option>'; }).join('')+'</select></div>'+rng('효과 시간','tr.d',.2,2,TR.d,.1,'초')+'<div class="note">앞 클립과 같은 줄에서 딱 붙어 있어야 해요. 고르면 이 클립이 앞 클립 끝과 겹치도록 앞으로 당겨져요.</div></div>';
            if(!(c.kfs&&c.kfs.length)) h+='<div class="sec"><h4>움직임 (천천히 확대·이동)</h4><label class="chk"><input type="checkbox" data-kfon="1"'+(KF.on?' checked':'')+'> 클립이 흐르는 동안 변하게 하기</label><div class="btns"><button class="tbtn" data-kfp="in">천천히 확대</button><button class="tbtn" data-kfp="out">천천히 축소</button><button class="tbtn" data-kfp="left">왼쪽으로</button><button class="tbtn" data-kfp="right">오른쪽으로</button></div>'+(KF.on?rng('끝 크기','kf.s',10,400,KF.s,1,'%')+rng('끝 가로','kf.x',-100,100,KF.x,1,'%')+rng('끝 세로','kf.y',-100,100,KF.y,1,'%')+rng('끝 돌리기','kf.r',-180,180,KF.r,1,'°'):'')+'<div class="note">위의 크기·옮기기·돌리기가 시작 값이고, 여기 값이 끝 값이에요.</div></div>';
            h+='<div class="sec"><h4>흔들림 줄이기</h4><div class="btns"><button class="tbtn" data-stab="go">'+(c.stab?'다시 분석하기':'분석하고 적용')+'</button>'+(c.stab?'<button class="tbtn" data-stab="del">지우기</button>':'')+'</div>'+(c.stab?'<label class="chk"><input type="checkbox" data-stabon="1"'+(c.stab.on?' checked':'')+'> 적용하기</label>'+rng('가장자리 가리려고 키우기','stab.z',100,125,c.stab.z||108,1,'%'):'')+'<div class="note">영상 속 움직임을 10장/초로 살펴서 손 떨림을 부드럽게 펴요. 분석에 영상 길이만큼 시간이 걸릴 수 있어요. 앞뒤로 마구 흔들리는 장면에는 약해요.</div></div>';
            h+=kfSec(c);
            h+='<div class="sec"><h4>배경 지우기 (크로마키)</h4><label class="chk"><input type="checkbox" data-ckon="1"'+(CK.on?' checked':'')+'> 고른 색을 투명하게</label><div class="row"><label>지울 색</label><input type="color" data-ck="col" value="'+CK.col+'"></div>'+rng('범위','ck.tol',5,90,CK.tol,1)+rng('가장자리 부드럽게','ck.soft',0,60,CK.soft==null?Math.round((CK.tol*4.4*.3+1)/2.2):CK.soft,1)+'<label class="chk"><input type="checkbox" data-k="ck.spill"'+(CK.spill?' checked':'')+'> 초록 번짐 줄이기 (가장자리 초록빛 없애기)</label>'+'<div class="note">초록색 천 앞에서 찍은 영상을 위쪽(겹침) 줄에 올리면 뒤 영상이 비쳐 보여요.</div></div>';
          }
          h+='<div class="sec"><h4>자르기·모양·섞기</h4>'+((c.type==='video'||c.type==='image')?'<div class="btns"><button class="tbtn" data-cpre="1:1">가운데 1:1</button><button class="tbtn" data-cpre="9:16">가운데 9:16</button><button class="tbtn" data-cpre="4:5">가운데 4:5</button><button class="tbtn" data-cpre="none">자르기 없음</button></div>':'')+rng('왼쪽 자르기','cr.l',0,90,(c.crop||{}).l||0,1,'%')+rng('오른쪽 자르기','cr.r',0,90,(c.crop||{}).r||0,1,'%')+rng('위 자르기','cr.t',0,90,(c.crop||{}).t||0,1,'%')+rng('아래 자르기','cr.b',0,90,(c.crop||{}).b||0,1,'%')+'<div class="row"><label>모양</label><select data-k="mask">'+[['none','네모 그대로'],['round','둥근 네모'],['circle','원 / 타원']].map(function(a){ return '<option value="'+a[0]+'"'+((c.mask||'none')===a[0]?' selected':'')+'>'+a[1]+'</option>'; }).join('')+'</select></div><label class="chk"><input type="checkbox" data-k="flipV"'+(c.flipV?' checked':'')+'> 위아래 뒤집기</label><div class="row"><label>섞는 방식</label><select data-k="blend">'+[['none','보통'],['multiply','어둡게 곱하기'],['screen','밝게 겹치기'],['overlay','대비 겹치기'],['lighten','밝은 쪽만'],['darken','어두운 쪽만'],['difference','차이'],['soft-light','부드러운 빛']].map(function(a){ return '<option value="'+a[0]+'"'+((c.blend||'none')===a[0]?' selected':'')+'>'+a[1]+'</option>'; }).join('')+'</select></div><div class="note">섞는 방식은 겹침 줄 클립을 아래 영상과 섞을 때 좋아요.</div></div>';
          h+='<div class="sec"><h4>색 효과</h4><div class="btns"><button class="tbtn" data-autocol="1">✨ 자동 색 보정</button></div><div class="btns">'+Object.keys(PRESETS).map(function(k){ return '<button class="tbtn" data-pre="'+k+'">'+k+'</button>'; }).join('')+'</div>'+rng('밝기','f.br',20,200,c.filt.br,1,'%')+rng('대비','f.ct',20,200,c.filt.ct,1,'%')+rng('색 진하기','f.sat',0,300,c.filt.sat,1,'%')+rng('흑백','f.gray',0,100,c.filt.gray,1,'%')+rng('옛날 느낌','f.sepia',0,100,c.filt.sepia,1,'%')+rng('색 돌리기','f.hue',-180,180,c.filt.hue,1,'°')+rng('흐리게','f.blur',0,20,c.filt.blur,1,'px')+'<h4 style="margin-top:10px">색 보정 (그레이딩)</h4>'+rng('중간 밝기 (감마)','f.gam',-50,50,c.filt.gam||0,1)+'<div class="row"><label>어두운 곳 색</label><input type="color" data-k="f.shc" value="'+(c.filt.shc||'#2a6fb0')+'"></div>'+rng('어두운 곳 색 세기','f.sha',0,100,c.filt.sha||0,1,'%')+'<div class="row"><label>밝은 곳 색</label><input type="color" data-k="f.hic" value="'+(c.filt.hic||'#ffb04a')+'"></div>'+rng('밝은 곳 색 세기','f.hia',0,100,c.filt.hia||0,1,'%')+rng('또렷하게 (샤프닝)','f.shp',0,100,c.filt.shp||0,1,'%')+rng('따뜻함(−차가움)','f.temp',-100,100,c.filt.temp||0,1)+rng('가장자리 어둡게','f.vig',0,100,c.filt.vig||0,1,'%')+rng('모자이크','f.pix',0,100,c.filt.pix||0,1,'%')+'<div class="row"><label>한 가지 색으로 물들이기</label><input type="color" data-k="f.tintc" value="'+(c.filt.tintc||'#2e8bff')+'"></div>'+rng('물들이는 세기','f.tint',0,100,c.filt.tint||0,1,'%')+rng('필름 입자 (지글지글)','f.grain',0,100,c.filt.grain||0,1,'%')+'<div class="btns"><button class="tbtn" data-fx="copy">효과 복사</button><button class="tbtn" data-fx="paste">효과 붙이기</button></div>'+'<div class="note">색 효과는 크롬·엣지·파이어폭스에서 보이고, 사파리에서는 안 보일 수 있어요.</div></div>';
        }
      }
    }
  }
  b.innerHTML=h;
}
$('ptabs').addEventListener('click',function(e){ var b=e.target.closest('button'); if(b){ ptab=b.dataset.p; panel(); } });
var pb=$('pbody');
function setProp(c,k,v){ if(k.indexOf('kfs.')===0||k.indexOf('vkfs.')===0){ var pp=k.split('.'), arr=c[pp[0]], it=arr&&arr[+pp[1]]; if(it){ if(pp[2]==='p') it.u=Math.max(0,Math.min(1,v/100)); else it[pp[2]]=v; } return; } if(k.indexOf('stab.')===0){ if(c.stab) c.stab[k.slice(5)]=v; return; } if(k.indexOf('cr.')===0){ c.crop=c.crop||{l:0,r:0,t:0,b:0}; c.crop[k.slice(3)]=v; } else if(k.indexOf('kf.')===0){ c.kf=c.kf||{on:true,s:c.scale,x:c.x,y:c.y,r:c.rot}; c.kf[k.slice(3)]=v; } else if(k.indexOf('ck.')===0){ c.ck=c.ck||{on:false,col:'#00b140',tol:35}; c.ck[k.slice(3)]=v; } else if(k.indexOf('sp.')===0) c.shp[k.slice(3)]=v; else if(k==='tr.d'){ setTr(c,(c.tr&&c.tr.t)||'none',v); } else if(k.indexOf('f.')===0) c.filt[k.slice(2)]=v; else if(k.indexOf('t.')===0) c.txt[k.slice(2)]=v; else if(k==='speed'||k==='speed2'){ var old=avgSp(c); c[k]=v; c.dur=c.dur*old/avgSp(c); } else if(k==='hp') c.hp=+v; else c[k]=v; }
pb.addEventListener('input',function(e){ var tg=e.target, c=curClip(); if(tg.dataset.mkn){ if(tg.value) proj.mkNames[tg.dataset.mkn]=tg.value; else delete proj.mkNames[tg.dataset.mkn]; clearTimeout(saveT); saveT=setTimeout(function(){ commit(true); },400); return; } if(tg.dataset.pj){ var pv=+tg.value; if(tg.classList.contains('nv')){ var rg3=tg.previousElementSibling; if(rg3&&rg3.type==='range') rg3.value=pv; } else { var nb=tg.nextElementSibling; if(nb&&nb.classList.contains('nv')) nb.value=pv; } proj[tg.dataset.pj]=pv; clearTimeout(saveT); saveT=setTimeout(function(){ commit(true); },400); return; } if(!c) return;
  if(tg.dataset.k){ var isNv=tg.classList.contains('nv'), v=tg.type==='checkbox'?tg.checked:(tg.type==='range'||tg.type==='number'?+tg.value:tg.value);
    if(isNv){ if(tg.value===''||!isFinite(v)) return; v=Math.max(+tg.min,Math.min(+tg.max,v)); var rg=tg.previousElementSibling; if(rg&&rg.type==='range') rg.value=v; }
    setProp(c,tg.dataset.k,v);
    if(tg.dataset.k==='nm'){ var ne=document.querySelector('.clip.sel .nm'); if(ne) ne.textContent=v||'?'; clearTimeout(saveT); saveT=setTimeout(function(){ commit(true); drawTl(); },400); return; }
    if(tg.type==='range'){ var nvb=tg.nextElementSibling; if(nvb&&nvb.classList.contains('nv')) nvb.value=f(v); }
    if(tg.type==='range'){ clearTimeout(saveT); saveT=setTimeout(function(){ commit(true); },350); drawTlLight(); } }
  else if(tg.dataset.mkn){ if(tg.value) proj.mkNames[tg.dataset.mkn]=tg.value; else delete proj.mkNames[tg.dataset.mkn]; clearTimeout(saveT); saveT=setTimeout(function(){ commit(true); },400); }
  else if(tg.dataset.sp){ c.shp[tg.dataset.sp]=tg.type==='checkbox'?tg.checked:tg.value; drawTlLight(); }
  else if(tg.dataset.ck){ c.ck=c.ck||{on:false,col:'#00b140',tol:35}; c.ck[tg.dataset.ck]=tg.value; }
  else if(tg.dataset.t){ c.txt[tg.dataset.t]=tg.type==='checkbox'?tg.checked:tg.value; if(tg.dataset.t==='s'){ clearTimeout(saveT); saveT=setTimeout(function(){ commit(true); },400); drawTlLight(); } } });
function drawTlLight(){ var el=document.querySelector('.clip.sel'); var c=curClip(); if(el&&c){ el.style.left=(LBL+c.start*pxs)+'px'; el.style.width=Math.max(6,c.dur*pxs)+'px'; } }
pb.addEventListener('change',function(e){ var tg=e.target;
  if(tg.id==='guideSel'){ guideMode=+tg.value; return; } if(tg.id==='finN'||tg.id==='foutN'){ var fv=Math.max(0,Math.min(10,+tg.value||0)); if(tg.id==='finN') proj.fin=fv; else proj.fout=fv; commit(true); return; } if(tg.id==='cineSel'){ proj.cine=+tg.value; commit(); return; } if(tg.id==='arSel'){ proj.ar=tg.value; commit(); return; } if(tg.id==='bgc'){ proj.bg=tg.value; commit(); return; } if(tg.id==='monChk'){ setMonitor(tg.checked); return; }
  var cc=curClip();
  if(cc&&tg.dataset.trt){ setTr(cc,tg.value,(cc.tr&&cc.tr.d)||.6); commit(); return; }
  if(cc&&tg.dataset.stabon){ if(cc.stab) cc.stab.on=tg.checked; commit(); return; }
  if(cc&&tg.dataset.rampon){ if(tg.checked) cc.speed2=cc.speed; else delete cc.speed2; commit(); return; }
  if(cc&&tg.dataset.voion){ if(tg.checked) cc.vol2=cc.vol; else delete cc.vol2; commit(); return; }
  if(cc&&tg.dataset.kfon){ cc.kf=cc.kf||{on:true,s:Math.round(cc.scale*1.2),x:cc.x,y:cc.y,r:cc.rot}; cc.kf.on=tg.checked; commit(); return; }
  if(cc&&tg.dataset.ckon){ cc.ck=cc.ck||{on:true,col:'#00b140',tol:35}; cc.ck.on=tg.checked; commit(); return; }
  if(cc&&tg.dataset.k&&/^v?kfs\./.test(tg.dataset.k)){ var ar=cc[tg.dataset.k.split('.')[0]]; if(ar) ar.sort(function(a,b){ return a.u-b.u; }); }
  if(tg.dataset.k||tg.dataset.t||tg.dataset.sp||tg.dataset.ck) commit(); });
pb.addEventListener('click',function(e){ var b=e.target.closest('button'); if(!b) return;
  if(b.dataset.emo){ var ct=curClip(); if(ct&&ct.txt){ ct.txt.s+=b.dataset.emo; commit(); } return; }
  if(b.dataset.kfp){ var ck=curClip(); if(ck){ var o=b.dataset.kfp; ck.kf={on:true,s:ck.scale,x:ck.x,y:ck.y,r:ck.rot}; if(o==='in') ck.kf.s=Math.round(ck.scale*1.25); else if(o==='out'){ ck.kf.s=Math.round(ck.scale*.8); } else if(o==='left') ck.kf.x=ck.x-12; else ck.kf.x=ck.x+12; if(o==='in'||o==='out') ck.kf.on=true; commit(); } return; }
  if(b.id==='bChap'){ var ch=proj.markers.slice(), lines=[]; if(!ch.length||ch[0]>.5) ch.unshift(0); ch.forEach(function(m,i){ var nm=proj.mkNames[m.toFixed(2)]||(i?'챕터 '+i:'시작'), x=Math.floor(m), hh=Math.floor(x/3600), mm=Math.floor(x%3600/60), ss=x%60; lines.push((hh?hh+':'+('0'+mm).slice(-2):mm)+':'+('0'+ss).slice(-2)+' '+nm); }); var txt=lines.join('\n'); try{ navigator.clipboard.writeText(txt).then(function(){ toast('챕터 '+lines.length+'개를 복사했어요'); },function(){ dl((proj.name||'chapters')+'-chapters.txt',new Blob([txt],{type:'text/plain;charset=utf-8'})); }); }catch(e){ dl((proj.name||'chapters')+'-chapters.txt',new Blob([txt],{type:'text/plain;charset=utf-8'})); } return; }
  if(b.id==='bSaveP'){ saveProjectFile(); return; } if(b.id==='bLoadP'){ $('projIn').click(); return; }
  if(b.dataset.tpl){ addTemplate(b.dataset.tpl); return; } if(b.dataset.stk){ addSticker(b.dataset.stk); return; } if(b.dataset.ill){ if(b.dataset.ill==='file') $('fileIn').click(); else addIllust(+b.dataset.ill); return; } if(b.dataset.xtra){ addExtra(b.dataset.xtra); return; } if(b.dataset.pip){ applyPip(b.dataset.pip); return; }
  if(b.id==='subImp'){ $('subIn').click(); return; } if(b.id==='subSrt'){ exportSubs('srt'); return; } if(b.id==='subVtt'){ exportSubs('vtt'); return; }
  if(b.id==='aiVScript'){ aiScript(); return; } if(b.id==='aiVTr'){ aiTranslate(); return; }
  if(b.id==='subGo'){ var n=addSubs($('subTxt').value); toast(n+'개 자막을 넣었어요'); return; }
  if(b.dataset.ptpl){ proj.ar=b.dataset.ptpl; commit(); toast('화면 비율을 '+proj.ar+'로 바꿨어요'); return; }
  if(b.dataset.tplsave){ var nmI=$('tplName'), nmv=(nmI&&nmI.value.trim())||('틀 '+(tplGet().length+1)), Lt=tplGet(); Lt.push({name:nmv.slice(0,30),ar:proj.ar,bg:proj.bg,clips:proj.clips.filter(function(o){ return o.type==='text'||o.type==='shape'; }).map(function(o){ return JSON.parse(JSON.stringify(o)); })}); if(Lt.length>8) Lt.shift(); tplPut(Lt); panel(); toast('틀을 저장했어요'); return; }
  if(b.dataset.tplload){ var tp=tplGet()[+b.dataset.tplload]; if(tp){ proj.ar=tp.ar; proj.bg=tp.bg; tp.clips.forEach(function(o){ var n=JSON.parse(JSON.stringify(o)); n.id='c'+(proj.uid++); proj.clips.push(n); }); commit(); toast('틀을 불러왔어요'); } return; }
  if(b.dataset.tpldel){ var Ld=tplGet(); Ld.splice(+b.dataset.tpldel,1); tplPut(Ld); panel(); return; }
  if(b.dataset.lab!==undefined){ var cl2=curClip(); if(cl2){ if(b.dataset.lab) cl2.lab=b.dataset.lab; else delete cl2.lab; commit(); } return; }
  if(b.dataset.spr){ var csp=curClip(); if(csp&&csp.speed2!=null){ var pr=b.dataset.spr.split(',').map(parseFloat), oldA=avgSp(csp); csp.speed=pr[0]; csp.speed2=pr[1]; csp.dur=csp.dur*oldA/avgSp(csp); commit(); } return; }
  if(b.dataset.stab){ var cs=curClip(); if(cs){ if(b.dataset.stab==='go') stabilize(cs); else { delete cs.stab; commit(); } } return; }
  if(b.dataset.kfadd){ var ka=curClip(); if(ka){ var ua=Math.max(0,Math.min(1,(t-ka.start)/Math.max(.01,ka.dur))), tf0=tfAt(ka,ua); ka.kfs=ka.kfs||[]; var near=ka.kfs.filter(function(k){ return Math.abs(k.u-ua)<.01; })[0]; if(near){ toast('이 위치에는 이미 키프레임이 있어요'); return; } ka.kfs.push({u:ua,s:Math.round(tf0.s),x:Math.round(tf0.x),y:Math.round(tf0.y),r:Math.round(tf0.r),o:Math.round(tf0.o!=null?tf0.o:100),e:'smooth'}); ka.kfs.sort(function(a,b){ return a.u-b.u; }); commit(); } return; }
  if(b.dataset.kfdel){ var kd=curClip(); if(kd&&kd.kfs){ kd.kfs.splice(+b.dataset.kfdel,1); if(!kd.kfs.length) delete kd.kfs; commit(); } return; }
  if(b.dataset.kfclear){ var kc=curClip(); if(kc){ delete kc.kfs; commit(); } return; }
  if(b.dataset.vkadd){ var va=curClip(); if(va){ var uv=Math.max(0,Math.min(1,(t-va.start)/Math.max(.01,va.dur))); va.vkfs=va.vkfs||[]; va.vkfs.push({u:uv,v:Math.round(volAt(va,t))}); va.vkfs.sort(function(a,b){ return a.u-b.u; }); commit(); } return; }
  if(b.dataset.vkdel){ var vd=curClip(); if(vd&&vd.vkfs){ vd.vkfs.splice(+b.dataset.vkdel,1); if(!vd.vkfs.length) delete vd.vkfs; commit(); } return; }
  if(b.dataset.vkclear){ var vc=curClip(); if(vc){ delete vc.vkfs; commit(); } return; }
  if(b.dataset.silcut){ silenceCut(+$('scThr').value,+$('scLen').value||.5); return; }
  if(b.dataset.dupto){ var cd=curClip(); if(cd&&!lockedMsg(cd)){ var nd=JSON.parse(JSON.stringify(cd)); nd.id='c'+(proj.uid++); nd.track=cd.track==='V2'?'V1':'V2'; delete nd.tr; proj.clips.push(nd); sel=nd.id; commit(); toast((nd.track==='V2'?'겹침':'영상')+' 줄로 복사했어요'); } return; }
  if(b.dataset.gom){ seek(proj.markers[+b.dataset.gom]); return; }
  if(b.dataset.gap){ var tr0=b.dataset.gap; if(laneLock(tr0)){ toast('잠긴 줄이에요'); return; } var L0=proj.clips.filter(function(o){ return o.track===tr0; }).sort(function(a,b){ return a.start-b.start; }), pos=0, moved=0; L0.forEach(function(o,i){ var ns=Math.max(0,i&&o.tr&&o.tr.ov?pos-o.tr.ov:pos); if(Math.abs(ns-o.start)>.001){ o.start=ns; moved++; } pos=endOf(o); }); if(moved){ commit(); toast(moved+'개 클립을 붙였어요'); } else toast('붙일 틈이 없어요'); return; }
  if(b.dataset.tall){ var ct=curClip(); if(ct&&ct.txt){ var nT=0; proj.clips.forEach(function(o){ if(o===ct||o.type!=='text'||laneLock(o.track)) return; var keep={s:o.txt.s,ox:o.txt.ox,oy:o.txt.oy,cd:o.txt.cd}, cp=JSON.parse(JSON.stringify(ct.txt)); o.txt=Object.assign(cp,keep); ['anim','sdir','scale','rot','op','fadeIn','fadeOut'].forEach(function(k){ if(ct[k]!==undefined) o[k]=ct[k]; }); nT++; }); if(!nT){ toast('바꿀 다른 글자 클립이 없어요'); return; } commit(); toast('글자 클립 '+nT+'개에 같은 모양을 적용했어요'); } return; }
  if(b.dataset.selx){ var cs=curClip(); if(cs){ var nm2={}; proj.clips.forEach(function(o){ if(b.dataset.selx==='lab'?o.lab===cs.lab:o.track===cs.track) nm2[o.id]=true; }); msel=nm2; drawTl(); panel(); toast(Object.keys(nm2).length+'개를 골랐어요'); } return; }
  if(b.id==='allTrGo'){ var ty=$('allTr').value, V=proj.clips.filter(function(o){ return o.track==='V1'&&!laneLock('V1')&&(o.type==='video'||o.type==='image'); }).sort(function(a,b2){ return a.start-b2.start; }), nT=0; for(var vi=1;vi<V.length;vi++){ var pv=V[vi-1], cv2=V[vi]; if(Math.abs(endOf(pv)-cv2.start)<.06){ setTr(cv2,ty,Math.min(.6,cv2.dur/2,pv.dur/2)); if(cv2.tr&&cv2.tr.ov) nT++; } } if(!nT){ toast('딱 붙어 있는 이음새가 없어요'); return; } commit(); toast('이음새 '+nT+'곳에 넣었어요'); return; }
  if(b.id==='joinGo'){ joinClips(+$('joinLen').value||3,$('joinDis').checked); return; }
  if(b.dataset.beat){ beatMarks(+$('beatSens').value||1); return; }
  if(b.dataset.mcut){ cutAtMarks(); return; }
  if(b.dataset.fxc){ var cf=curClip(); if(cf){ fxBoard={}; FXK.forEach(function(k){ if(cf[k]!==undefined) fxBoard[k]=JSON.parse(JSON.stringify(cf[k])); }); toast('효과를 복사했어요. 다른 클립을 골라 붙여넣기를 누르세요'); } return; }
  if(b.dataset.fxp){ if(!fxBoard){ toast('먼저 효과 복사를 누르세요'); return; } var Lf=selList().filter(function(o){ return !laneLock(o.track)&&o.type!=='text'&&o.type!=='shape'; }); if(!Lf.length){ toast('효과를 붙일 영상·그림·소리 클립을 고르세요'); return; } Lf.forEach(function(o){ FXK.forEach(function(k){ if(fxBoard[k]===undefined) delete o[k]; else o[k]=JSON.parse(JSON.stringify(fxBoard[k])); }); }); commit(); toast('효과를 '+Lf.length+'개에 붙였어요'); return; }
  if(b.dataset.rep){ var cr=curClip(); if(cr&&!lockedMsg(cr)){ var rn=Math.max(1,Math.min(50,Math.round(+$('repN').value||2))), nms={}; nms[cr.id]=true; var e0=endOf(cr), nw=[]; for(var ri=0;ri<rn;ri++){ var n3=JSON.parse(JSON.stringify(cr)); n3.id='c'+(proj.uid++); n3.start=e0+ri*cr.dur; delete n3.grp; if(n3.tr){ n3.tr={t:'none',d:.5,ov:0}; } proj.clips.push(n3); nms[n3.id]=true; nw.push(n3); } sel=nw[nw.length-1].id; msel={}; commit(); toast(rn+'번 이어 붙였어요'); } return; }
  if(b.dataset.shift){ var dv=+$('subShift').value||0, ns=0; proj.clips.forEach(function(o){ if(o.type==='text'&&!laneLock(o.track)){ o.start=Math.max(0,+(o.start+dv).toFixed(3)); ns++; } }); if(!ns){ toast('글자 클립이 없어요'); return; } commit(); toast('글자 클립 '+ns+'개를 '+(dv>0?'+':'')+dv+'초 밀었어요'); return; }
  if(b.dataset.mfit){ var cm=curClip(), mm2=cm&&media[cm.mid]; if(cm&&mm2&&!lockedMsg(cm)){ var ve=0; proj.clips.forEach(function(o){ if(o.type==='video'||o.type==='image') ve=Math.max(ve,endOf(o)); }); if(ve<=cm.start+.3){ toast('영상이나 그림이 이 소리보다 먼저 끝나요'); return; }
      var av=Math.max(.3,(mm2.dur-cm.in)/(cm.speed||1)), nd=Math.min(ve-cm.start,av); cm.dur=nd; cm.fadeOut=Math.min(nd/2,Math.max(cm.fadeOut||0,2)); commit(); toast('영상 끝에 맞췄어요 ('+f(nd)+'초, 끝에서 서서히 줄어들어요)'); } return; }
  if(b.dataset.repl){ var cr0=curClip(); if(cr0&&!lockedMsg(cr0)){ replId=cr0.id; $('replIn').click(); } return; }
  if(b.dataset.scn){ sceneCut(+$('scnThr').value||28); return; }
  if(b.dataset.tsty){ var ctx0=curClip(); if(ctx0&&ctx0.txt){ Object.assign(ctx0.txt,{glow:false,sh:false,rainbow:false,blink:false,it:false,bg:false},TSTY[b.dataset.tsty]); commit(); } return; }
  if(b.dataset.norm){ var cn=curClip(), mn=cn&&media[cn.mid]; if(!mn||!mn.peaks){ toast('소리 모양을 아직 읽는 중이에요. 잠시 뒤 다시 눌러 주세요'); return; } var N=mn.peaks.length, i0=Math.floor(cn.in/mn.dur*N), i1=Math.min(N,Math.ceil((cn.in+cn.dur*cn.speed)/mn.dur*N)), pk=0; for(var qi=i0;qi<i1;qi++) pk=Math.max(pk,mn.peaks[qi]); pk/=1.6; if(pk<.01){ toast('거의 무음이라 맞출 수 없어요'); return; } cn.vol=Math.max(10,Math.min(200,Math.round(90/pk))); commit(); toast('소리 크기를 '+cn.vol+'%로 맞췄어요'); return; }
  if(b.dataset.fx){ var cf=curClip(); if(!cf) return; if(b.dataset.fx==='copy'){ fxClip=JSON.parse(JSON.stringify({filt:cf.filt,crop:cf.crop,mask:cf.mask,blend:cf.blend,flipV:cf.flipV,ck:cf.ck,op:cf.op})); toast('효과를 복사했어요'); } else if(fxClip&&cf.type!=='audio'&&cf.type!=='text'){ var o=JSON.parse(JSON.stringify(fxClip)); Object.keys(o).forEach(function(k){ if(o[k]!==undefined) cf[k]=o[k]; }); commit(); toast('효과를 붙였어요'); } else toast('먼저 다른 클립에서 효과를 복사하세요'); return; }
  if(b.dataset.cpre){ var cp=curClip(), mp=cp&&media[cp.mid]; if(cp&&mp&&mp.w&&mp.h&&!lockedMsg(cp)){ var pr=b.dataset.cpre, A=mp.w/mp.h; if(pr==='none') delete cp.crop; else { var pp2=pr.split(':'), Tr=+pp2[0]/+pp2[1], l=0, tp=0; if(Tr<A) l=(1-Tr/A)/2*100; else tp=(1-A/Tr)/2*100; cp.crop={l:+l.toFixed(1),r:+l.toFixed(1),t:+tp.toFixed(1),b:+tp.toFixed(1)}; cp.fit='fill'; } commit(); } return; }
  if(b.dataset.versave){ var vn=($('verName').value||'').trim()||('버전 '+(verGet().length+1)), VL=verGet(); VL.unshift({name:vn.slice(0,30),at:Date.now(),snap:snap()}); if(VL.length>12) VL.length=12; if(verPut(VL)){ toast('"'+vn+'" 버전을 저장했어요'); panel(); } return; }
  if(b.dataset.verdel){ var VD=verGet(); VD.splice(+b.dataset.verdel,1); verPut(VD); panel(); return; }
  if(b.dataset.verload){ var VV=verGet()[+b.dataset.verload]; if(VV){ pause(); loadSnap(VV.snap); media={}; Object.keys(elems).forEach(function(k){ try{ elems[k].pause(); }catch(e){} }); elems={}; gains={}; hpfs={}; eqs={}; pns={}; ans={}; fxs={}; sel=null; msel={}; t=0; restoreMedia().then(function(){ Object.keys(media).forEach(function(k){ ensurePeaks(media[k]); }); sizeCanvas(); commit(); toast('"'+VV.name+'" 버전을 열었어요 (되돌리기로 이전 상태로 돌아갈 수 있어요)'); }); } return; }
  if(b.dataset.aloop){ var cl=curClip(); if(cl&&!lockedMsg(cl)){ var ve=0; proj.clips.forEach(function(o){ if(o.type==='video'||o.type==='image') ve=Math.max(ve,endOf(o)); }); var cur=endOf(cl), made=0; if(ve<=cur+.3){ toast('이 소리는 이미 영상 끝까지 이어져요'); return; } while(cur<ve-.05&&made<60){ var n4=JSON.parse(JSON.stringify(cl)); n4.id='c'+(proj.uid++); n4.start=cur; n4.dur=Math.min(cl.dur,ve-cur); delete n4.grp; n4.fadeIn=0; n4.fadeOut=0; proj.clips.push(n4); cur+=n4.dur; made++; } var last=proj.clips[proj.clips.length-1]; last.fadeOut=Math.min(last.dur/2,2); commit(); toast('소리를 '+made+'번 더 이어 붙여 영상 끝까지 채웠어요'); } return; }
  if(b.dataset.rot90){ var cr9=curClip(); if(cr9&&!lockedMsg(cr9)){ var r9=((cr9.rot||0)+(+b.dataset.rot90)+540)%360-180; cr9.rot=r9; commit(); } return; }
  if(b.dataset.anc){ var ca=curClip(); if(ca&&!lockedMsg(ca)){ var xy=b.dataset.anc.split(','); if(ca.type==='text'){ ca.txt.ox=+xy[0]; ca.txt.oy=+xy[1]; } else if(ca.type==='shape'){ ca.shp.ox=+xy[0]; ca.shp.oy=+xy[1]; } commit(); } return; }
  if(b.id==='binClean'){ var used={}; proj.clips.forEach(function(o){ if(o.mid) used[o.mid]=true; }); var un=proj.media.filter(function(m){ return !used[m.id]; }); if(!un.length){ toast('안 쓰는 파일이 없어요'); return; } un.forEach(function(m){ idbDel(m.id); remoteDel(m.rid); delete media[m.id]; }); proj.media=proj.media.filter(function(m){ return used[m.id]; }); commit(); toast('안 쓰는 파일 '+un.length+'개를 정리했어요'); return; }
  if(b.dataset.spd){ var cs2=curClip(); if(cs2&&!lockedMsg(cs2)){ setProp(cs2,'speed',+b.dataset.spd); commit(); } return; }
  if(b.dataset.autocol){ var ca=curClip(); if(ca) autoColor(ca); return; }
  if(b.dataset.tend){ var ct2=curClip(); if(ct2&&!lockedMsg(ct2)){ var ve2=0; proj.clips.forEach(function(o){ if(o!==ct2&&(o.type==='video'||o.type==='image'||o.type==='audio')) ve2=Math.max(ve2,endOf(o)); }); if(ve2<=ct2.start+.2){ toast('영상이나 그림이 이 클립보다 먼저 끝나요'); return; } ct2.dur=+(ve2-ct2.start).toFixed(2); commit(); toast('영상 끝까지 늘렸어요'); } return; }
  if(b.dataset.pre){ var c=curClip(); if(c){ c.filt=Object.assign({},PRESETS[b.dataset.pre]); commit(); } return; }
  if(b.id==='bClear'){ if(!confirmOnce(b)) return; proj.clips=[]; proj.media.forEach(function(m){ idbDel(m.id); remoteDel(m.rid); }); proj.media=[]; media={}; elems={}; gains={}; sel=null; t=0; commit(); } });
var fxClip=null; var cfo=0; function confirmOnce(b){ if(cfo){ cfo=0; return true; } cfo=1; b.textContent='한 번 더 누르면 지워요'; setTimeout(function(){ cfo=0; if(b.isConnected) b.textContent='모두 지우고 새로 시작'; },3000); return false; }


function setTr(c,type,d){
  var old=(c.tr&&c.tr.ov)||0;
  if(old){ proj.clips.forEach(function(o){ if(o.track===c.track&&(o===c||o.start>=c.start-.001)) o.start+=old; }); }
  c.tr={t:'none',d:d,ov:0}; if(type==='none') return;
  var prev=null; proj.clips.forEach(function(o){ if(o!==c&&o.track===c.track&&Math.abs(endOf(o)-c.start)<.06) prev=o; });
  if(!prev){ toast('앞 클립과 같은 줄에서 딱 붙어 있을 때만 쓸 수 있어요'); return; }
  var ov=Math.min(d,prev.dur,c.dur-.1); c.tr={t:type,d:ov,ov:ov};
  proj.clips.forEach(function(o){ if(o.track===c.track&&(o===c||o.start>=c.start-.001)) o.start=Math.max(0,o.start-ov); });
}
function ptime(x){ var a=String(x).split(':').map(parseFloat); return a.length===2?a[0]*60+a[1]:a[0]; }
function addSubs(txt){
  var n=0; String(txt).split('\n').forEach(function(line){ var m=line.match(/^\s*([\d:.]+)(?:\s*[-~]\s*([\d:.]+))?\s+(.+?)\s*$/); if(!m) return; var st=ptime(m[1]), en=m[2]?ptime(m[2]):st+3; if(!(st>=0)||!(en>st)) return;
    proj.clips.push({id:'c'+(proj.uid++),type:'text',track:'T',start:st,in:0,dur:en-st,speed:1,vol:0,fadeIn:0,fadeOut:0,op:100,scale:100,x:0,y:0,rot:0,flip:false,fit:'fit',filt:null,anim:'fade',txt:{s:m[3],size:7,color:'#ffffff',bg:true,bgc:'#000000',w:'700',ox:50,oy:88,stroke:true}}); n++; });
  if(n) commit(); return n;
}
/* ---------- AI: 대본 만들기 · 자막 번역 (클라우드 Claude, 안 되면 고른 AI로). 결과는 '자막 한꺼번에 넣기' 칸에 시간과 함께 들어가요 ---------- */
var aiBusy=false;
function aiLang(){ return window.FFC?FFC.langName((window.FFT&&FFT.lang)||'ko'):'Korean'; }
function aiNote(m){ var e=$('aiVMsg'); if(e) e.textContent=m; }
function aiFill(lines){ var e=$('subTxt'); if(e){ e.value=lines.join('\n'); } }
function aiRun(task,sys,prompt,max,done){ if(aiBusy) return; if(!window.FFAI||!FFAI.cloud||!window.FFC){ toast('AI를 쓸 수 없어요'); return; } aiBusy=true; aiNote('AI가 쓰는 중이에요…');
  FFAI.cloud(task,{system:sys,prompt:prompt,maxTokens:max}).then(function(t){ done(String(t||'')); },function(e){ aiNote((e&&e.message)||'AI가 답하지 못했어요'); }).then(function(){ aiBusy=false; }); }
function aiScript(){ var tp=($('aiVTopic').value||'').trim(); if(!tp){ toast('영상 주제를 적어 주세요'); return; }
  aiRun('video.script',FFC.videoScriptSys(aiLang()),'Topic: '+tp,1200,function(t){
    var at=t0pos(), lines=[]; t.split('\n').forEach(function(l){ var m=/^\s*(?:Scene|장면|씬)?\s*\d*\s*[:：.)]\s*(.+?)\s*$/i.exec(l); var x=(m?m[1]:l).trim(); if(!x||/^scene\b/i.test(x)&&x.length<9) return; var d=Math.min(8,Math.max(2.5,Math.round(x.length/6*2)/2)); lines.push(f(at)+'-'+f(at+d)+' '+x.replace(/\s+/g,' ')); at+=d; });
    if(!lines.length){ aiNote('대본을 만들지 못했어요. 주제를 바꿔 다시 해 보세요'); return; } aiFill(lines); aiNote(lines.length+'줄을 넣었어요. 고친 뒤 \'자막 넣기\'를 누르세요.'); }); }
function aiTranslate(){ var L=subClips(); if(!L.length){ toast('번역할 자막(글자 클립)이 없어요'); return; } var to=FFC.langName($('aiVLang').value);
  var src=L.slice(0,80).map(function(c,i){ return (i+1)+'| '+c.txt.s.replace(/\s*\n\s*/g,' '); }).join('\n');
  aiRun('video.subs',FFC.videoSubsSys(to),src,2400,function(t){ var map={}; t.split('\n').forEach(function(l){ var m=/^\s*(\d+)\s*\|\s*(.+?)\s*$/.exec(l); if(m) map[+m[1]]=m[2]; });
    var lines=[]; L.slice(0,80).forEach(function(c,i){ if(map[i+1]) lines.push(f(c.start)+'-'+f(endOf(c))+' '+map[i+1]); });
    if(!lines.length){ aiNote('번역하지 못했어요. 다시 해 보세요'); return; } aiFill(lines); aiNote(lines.length+'줄을 넣었어요. 원래 자막은 그대로예요. \'자막 넣기\'를 누르면 번역이 새 자막으로 들어가요.'); }); }
function t0pos(){ return Math.max(0,t); }
function srtTime(x){ x=Math.max(0,x); var h=Math.floor(x/3600), m=Math.floor(x%3600/60), sec=Math.floor(x%60), ms=Math.round((x-Math.floor(x))*1000); if(ms>=1000){ ms=999; } function p(n,l){ return ('000'+n).slice(-l); } return p(h,2)+':'+p(m,2)+':'+p(sec,2)+'.'+p(ms,3); }
function subClips(){ return proj.clips.filter(function(c){ return c.type==='text'&&c.txt&&c.txt.s; }).sort(function(a,b){ return a.start-b.start; }); }
function exportSubs(fmt){ var L=subClips(); if(!L.length){ toast('내보낼 글자 클립이 없어요'); return; } var o=fmt==='vtt'?'WEBVTT\n\n':''; L.forEach(function(c,i){ var a=srtTime(c.start), b=srtTime(endOf(c)); if(fmt==='srt'){ a=a.replace('.',','); b=b.replace('.',','); } o+=(fmt==='srt'?(i+1)+'\n':'')+a+' --> '+b+'\n'+c.txt.s.replace(/\n\s*\n/g,'\n')+'\n\n'; }); dl((proj.name||'subtitles')+'.'+fmt,new Blob([o],{type:'text/plain;charset=utf-8'})); }
function parseSubFile(txt){ var n=0, blocks=String(txt).replace(/\r/g,'').replace(/^\uFEFF/,'').split(/\n\s*\n/); function tm(x){ var p=x.trim().replace(',','.').split(':').map(parseFloat); return p.length===3?p[0]*3600+p[1]*60+p[2]:p.length===2?p[0]*60+p[1]:p[0]; }
  blocks.forEach(function(bl){ var ls=bl.split('\n').filter(function(x){ return x.trim()!==''; }), k=-1; for(var i=0;i<ls.length;i++) if(/-->/.test(ls[i])){ k=i; break; } if(k<0) return; var m=ls[k].match(/([\d:.,]+)\s*-->\s*([\d:.,]+)/); if(!m) return; var st=tm(m[1]), en=tm(m[2]), tx=ls.slice(k+1).join('\n').replace(/<[^>]+>/g,'').replace(/\{\\[^}]*\}/g,'').trim(); if(!tx||!(st>=0)||!(en>st)) return;
    proj.clips.push({id:'c'+(proj.uid++),type:'text',track:'T',start:st,in:0,dur:en-st,speed:1,vol:0,fadeIn:0,fadeOut:0,op:100,scale:100,x:0,y:0,rot:0,flip:false,fit:'fit',filt:null,anim:'fade',txt:{s:tx,size:7,color:'#ffffff',bg:true,bgc:'#000000',w:'700',ox:50,oy:88,stroke:true}}); n++; });
  if(n) commit(); return n; }
$('subIn').addEventListener('change',function(){ var f0=this.files[0]; this.value=''; if(!f0) return; var fr=new FileReader(); fr.onload=function(){ var n=parseSubFile(fr.result); toast(n?n+'개 자막을 가져왔어요':'자막을 찾지 못했어요. SRT나 VTT 파일인지 확인하세요'); }; fr.readAsText(f0); });
$('bShape').onclick=function(){
  var c={id:'c'+(proj.uid++),type:'shape',track:'T',start:t,in:0,dur:3,speed:1,vol:0,fadeIn:0,fadeOut:0,op:100,scale:100,x:0,y:0,rot:0,flip:false,fit:'fit',filt:null,anim:'pop',shp:{k:'heart',color:'#ff6a8a',stroke:'#ffffff',sw:0,size:30,asp:100,ox:50,oy:50,fill:true}};
  proj.clips.push(c); sel=c.id; commit();
};
/* ---------- project file (JSON header + media blobs) ---------- */
var TPLK='ffvideo.tpls';
var VERK='ffvideo.vers';
function verGet(){ try{ return JSON.parse(localStorage.getItem(VERK)||'[]'); }catch(e){ return []; } }
function verPut(L){ try{ localStorage.setItem(VERK,JSON.stringify(L)); return true; }catch(e){ toast('저장 공간이 부족해요. 오래된 버전을 지워 주세요'); return false; } }
function tplGet(){ try{ return JSON.parse(localStorage.getItem(TPLK)||'[]'); }catch(e){ return []; } }
function tplPut(a){ try{ localStorage.setItem(TPLK,JSON.stringify(a)); }catch(e){ toast('틀을 저장하지 못했어요'); } }
function tplList(){ var L=tplGet(); if(!L.length) return ''; return '<div class="sec" style="margin:6px 0">'+L.map(function(x,i){ return '<div class="row"><span style="flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap" data-notr>'+esc(x.name)+'</span><button class="tbtn" data-tplload="'+i+'" style="height:28px;padding:0 8px">불러오기</button><button class="tbtn" data-tpldel="'+i+'" style="height:28px;padding:0 8px">×</button></div>'; }).join('')+'</div>'; }
function saveProjectFile(){
  var ids=proj.media.map(function(m){ return m.id; });
  Promise.all(ids.map(function(id){ return idbGet(id); })).then(function(blobs){
    var head={v:1,snap:JSON.parse(snap()),files:[]}, parts=[];
    ids.forEach(function(id,i){ var b=blobs[i]; if(b){ head.files.push({id:id,size:b.size,type:b.type}); parts.push(b); } });
    var hb=new TextEncoder().encode(JSON.stringify(head)), len=new Uint8Array(8); new DataView(len.buffer).setUint32(4,hb.length);
    var missing=ids.length-head.files.length;
    dl((proj.name||'project')+'.fryvideo',new Blob([new TextEncoder().encode('FRYVID1\n'),len,hb].concat(parts),{type:'application/octet-stream'})); toast('프로젝트 파일을 저장했어요'+(missing?' ('+missing+'개 파일은 이 기기에 없어서 빠졌어요)':''));
  });
}
$('projIn').addEventListener('change',function(){ var f0=this.files[0]; this.value=''; if(!f0) return; if(!confirm('지금 작업을 이 파일의 내용으로 바꿀까요? (현재 작업은 사라져요)')) return;
  f0.slice(0,16).arrayBuffer().then(function(ab){ var u=new Uint8Array(ab); if(new TextDecoder().decode(u.slice(0,7))!=='FRYVID1'){ toast('Fry Video 프로젝트 파일이 아니에요'); return; } var hl=new DataView(ab).getUint32(12);
    return f0.slice(16,16+hl).text().then(function(tx){ var head=JSON.parse(tx), off=16+hl; proj.media.forEach(function(m){ idbDel(m.id); });
      var jobs=head.files.map(function(fi){ var blob=f0.slice(off,off+fi.size,fi.type); off+=fi.size; return idbPut(fi.id,blob); });
      return Promise.all(jobs).then(function(){ loadSnap(JSON.stringify(head.snap)); media={}; Object.keys(elems).forEach(function(k){ try{ elems[k].pause(); }catch(e){} }); elems={}; gains={}; hpfs={}; sel=null; t=0; return restoreMedia(); }).then(function(){ Object.keys(media).forEach(function(k){ ensurePeaks(media[k]); }); hist=[]; hi=-1; commit(); toast('프로젝트를 열었어요'); }); }); }).catch(function(){ toast('프로젝트 파일을 열지 못했어요'); });
});
/* ---------- templates, stickers, picture-in-picture ---------- */
function newClip(type,track,o){ var c={id:'c'+(proj.uid++),type:type,track:track,start:t,in:0,dur:3,speed:1,vol:0,fadeIn:0,fadeOut:0,op:100,scale:100,x:0,y:0,rot:0,flip:false,fit:'fit',filt:null,anim:'fade'}; return Object.assign(c,o); }
function mkTxt(s,o){ return Object.assign({s:s,size:9,color:'#ffffff',bg:false,bgc:'#000000',w:'700',ox:50,oy:50,stroke:false,sw:14}, o); }
function mkShp(o){ return Object.assign({k:'rect',color:'#1b2a49',stroke:'#ffffff',sw:0,size:100,asp:178,ox:50,oy:50,fill:true}, o); }
function addTemplate(k){
  var a=AR[proj.ar], full=Math.min(400,Math.round(a[0]/a[1]*100)+2), made=[];
  if(k==='title'){ made=[newClip('shape','T',{anim:'none',shp:mkShp({size:102,asp:full,color:'#14213d'})}),newClip('text','T',{anim:'zoom',txt:mkTxt('제목을 쓰세요',{size:13,w:'900',oy:46,font:'impact'})}),newClip('text','T',{anim:'fade',txt:mkTxt('부제목',{size:5.5,color:'#ffc93c',oy:62})})]; }
  else if(k==='lower'){ made=[newClip('shape','T',{anim:'slide',sdir:'left',shp:mkShp({size:15,asp:300,ox:26,oy:84,color:'#ffc93c',sw:0})}),newClip('text','T',{anim:'slide',sdir:'left',txt:mkTxt('이름',{size:5.5,color:'#1c1405',ox:26,oy:82})}),newClip('text','T',{anim:'slide',sdir:'left',txt:mkTxt('설명 · 직함',{size:3.4,color:'#1c1405',w:'400',ox:26,oy:88})})]; }
  else if(k==='intro'){ made=[newClip('shape','T',{anim:'none',dur:4,shp:mkShp({size:102,asp:full,color:'#0b0d13'})}),newClip('shape','T',{anim:'pop',dur:4,shp:mkShp({k:'star',size:34,asp:100,ox:50,oy:40,color:'#ffc93c'})}),newClip('text','T',{anim:'rise',dur:4,txt:mkTxt('채널 이름',{size:11,w:'900',oy:68,stroke:true,sc:'#000000',sw:10})})]; }
  else if(k==='outro'){ made=[newClip('shape','T',{anim:'none',dur:4,shp:mkShp({size:102,asp:full,color:'#0b0d13'})}),newClip('text','T',{anim:'pop',dur:4,txt:mkTxt('봐 주셔서 고마워요!',{size:10,w:'900',oy:42})}),newClip('shape','T',{anim:'pop',dur:4,shp:mkShp({k:'heart',size:24,asp:100,ox:50,oy:66,color:'#ff6a8a'})})]; }
  else if(k==='credits'){ made=[newClip('shape','T',{anim:'none',dur:10,shp:mkShp({size:102,asp:full,color:'#0b0d13'})}),newClip('text','T',{anim:'scroll',dur:10,txt:mkTxt('감독  이름\n\n촬영  이름\n\n편집  이름\n\n음악  이름\n\n봐 주셔서 고마워요',{size:6,w:'700',oy:50})})]; }
  else if(k==='caption'){ made=[newClip('text','T',{anim:'fade',txt:mkTxt('자막을 쓰세요',{size:7,bg:true,oy:88,stroke:true})})]; }
  if(!made.length) return; made.forEach(function(c){ proj.clips.push(c); }); sel=made[made.length-1].id; ptab='clip'; commit(); toast('템플릿을 넣었어요. 글자를 눌러 고쳐 보세요');
}
function addExtra(k){
  var a=AR[proj.ar], rest=Math.max(2,total()-t)||5, made=[];
  if(k==='count'){ made=[newClip('text','T',{anim:'none',dur:5,txt:mkTxt('5',{size:28,w:'900',stroke:true,sw:16,cd:true})})]; }
  else if(k==='prog'){ made=[newClip('shape','T',{anim:'none',dur:rest,shp:mkShp({size:2.2,asp:Math.min(40000,Math.round(100*(a[0]/a[1])/.022)),oy:98.8,color:'#ffc93c',sw:0,prog:true})})]; }
  else if(k==='box'){ made=[newClip('shape','T',{anim:'pop',shp:mkShp({k:'rect',size:26,asp:150,fill:false,sw:1.1,stroke:'#ff3b30',color:'#ff3b30'})})]; }
  else if(k==='ring'){ made=[newClip('shape','T',{anim:'pop',shp:mkShp({k:'circle',size:26,asp:100,fill:false,sw:1.1,stroke:'#ff3b30',color:'#ff3b30'})})]; }
  else if(k==='arrow'){ made=[newClip('shape','T',{anim:'slide',sdir:'left',shp:mkShp({k:'arrow',size:12,asp:200,fill:true,sw:.4,stroke:'#ffffff',color:'#ff3b30'})})]; }
  else if(k==='line'){ made=[newClip('shape','T',{anim:'fade',shp:mkShp({k:'line',size:2,asp:3000,sw:.9,stroke:'#ffc93c',color:'#ffc93c',fill:false,oy:62})})]; }
  if(!made.length) return; made.forEach(function(c){ proj.clips.push(c); }); sel=made[made.length-1].id; ptab='clip'; commit(); }
var ILL=[['해','<circle cx="100" cy="100" r="42" fill="#ffc83d" stroke="#14100f" stroke-width="6"/><g stroke="#ffc83d" stroke-width="10" stroke-linecap="round"><path d="M100 18v22M100 160v22M18 100h22M160 100h22M42 42l15 15M143 143l15 15M158 42l-15 15M57 143l-15 15"/></g>'],
['구름','<path d="M52 140a32 32 0 0 1 4-63 44 44 0 0 1 84 8 28 28 0 0 1-4 55z" fill="#fff" stroke="#14100f" stroke-width="6" stroke-linejoin="round"/>'],
['하트','<path d="M100 170C30 120 22 70 55 50c22-12 39 0 45 18 6-18 23-30 45-18 33 20 25 70-45 120z" fill="#ff4a5a" stroke="#14100f" stroke-width="6" stroke-linejoin="round"/>'],
['별','<path d="M100 20l24 54 58 6-43 39 12 57-51-30-51 30 12-57-43-39 58-6z" fill="#ffd23c" stroke="#14100f" stroke-width="6" stroke-linejoin="round"/>'],
['말풍선','<path d="M30 40h140a14 14 0 0 1 14 14v70a14 14 0 0 1-14 14H88l-36 30v-30H30a14 14 0 0 1-14-14V54a14 14 0 0 1 14-14z" fill="#fff" stroke="#14100f" stroke-width="6" stroke-linejoin="round"/>'],
['번개','<path d="M116 14L40 116h50l-12 70 82-110h-52z" fill="#ffd23c" stroke="#14100f" stroke-width="6" stroke-linejoin="round"/>'],
['왕관','<path d="M26 150l-6-80 46 36 34-56 34 56 46-36-6 80z" fill="#ffc83d" stroke="#14100f" stroke-width="6" stroke-linejoin="round"/><circle cx="100" cy="124" r="9" fill="#ff4a5a"/>'],
['체크','<circle cx="100" cy="100" r="80" fill="#3fbf6a" stroke="#14100f" stroke-width="6"/><path d="M58 102l30 30 56-66" fill="none" stroke="#fff" stroke-width="16" stroke-linecap="round" stroke-linejoin="round"/>'],
['화살표','<path d="M20 78h96V40l64 60-64 60v-38H20z" fill="#4cc2ff" stroke="#14100f" stroke-width="6" stroke-linejoin="round"/>'],
['깃발','<path d="M44 20v165" stroke="#14100f" stroke-width="10" stroke-linecap="round"/><path d="M50 28h110l-24 36 24 36H50z" fill="#e8453c" stroke="#14100f" stroke-width="6" stroke-linejoin="round"/>']];
function addIllust(i){ var d=ILL[i]; if(!d) return; var svg='<svg xmlns="http://www.w3.org/2000/svg" width="400" height="400" viewBox="0 0 200 200">'+d[1]+'</svg>';
  var f; try{ f=new File([svg],'일러스트 '+d[0]+'.svg',{type:'image/svg+xml'}); }catch(e){ toast('이 브라우저에서는 일러스트를 넣을 수 없어요'); return; }
  addFiles([f],function(mid){ addClipFromMedia(mid); }); }
function addSticker(em){ var n=proj.clips.filter(function(o){ return o.type==='text'&&o.txt.sticker&&active(o,t); }).length;
  var c=newClip('text','T',{anim:'pop',txt:mkTxt(em,{size:16,w:'400',ox:30+((n*17)%45),oy:35+((n*13)%30),stroke:false,sticker:true})}); proj.clips.push(c); sel=c.id; ptab='clip'; commit(); }
function applyPip(k){ var c=curClip(); if(!c||(c.type!=='video'&&c.type!=='image')){ toast('겹쳐 놓을 영상이나 그림 클립을 먼저 고르세요'); return; } if(lockedMsg(c)) return; if(laneLock('V2')){ toast('겹침 줄이 잠겨 있어요'); return; }
  var P={tr:[33,-31],tl:[-33,-31],br:[33,31],bl:[-33,31],c:[0,0],full:[0,0]}[k]; if(!P) return;
  if(k==='full'){ c.scale=100; c.x=0; c.y=0; c.mask='none'; c.track='V1'; } else { c.track='V2'; c.scale=k==='c'?55:30; c.x=P[0]; c.y=P[1]; c.mask=c.mask||'round'; if(c.mask==='none') c.mask='round'; c.fit='fit'; }
  commit(); toast(k==='full'?'원래대로 돌렸어요':'작은 화면으로 겹쳐 놓았어요'); }
function insPanel(){
  var h='<div class="sec"><h4>템플릿 (재생 막대 위치에 들어가요)</h4><div class="pgrid"><button data-tpl="title">제목 카드</button><button data-tpl="lower">이름 띠</button><button data-tpl="caption">자막</button><button data-tpl="intro">인트로</button><button data-tpl="outro">아웃트로</button><button data-tpl="credits">엔딩 크레딧</button></div><div class="note">글자와 도형 클립으로 만들어져서 하나하나 고칠 수 있어요.</div></div>';
  h+='<div class="sec"><h4>숫자 · 막대 · 표시 그림</h4><div class="pgrid"><button data-xtra="count">카운트다운</button><button data-xtra="prog">진행 막대</button><button data-xtra="box">네모 테두리</button><button data-xtra="ring">동그라미</button><button data-xtra="arrow">화살표</button><button data-xtra="line">강조 선</button></div><div class="note">카운트다운은 클립 길이만큼 남은 초를 세요. 진행 막대는 화면 아래에서 영상이 흐르는 만큼 차올라요.</div></div>';
  h+='<div class="sec"><h4>스티커</h4><div class="btns">'+['😀','😂','😍','😎','😭','😡','👍','👏','🙏','💪','❤️','💔','⭐','🔥','✨','🎉','🎵','💯','👀','💡','❓','❗','➡️','🍟'].map(function(em){ return '<button class="tbtn" data-stk="'+em+'" style="padding:0 8px;font-size:18px">'+em+'</button>'; }).join('')+'</div></div>';
  h+='<div class="sec"><h4>일러스트</h4><div class="btns">'+ILL.map(function(x,i){ return '<button class="tbtn" data-ill="'+i+'">'+x[0]+'</button>'; }).join('')+'<button class="tbtn" data-ill="file">내 일러스트 넣기</button></div><div class="note">내 일러스트는 SVG·PNG·WebP 그림 파일을 골라요. 눌러서 재생 막대 위치에 넣어요.</div></div>';
  h+='<div class="sec"><h4>작은 화면 (겹쳐 놓기)</h4><div class="pgrid"><button data-pip="tl">왼쪽 위</button><button data-pip="c">가운데</button><button data-pip="tr">오른쪽 위</button><button data-pip="bl">왼쪽 아래</button><button data-pip="full">꽉 채움</button><button data-pip="br">오른쪽 아래</button></div><div class="note">타임라인에서 영상이나 그림 클립을 고른 뒤 누르세요. 겹침 줄로 옮겨져서 아래 영상 위에 작게 떠요.</div></div>';
  return h; }
var stabBusy=false;
function stabilize(c){
  var m=media[c.mid]; if(!m||m.missing||c.type!=='video'){ toast('영상 클립을 고르세요'); return; } if(stabBusy){ toast('이미 분석하는 중이에요'); return; } if(c.rev||c.speed2!=null){ toast('거꾸로·빠르기 변화 클립은 쓸 수 없어요'); return; }
  stabBusy=true; var cid=c.id, fps=10, v=document.createElement('video'); v.muted=true; v.preload='auto'; v.playsInline=true; v.src=m.url;
  var W=96, H=54, cc=document.createElement('canvas'); cc.width=W; cc.height=H; var cx=cc.getContext('2d',{willReadFrequently:true}), t0=c.in, span=c.dur*c.speed, n=Math.max(2,Math.ceil(span*fps)+1), i=0, prev=null, P=[[0,0]], btn=document.querySelector('[data-stab="go"]');
  function seekTo(tm){ return new Promise(function(res){ var d=false; function f1(){ if(!d){ d=true; v.removeEventListener('seeked',f1); res(); } } v.addEventListener('seeked',f1); setTimeout(f1,1500); try{ v.currentTime=Math.min(tm,Math.max(0,(v.duration||tm)-.01)); }catch(e){ f1(); } }); }
  function gray(){ cx.drawImage(v,0,0,W,H); var d=cx.getImageData(0,0,W,H).data, g2=new Float32Array(W*H); for(var k=0;k<W*H;k++) g2[k]=d[k*4]*.3+d[k*4+1]*.59+d[k*4+2]*.11; return g2; }
  function match(a,b){ var R=7, mg=10, best=1e18, bx=0, by=0; for(var dy=-R;dy<=R;dy++) for(var dx=-R;dx<=R;dx++){ var sad=0; for(var y=mg;y<H-mg;y+=2) for(var x=mg;x<W-mg;x+=2){ sad+=Math.abs(b[y*W+x]-a[(y-dy)*W+(x-dx)]); } if(sad<best){ best=sad; bx=dx; by=dy; } } return [bx,by]; }
  function finish(){ var N=P.length, rad=Math.max(2,Math.round(fps*.8)), pts=[]; for(var k=0;k<N;k++){ var sx=0, sy=0, cnt=0; for(var j=Math.max(0,k-rad);j<=Math.min(N-1,k+rad);j++){ sx+=P[j][0]; sy+=P[j][1]; cnt++; } pts.push([+((sx/cnt-P[k][0])/W).toFixed(4),+((sy/cnt-P[k][1])/H).toFixed(4)]); }
    stabBusy=false; v.removeAttribute('src'); v.load(); var cl=clipById(cid); if(!cl) return; cl.stab={on:true,fps:fps,t0:t0,pts:pts,z:108}; commit(); toast('흔들림 줄이기를 적용했어요'); }
  function step(){ if(!clipById(cid)){ stabBusy=false; return; } seekTo(t0+i/fps).then(function(){ var g2=gray(); if(prev){ var mv=match(prev,g2), L=P[P.length-1]; P.push([L[0]+mv[0],L[1]+mv[1]]); } prev=g2; i++; if(btn) btn.textContent='분석 중… '+Math.round(i/n*100)+'%'; if(i<n) setTimeout(step,0); else finish(); }); }
  v.onloadeddata=function(){ v.onloadeddata=null; step(); }; v.onerror=function(){ stabBusy=false; toast('영상을 읽지 못했어요'); }; if(btn) btn.textContent='분석 중… 0%';
}
function sceneCut(thr){
  var c=curClip(), m=c&&media[c.mid]; if(!c||c.type!=='video'||!m||!m.url){ toast('영상 클립을 고르세요'); return; } if(lockedMsg(c)) return;
  if(c.rev||c.speed2!=null||(c.tr&&c.tr.ov)){ toast('거꾸로·빠르기 변화·전환 효과가 있는 클립은 쓸 수 없어요'); return; }
  if(sceneBusy) return; sceneBusy=true; var cid=c.id, sp=c.speed||1, s0=c.in, s1=c.in+c.dur*sp, STEP=Math.max(.2,(s1-s0)/200), v=document.createElement('video'), W=48, H=27, cc=document.createElement('canvas'); cc.width=W; cc.height=H; var x=cc.getContext('2d',{willReadFrequently:true}), prev=null, cuts=[], tm=s0;
  v.muted=true; v.preload='auto'; v.src=m.url; toast('장면이 바뀌는 곳을 찾는 중…');
  function done(){ sceneBusy=false; v.removeAttribute('src'); v.load(); var cl=clipById(cid); if(!cl){ return; }
    if(!cuts.length){ toast('장면이 바뀐 곳을 못 찾았어요. 기준을 낮춰 보세요'); return; }
    var sv=t, tl=cuts.map(function(u){ return cl.start+(u-s0)/sp; }); tl.forEach(function(tt){ var cur=null; proj.clips.forEach(function(o){ if(o.type==='video'&&o.mid===cl.mid&&o.track===cl.track&&tt>o.start+.05&&tt<endOf(o)-.05&&o.start>=cl.start-.01) cur=o; }); if(!cur) return; sel=cur.id; t=tt; split(); }); t=sv; cleanElems(); commit(); toast(cuts.length+'곳에서 잘랐어요'); }
  function grab(tt){ return new Promise(function(res){ var d=false; function f1(){ if(d) return; d=true; v.removeEventListener('seeked',f1); try{ x.drawImage(v,0,0,W,H); var px=x.getImageData(0,0,W,H).data, cur=new Uint8Array(W*H); for(var i=0;i<cur.length;i++) cur[i]=(px[i*4]*.3+px[i*4+1]*.59+px[i*4+2]*.11); res(cur); }catch(e){ res(null); } } v.addEventListener('seeked',f1); setTimeout(f1,1500); try{ v.currentTime=Math.min(tt,Math.max(0,(v.duration||tt+1)-.05)); }catch(e){ f1(); } }); }
  function dif(a,b2){ var sum=0; for(var j=0;j<a.length;j++) sum+=Math.abs(a[j]-b2[j]); return sum/a.length; }
  function refine(lo,hi,pl){ /* find first fine step whose frame differs from the frame before the cut */ var q=lo+.04, r=Promise.resolve(hi); function nx(tt){ if(tt>=hi-.01) return Promise.resolve(hi); return grab(tt).then(function(f){ if(f&&pl&&dif(f,pl)>thr) return tt; return nx(tt+.04); }); } return nx(q); }
  function step(){ if(tm>s1-.05){ done(); return; }
    grab(tm).then(function(cur){ if(cur&&prev&&dif(cur,prev)>thr&&tm-s0>.3){ var lo=tm-STEP, pv=prev; return refine(lo,tm,pv).then(function(ct){ if(!cuts.length||ct-cuts[cuts.length-1]>.5) cuts.push(ct); prev=cur; }); } if(cur) prev=cur; }).then(function(){ tm+=STEP; setTimeout(step,0); }); }
  v.onloadeddata=function(){ v.onloadeddata=null; step(); }; v.onerror=function(){ sceneBusy=false; toast('영상을 읽지 못했어요'); };
}
var sceneBusy=false;
function joinClips(imgLen,dis){
  var L=selList(); if(L.length<2) L=proj.clips.filter(function(o){ return o.track==='V1'; }); L=L.filter(function(o){ return o.type==='video'||o.type==='image'; }).sort(function(a,b){ return a.start-b.start; });
  if(L.length<2){ toast('이어 붙일 영상·그림 클립이 2개 이상 필요해요'); return; } for(var i=0;i<L.length;i++) if(lockedMsg(L[i])) return;
  var tr=L[0].track, cur=L[0].start; L.forEach(function(c){ c.track=tr; c.tr={t:'none',d:.5,ov:0}; if(c.type==='image') c.dur=imgLen; c.start=cur; cur+=c.dur; });
  var n=0; if(dis){ for(var j=1;j<L.length;j++){ var before=L[j].tr.ov; setTr(L[j],'dissolve',Math.min(.6,L[j].dur/2,L[j-1].dur/2)); if(L[j].tr.ov) n++; } }
  proj.clips.forEach(function(c){ if(c.grp&&L.indexOf(c)>=0){ delete c.grp; } }); cleanElems(); commit(); toast(L.length+'개를 이어 붙였어요'+(n?' (디졸브 '+n+'곳)':'')); }
function beatMarks(sens){
  var c=curClip(), m=c&&media[c.mid]; if(!c||(c.type!=='video'&&c.type!=='audio')){ toast('영상이나 소리 클립을 고르세요'); return; }
  if(!m||!m.peaks){ toast('소리 모양을 아직 읽는 중이에요. 잠시 뒤 다시 눌러 주세요'); return; }
  var pk=m.peaks, N=pk.length, d=[], i; for(i=0;i<N;i++){ var a=0, k2=0; for(var j=Math.max(0,i-4);j<i;j++){ a+=pk[j]; k2++; } d.push(Math.max(0,pk[i]-(k2?a/k2:0))); }
  var mean=d.reduce(function(x,y){ return x+y; },0)/N, sd=Math.sqrt(d.reduce(function(x,y){ return x+(y-mean)*(y-mean); },0)/N), th=mean+Math.max(.2,sens)*1.2*sd, add=0, last=-9, sp=c.speed||1;
  for(i=1;i<N-1;i++){ if(d[i]>th&&d[i]>=d[i-1]&&d[i]>=d[i+1]){ var srcT=i/N*m.dur, tl=c.start+(srcT-c.in)/sp; if(tl<c.start||tl>endOf(c)-.05||tl-last<.25) continue; last=tl; tl=+tl.toFixed(2); if(!proj.markers.some(function(x){ return Math.abs(x-tl)<.08; })){ proj.markers.push(tl); add++; } } }
  if(!add){ toast('박자를 못 찾았어요. 민감도를 높여 보세요 (숫자를 낮춰요)'); return; }
  proj.markers.sort(function(a,b){ return a-b; }); commit(); toast('표시 '+add+'개를 달았어요'); }
function cutAtMarks(){
  var c=curClip(); if(!c||c.type==='text'||c.type==='shape'){ toast('영상·그림·소리 클립을 고르세요'); return; } if(lockedMsg(c)) return;
  var pts=proj.markers.filter(function(x){ return x>c.start+.1&&x<endOf(c)-.1; }); if(!pts.length){ toast('이 클립 안에 표시가 없어요. 🚩 표시를 먼저 달아 주세요'); return; }
  var sv=t, cur=c; pts.forEach(function(x){ var tgt=null; proj.clips.forEach(function(o){ if(o.mid===c.mid&&o.track===c.track&&x>o.start+.05&&x<endOf(o)-.05) tgt=o; }); if(!tgt) return; sel=tgt.id; t=x; split(); }); t=sv; cleanElems(); commit(); toast(pts.length+'곳에서 잘랐어요'); }
function autoColor(c){
  var src=srcOf(c); if(!src){ toast('화면을 아직 읽는 중이에요. 재생 막대를 클립 위에 놓고 다시 눌러 주세요'); return; } var cc=document.createElement('canvas'); cc.width=64; cc.height=36; var x=cc.getContext('2d',{willReadFrequently:true});
  try{ x.drawImage(src,0,0,64,36); }catch(e){ toast('화면을 읽지 못했어요'); return; } var d=x.getImageData(0,0,64,36).data, n=64*36, m=0, i, L=new Float32Array(n); for(i=0;i<n;i++){ L[i]=d[i*4]*.3+d[i*4+1]*.59+d[i*4+2]*.11; m+=L[i]; } m/=n; var v=0; for(i=0;i<n;i++) v+=(L[i]-m)*(L[i]-m); var sd=Math.sqrt(v/n);
  var br=Math.max(60,Math.min(170,Math.round(100*Math.pow(118/Math.max(20,m),.7)))), ct=Math.max(80,Math.min(150,Math.round(100*Math.pow(52/Math.max(15,sd),.5))));
  c.filt=Object.assign({br:100,ct:100,sat:100,gray:0,sepia:0,hue:0,blur:0},c.filt||{}); c.filt.br=br; c.filt.ct=ct; commit(); toast('밝기 '+br+'%, 대비 '+ct+'%로 맞췄어요 (원래 밝기 '+Math.round(m/2.55)+'%)'); }
function silenceCut(thr,minLen){
  var c=curClip(), m=c&&media[c.mid]; if(!c||(c.type!=='video'&&c.type!=='audio')){ toast('영상이나 소리 클립을 고르세요'); return; } if(lockedMsg(c)) return;
  if(c.rev||c.speed2!=null||(c.tr&&c.tr.ov)){ toast('거꾸로·빠르기 변화·전환 효과가 있는 클립은 쓸 수 없어요'); return; }
  if(!m||!m.peaks){ toast('소리 모양을 아직 읽는 중이에요. 잠시 뒤 다시 눌러 주세요'); return; }
  var N=m.peaks.length, sec=m.dur/N, i0=Math.floor(c.in/sec), i1=Math.min(N,Math.ceil((c.in+c.dur*c.speed)/sec)), runs=[], a=-1, gapMax=Math.max(1,Math.round(minLen/sec));
  var lastLoud=-1;
  for(var i=i0;i<i1;i++){ if(m.peaks[i]>thr/100){ if(a<0) a=i; lastLoud=i; } else if(a>=0&&i-lastLoud>=gapMax){ runs.push([a,lastLoud]); a=-1; } }
  if(a>=0) runs.push([a,lastLoud]);
  var s0=c.in, s1=c.in+c.dur*c.speed, pad=.08, keep=runs.map(function(r){ return [Math.max(s0,r[0]*sec-pad),Math.min(s1,(r[1]+1)*sec+pad)]; });
  if(!keep.length){ toast('거의 전부 무음이에요. 무음 기준을 낮춰 보세요'); return; }
  if(keep.length===1&&keep[0][0]<=s0+.05&&keep[0][1]>=s1-.05){ toast('자를 무음 구간이 없어요. 무음 기준을 올리거나 길이를 줄여 보세요'); return; }
  var pos=c.start, news=[], endOld=endOf(c);
  keep.forEach(function(k,ix){ var n=JSON.parse(JSON.stringify(c)); n.id='c'+(proj.uid++); n.in=k[0]; n.dur=(k[1]-k[0])/c.speed; n.start=pos; if(ix) { n.fadeIn=0; delete n.tr; } if(ix<keep.length-1) n.fadeOut=0; pos+=n.dur; news.push(n); });
  var removed=endOld-pos; proj.clips=proj.clips.filter(function(o){ return o!==c; }); proj.clips.forEach(function(o){ if(o.track===c.track&&o.start>=endOld-.01) o.start=Math.max(0,o.start-removed); });
  news.forEach(function(n){ proj.clips.push(n); }); sel=news[0].id; cleanElems(); commit(); toast(keep.length+'조각으로 나누고 무음 '+f(removed)+'초를 잘랐어요');
}
var rec=null;
$('bRec').onclick=function(){
  var b=$('bRec');
  if(rec){ rec.mr.stop(); return; }
  if(!navigator.mediaDevices||!window.MediaRecorder){ toast('이 브라우저는 녹음을 지원하지 않아요'); return; }
  navigator.mediaDevices.getUserMedia({audio:true}).then(function(st){
    var chunks=[], mr=new MediaRecorder(st), t0r=Date.now(); rec={mr:mr}; b.textContent='■ 녹음 끝내기 0:00'; b.classList.add('pri');
    var iv=setInterval(function(){ b.textContent='■ 녹음 끝내기 '+tcs((Date.now()-t0r)/1000).slice(0,-2); },500);
    mr.ondataavailable=function(e){ if(e.data.size) chunks.push(e.data); };
    mr.onstop=function(){ clearInterval(iv); st.getTracks().forEach(function(x){ x.stop(); }); rec=null; b.textContent='● 녹음'; b.classList.remove('pri');
      var blob=new Blob(chunks,{type:mr.mimeType||'audio/webm'}), file=new File([blob],'녹음 '+new Date().toTimeString().slice(0,5)+'.'+(/mp4/.test(blob.type)?'m4a':'webm'),{type:blob.type});
      addFiles([file],function(mid){ addClipFromMedia(mid); }); };
    mr.start();
  }).catch(function(){ toast('마이크를 쓸 수 없어요. 브라우저에서 마이크를 허용해 주세요'); });
};

/* ---------- export ---------- */
function pickMime(pref,audioOnly){
  var L=audioOnly?['audio/mp4;codecs=mp4a.40.2','audio/webm;codecs=opus','audio/webm','audio/mp4']:['video/mp4;codecs=avc1.42E01E,mp4a.40.2','video/mp4','video/webm;codecs=vp9,opus','video/webm;codecs=vp8,opus','video/webm'];
  if(pref==='mp4'||pref==='webm') L=L.filter(function(x){ return x.indexOf(pref)>=0; }).concat(L.filter(function(x){ return x.indexOf(pref)<0; }));
  for(var i=0;i<L.length;i++){ try{ if(MediaRecorder.isTypeSupported(L[i])) return L[i]; }catch(e){} } return ''; }
$('bFrame').onclick=function(){ overlayOff=true; render(t); overlayOff=false; cv.toBlob(function(b){ dl((proj.name||'frame')+'.png',b); }); };
function dl(name,blob){ var a=document.createElement('a'); a.href=URL.createObjectURL(blob); a.download=name.replace(/[\\/:*?"<>|]/g,'_'); document.body.appendChild(a); a.click(); setTimeout(function(){ URL.revokeObjectURL(a.href); a.remove(); },2000); }
/* GIF: frames are rendered one by one (not real time), 216-colour palette with ordered dithering */
function lzwGif(idx){ var out=[],cur=0,nb=0,size=9,next=258,dict=new Map();
  function put(code){ cur|=code<<nb; nb+=size; while(nb>=8){ out.push(cur&255); cur>>=8; nb-=8; } }
  put(256); var pre=idx[0];
  for(var i=1;i<idx.length;i++){ var k=idx[i], key=(pre<<8)|k, v=dict.get(key); if(v!==undefined){ pre=v; continue; } put(pre);
    if(next<4096){ dict.set(key,next++); if(next>(1<<size)) size++; } else { put(256); dict.clear(); next=258; size=9; } pre=k; }
  put(pre); put(257); if(nb>0) out.push(cur&255); return out; }
function gifBlob(frames,w,h,delay){ var o=[]; function w16(n){ o.push(n&255,(n>>8)&255); } 'GIF89a'.split('').forEach(function(ch){ o.push(ch.charCodeAt(0)); }); w16(w); w16(h); o.push(0xF7,0,0);
  for(var i=0;i<256;i++){ if(i<216){ o.push(Math.floor(i/36)*51,Math.floor(i/6)%6*51,i%6*51); } else o.push(0,0,0); }
  o.push(0x21,0xFF,0x0B); 'NETSCAPE2.0'.split('').forEach(function(ch){ o.push(ch.charCodeAt(0)); }); o.push(3,1,0,0,0);
  var parts=[new Uint8Array(o)];
  frames.forEach(function(fr){ var d=lzwGif(fr), q=[0x21,0xF9,4,0,delay&255,(delay>>8)&255,0,0,0x2C,0,0,0,0,w&255,w>>8,h&255,h>>8,0,8]; for(var p=0;p<d.length;p+=255){ var n=Math.min(255,d.length-p); q.push(n); for(var j=0;j<n;j++) q.push(d[p+j]); } q.push(0); parts.push(new Uint8Array(q)); });
  parts.push(new Uint8Array([0x3B])); return new Blob(parts,{type:'image/gif'}); }
var BAY=[0,8,2,10,12,4,14,6,3,11,1,9,15,7,13,5];
function quant(px,w,h){ var r=new Uint8Array(w*h); for(var y=0,p=0;y<h;y++) for(var x=0;x<w;x++,p++){ var b=(BAY[(y&3)*4+(x&3)]-7.5)*3.2, q=p*4; function c6(v){ v=Math.round((v+b)/51); return v<0?0:v>5?5:v; } r[p]=c6(px[q])*36+c6(px[q+1])*6+c6(px[q+2]); } return r; }
function waitSeeks(){ var ps=[]; Object.keys(elems).forEach(function(id){ var el=elems[id]; if(el.seeking) ps.push(new Promise(function(res){ var d=false; function f1(){ if(!d){ d=true; res(); } } el.addEventListener('seeked',f1,{once:true}); setTimeout(f1,700); })); }); return Promise.all(ps); }
function startGif(RG){
  RG=RG||[0,total()]; var w=+$('exGw').value, fps=+$('exGf').value, a=AR[proj.ar], h=Math.round(w*a[1]/a[0]), tot=RG[1]-RG[0];
  if(tot>60){ toast('GIF는 60초까지만 만들 수 있어요'); return; }
  pause(); var ex=exporting={gif:true,canceled:false}; cv.width=w; cv.height=h; var frames=[], n=Math.max(1,Math.ceil(tot*fps)), i=0;
  $('exGo').disabled=true; $('exCancel').textContent='중단'; $('exMsg').textContent='그림을 만드는 중…';
  function end(){ exporting=null; sizeCanvas(); $('exGo').disabled=false; $('exCancel').textContent='닫기'; }
  function step(){ if(ex.canceled){ end(); return; }
    var tt=RG[0]+Math.min(i/fps,Math.max(0,tot-.001)); t=tt; syncMedia(tt,false);
    waitSeeks().then(function(){ render(tt); var im=g.getImageData(0,0,w,h); frames.push(quant(im.data,w,h)); i++; $('exBar').style.width=Math.min(99,i/n*100)+'%'; $('exMsg').textContent='그림 '+i+' / '+n;
      if(i<n) setTimeout(step,0); else { var blob=gifBlob(frames,w,h,Math.round(100/fps)); end(); dl((proj.name||'video')+'.gif',blob); $('exBar').style.width='100%'; $('exMsg').textContent='완성! gif 파일을 받았어요 ('+(blob.size/1048576).toFixed(1)+'MB)'; $('exGo').textContent='다시 만들기'; seek(0); } }); }
  step();
}
function exOpt(id,label,opts){ return '<div class="row"><label>'+label+'</label><select id="'+id+'">'+opts.map(function(o){ return '<option value="'+o[0]+'"'+(o[2]?' selected':'')+'>'+o[1]+'</option>'; }).join('')+'</select></div>'; }
$('bExp').onclick=function(){
  if(!total()){ toast('타임라인에 클립을 먼저 올려 주세요'); return; } if(!window.MediaRecorder||!cv.captureStream){ toast('이 브라우저는 영상 녹화를 지원하지 않아요. 크롬이나 엣지를 써 주세요'); return; }
  var box=$('expbox'); box.hidden=false; var a=AR[proj.ar], mp4=false, webm=false; try{ mp4=MediaRecorder.isTypeSupported('video/mp4'); webm=MediaRecorder.isTypeSupported('video/webm'); }catch(e){}
  box.innerHTML='<div><h3 style="margin:0 0 8px">영상 만들기</h3>'+exOpt('exMode','무엇을',[['v','영상 (화면 + 소리)',1],['a','소리만'],['g','움직이는 그림 (GIF, 소리 없음)']])+exOpt('exQ','크기',[['0.5','낮게 ('+Math.round(a[0]*.5)+'×'+Math.round(a[1]*.5)+')'],['1','보통 ('+a[0]+'×'+a[1]+')',1],['1.5','높게 ('+Math.round(a[0]*1.5)+'×'+Math.round(a[1]*1.5)+')']])
    +'<div id="exGopt" hidden>'+exOpt('exGw','가로 크기',[['320','320'],['480','480',1],['640','640']])+exOpt('exGf','초당 장수',[['8','8'],['12','12',1],['15','15']])+'</div><div id="exVopt">'+exOpt('exFps','프레임',[['24','24'],['30','30',1],['60','60']])+exOpt('exBr','화질(비트레이트)',[['0.4','낮음 (용량 작게)'],['1','보통',1],['2','높음 (용량 크게)']])+'</div>'
    +exOpt('exRange','내보낼 구간',[['all','전체',1],['cur','지금 위치부터 끝까지'],['sel','고른 클립만']])+exOpt('exFmt','파일 형식',[['auto','알아서'+(mp4?'':'')+'',1]].concat(mp4?[['mp4','mp4 (어디서나 재생)']]:[]).concat(webm?[['webm','webm']]:[]))
    +'<div class="note" id="exInfo"></div><div class="note">고른 구간을 한 번 재생하면서 녹화해요. 전체 길이는 '+tcs(total())+'이고, 걸리는 시간은 구간 길이와 같고, 그동안 이 탭을 다른 창에 가리지 말고 켜 두세요.</div><div class="bar"><i id="exBar"></i></div><div class="note" id="exMsg"></div><div class="btns"><button class="tbtn pri" id="exGo">시작</button><button class="tbtn" id="exCancel">닫기</button></div></div>';
  function upd(){ var md=$('exMode').value, ao=md==='a', gf=md==='g'; $('exVopt').hidden=ao||gf; $('exGopt').hidden=!gf; $('exQ').parentNode.hidden=ao||gf; $('exFmt').parentNode.hidden=gf; var fm=$('exFmt').value, mm=pickMime(fm,ao); if(gf){ $('exInfo').textContent='GIF는 용량이 커요. 짧은 영상에 알맞아요.'; return; } $('exInfo').textContent='파일 종류: '+(mm?mm.split(';')[0].replace('video/','').replace('audio/',''):'알 수 없음')+(ao?' (소리 파일)':''); }
  $('exMode').onchange=upd; $('exFmt').onchange=upd; upd();
  $('exCancel').onclick=function(){ if(exporting){ abortExport(); $('exMsg').textContent='멈췄어요'; $('exGo').disabled=false; $('exGo').textContent='시작'; $('exCancel').textContent='닫기'; $('exBar').style.width='0'; return; } box.hidden=true; };
  $('exGo').onclick=startExport;
};
function exRange(){ var v=$('exRange')?$('exRange').value:'all', tot=total(), a=0, b=tot; if(v==='cur'){ a=Math.min(t,tot-.1); } else if(v==='sel'){ var c=curClip(); if(c){ a=c.start; b=endOf(c); } } return [Math.max(0,a),Math.min(tot,b)]; }
function startExport(){
  var RG=exRange(); if(RG[1]-RG[0]<.1){ toast('내보낼 구간이 너무 짧아요'); return; }
  if($('exMode').value==='g'){ startGif(RG); return; }
  pause(); ensureAudio(); var ao=$('exMode').value==='a', q=ao?1:+$('exQ').value, a=AR[proj.ar], prevMon=monitor, fps=+$('exFps').value||30, brm=+$('exBr').value||1; setMonitor(false);
  var mime=pickMime($('exFmt').value,ao), chunks=[], as=streamDest.stream.getAudioTracks(), ms, rec;
  if(!ao){ cv.width=Math.round(a[0]*q); cv.height=Math.round(a[1]*q); var vs=cv.captureStream(fps); ms=new MediaStream(vs.getVideoTracks().concat(as)); } else ms=new MediaStream(as);
  var opt={}; if(mime) opt.mimeType=mime; if(!ao) opt.videoBitsPerSecond=Math.round(5000000*q*q*brm*(fps/30)); else opt.audioBitsPerSecond=192000;
  try{ rec=new MediaRecorder(ms,opt); }catch(e){ setMonitor(prevMon); sizeCanvas(); toast('녹화를 시작하지 못했어요'); return; }
  rec.ondataavailable=function(e){ if(e.data&&e.data.size) chunks.push(e.data); };
  exporting={from:RG[0],to:RG[1],rec:rec,chunks:chunks,mime:rec.mimeType||mime||(ao?'audio/webm':'video/webm'),prevMon:prevMon,q:q,canceled:false,ao:ao};
  rec.onstop=function(){ var ex=exporting; exporting=null; sizeCanvas(); setMonitor(ex.prevMon); $('exGo').disabled=false; $('exCancel').textContent='닫기'; if(ex.canceled){ return; } var blob=new Blob(ex.chunks,{type:ex.mime}), ext=ex.ao?(/mp4/.test(ex.mime)?'m4a':'webm'):(/mp4/.test(ex.mime)?'mp4':'webm'); dl((proj.name||'video')+'.'+ext,blob); $('exMsg').textContent='완성! '+ext+' 파일을 받았어요 ('+(blob.size/1048576).toFixed(1)+'MB)'; $('exBar').style.width='100%'; $('exGo').textContent='다시 만들기'; };
  $('exGo').disabled=true; $('exCancel').textContent='중단'; $('exMsg').textContent='녹화 중…'; rec.start(500); t=RG[0]; syncMedia(t,false);
  setTimeout(function(){ play(); },300);
  var tk=setInterval(function(){ if(!exporting){ clearInterval(tk); return; } if(playing&&!exporting.held&&performance.now()-lastTick>1000/fps*1.5) tick(); },Math.max(10,Math.floor(1000/fps)));
  var tot=RG[1]-RG[0], iv=setInterval(function(){ if(!exporting){ clearInterval(iv); return; } if(exporting.held) return; $('exBar').style.width=Math.min(99,(t-RG[0])/tot*100)+'%'; $('exMsg').textContent='녹화 중… '+tcs(Math.max(0,t-RG[0]))+' / '+tcs(tot); },200);
}
/* the tab was hidden while recording (another tab, an app switch, the screen turned off): browsers stop drawing then, so the video
   would freeze on one subtitle. Hold the recording and the timeline, and carry on from the same spot when the page is back */
document.addEventListener('visibilitychange',function(){ var ex=exporting; if(!ex||ex.ao||ex.rec.state==='inactive') return;
  if(document.hidden){ if(!playing) return; ex.held=true; try{ ex.rec.pause(); }catch(e){} playing=false; Object.keys(elems).forEach(function(id){ try{ elems[id].pause(); }catch(e){} });
    $('exMsg').textContent='탭이 가려져서 녹화를 잠깐 멈췄어요. 이 탭으로 돌아오면 이어서 녹화해요'; }
  else if(ex.held){ ex.held=false; syncMedia(t,false); setTimeout(function(){ if(exporting!==ex) return; try{ ex.rec.resume(); }catch(e){} playing=true; t0=t; wall0=performance.now(); },200); } });
function finishExport(){ var ex=exporting; if(!ex||ex.rec.state==='inactive') return; setTimeout(function(){ try{ ex.rec.stop(); }catch(e){} },400); }
function abortExport(){ var ex=exporting; if(!ex) return; ex.canceled=true; pause(); try{ ex.rec.stop(); }catch(e){} }

/* ---------- misc ---------- */
$('bUndo').onclick=undo; $('bRedo').onclick=redo;
$('dname').addEventListener('change',function(){ proj.name=this.value||'이름 없는 영상'; commit(); });
document.addEventListener('keydown',function(e){ var tg=e.target.tagName; if(tg==='INPUT'||tg==='TEXTAREA'||tg==='SELECT') return; var ctrl=e.ctrlKey||e.metaKey, k=e.key.toLowerCase();
  if(ctrl&&k==='z'){ e.preventDefault(); if(e.shiftKey) redo(); else undo(); return; } if(ctrl&&k==='y'){ e.preventDefault(); redo(); return; }
  if(ctrl&&k==='a'){ e.preventDefault(); msel={}; proj.clips.forEach(function(o){ msel[o.id]=true; }); if(proj.clips.length) sel=proj.clips[proj.clips.length-1].id; drawTl(); panel(); return; }
  if(ctrl&&k==='d'){ e.preventDefault(); $('bDup').click(); return; }
  if(ctrl&&(k==='c'||k==='x')){ var Lc=selList(); if(Lc.length){ e.preventDefault(); clipBoard=JSON.parse(JSON.stringify(Lc)); toast(Lc.length+'개 클립을 '+(k==='x'?'잘라 두었어요':'복사했어요')); if(k==='x') del(false); } return; }
  if(ctrl&&k==='v'){ e.preventDefault(); pasteClips(); return; }
  if(e.key==='Home'){ e.preventDefault(); seek(0); return; } if(e.key==='End'){ e.preventDefault(); seek(total()); return; }
  if(e.key==='Escape'){ sel=null; msel={}; drawTl(); panel(); return; }
  if(k===' '){ e.preventDefault(); $('bPlay').click(); return; } if(k==='s'&&!ctrl){ split(); return; }
  if(e.key==='Delete'){ e.preventDefault(); del(e.shiftKey); return; }
  if(e.key===','&&!ctrl){ e.preventDefault(); seek(t-1/30); return; } if(e.key==='.'&&!ctrl){ e.preventDefault(); seek(t+1/30); return; }
  if(e.key==='ArrowUp'){ e.preventDefault(); jumpEdit(-1); return; } if(e.key==='ArrowDown'){ e.preventDefault(); jumpEdit(1); return; }
  if(e.key==='ArrowLeft'){ e.preventDefault(); seek(t-(e.shiftKey?1:.1)); return; } if(e.key==='ArrowRight'){ e.preventDefault(); seek(t+(e.shiftKey?1:.1)); return; } });
/* the shared shortcut window (? or Ctrl+/, ../ff-a11y.js): the same keys as the handler above */
if(window.FFKeys) FFKeys.set(['재생과 이동',['스페이스','재생 · 멈춤'],['← →','0.1초 이동 (Shift: 1초)'],[', .','한 프레임씩'],['↑ ↓','이전 · 다음 편집점'],['Home · End','처음 · 끝으로'],
  '편집',['Ctrl+Z · Ctrl+Shift+Z · Ctrl+Y','되돌리기 · 다시 하기'],['Ctrl+C · Ctrl+X · Ctrl+V','클립 복사 · 잘라내기 · 붙이기'],['Ctrl+D','클립 복제'],['Ctrl+A','클립 모두 고르기'],['S','재생 위치에서 자르기'],['Delete','고른 클립 지우기 (Shift: 빈자리 없이 당겨 지우기)'],['Esc','고르기 해제'],['? · Ctrl+/','이 단축키 목록']]);
window.addEventListener('beforeunload',function(){ if(!window.__ffSwitching) persist(); });
(function init(){
  var s=null; try{ s=localStorage.getItem(KEY); }catch(e){}
  if(s){ try{ loadSnap(s); }catch(e){} }
  sizeCanvas(); hist=[snap()]; hi=0; drawTl(); drawBin(); panel();
  var FS=FFFile.store({tool:'video',def:'이름 없는 영상',read:function(){ try{ return localStorage.getItem(KEY); }catch(e){ return null; } },write:function(r){ try{ localStorage.setItem(KEY,r); }catch(e){} },clear:function(){ try{ localStorage.removeItem(KEY); }catch(e){} },getName:function(){ return proj.name; },setName:function(n){ proj.name=n; $('dname').value=n; commit(); },flush:function(){ persist(); }});
  FS.applyName();
  $('fileBtn').onclick=function(){ FFFile.open({items:FS.items,onOpen:FS.onOpen,onNew:FS.onNew,onRename:FS.onRename,onDup:FS.onDup,onDel:FS.onDel,trash:FS.trash,actions:[{label:'영상·사진·소리 넣기',sub:'내 컴퓨터의 파일',run:function(){ $('fileIn').click(); }},{label:'프로젝트 파일 열기',sub:'.fryvideo',run:function(){ $('projIn').click(); }},{label:'프로젝트 파일 저장',sub:'.json 으로 받아요',run:function(){ saveProjectFile(); }}]}); };
  restoreMedia().then(function(){ Object.keys(media).forEach(function(k){ ensurePeaks(media[k]); }); drawTl(); drawBin(); requestAnimationFrame(loop); });
  window.FVIDEO={eqs:function(){ return eqs; },audio:function(){ return {actx:actx,master:master}; },proj:proj,media:media,addFiles:addFiles,addClipFromMedia:addClipFromMedia,render:render,seek:seek,split:split,sceneCut:sceneCut,ensureStrip:ensureStrip,bbs:bbs,stabilize:stabilize,stabAt:stabAt,fxState:function(){ return fxs; },audio:function(){ return {actx:actx,master:master}; },tfAt:tfAt,silenceCut:silenceCut,selClick:selClick,getMsel:function(){ return msel; },wantAt:wantAt,lzwGif:lzwGif,volAt:volAt,zoomTo:zoomTo,pxsNow:function(){ return pxs; },duckK:duckK,parseSubFile:parseSubFile,exportSubs:exportSubs,get t(){ return t; }};
})();
/* start hint (empty project: no files, no clips) */
window.addEventListener('load',function(){ if(window.FFStartHint) FFStartHint({id:'video',isEmpty:function(){ return !proj.clips.length&&!proj.media.length; },
  buttons:[['영상·사진·소리 넣기',function(){ $('bAdd').click(); },['Add video, photos or sound','Añadir vídeo, fotos o sonido','Ajouter une vidéo, des photos ou du son','Video, Fotos oder Ton hinzufügen','動画・写真・音を入れる','添加视频、照片或声音','Adicionar vídeo, fotos ou som','Добавить видео, фото или звук','Video, fotoğraf veya ses ekle','Add video, photos or sound','영상·사진·소리 넣기','Aggiungi video, foto o audio','Dodaj wideo, zdjęcia lub dźwięk','أضف فيديو أو صورًا أو صوتًا']],['글자·제목 넣기',function(){ var b=document.querySelector('#ptabs button[data-p="ins"]'); if(b) b.click(); },['Add text or a title','Añadir texto o un título','Ajouter du texte ou un titre','Text oder Titel hinzufügen','文字・タイトルを入れる','添加文字或标题','Adicionar texto ou um título','Добавить текст или заголовок','Yazı veya başlık ekle','Add text or a title','글자·제목 넣기','Aggiungi testo o un titolo','Dodaj tekst lub tytuł','أضف نصًا أو عنوانًا']]]}); });
})();
