/* Fry Score — boot */
(function () {
  'use strict';
  const FS = window.FS;
  function boot() {
    FS.ui.init();
    let S = null;
    try { S = FS.io.loadAutosave(); } catch (e) { S = null; }
    FS.ui.reset(S || FS.newScore('lead'));
    if (FS.ui.fileApply) FS.ui.fileApply();
    FS.ui.fit();
    let rz = 0, wasNarrow = document.getElementById('desk').clientWidth < 700;
    window.addEventListener('resize', () => { clearTimeout(rz); rz = setTimeout(() => { const n = document.getElementById('desk').clientWidth < 700; if (n !== wasNarrow) { wasNarrow = n; FS.ui.fit(); } }, 200); });
    window.FSCORE = { app: FS.app, FS };
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})();
/* start hint (empty score: no notes in any part) */
window.addEventListener('load',function(){ if(window.FFStartHint) FFStartHint({id:'score',isEmpty:function(){ var S=window.FS&&window.FS.app&&window.FS.app.score; return !!S&&!S.parts.some(function(P){ return P.m.some(function(V){ return V.some(function(E){ return E.some(function(e){ return e.p&&e.p.length; }); }); }); }); },
  buttons:[['파일 열기 (MIDI·MusicXML)',function(){ document.getElementById('fileIn').click(); },['Open a file (MIDI, MusicXML)','Abrir un archivo (MIDI, MusicXML)','Ouvrir un fichier (MIDI, MusicXML)','Datei öffnen (MIDI, MusicXML)','ファイルを開く（MIDI・MusicXML）','打开文件（MIDI、MusicXML）','Abrir um arquivo (MIDI, MusicXML)','Открыть файл (MIDI, MusicXML)','Dosya aç (MIDI, MusicXML)','Open a file (MIDI, MusicXML)','파일 열기 (MIDI·MusicXML)','Apri un file (MIDI, MusicXML)','Otwórz plik (MIDI, MusicXML)','افتح ملفًا (MIDI، MusicXML)']],['예시 곡·AI로 시작',function(){ var b=document.querySelector('#ptabs button[data-p="text"]'); if(b) b.click(); },['Start from an example song or AI','Empezar con una canción de ejemplo o con IA','Commencer avec un morceau d’exemple ou l’IA','Mit einem Beispielsong oder KI beginnen','サンプル曲やAIで始める','从示例曲或 AI 开始','Começar com uma música de exemplo ou IA','Начать с примера или с помощью ИИ','Örnek şarkıyla veya yapay zekâyla başla','Start from an example song or AI','예시 곡·AI로 시작','Inizia da un brano d’esempio o con l’IA','Zacznij od przykładowego utworu lub AI','ابدأ بمقطوعة مثال أو بالذكاء الاصطناعي']]]}); });
