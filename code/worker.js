/* Fry Python worker: runs Python (Pyodide) away from the page so a long loop never freezes it; 멈추기 ends the worker.
   Messages in:  {run:{code, stdin:[lines], id}}
   Messages out: {ready}, {loading:text}, {out:text, err:bool}, {turtle:json}, {plot:json}, {image:dataURL}, {pkgFail:{net:[names], pip:[names]}}, {done:{id, ok, error, line}}
   Packages: every import that Pyodide ships is loaded before the run; other imports are tried from PyPI with micropip (pure-Python wheels).
   matplotlib: the small page copy (lib/matplotlib, drawn by the page) unless the program needs more, then the real one (pictures). */
var PY='https://cdn.jsdelivr.net/pyodide/v0.27.7/full/';
var py=null, booting=null, LIB=['turtle.py','fry_run.py','matplotlib/__init__.py','matplotlib/pyplot.py'], PIP={sklearn:'scikit-learn',skimage:'scikit-image',PIL:'pillow',cv2:'opencv-python',yaml:'pyyaml',bs4:'beautifulsoup4',dateutil:'python-dateutil',attr:'attrs',Crypto:'pycryptodome',docx:'python-docx',pptx:'python-pptx',dotenv:'python-dotenv'}, pipBad={};
function post(m){ self.postMessage(m); }
function boot(){
  if(booting) return booting;
  booting=(async function(){
    post({loading:'파이썬을 불러오는 중…'});
    importScripts(PY+'pyodide.js');
    py=await loadPyodide({indexURL:PY});
    py.FS.mkdirTree('/fry'); py.FS.mkdirTree('/fryplt/matplotlib');
    var v=self.location.search||'';
    for(var i=0;i<LIB.length;i++){ var r=await fetch('lib/'+LIB[i]+v); py.FS.writeFile((/^matplotlib\//.test(LIB[i])?'/fryplt/':'/fry/')+LIB[i],await r.text()); }
    py.registerJsModule('_fry',{
      turtle:function(j){ post({turtle:j}); },
      plot:function(j){ post({plot:j}); },
      image:function(u){ post({image:String(u)}); }
    });
    py.runPython("import sys, builtins\nsys.path.insert(0,'/fry')\nsys.path.insert(0,'/fryplt')\n"+
      "def _fry_input(prompt=''):\n"+
      "    v=sys.stdin.readline()\n"+
      "    if not v: raise EOFError('입력값이 모자라요. 아래 \"입력값\" 칸에 한 줄에 하나씩 적어 주세요.')\n"+
      "    v=v.rstrip('\\n')\n"+
      "    print(str(prompt)+v)\n"+
      "    return v\n"+
      "builtins.input=_fry_input\n");
    post({ready:true});
  })();
  return booting;
}
var outBuf='', errBuf='', outT=null;
function flushOut(){ if(outBuf){ post({out:outBuf}); outBuf=''; } if(errBuf){ post({out:errBuf, err:true}); errBuf=''; } outT=null; }
function queue(){ if(!outT) outT=setTimeout(flushOut,40); }
/* load what the program imports: Pyodide's own packages first, then PyPI (micropip); real matplotlib when the page copy is not enough */
function toList(p){ try{ var a=p.toJs(); if(p.destroy) p.destroy(); return Array.prototype.slice.call(a).map(String); }catch(x){ return []; } }
async function prepare(code){
  var fr=py.pyimport('fry_run'), imports=[], real=false, seen={};
  try{ imports=toList(py.pyodide_py.code.find_imports(code)); }catch(x){}
  imports=imports.map(function(n){ return n.split('.')[0]; }).filter(function(n){ return n&&!seen[n]&&(seen[n]=1); });
  try{ real=!!fr.need_real(code); }catch(x){}
  fr.use(real);
  if(real&&!seen.matplotlib) imports.push('matplotlib');   // pandas .plot() and seaborn draw with it
  var miss=toList(fr.missing(imports));
  if(!miss.length){ if(real) setupReal(fr); return; }
  var map=py._api&&py._api._import_name_to_package_name, ship=function(n){ return !map||!map.has||map.has(n); }, quiet={messageCallback:function(){},errorCallback:function(){}}, net=[], bad=[];
  post({loading:miss.join(', ')+' 불러오는 중…'});
  try{ await py.loadPackagesFromImports(miss.filter(ship).map(function(n){ return 'import '+n; }).join('\n'),quiet); }catch(x){}
  var rest=toList(fr.missing(miss));
  if(map&&map.has) net=rest.filter(function(n){ return map.has(n); });   // Pyodide has it but it did not download
  rest=rest.filter(function(n){ return net.indexOf(n)<0&&n!=='matplotlib'; });
  if(rest.length){   // not in Pyodide: try PyPI (pure-Python wheels only)
    try{ await py.loadPackage('micropip',quiet); var mp=py.pyimport('micropip');
      for(var i=0;i<rest.length;i++){ var n=rest[i];
        if(pipBad[n]){ bad.push(n); continue; }
        try{ await mp.install(PIP[n]||n); }catch(x){ pipBad[n]=1; bad.push(n); } } }
    catch(x){ bad=rest; }
  }
  post({loading:''});
  if(net.length||bad.length) post({pkgFail:{net:net, pip:bad}});
  if(real) setupReal(fr);
}
function setupReal(fr){ try{ fr.setup_real(); }catch(x){ fr.use(false); } }   // no real matplotlib: the page copy still draws the simple graphs
self.onmessage=async function(e){
  var m=e.data||{};
  if(m.boot){ try{ await boot(); }catch(err){ post({fail:String(err&&err.message||err)}); } return; }
  if(!m.run) return;
  try{ await boot(); }catch(err){ post({fail:String(err&&err.message||err)}); return; }
  var stdin=(m.run.stdin||[]).slice(), id=m.run.id, code=m.run.code;
  py.setStdout({batched:function(s){ outBuf+=s+'\n'; if(outBuf.length>20000) flushOut(); else queue(); }});
  py.setStderr({batched:function(s){ errBuf+=s+'\n'; queue(); }});
  py.setStdin({stdin:function(){ if(!stdin.length){ post({needInput:true}); return null; } return stdin.shift(); }, autoEOF:true});
  try{
    await prepare(code);
    py.globals.set('__fry_src',code);
    await py.runPythonAsync(
      "import sys\n"+
      "for _k in [k for k in list(sys.modules) if k=='turtle']: del sys.modules[_k]\n"+  // fresh drawing state each run (matplotlib: fry_run.use)
      "import linecache\n"+
      "linecache.cache['<코드>']=(len(__fry_src),None,[l+'\\n' for l in __fry_src.split('\\n')],'<코드>')\n"+
      "__fry_g={'__name__':'__main__'}\n"+
      "try:\n"+
      "    exec(compile(__fry_src,'<코드>','exec'),__fry_g)\n"+
      "finally:\n"+
      "    for _k in ('turtle','matplotlib.pyplot'):\n"+
      "        if _k in sys.modules: sys.modules[_k]._flush()\n");
    flushOut(); post({done:{id:id, ok:true}});
  }catch(err){
    flushOut(); var msg=String(err&&err.message||err), lines=msg.replace(/\s+$/,'').split('\n'), keep=[], seen=false;
    // keep the user's part of the traceback: from the first "<코드>" frame on, without Pyodide's own frames
    for(var i=0;i<lines.length;i++){ var L=lines[i];
      if(/^\s*File "<코드>"/.test(L)) seen=true;
      if(!seen) continue;
      if(/^\s*File "/.test(L)&&!/<코드>/.test(L)){ if(lines[i+1]&&/^\s{4}/.test(lines[i+1])&&!/^\s*File "/.test(lines[i+1])) i++; continue; }
      keep.push(L); }
    var last=lines[lines.length-1]||msg, ln=null, mm, re=/File "<코드>", line (\d+)/g;
    while((mm=re.exec(msg))) ln=+mm[1];
    var shown=seen?'Traceback (most recent call last):\n'+keep.join('\n'):last;
    post({done:{id:id, ok:false, error:shown, last:last, line:ln}});
  }
};
