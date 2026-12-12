// node trash.test.js : the 휴지통 of the 파일 window (FFTrash in ffile.js)
const TR=require('./ffile.js'); let ok=0,bad=0; function t(n,c){ if(c) ok++; else { bad++; console.log('FAIL',n); } }
function mk(max){ const o={}; const used=()=>Object.keys(o).reduce((n,k)=>n+o[k].length,0);
  return {o, get length(){ return Object.keys(o).length; }, key:i=>Object.keys(o)[i]??null, getItem:k=>k in o?o[k]:null,
    setItem(k,v){ v=String(v); if(max&&used()-(o[k]||'').length+v.length>max){ const e=new Error('full'); e.name='QuotaExceededError'; throw e; } o[k]=v; }, removeItem(k){ delete o[k]; } }; }
const DAY=864e5, now=Date.UTC(2026,11,12);
// move: out of the document keys, into the trash, back with restore
let st=mk(); st.setItem('ffdocs.doc.a','hello'); st.setItem('ffdocs.doc.b','keep');
let id=TR.move('docs','Doc A',['ffdocs.doc.a','ffdocs.doc.zz'],{id:'a',name:'Doc A'},st,now);
t('move returns id',!!id); t('original gone',st.getItem('ffdocs.doc.a')===null); t('other kept',st.getItem('ffdocs.doc.b')==='keep');
let l=TR.list('docs',st,now); t('listed',l.length===1&&l[0].name==='Doc A'&&l[0].left===30&&l[0].n>5); t('other tool empty',TR.list('sheet',st,now).length===0);
t('size counts trash',TR.size(st)>=5);
let got=null; t('restore',TR.restore(id,m=>{ got=m; },st)); t('restored value',st.getItem('ffdocs.doc.a')==='hello'); t('meta to fix',got&&got.id==='a');
t('trash empty after restore',TR.list('docs',st,now).length===0&&!Object.keys(st.o).some(k=>k.startsWith('fftrash.')));
// fix says no: stays in the trash, original not written
id=TR.move('docs','Doc A',['ffdocs.doc.a'],{id:'a'},st,now);
t('fix false keeps it',!TR.restore(id,()=>false,st)&&st.getItem('ffdocs.doc.a')===null&&TR.list('docs',st,now).length===1);
// 30 days: purged
st=mk(); TR.put('code','old',{'ffpy.file.x':'x'},{id:'x'},now-31*DAY,st); TR.put('code','new',{'ffpy.file.y':'y'},{id:'y'},now-29*DAY,st);
l=TR.list('code',st,now); t('older than 30 days purged',l.length===1&&l[0].name==='new'&&l[0].left===1); t('purged keys gone',Object.keys(st.o).filter(k=>k.startsWith('fftrash.')&&k!=='fftrash.ix').length===2);
// a lost index entry (another tab wrote the list) is found again
st.removeItem('fftrash.ix'); l=TR.list('code',st,now); t('rebuilt from .m',l.length===1&&l[0].name==='new');
// drop and empty
st=mk(); const a=TR.put('docs','a',{k1:'1'},null,now,st), b=TR.put('docs','b',{k2:'2'},null,now,st); TR.put('sheet','c',{k3:'3'},null,now,st);
TR.drop(a,st); t('drop one',TR.list('docs',st,now).length===1); TR.empty('docs',st); t('empty tool',TR.list('docs',st,now).length===0&&TR.list('sheet',st,now).length===1);
// full storage: move takes the room the file had, so it works when the copy fits; when it cannot, nothing is lost
st=mk(520); st.setItem('doc','x'.repeat(300)); id=TR.move('docs','big',['doc'],{id:'d'},st,now);
t('move when nearly full',!!id&&st.getItem('doc')===null);
st=mk(310); st.setItem('doc','x'.repeat(300)); id=TR.move('docs','big',['doc'],{id:'d'},st,now);
t('no room: kept',id===null&&st.getItem('doc')==='x'.repeat(300)&&!Object.keys(st.o).some(k=>k.startsWith('fftrash.')));
console.log(ok+' passed'+(bad?', '+bad+' FAILED':'')); process.exit(bad?1:0);
