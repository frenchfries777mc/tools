/* FFFile: the one "파일" window every Tool uses (same button, same window, same rows).
   FFFile.BTN        the top-bar button markup (same in every tool)
   FFFile.open(o)    o = {items:()=>[{id,name,sub,current}], onOpen, onNew, onRename, onDup, onDel,
                          actions:[{label,sub,run,danger}], foot:[{label,run}], title, newLabel, empty,
                          trash:{tool, restore(meta)}}   (trash: the tool's onDel moves files to FFTrash (above); the window then has a 휴지통 view)
   (the window shows how much of the server storage is used (FFSrv in ../serverstore.js), the 휴지통 included)
   (the window also shows the shared 보기 설정 row from ff-a11y.js: text size, high contrast, shortcuts)
   FFFile.store(o)   saves several projects for a tool that keeps one working project in a single storage key:
                          o = {key, read(), write(raw), clear(), getName(), setName(n), flush(), def, tool}
                     returns {items, onOpen, onNew, onRename, onDup, onDel, applyName, adopt(name)}  (pass them to open()); adopt makes a new file current without a reload */
/* FFTrash (also FFFile.trash): the 휴지통. A file deleted from a 파일 window stays here for 30 days, then it is removed by itself.
   It is kept in the same storage as the documents (on the server through ../serverstore.js), so it counts in the server storage use
   that the 파일 window shows, and emptying it frees that space. Each deleted file is self-describing:
     fftrash.<id>.<n>  the value of the n-th storage key the file had (its document)
     fftrash.<id>.m    {tool,name,t,k:[the original keys],meta}  (meta: what the tool needs to put the file back in its list, e.g. its list entry)
     fftrash.ix        [{id,tool,name,t,n}]  a quick list; rebuilt from the .m keys if another tab lost an entry
   move(tool,name,keys,meta)  takes the keys out of storage and into the trash (nothing is lost when that fails: the keys go back, null is returned)
   put(tool,name,vals,meta)   puts values that are already gone (e.g. a list entry kept inline) in the trash
   restore(id,fix)            writes the keys back, then fix(meta) puts the file back in the tool's own list (return false to undo)
   list(tool) · drop(id) · empty(tool) · size() · purge()     Works in Node too (module.exports, storage passed in) for the tests. */
(function(root){
  'use strict';
  var KEEP=30*864e5, IX='fftrash.ix', PRE='fftrash.';
  function S(st){ if(st) return st; try{ return root.localStorage||null; }catch(e){ return null; } }
  function K(id,i){ return PRE+id+'.'+i; }
  function J(s){ try{ return JSON.parse(s); }catch(e){ return null; } }
  function ix(st){ var a=J(st.getItem(IX)); return Array.isArray(a)?a.filter(function(e){ return e&&e.id&&e.tool; }):[]; }
  function wix(st,a){ if(a.length) st.setItem(IX,JSON.stringify(a)); else st.removeItem(IX); }
  function srv(){ var s=root.FFSrv; return s&&s.up&&s.pending?s:null; }
  /* on the server: send now and make sure every key really got there */
  function settle(keys){ var s=srv(); if(!s) return true; try{ s.flush(); }catch(e){} return !keys.some(function(k){ return s.pending(k); }); }
  function uid(){ return Date.now().toString(36)+Math.random().toString(36).slice(2,7); }
  function keysOf(st,pre){ var a=[]; try{ for(var i=0;i<st.length;i++){ var k=st.key(i); if(k&&k.indexOf(pre)===0) a.push(k); } }catch(e){} return a; }
  function len(st,k){ var s=srv(); if(s&&s.route&&s.route.test(k)) return s.size(k); try{ var v=st.getItem(k); return v==null?0:v.length; }catch(e){ return 0; } }
  function put(tool,name,vals,meta,t,st,now){
    st=S(st); if(!st) return null; vals=vals||{};
    var id=uid(), ks=Object.keys(vals).filter(function(k){ return vals[k]!=null; }), done=[], n=0, when=t||now||Date.now();
    try{
      ks.forEach(function(k,i){ var v=String(vals[k]); st.setItem(K(id,i),v); done.push(K(id,i)); n+=v.length; });
      var m=JSON.stringify({tool:tool,name:String(name||''),t:when,k:ks,meta:meta==null?null:meta}); st.setItem(K(id,'m'),m); done.push(K(id,'m')); n+=m.length;
      var a=ix(st).filter(function(e){ return e.id!==id; }); a.unshift({id:id,tool:tool,name:String(name||''),t:when,n:n}); wix(st,a);
      if(!settle(done.concat([IX]))) throw new Error('not saved');
      return id;
    }catch(e){ done.forEach(function(k){ try{ st.removeItem(k); }catch(x){} }); try{ wix(st,ix(st).filter(function(x){ return x.id!==id; })); }catch(x){} return null; }
  }
  function move(tool,name,keys,meta,st,now){
    st=S(st); if(!st) return null; var vals={};
    (keys||[]).forEach(function(k){ var v=null; try{ v=st.getItem(k); }catch(e){} if(v!=null) vals[k]=v; });
    Object.keys(vals).forEach(function(k){ try{ st.removeItem(k); }catch(e){} });   // out first, so the copy never needs more room than the file had
    var id=put(tool,name,vals,meta,null,st,now);
    if(!id) Object.keys(vals).forEach(function(k){ try{ st.setItem(k,vals[k]); }catch(e){} });
    return id;
  }
  function head(st,id){ var h=J(st.getItem(K(id,'m'))); return h&&Array.isArray(h.k)?h:null; }
  function drop(id,st){ st=S(st); if(!st) return; keysOf(st,PRE+id+'.').forEach(function(k){ try{ st.removeItem(k); }catch(e){} }); try{ wix(st,ix(st).filter(function(e){ return e.id!==id; })); }catch(e){} }
  function restore(id,fix,st){
    st=S(st); if(!st) return false; var h=head(st,id); if(!h){ drop(id,st); return false; }
    var vals={}, ok=true; h.k.forEach(function(k,i){ var v=st.getItem(K(id,i)); if(v==null) ok=false; else vals[k]=v; }); if(!ok) return false;
    drop(id,st);   // out of the trash first (frees the room), then back where it was
    var wrote=[];
    try{ h.k.forEach(function(k){ st.setItem(k,vals[k]); wrote.push(k); });
      if(fix&&fix(h.meta,h)===false) throw new Error('fix');
      if(!settle(wrote)) throw new Error('not saved');
      return true;
    }catch(e){ wrote.forEach(function(k){ try{ st.removeItem(k); }catch(x){} }); put(h.tool,h.name,vals,h.meta,h.t,st); return false; }
  }
  /* removes what is older than 30 days, and lists again what another tab dropped from the quick list */
  function purge(st,now){
    st=S(st); if(!st) return; now=now||Date.now(); var a=ix(st), have={}, changed=false;
    a.forEach(function(e){ have[e.id]=1; });
    keysOf(st,PRE).forEach(function(k){ var m=/^fftrash\.([A-Za-z0-9_-]+)\.m$/.exec(k); if(!m||have[m[1]]) return; var h=head(st,m[1]); if(!h) return;
      var n=0; keysOf(st,PRE+m[1]+'.').forEach(function(x){ n+=len(st,x); }); a.push({id:m[1],tool:h.tool,name:h.name,t:+h.t||now,n:n}); have[m[1]]=1; changed=true; });
    if(changed) try{ wix(st,a); }catch(e){}
    a.filter(function(e){ return now-e.t>KEEP; }).forEach(function(e){ drop(e.id,st); });
  }
  function list(tool,st,now){ st=S(st); if(!st) return []; now=now||Date.now(); purge(st,now);
    return ix(st).filter(function(e){ return !tool||e.tool===tool; }).sort(function(a,b){ return b.t-a.t; })
      .map(function(e){ return {id:e.id,tool:e.tool,name:e.name,t:e.t,n:e.n||0,left:Math.max(0,Math.ceil((e.t+KEEP-now)/864e5))}; }); }
  function empty(tool,st){ st=S(st); if(!st) return; ix(st).filter(function(e){ return !tool||e.tool===tool; }).forEach(function(e){ drop(e.id,st); }); }
  function size(st){ st=S(st); if(!st) return 0; var n=0; keysOf(st,PRE).forEach(function(k){ n+=len(st,k); }); return n; }
  var api={put:put,move:move,restore:restore,drop:drop,purge:purge,list:list,empty:empty,size:size,KEEP:KEEP};
  if(typeof module!=='undefined'&&module.exports){ module.exports=api; return; }
  if(!root.FFTrash) root.FFTrash=api;
})(typeof window!=='undefined'?window:this);
(function(){
  if(typeof window==='undefined'||window.FFFile) return;
  var T=function(s){ return window.FFT&&FFT.T?FFT.T(s):s; };
  if(window.FFT&&FFT.add) FFT.add({
    "파일":["File"],"내 파일":["My files"],"＋ 새로 만들기":["＋ New"],"가져오기 · 내보내기":["Import · Export", "Importar · Exportar", "Importer · Exporter", "Importieren · Exportieren", "インポート · エクスポート", "导入 · 导出", "Importar · Exportar", "Импорт · Экспорт", "İçe aktar · Dışa aktar", "Import · Export", "가져오기 · 내보내기", "Importa · Esporta", "Importuj · Eksportuj", "استيراد · تصدير"],
    "아직 아무것도 없어요":["Nothing here yet", "Aún no hay nada", "Rien pour l'instant", "Noch nichts hier", "まだ何もありません", "这里还什么都没有", "Nada aqui ainda", "Пока ничего нет", "Henüz hiçbir şey yok", "Nothing here yet", "아직 아무것도 없어요", "Ancora niente qui", "Na razie nic tu nie ma", "لا يوجد شيء بعد"],"이름 바꾸기":["Rename"],"복사해서 하나 더":["Duplicate", "Duplicar", "Dupliquer", "Duplizieren", "複製してもう一つ", "复制一份", "Duplicar", "Дублировать", "Çoğalt", "Duplicate", "복사해서 하나 더", "Duplica", "Duplikuj", "تكرار"],"지우기":["Delete"],
    "저장":["Save"],"취소":["Cancel"],"닫기":["Close"],"이름 없음":["Untitled"],"복사본":["copy", "copia", "copie", "Kopie", "コピー", "副本", "cópia", "копия", "kopya", "copy", "복사본", "copia", "kopia", "نسخة"],"방금":["just now", "hace un momento", "à l'instant", "gerade eben", "たった今", "刚刚", "agora mesmo", "только что", "az önce", "just now", "방금", "proprio ora", "przed chwilą", "الآن"]
  });
  if(window.FFT&&FFT.add) FFT.add({
    "휴지통":["Trash","Papelera","Corbeille","Papierkorb","ゴミ箱","回收站","Lixeira","Корзина","Çöp kutusu","Trash","휴지통","Cestino","Kosz","سلة المحذوفات"],
    "휴지통 비우기":["Empty trash","Vaciar papelera","Vider la corbeille","Papierkorb leeren","ゴミ箱を空にする","清空回收站","Esvaziar lixeira","Очистить корзину","Çöp kutusunu boşalt","Empty trash","휴지통 비우기","Svuota cestino","Opróżnij kosz","إفراغ سلة المحذوفات"],
    "정말 비울까요?":["Empty it for good?","¿Vaciarla para siempre?","La vider définitivement ?","Endgültig leeren?","本当に空にしますか？","确定要清空吗？","Esvaziar de vez?","Очистить насовсем?","Tamamen boşaltılsın mı?","Empty it for good?","정말 비울까요?","Svuotarlo per sempre?","Opróżnić na zawsze?","هل تريد إفراغها نهائيًا؟"],
    "휴지통이 비어 있어요":["The trash is empty","La papelera está vacía","La corbeille est vide","Der Papierkorb ist leer","ゴミ箱は空です","回收站是空的","A lixeira está vazia","Корзина пуста","Çöp kutusu boş","The trash is empty","휴지통이 비어 있어요","Il cestino è vuoto","Kosz jest pusty","سلة المحذوفات فارغة"],
    "지운 파일은 30일 동안 여기 있다가 저절로 사라져요. 휴지통에 있는 파일도 서버 저장 공간을 쓰니, 비우면 그만큼 공간이 생겨요":["Deleted files stay here for 30 days, then disappear by themselves. Files in the trash still use server storage, so emptying it frees that space","Los archivos borrados se quedan aquí 30 días y luego desaparecen solos. Los archivos de la papelera siguen ocupando espacio en el servidor; al vaciarla se libera ese espacio","Les fichiers supprimés restent ici 30 jours, puis disparaissent d’eux-mêmes. Ceux de la corbeille occupent encore de l’espace sur le serveur : la vider libère cet espace","Gelöschte Dateien bleiben 30 Tage hier und verschwinden dann von selbst. Dateien im Papierkorb belegen weiter Serverspeicher – Leeren gibt diesen Platz frei","削除したファイルは30日間ここに残り、その後自動で消えます。ゴミ箱のファイルもサーバーの保存容量を使うので、空にするとその分の空きができます","删除的文件会在这里保留 30 天，之后自动消失。回收站里的文件也占用服务器存储空间，清空后即可腾出这部分空间","Os arquivos apagados ficam aqui por 30 dias e depois somem sozinhos. Os arquivos na lixeira ainda ocupam espaço no servidor; esvaziá-la libera esse espaço","Удалённые файлы хранятся здесь 30 дней, потом исчезают сами. Файлы в корзине тоже занимают место на сервере, поэтому её очистка освобождает это место","Silinen dosyalar 30 gün burada kalır, sonra kendiliğinden kaybolur. Çöp kutusundaki dosyalar da sunucu alanı kullanır; boşaltınca o kadar yer açılır","Deleted files stay here for 30 days, then disappear by themselves. Files in the trash still use server storage, so emptying it frees that space","지운 파일은 30일 동안 여기 있다가 저절로 사라져요. 휴지통에 있는 파일도 서버 저장 공간을 쓰니, 비우면 그만큼 공간이 생겨요","I file eliminati restano qui 30 giorni, poi spariscono da soli. Anche i file nel cestino occupano spazio sul server: svuotarlo libera quello spazio","Usunięte pliki zostają tu przez 30 dni, potem znikają same. Pliki w koszu nadal zajmują miejsce na serwerze, więc opróżnienie go zwalnia to miejsce","تبقى الملفات المحذوفة هنا 30 يومًا ثم تختفي تلقائيًا. ملفات السلة ما زالت تستخدم مساحة الخادم، لذا يحرّر إفراغها تلك المساحة"],
    "되살리기":["Restore","Restaurar","Restaurer","Wiederherstellen","元に戻す","恢复","Restaurar","Восстановить","Geri yükle","Restore","되살리기","Ripristina","Przywróć","استعادة"],
    "되살렸어요":["Restored","Restaurado","Restauré","Wiederhergestellt","元に戻しました","已恢复","Restaurado","Восстановлено","Geri yüklendi","Restored","되살렸어요","Ripristinato","Przywrócono","تمت الاستعادة"],
    "영구 삭제":["Delete forever","Borrar para siempre","Supprimer définitivement","Endgültig löschen","完全に削除","永久删除","Apagar de vez","Удалить навсегда","Kalıcı olarak sil","Delete forever","영구 삭제","Elimina per sempre","Usuń na zawsze","حذف نهائي"],
    "정말 지울까요?":["Delete for good?","¿Borrar para siempre?","Supprimer définitivement ?","Endgültig löschen?","本当に削除しますか？","确定要删除吗？","Apagar de vez?","Удалить насовсем?","Tamamen silinsin mi?","Delete for good?","정말 지울까요?","Eliminare per sempre?","Usunąć na zawsze?","هل تريد الحذف نهائيًا؟"],
    "{0}일 뒤 사라져요":["Gone in {0} days","Desaparece en {0} días","Disparaît dans {0} jours","Weg in {0} Tagen","{0}日後に消えます","{0} 天后消失","Some em {0} dias","Исчезнет через {0} дн.","{0} gün sonra silinir","Gone in {0} days","{0}일 뒤 사라져요","Sparisce tra {0} giorni","Zniknie za {0} dni","يختفي بعد {0} يوم"],
    "서버 저장 공간":["Server storage","Almacenamiento del servidor","Stockage sur le serveur","Serverspeicher","サーバーの保存容量","服务器存储空间","Armazenamento no servidor","Место на сервере","Sunucu depolama alanı","Server storage","서버 저장 공간","Spazio sul server","Miejsce na serwerze","مساحة تخزين الخادم"],
    "휴지통 {0} 포함":["incl. {0} in the trash","incl. {0} en la papelera","dont {0} dans la corbeille","inkl. {0} im Papierkorb","ゴミ箱の {0} を含む","含回收站 {0}","inclui {0} na lixeira","включая {0} в корзине","çöp kutusundaki {0} dahil","incl. {0} in the trash","휴지통 {0} 포함","incl. {0} nel cestino","w tym {0} w koszu","منها {0} في السلة"],
    "휴지통에 넣지 못해서 지우지 않았어요. 서버 연결을 확인하거나, 저장 공간이 꽉 찼다면 휴지통부터 비워 주세요":["Could not move it to the trash, so nothing was deleted. Check the server connection, or empty the trash first if storage is full","No se pudo mover a la papelera, así que no se borró nada. Revisa la conexión con el servidor o, si el espacio está lleno, vacía primero la papelera","Impossible de le mettre à la corbeille, rien n’a donc été supprimé. Vérifiez la connexion au serveur ou, si l’espace est plein, videz d’abord la corbeille","Konnte nicht in den Papierkorb verschoben werden, daher wurde nichts gelöscht. Prüfe die Serververbindung oder leere zuerst den Papierkorb, wenn der Speicher voll ist","ゴミ箱に移せなかったので削除していません。サーバーの接続を確認するか、容量がいっぱいなら先にゴミ箱を空にしてください","无法移到回收站，所以没有删除。请检查服务器连接；如果空间已满，请先清空回收站","Não foi possível mover para a lixeira, então nada foi apagado. Verifique a conexão com o servidor ou, se o espaço estiver cheio, esvazie a lixeira primeiro","Не удалось переместить в корзину, поэтому ничего не удалено. Проверь связь с сервером или, если место закончилось, сначала очисти корзину","Çöp kutusuna taşınamadığı için hiçbir şey silinmedi. Sunucu bağlantısını kontrol edin ya da alan doluysa önce çöp kutusunu boşaltın","Could not move it to the trash, so nothing was deleted. Check the server connection, or empty the trash first if storage is full","휴지통에 넣지 못해서 지우지 않았어요. 서버 연결을 확인하거나, 저장 공간이 꽉 찼다면 휴지통부터 비워 주세요","Impossibile spostarlo nel cestino, quindi non è stato eliminato nulla. Controlla la connessione al server o, se lo spazio è pieno, svuota prima il cestino","Nie udało się przenieść do kosza, więc nic nie usunięto. Sprawdź połączenie z serwerem albo, jeśli miejsce się skończyło, najpierw opróżnij kosz","تعذّر نقله إلى السلة، لذا لم يُحذف شيء. تحقّق من الاتصال بالخادم، أو أفرغ السلة أولًا إذا كانت المساحة ممتلئة"],
    "되살리지 못했어요. 서버 연결과 남은 저장 공간을 확인해 주세요":["Could not restore it. Check the server connection and the storage left","No se pudo restaurar. Revisa la conexión con el servidor y el espacio que queda","Restauration impossible. Vérifiez la connexion au serveur et l’espace restant","Wiederherstellen fehlgeschlagen. Prüfe die Serververbindung und den freien Speicher","元に戻せませんでした。サーバーの接続と残りの容量を確認してください","无法恢复。请检查服务器连接和剩余空间","Não foi possível restaurar. Verifique a conexão com o servidor e o espaço restante","Не удалось восстановить. Проверь связь с сервером и свободное место","Geri yüklenemedi. Sunucu bağlantısını ve kalan alanı kontrol edin","Could not restore it. Check the server connection and the storage left","되살리지 못했어요. 서버 연결과 남은 저장 공간을 확인해 주세요","Impossibile ripristinarlo. Controlla la connessione al server e lo spazio rimasto","Nie udało się przywrócić. Sprawdź połączenie z serwerem i wolne miejsce","تعذّرت الاستعادة. تحقّق من الاتصال بالخادم والمساحة المتبقية"]
  });
  if(window.FFT&&FFT.add) FFT.add({
    "모든 도구 파일":["All my files","Todos mis archivos","Tous mes fichiers","Alle meine Dateien","すべてのファイル","所有文件","Todos os meus arquivos","Все мои файлы","Tüm dosyalarım",null,null,"Tutti i miei file","Wszystkie moje pliki","كل ملفاتي"],
    "선택한 표를 Fry Docs로 보내기":["Send the selected table to Fry Docs","Enviar la tabla seleccionada a Fry Docs","Envoyer le tableau sélectionné vers Fry Docs","Ausgewählte Tabelle an Fry Docs senden","選択した表を Fry Docs に送る","将所选表格发送到 Fry Docs","Enviar a tabela selecionada para o Fry Docs","Отправить выбранную таблицу в Fry Docs","Seçili tabloyu Fry Docs'a gönder",null,null,"Invia la tabella selezionata a Fry Docs","Wyślij zaznaczoną tabelę do Fry Docs","إرسال الجدول المحدد إلى Fry Docs"],
    "그림을 Fry Slides로 보내기":["Send the drawing to Fry Slides","Enviar el dibujo a Fry Slides","Envoyer le dessin vers Fry Slides","Zeichnung an Fry Slides senden","絵を Fry Slides に送る","将图画发送到 Fry Slides","Enviar o desenho para o Fry Slides","Отправить рисунок в Fry Slides","Çizimi Fry Slides'a gönder",null,null,"Invia il disegno a Fry Slides","Wyślij rysunek do Fry Slides","إرسال الرسم إلى Fry Slides"],
    "그림을 Fry Docs로 보내기":["Send the drawing to Fry Docs","Enviar el dibujo a Fry Docs","Envoyer le dessin vers Fry Docs","Zeichnung an Fry Docs senden","絵を Fry Docs に送る","将图画发送到 Fry Docs","Enviar o desenho para o Fry Docs","Отправить рисунок в Fry Docs","Çizimi Fry Docs'a gönder",null,null,"Invia il disegno a Fry Docs","Wyślij rysunek do Fry Docs","إرسال الرسم إلى Fry Docs"],
    "표를 문서에 넣었어요":["The table is in your document","La tabla está en tu documento","Le tableau est dans votre document","Die Tabelle ist im Dokument","表を文書に入れました","表格已放入文档","A tabela está no documento","Таблица добавлена в документ","Tablo belgeye eklendi",null,null,"La tabella è nel documento","Tabela jest w dokumencie","تم إدراج الجدول في المستند"],
    "그림을 넣었어요":["The picture is in","El dibujo está dentro","Le dessin est inséré","Das Bild ist eingefügt","絵を入れました","图画已放入","O desenho foi inserido","Рисунок добавлен","Çizim eklendi",null,null,"Il disegno è inserito","Rysunek został wstawiony","تم إدراج الرسم"],
    "보낼 내용이 없어요":["There is nothing to send","No hay nada que enviar","Il n'y a rien à envoyer","Es gibt nichts zu senden","送る内容がありません","没有可发送的内容","Não há nada para enviar","Нечего отправлять","Gönderilecek bir şey yok",null,null,"Non c'è nulla da inviare","Nie ma nic do wysłania","لا يوجد ما يُرسل"],
    "너무 커서 보내지 못했어요":["It is too big to send","Es demasiado grande para enviarlo","C'est trop gros pour être envoyé","Zu groß zum Senden","大きすぎて送れませんでした","太大了，无法发送","Grande demais para enviar","Слишком большое для отправки","Göndermek için çok büyük",null,null,"È troppo grande per essere inviato","Za duże, aby wysłać","كبير جدًا للإرسال"],
    "열려는 파일을 찾지 못했어요":["Could not find that file","No se encontró ese archivo","Fichier introuvable","Datei nicht gefunden","そのファイルが見つかりません","找不到该文件","Arquivo não encontrado","Файл не найден","Dosya bulunamadı",null,null,"File non trovato","Nie znaleziono pliku","تعذر العثور على الملف"]
  });
  var css='.ffo{position:fixed;inset:0;z-index:9000;display:none;align-items:center;justify-content:center;padding:14px;background:rgba(0,0,0,.62)}'+
  '.ffo.open{display:flex}.ffd{background:var(--panel,var(--bg,#0f0f0f));color:var(--text,#eee);border:1px solid var(--fry,#d4af37);border-radius:16px;width:min(560px,100%);max-height:86vh;display:flex;flex-direction:column;box-shadow:0 30px 80px rgba(0,0,0,.55);font:14px/1.45 "Noto Sans KR",system-ui,sans-serif}'+
  '.ffd .ffh{display:flex;align-items:center;gap:10px;padding:12px 14px;border-bottom:2px solid var(--fry,#d4af37)}'+
  '.ffd .ffh h3{margin:0;flex:1;font:600 17px "Oswald","Noto Sans KR",sans-serif;letter-spacing:.02em;display:flex;align-items:center;gap:8px}'+
  '.ffd .ffh h3:before{content:"";width:5px;height:20px;background:var(--fry,#d4af37);border-radius:2px}'+
  '.ffd .ffx{background:none;border:0;color:var(--text,#eee);font-size:24px;line-height:1;cursor:pointer;padding:2px 8px}'+
  '.ffd .ffb{padding:12px 14px;overflow:auto;display:flex;flex-direction:column;gap:12px}'+
  '.ffd .ffl{display:flex;flex-direction:column;gap:6px}'+
  '.ffd .ffr{display:flex;align-items:center;gap:6px;border:1px solid var(--fry,#d4af37);border-radius:12px;padding:6px 8px 6px 12px;cursor:pointer}'+
  '.ffd .ffr:hover{background:color-mix(in srgb,var(--fry,#d4af37) 14%,transparent)}.ffd .ffr.cur{background:color-mix(in srgb,var(--fry,#d4af37) 24%,transparent)}'+
  '.ffd .ffr .nm{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-weight:600}.ffd .ffr .sb{color:var(--dim,#999);font-size:12px;white-space:nowrap}'+
  '.ffd .ffr .ib{background:none;border:0;color:var(--text,#eee);cursor:pointer;padding:5px 7px;border-radius:8px;font-size:15px;line-height:1;opacity:.8}.ffd .ffr .ib:hover{opacity:1;background:color-mix(in srgb,var(--fry,#d4af37) 22%,transparent)}'+
  '.ffd .ffr input{flex:1;min-width:0;background:var(--bg,#000);color:var(--text,#eee);border:1px solid var(--fry,#d4af37);border-radius:8px;padding:5px 8px;font:inherit}'+
  '.ffd .ffe{color:var(--dim,#999);text-align:center;padding:14px 0}'+
  '.ffd .ffs{color:var(--dim,#999);font-size:12px;margin:2px 2px -4px}'+
  '.ffd .ffa{display:grid;grid-template-columns:repeat(auto-fill,minmax(210px,1fr));gap:6px}'+
  '.ffd .ffa button{text-align:left;background:transparent;color:var(--text,#eee);border:1px solid var(--line,rgba(212,175,55,.45));border-radius:10px;padding:8px 10px;cursor:pointer;font:inherit;display:flex;flex-direction:column;gap:2px}'+
  '.ffd .ffa button:hover{border-color:var(--fry,#d4af37);background:color-mix(in srgb,var(--fry,#d4af37) 14%,transparent)}.ffd .ffa button small{color:var(--dim,#999);font-size:11.5px}.ffd .ffa button.dang{color:#e5534b}'+
  '.ffd .fff{display:flex;gap:8px;justify-content:flex-end;align-items:center;padding:10px 14px;border-top:1px solid var(--line,rgba(212,175,55,.45));flex-wrap:wrap}.ffd .fff .sp{flex:1}'+
  '.ffd .ffm{display:flex;flex-direction:column;gap:4px;color:var(--dim,#999);font-size:12.5px}.ffd .ffm .bar{height:6px;border-radius:4px;background:color-mix(in srgb,var(--fry,#d4af37) 18%,transparent);overflow:hidden}'+
  '.ffd .ffm .bar i{display:block;height:100%;border-radius:4px;background:var(--fry,#d4af37)}.ffd .ffm.w80 .bar i{background:#e0a100}.ffd .ffm.w80{color:#e0a100}.ffd .ffm.w95 .bar i{background:#e5534b}.ffd .ffm.w95{color:#e5534b}'+
  '.ffd .ffr.tr{cursor:default}.ffd .ffr .ib.tx{font-size:12.5px;font-weight:600;color:#e5534b;opacity:1}.ffd .ffw{color:#e5534b;font-size:13px}.ffd .tbtn.dang{color:#e5534b}'+
  '.ffnote{position:fixed;left:50%;bottom:26px;transform:translateX(-50%);z-index:9500;background:#1d2230;color:#eef0f5;border:1px solid #2c3347;border-radius:12px;padding:9px 16px;font:14px/1.4 "Noto Sans KR",system-ui,sans-serif;max-width:calc(100vw - 24px);box-shadow:0 12px 40px rgba(0,0,0,.45)}';
  var st=document.createElement('style'); st.textContent=css; (document.head||document.documentElement).appendChild(st);

  function el(t,c,x){ var e=document.createElement(t); if(c) e.className=c; if(x!=null) e.textContent=x; return e; }
  function btn(c,x,f){ var b=el('button',c,x); b.type='button'; if(f) b.onclick=f; return b; }
  var ov=null, cur=null, view='list', tmsg='';
  var TR=window.FFTrash;
  function note(msg){ try{ var n=el('div','ffnote',T(msg)); n.setAttribute('role','status'); document.body.appendChild(n); setTimeout(function(){ n.remove(); },4200); }catch(e){} }
  function mb(n,whole){ var s=window.FFSrv; if(s&&s.mb) return s.mb(n,whole); if(!whole&&n<1e6) return Math.max(n>0?1:0,Math.round(n/1e3))+'KB'; var x=(n/1e6).toFixed(1); return (whole?x.replace(/\.0$/,''):x)+'MB'; }
  /* "서버 저장 공간 12.3MB / 16MB" with a bar (amber from 80%, red from 95%); the 휴지통 is part of it */
  function meter(){ var s=window.FFSrv; if(!s||!s.up||!s.total||!s.max) return null;
    var used=s.total(), p=used/s.max, tr=TR?TR.size():0, m=el('div','ffm'+(p>=.95?' w95':p>=.8?' w80':'')), t=T('서버 저장 공간')+' '+mb(used)+' / '+mb(s.max,1)+' ('+Math.min(100,Math.round(p*100))+'%)';
    if(tr>0) t+=' · '+T('휴지통 {0} 포함').replace('{0}',mb(tr));
    var tx=el('span','',t); tx.setAttribute('data-notr',''); m.appendChild(tx);
    var bar=el('div','bar'), i=el('i'); i.style.width=Math.min(100,Math.max(used?1:0,p*100))+'%'; bar.appendChild(i); m.appendChild(bar); return m; }

  /* 내 파일 (../files/): each tool leaves the list of its files in 'ff.allfiles.<tool>' (this browser only, small), so one page can list the files of every tool.
     The page opens a file with ../<tool>/#ffopen=<id>; the tool then opens it through its own 파일 window code (nothing is written twice). */
  var TOOLID=(/\/(blocks|code|docs|draw|score|sheet|slides|video)\//.exec(location.pathname)||[])[1]||'', want=null, silent=false;
  /* 도구 사이 보내기: FFFile.send('docs',{kind:'table',rows:[[..]]}) keeps the content in this tab (sessionStorage 'ff.handoff') and opens the other tool at #ffhand;
     that tool registered FFFile.onHand(function(p){ ... }) and gets the content once, after it loaded. Content older than 10 minutes is dropped. */
  var handFn=null;
  function send(to,p){ try{ sessionStorage.setItem('ff.handoff',JSON.stringify({to:to,t:Date.now(),p:p})); }catch(e){ note('너무 커서 보내지 못했어요'); return false; } location.href='../'+to+'/#ffhand'; return true; }
  function take(){ var h=null; try{ h=JSON.parse(sessionStorage.getItem('ff.handoff')); sessionStorage.removeItem('ff.handoff'); }catch(e){} return h&&h.to===TOOLID&&Date.now()-h.t<6e5?h.p:null; }
  function snap(o){ if(!TOOLID||!o||o.noList||!o.items) return; try{ var a=o.items().map(function(it){ return {id:it.id,name:it.name||'',sub:it.sub||'',current:it.current?1:0}; }); localStorage.setItem('ff.allfiles.'+TOOLID,JSON.stringify({t:Date.now(),items:a})); }catch(e){} }
  function close(){ var o=cur; if(ov) ov.classList.remove('open'); cur=null; if(o) setTimeout(function(){ snap(o); },700); }
  function build(){
    ov=el('div','ffo'); ov.setAttribute('role','dialog'); ov.innerHTML='<div class="ffd"><div class="ffh"><h3></h3></div><div class="ffb"></div><div class="fff"></div></div>';
    var x=btn('ffx','×',close); x.setAttribute('aria-label',T('닫기')); ov.querySelector('.ffh').appendChild(x);
    ov.addEventListener('mousedown',function(e){ if(e.target===ov) close(); });
    document.addEventListener('keydown',function(e){ if(e.key==='Escape'&&ov.classList.contains('open')) close(); });
    document.body.appendChild(ov);
  }
  function draw(){
    if(view==='trash'&&cur.trash&&TR) return drawTrash();
    var o=cur, d=ov.querySelector('.ffd'), b=d.querySelector('.ffb'), f=d.querySelector('.fff');
    d.querySelector('h3').textContent=T(o.title||'내 파일');
    b.innerHTML=''; f.innerHTML='';
    var l=el('div','ffl'), items=o.items?o.items():[]; snap(o);
    if(!items.length&&!o.noList) l.appendChild(el('div','ffe',T(o.empty||'아직 아무것도 없어요')));
    items.forEach(function(it){
      var r=el('div','ffr'+(it.current?' cur':'')), nm=el('span','nm',(it.current?'● ':'')+(it.name||T('이름 없음')));
      nm.setAttribute('data-notr',''); r.appendChild(nm);
      if(it.sub){ var sb=el('span','sb',it.sub); sb.setAttribute('data-notr',''); r.appendChild(sb); }
      r.onclick=function(){ if(o.onOpen){ close(); o.onOpen(it.id,!!it.current); } };
      function ib(txt,tip,fn){ var k=btn('ib',txt,function(e){ e.stopPropagation(); fn(); }); k.title=T(tip); k.setAttribute('aria-label',T(tip)); r.appendChild(k); }
      if(o.onRename) ib('✎','이름 바꾸기',function(){
        var inp=el('input'); inp.value=it.name||''; inp.setAttribute('data-notr','');
        r.innerHTML=''; r.onclick=null; r.classList.add('cur'); r.appendChild(inp);
        var ok=btn('ib','✔',null), no=btn('ib','✕',null); ok.title=T('저장'); no.title=T('취소'); r.appendChild(ok); r.appendChild(no);
        function done(save){ if(save&&inp.value.trim()) o.onRename(it.id,inp.value.trim()); draw(); }
        ok.onclick=function(e){ e.stopPropagation(); done(true); }; no.onclick=function(e){ e.stopPropagation(); done(false); };
        inp.onkeydown=function(e){ if(e.key==='Enter') done(true); else if(e.key==='Escape'){ e.stopPropagation(); done(false); } };
        inp.onclick=function(e){ e.stopPropagation(); }; inp.focus(); inp.select(); });
      if(o.onDup) ib('⧉','복사해서 하나 더',function(){ o.onDup(it.id); draw(); });
      if(o.onDel) ib('🗑','지우기',function(){ o.onDel(it.id,!!it.current); if(cur===o&&ov.classList.contains('open')) draw(); });
      l.appendChild(r); });
    if(!o.noList) b.appendChild(l);
    if(o.actions&&o.actions.length){
      b.appendChild(el('div','ffs',T('가져오기 · 내보내기')));
      var a=el('div','ffa');
      o.actions.forEach(function(ac){ var k=btn(ac.danger?'dang':'',null,function(){ close(); ac.run(); }); k.appendChild(el('span','',ac.label)); if(ac.sub) k.appendChild(el('small','',ac.sub)); a.appendChild(k); });
      b.appendChild(a); }
    if(!o.noList){ var mt=meter(); if(mt) b.appendChild(mt); }
    if(window.FFA11y&&FFA11y.controls) try{ b.appendChild(FFA11y.controls()); }catch(e){}   // 보기 설정 (글자 크기 · 고대비 · 단축키), the same in every tool: ../ff-a11y.js
    if(o.trash&&TR){ var tn=TR.list(o.trash.tool).length, tb=btn('tbtn','🗑 '+T('휴지통')+(tn?' ('+tn+')':''),function(){ view='trash'; tmsg=''; draw(); }); tb.setAttribute('data-notr',''); f.appendChild(tb); }
    (o.foot||[]).forEach(function(x){ f.appendChild(btn('tbtn',x.label,function(){ close(); x.run(); })); });
    if(TOOLID&&!o.noList) f.appendChild(btn('tbtn',T('모든 도구 파일'),function(){ location.href='../files/'; }));
    f.appendChild(el('span','sp'));
    if(o.onNew) f.appendChild(btn('tbtn pri',T(o.newLabel||'＋ 새로 만들기'),function(){ close(); o.onNew(); }));
    if(window.FFT&&FFT.walk) try{ FFT.walk(d); }catch(e){}
  }
  /* the 휴지통 view of the same window: this tool's deleted files, 되살리기 / 영구 삭제 each, 휴지통 비우기 for all of them */
  function drawTrash(){
    var o=cur, d=ov.querySelector('.ffd'), b=d.querySelector('.ffb'), f=d.querySelector('.fff'), tool=o.trash.tool;
    d.querySelector('h3').textContent=T('휴지통'); b.innerHTML=''; f.innerHTML='';
    var items=TR.list(tool);
    b.appendChild(el('div','ffs',T('지운 파일은 30일 동안 여기 있다가 저절로 사라져요. 휴지통에 있는 파일도 서버 저장 공간을 쓰니, 비우면 그만큼 공간이 생겨요')));
    if(tmsg) b.appendChild(el('div','ffw',T(tmsg)));
    var l=el('div','ffl'); if(!items.length) l.appendChild(el('div','ffe',T('휴지통이 비어 있어요')));
    items.forEach(function(it){
      var r=el('div','ffr tr'), nm=el('span','nm',it.name||T('이름 없음')); nm.setAttribute('data-notr',''); r.appendChild(nm);
      var sb=el('span','sb',T('{0}일 뒤 사라져요').replace('{0}',it.left)+(it.n?' · '+mb(it.n):'')); sb.setAttribute('data-notr',''); r.appendChild(sb);
      var rs=btn('ib','↩',function(){ if(TR.restore(it.id,o.trash.restore)){ view='list'; tmsg=''; draw(); note('되살렸어요'); } else { tmsg='되살리지 못했어요. 서버 연결과 남은 저장 공간을 확인해 주세요'; draw(); } });
      rs.title=T('되살리기'); rs.setAttribute('aria-label',T('되살리기')); r.appendChild(rs);
      var dl=btn('ib','✕',function(){ if(!dl.dataset.sure){ dl.dataset.sure='1'; dl.textContent=T('정말 지울까요?'); dl.classList.add('tx'); setTimeout(function(){ if(dl.isConnected){ delete dl.dataset.sure; dl.textContent='✕'; dl.classList.remove('tx'); } },4000); return; }
        TR.drop(it.id); tmsg=''; draw(); });
      dl.title=T('영구 삭제'); dl.setAttribute('aria-label',T('영구 삭제')); r.appendChild(dl);
      l.appendChild(r); });
    b.appendChild(l);
    var mt=meter(); if(mt) b.appendChild(mt);
    f.appendChild(btn('tbtn','← '+T(o.title||'내 파일'),function(){ view='list'; tmsg=''; draw(); }));
    f.appendChild(el('span','sp'));
    if(items.length){ var eb=btn('tbtn dang',T('휴지통 비우기'),function(){ if(!eb.dataset.sure){ eb.dataset.sure='1'; eb.textContent=T('정말 비울까요?'); setTimeout(function(){ if(eb.isConnected){ delete eb.dataset.sure; eb.textContent=T('휴지통 비우기'); } },4000); return; }
      TR.empty(tool); tmsg=''; draw(); }); f.appendChild(eb); }
    if(window.FFT&&FFT.walk) try{ FFT.walk(d); }catch(e){}
  }
  function open(o){
    if(want!==null){ var id=want, it=null; want=null; try{ it=(o.items?o.items():[]).filter(function(x){ return x.id===id; })[0]; }catch(e){} snap(o);
      if(it&&o.onOpen) o.onOpen(it.id,!!it.current); else { if(!ov) build(); note('열려는 파일을 찾지 못했어요'); } return; }
    if(silent){ snap(o); return; }
    if(!ov) build(); cur=o; view='list'; tmsg=''; draw(); ov.classList.add('open'); }
  /* after the page loaded: a link from 내 파일 opens its file; otherwise the list is saved once, so the new files of the last visit show up too */
  (function(){ var hm=/^#ffopen=([A-Za-z0-9_.-]+)$/.exec(location.hash||'');
    window.addEventListener('load',function(){ if(!TOOLID) return; if(location.hash==='#ffhand'){ try{ history.replaceState(null,'',location.pathname+location.search); }catch(e){} setTimeout(function(){ var p=take(); if(p&&handFn){ try{ handFn(p); }catch(e){} } },900); return; }
      setTimeout(function(){ var b=document.getElementById('fileBtn'); if(!b) return;
      if(hm){ want=hm[1]; try{ history.replaceState(null,'',location.pathname+location.search); }catch(e){} } else silent=true;
      try{ b.click(); }catch(e){} want=null; silent=false; },hm?800:2500); }); })();

  function fmt(t){ var d=new Date(t); return (d.getMonth()+1)+'/'+d.getDate()+' '+('0'+d.getHours()).slice(-2)+':'+('0'+d.getMinutes()).slice(-2); }
  function store(o){
    var P='ff.'+o.tool+'.', IX=P+'docs', CU=P+'cur', DP=P+'d.';
    function jget(k){ try{ return JSON.parse(localStorage.getItem(k)); }catch(e){ return null; } }
    function jset(k,v){ try{ localStorage.setItem(k,JSON.stringify(v)); return true; }catch(e){ return false; } }
    function uid(){ return 'd'+Date.now().toString(36)+Math.random().toString(36).slice(2,6); }
    function index(){ var a=jget(IX); if(!a||!a.length){ var id=uid(); a=[{id:id,name:o.getName()||o.def,t:Date.now()}]; jset(IX,a); try{ localStorage.setItem(CU,id); }catch(e){} } return a; }
    function curId(){ var a=index(), c=null; try{ c=localStorage.getItem(CU); }catch(e){} if(!a.some(function(x){ return x.id===c; })){ c=a[0].id; try{ localStorage.setItem(CU,c); }catch(e){} } return c; }
    function sync(){ if(o.flush) try{ o.flush(); }catch(e){} var a=index(), c=curId(), raw=o.read();
      a.forEach(function(x){ if(x.id===c){ x.t=Date.now(); x.name=o.getName()||x.name; } });
      try{ if(raw!=null) localStorage.setItem(DP+c,raw); }catch(e){ if(window.toast) toast('저장 공간이 부족해요. 쓰지 않는 파일을 지워 주세요'); } jset(IX,a); }
    function go(id){ window.__ffSwitching=1; try{ localStorage.setItem(CU,id); }catch(e){} location.reload(); }
    var api={
      items:function(){ index(); var c=curId(), a0=jget(IX), n0=o.getName(); a0.forEach(function(x){ if(x.id===c&&n0) x.name=n0; }); jset(IX,a0); return jget(IX).slice().sort(function(a,b){ return b.t-a.t; }).map(function(x){ return {id:x.id,name:x.name,sub:fmt(x.t),current:x.id===c}; }); },
      onOpen:function(id,isCur){ if(isCur) return; sync(); var raw=null; try{ raw=localStorage.getItem(DP+id); }catch(e){} if(raw==null) o.clear(); else o.write(raw); go(id); },
      onNew:function(){ sync(); var a=jget(IX), id=uid(); a.push({id:id,name:o.def,t:Date.now()}); jset(IX,a); o.clear(); go(id); },
      onRename:function(id,n){ var a=jget(IX); a.forEach(function(x){ if(x.id===id) x.name=n; }); jset(IX,a); if(id===curId()) o.setName(n); },
      onDup:function(id){ sync(); var a=jget(IX), s=a.filter(function(x){ return x.id===id; })[0], raw=null; if(!s) return; try{ raw=localStorage.getItem(DP+id); }catch(e){} var nid=uid(); if(raw!=null) try{ localStorage.setItem(DP+nid,raw); }catch(e){}
        a.push({id:nid,name:s.name+' '+T('복사본'),t:Date.now()}); jset(IX,a); },
      onDel:function(id,isCur){ if(isCur) sync();   // the open file: its newest content goes to the trash
        var all=jget(IX)||[], ent=all.filter(function(x){ return x.id===id; })[0]||{id:id,name:o.def};
        if(TR&&!TR.move(o.tool,ent.name||o.def,[DP+id],{id:id,name:ent.name||o.def})){ note('휴지통에 넣지 못해서 지우지 않았어요. 서버 연결을 확인하거나, 저장 공간이 꽉 찼다면 휴지통부터 비워 주세요'); return; }
        if(!TR) try{ localStorage.removeItem(DP+id); }catch(e){}
        var a=all.filter(function(x){ return x.id!==id; });
        if(!isCur){ jset(IX,a); return; }
        if(a.length){ jset(IX,a); var n=a.slice().sort(function(p,q){ return q.t-p.t; })[0], raw=null; try{ raw=localStorage.getItem(DP+n.id); }catch(e){} if(raw==null) o.clear(); else o.write(raw); go(n.id); }
        else{ var nid=uid(); jset(IX,[{id:nid,name:o.def,t:Date.now()}]); o.clear(); go(nid); } },
      applyName:function(){ var a=jget(IX), c=curId(); if(!a) return; a.forEach(function(x){ if(x.id===c&&x.name&&x.name!==o.getName()) o.setName(x.name); }); },
      adopt:function(name){ sync(); var a=jget(IX), id=uid(); a.push({id:id,name:name||o.def,t:Date.now()}); jset(IX,a); try{ localStorage.setItem(CU,id); }catch(e){} return id; },   // a new file that is open right now, without reloading (the caller puts the document in)
      sync:sync,
      trash:{tool:o.tool,restore:function(m){ if(!m||!m.id) return false; var a=jget(IX)||[]; if(!a.some(function(x){ return x.id===m.id; })) a.push({id:m.id,name:m.name||o.def,t:Date.now()}); return jset(IX,a); }}   // pass as open({trash}) so the window has the 휴지통
    };
    index(); try{ window.addEventListener('pagehide',function(){ if(window.__ffSwitching) return; try{ sync(); }catch(e){} }); }catch(e){}
    return api;
  }
  window.FFFile={open:open,close:close,store:store,trash:TR,note:note,send:send,onHand:function(f){ handFn=f; },
    BTN:'<button class="tbtn" id="fileBtn" title="파일"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z"/><path d="M14 3v6h6"/></svg><span class="lb">파일</span></button>'};
})();
