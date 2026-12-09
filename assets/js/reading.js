/* reading.js — 英文讲义阅读页增强 v3（2026-12-10）
 * 1) [s.N] 段落 → 逐句可点；旧版词卡区已废除，无 #flashcards 依赖
 * 2) 逐句人声：点哪句播哪句，**播完在本句末暂停，不自动跳下一句**；
 *    音频已裁掉 TTS 自带首尾静音，句末空白精确 1.0s；
 *    暂停以 audio.currentTime 为准（墙钟定时器只做粗调度），
 *    避免起播/seek 的异步延迟把句子提前切断；
 *    单句循环只循环 [s,e]，因此循环也带这 1 秒空白
 * 3) 全文播放（st.cont）：从当前句连续听到本节末，**不逐句 seek**——
 *    音频自然往后走，atEnd 只切换句索引/高亮/面板，不 pause；
 *    句间 1 秒空白原样保留，暂停点误差问题不重新引入
 * 4) 词条发音：词汇预热块 / 难词表 / 正文加粗英文词 → 点即播美音真人发音
 * 5) 节间导航、滚动断点（v2 key）、读完标记、录音回放对比
 * 仅在 URL 含 reading/ 时激活；普通笔记零影响。 */
(function(){
  var VER='20261210a';
  function bust(u){ return u+(u.indexOf('?')>=0?'&':'?')+'v='+VER; }
  var LS_LAST='irisshare-reading-v2-last';
  var LS_DONE='irisshare-reading-v2-done';
  var params=new URLSearchParams(location.search);
  var file=params.get('file')||'';
  if(!file || file.indexOf('reading/')!==0) return;
  document.body.classList.add('reading-note');

  var st={
    i:0, loop:false, cont:false, rate:1.0, follow:true,
    cfg:null, spans:[], audio:null, finished:false, endTimer:null,
    pending:null, endRetries:0,
    wordCfg:null, wordAudio:null, wordMap:null, wordItem:null, wTimer:null,
    rec:null, chunks:[], recUrl:null, recording:false
  };

  /* ---------- 全文连续播放模式 ----------
   * 只改状态与按钮外观；音频始终是一条连续轨道，不按句 seek、不重建 audio。
   * 连播与单句循环互斥；手动挑句 / 点词条 / 开循环都会退出连播。 */
  function setCont(on){
    st.cont=!!on;
    var b=document.getElementById('shAll');
    if(b){
      b.classList.toggle('on',st.cont);
      b.textContent=st.cont?'■ 停止连播':'▤ 全文播放';
      b.title=st.cont?'停止连续播放，回到逐句点读':'从当前句连续播放到本节末尾';
    }
    return st.cont;
  }

  /* 连播推进：只换索引与 UI，绝不触碰 audio.currentTime */
  function advanceSentence(i){
    if(!st.cfg) return;
    var t=st.cfg.sentences[i];
    if(!t) return;
    st.i=i;
    st.finished=false;
    st.endRetries=0;
    if(st.renderPanel) st.renderPanel(t);
    if(st.setActive) st.setActive();
    if(st.updateProg) st.updateProg();
  }

  /* ---------- 等 md-render 的异步 fetch 完成 ---------- */
  var handled=false, tries=0;
  var bootTimer=setInterval(function(){
    if(++tries>60){ clearInterval(bootTimer); return; }
    var box=document.getElementById('noteBody');
    if(!box || !box.textContent || box.textContent.indexOf('[s.0]')<0) return;
    handled=true; clearInterval(bootTimer);
    enhance(box);
  },250);
  if(document.readyState!=='loading') setTimeout(function(){
    var box=document.getElementById('noteBody');
    if(!handled && box && box.textContent.indexOf('[s.0]')>=0){ handled=true; clearInterval(bootTimer); enhance(box); }
  },500);

  function enhance(box){
    convertSentences(box);
    buildNav();
    loadAudio(box);
    restorePosition();
    bindScrollSave();
    appendFinishButton(box);
  }

  /* ---------- [s.N] 段落 → 可点击的逐句 ---------- */
  function convertSentences(box){
    box.querySelectorAll('p').forEach(function(p){
      var m=/^\[s\.(\d+)\]\s*/.exec(p.textContent||'');
      if(!m) return;
      var i=+m[1];
      var html=(p.innerHTML||'').replace(/^\[s\.\d+\]\s*/,'');
      p.innerHTML='<span class="snt" data-i="'+i+'">'+html+'</span>';
      p.className='snt-p';
      p.title='点这句播放（播完停住）';
      st.spans[i]=p.querySelector('.snt');
      p.addEventListener('click',function(){
        if(st.cont) setCont(false);      // 手动挑句 = 退出连播
        if(st.audio) playSentence(i,true);
        else st.pending=i;               // 音频对象还没建好，排队等就绪后补播
      });
    });
  }

  /* ---------- 顶部导航条 ---------- */
  function buildNav(){
    var nav=document.createElement('div');
    nav.className='rdg-nav';
    nav.innerHTML='<a href="reading.html">‹ 讲义列表</a><span class="sp"></span><a id="rdgPrev" href="#">上一节</a><a id="rdgNext" href="#">下一节</a>';
    var meta=document.querySelector('.note-meta'), col=document.querySelector('.note-col');
    if(meta && meta.parentNode) meta.parentNode.insertBefore(nav, meta.nextSibling);
    else if(col) col.insertBefore(nav, col.firstChild);

    fetch(bust('reading/manifest.json')).then(function(r){return r.json();}).then(function(list){
      var idx=-1;
      for(var i=0;i<list.length;i++){ if('reading/'+list[i].file===file){ idx=i; break; } }
      var prev=document.getElementById('rdgPrev'), next=document.getElementById('rdgNext');
      if(idx<0) return;
      if(idx>0){ prev.href='note.html?file=reading/'+encodeURIComponent(list[idx-1].file); prev.textContent='‹ '+(list[idx-1].no||list[idx-1].file.replace(/\.md$/,'')); }
      else prev.style.display='none';
      if(idx<list.length-1){ next.href='note.html?file=reading/'+encodeURIComponent(list[idx+1].file); next.textContent=(list[idx+1].no||list[idx+1].file.replace(/\.md$/,''))+' ›'; }
      else next.style.display='none';
    }).catch(function(){});
  }

  /* ---------- 载入句子时间轴 + 词条发音索引 ---------- */
  function loadAudio(box){
    var short=file.replace(/^reading\//,'');
    fetch(bust('reading/manifest.json')).then(function(r){return r.json();}).then(function(list){
      var m=null;
      list.forEach(function(x){ if(x.file===short) m=x; });
      if(!m) return null;
      var jobs=[];
      if(m.audio) jobs.push(
        fetch(bust('reading/'+m.audio)).then(function(r){return r.json();}).then(function(cfg){
          if(cfg && cfg.sentences && cfg.sentences.length){ st.cfg=cfg; buildDock(cfg); }
        })
      );
      if(m.word_audio) jobs.push(
        fetch(bust('reading/'+m.word_audio)).then(function(r){return r.json();}).then(function(cfg){
          if(cfg && cfg.items && cfg.items.length){ st.wordCfg=cfg; setupWords(cfg,box); }
        })
      );
      return Promise.all(jobs);
    }).catch(function(e){ console.warn('音频配置加载失败', e); });
  }

  /* ---------- 词条点击发音（独立 audio，不占句子播放位置）---------- */
  function setupWords(cfg, box){
    var a=new Audio(bust('reading/'+cfg.audio));
    a.preload='metadata';
    st.wordAudio=a;
    var map={};
    cfg.items.forEach(function(it){ map[it.key]=it; });
    st.wordMap=map;

    a.addEventListener('timeupdate',function(){
      if(st.wordItem && !a.paused && a.currentTime>=st.wordItem.e-0.02){
        a.pause();
        try{ a.currentTime=st.wordItem.e; }catch(e){}
      }
    });

    box.querySelectorAll('strong').forEach(function(s){
      var k=(s.textContent||'').replace(/\s+/g,' ').trim().toLowerCase();
      var it=map[k];
      if(!it) return;
      s.classList.add('w-playable');
      s.title='点听美音发音：'+it.say;
      s.addEventListener('click',function(e){
        e.stopPropagation(); e.preventDefault();
        playWord(it,s);
      });
    });
  }

  function playWord(it, el){
    if(st.cont) setCont(false);             // 点单词 = 定向查词，退出连播
    if(st.audio) st.audio.pause();          // 避免句子与单词混响
    var a=st.wordAudio;
    if(!a) return;
    clearTimeout(st.wTimer);
    st.wordItem=it;
    try{ a.currentTime=it.s; }catch(e){}
    a.play().catch(function(){});
    st.wTimer=setTimeout(function(){
      a.pause();
      try{ a.currentTime=it.e; }catch(e){}
    }, Math.max(0,(it.e-it.s)*1000)+15);
    if(el){
      el.classList.add('w-playing');
      setTimeout(function(){ el.classList.remove('w-playing'); },(it.e-it.s)*1000+150);
    }
  }

  /* ---------- 底部播放器 dock ---------- */
  function buildDock(cfg){
    var a=document.createElement('audio');
    a.preload='metadata';
    a.src=bust('reading/'+cfg.audio);
    st.audio=a;
    if(st.pending!=null){
      var q=st.pending; st.pending=null;
      setTimeout(function(){ playSentence(q,true); },0);   // 补播页面刚渲染时的点击
    }

    var dock=document.createElement('div');
    dock.className='sh-dock';
    dock.innerHTML=
      '<div class="sh-bar">'
      + '<button type="button" class="sh-main" id="shToggle"><span class="sh-ico">▶</span> 逐句跟读 · '+cfg.sentences.length+' 句</button>'
      + '<button type="button" class="sh-all" id="shAll" title="从当前句连续播放到本节末尾">▤ 全文播放</button>'
      + '<span class="sh-cur" id="shCur">点这里展开，或直接点正文任意一句</span>'
      + '<button type="button" class="sh-open" id="shOpen">展开 ›</button>'
      +'</div>'
      +'<div class="sh-panel" id="shPanel">'
      + ' <div class="sh-line"><span class="sh-no" id="shNo">01</span>'
      + '   <div class="sh-txt"><div class="sh-en" id="shEn"></div><div class="sh-zh" id="shZh"></div></div></div>'
      + ' <div class="sh-prog"><i id="shProg"></i></div>'
      + ' <div class="sh-ctl">'
      + '   <button type="button" id="shPrev">‹ 上一句</button>'
      + '   <button type="button" class="primary" id="shPlay">播放</button>'
      + '   <button type="button" id="shNext">下一句 ›</button>'
      + '   <button type="button" id="shLoop">单句循环</button>'
      + '   <button type="button" id="shRate">1.0×</button>'
      + ' </div>'
      + ' <div class="sh-rec">'
      + '   <button type="button" id="shRec">录下我的跟读</button>'
      + '   <button type="button" id="shPlayRec" disabled>回放我的</button>'
      + '   <span class="sh-status" id="shStatus">点加粗词可听美音发音；戴耳机效果最好，录音只存本机。</span>'
      + ' </div>'
      + ' <div class="sh-hint">点一句播一句，播完自动停住；每句末尾留 1 秒空白跟读。想整节连着听，点顶部「全文播放」，从当前句一直播到本节末，不用逐句点。卡住的点「单句循环」。快捷键：空格 播放/暂停，← → 切句。</div>'
      +'</div>';
    document.body.appendChild(dock);

    var cur=document.getElementById('shCur');
    var enEl=document.getElementById('shEn'), zhEl=document.getElementById('shZh');
    var noEl=document.getElementById('shNo'), prog=document.getElementById('shProg');
    var playBtn=document.getElementById('shPlay'), loopBtn=document.getElementById('shLoop');
    var rateBtn=document.getElementById('shRate');
    var recBtn=document.getElementById('shRec'), playRecBtn=document.getElementById('shPlayRec');
    var statusEl=document.getElementById('shStatus');
    function setStatus(s){ statusEl.textContent=s; }
    st.setStatus=setStatus;

    function togglePanel(force){
      var open=(typeof force==='boolean')?force:!dock.classList.contains('open');
      dock.classList.toggle('open',open);
      document.body.classList.toggle('sh-open',open);
      document.getElementById('shOpen').textContent=open?'收起 ‹':'展开 ›';
    }
    document.getElementById('shToggle').addEventListener('click',function(){ togglePanel(); });
    document.getElementById('shOpen').addEventListener('click',function(){ togglePanel(); });

    /* 全文播放：一次点击，从当前句连播到本节末 */
    var allBtn=document.getElementById('shAll');
    allBtn.addEventListener('click',function(){
      if(st.cont){
        a.pause();
        setCont(false);
        setStatus('已停止连播；点正文任意一句继续逐句跟读。');
        return;
      }
      if(st.loop){ st.loop=false; loopBtn.classList.remove('on'); }   // 两种模式互斥
      var start=st.i;
      if(st.finished && start>=cfg.sentences.length-1) start=0;        // 已听完则重头连播
      setCont(true);
      playSentence(start,true);
      setStatus('连续播放中：从第 '+(start+1)+' 句听到本节末，每句末尾留 1 秒空白可跟读；再点一次停止。');
    });

    function renderPanel(t){
      noEl.textContent=('0'+(st.i+1)).slice(-2);
      enEl.textContent=t.en;
      zhEl.textContent=t.zh||'';
      cur.textContent='第 '+(st.i+1)+' / '+cfg.sentences.length+' 句 · '+(t.en.length>46?t.en.slice(0,46)+'…':t.en);
    }

    function setActive(){
      st.spans.forEach(function(s,j){
        if(!s || !s.parentNode) return;
        var p=s.parentNode;
        p.classList.toggle('snt-active',j===st.i);
        p.classList.remove('snt-speaking');
      });
      var el=st.spans[st.i];
      if(!el) return;
      var p=el.parentNode;
      if(p && !a.paused){
        var t=cfg.sentences[st.i];
        if(a.currentTime<t.e) p.classList.add('snt-speaking');
      }
      if(st.follow && p){
        var r=p.getBoundingClientRect();
        if(r.top<90 || r.bottom>window.innerHeight-150) p.scrollIntoView({block:'center',behavior:'smooth'});
      }
    }
    st.setActive=setActive;
    st.renderPanel=renderPanel;
    st.updatePlay=function(){ playBtn.textContent=a.paused?'播放':'暂停'; };
    st.updateProg=function(){
      var t=cfg.sentences[st.i];
      var pct=(a.currentTime-t.s)/Math.max(0.1,t.e-t.s)*100;
      prog.style.width=Math.max(0,Math.min(100,pct))+'%';
    };
    st.scheduleEnd=scheduleEnd;
    st.atEnd=atEnd;

    a.addEventListener('timeupdate',onTime);
    a.addEventListener('play',function(){ st.finished=false; st.updatePlay(); setActive(); scheduleEnd(); });
    a.addEventListener('playing',function(){ if(!st.finished) scheduleEnd(); });  // 真正出声时重算，避免起播延迟
    a.addEventListener('pause',function(){ clearTimeout(st.endTimer); st.updatePlay(); setActive(); });
    /* 自然播到音轨末尾：浏览器只发 ended、不发 pause，
     * 这里兜底收尾，避免连播按钮一直亮着（timeupdate 稀疏时尤其需要）。 */
    a.addEventListener('ended',function(){
      clearTimeout(st.endTimer);
      if(st.cont){
        st.finished=true;
        setCont(false);
        if(st.setStatus) st.setStatus('全文播放结束 · 共 '+cfg.sentences.length+' 句；可重头再听或逐句跟读。');
      }
      if(st.updatePlay) st.updatePlay();
      if(st.setActive) st.setActive();
      if(st.updateProg) st.updateProg();
    });

    playBtn.addEventListener('click',function(){
      if(a.paused){
        var t=cfg.sentences[st.i];
        if(a.currentTime<t.s-0.15 || a.currentTime>=t.e-0.05){ playSentence(st.i,true); }
        else { st.finished=false; a.play().catch(function(){}); }
      } else a.pause();
    });
    document.getElementById('shPrev').addEventListener('click',function(){
      if(st.cont) setCont(false);
      playSentence(Math.max(0,st.i-1),true);
    });
    document.getElementById('shNext').addEventListener('click',function(){
      if(st.cont) setCont(false);
      playSentence(Math.min(cfg.sentences.length-1,st.i+1),true);
    });
    loopBtn.addEventListener('click',function(){
      st.loop=!st.loop;
      loopBtn.classList.toggle('on',st.loop);
      if(st.loop && st.cont) setCont(false);      // atEnd 里 loop 优先，连播自动让位
      if(st.loop && st.finished) playSentence(st.i,true);
      else if(!a.paused) scheduleEnd();
    });
    rateBtn.addEventListener('click',function(){
      st.rate=(st.rate===1.0?0.85:1.0);
      a.playbackRate=st.rate;
      rateBtn.textContent=st.rate.toFixed(2).replace(/0$/,'')+'×';
      if(!a.paused) scheduleEnd();
    });

    recBtn.addEventListener('click',function(){
      if(st.recording){ st.rec.stop(); return; }
      if(!navigator.mediaDevices || !window.MediaRecorder){ setStatus('此浏览器不支持录音（需 HTTPS 与 MediaRecorder）'); return; }
      navigator.mediaDevices.getUserMedia({audio:true}).then(function(stream){
        st.chunks=[];
        st.rec=new MediaRecorder(stream);
        st.rec.ondataavailable=function(e){ if(e.data && e.data.size) st.chunks.push(e.data); };
        st.rec.onstop=function(){
          st.recording=false;
          stream.getTracks().forEach(function(t){ t.stop(); });
          var blob=new Blob(st.chunks,{type:st.rec.mimeType||'audio/webm'});
          if(st.recUrl) URL.revokeObjectURL(st.recUrl);
          st.recUrl=URL.createObjectURL(blob);
          recBtn.textContent='录下我的跟读';
          playRecBtn.disabled=false;
          setStatus('已录 '+(blob.size/1024).toFixed(0)+' KB · 点「回放我的」听自己，再点「播放」对比原句');
        };
        st.rec.start();
        st.recording=true;
        recBtn.textContent='■ 停止录音';
        setStatus('录音中… 跟着刚听过的那句开口念；戴耳机避免串音');
      }).catch(function(e){ setStatus('麦克风未授权：'+(e&&e.message||e)); });
    });
    playRecBtn.addEventListener('click',function(){
      if(!st.recUrl) return;
      a.pause();
      new Audio(st.recUrl).play().catch(function(){});
      setStatus('正在回放你的跟读；再点「播放」可重听原声对比');
    });

    document.addEventListener('keydown',function(e){
      if(!dock.classList.contains('open')) return;
      if(e.target && /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) return;
      if(e.code==='Space'){ e.preventDefault(); playBtn.click(); }
      else if(e.code==='ArrowLeft'){ e.preventDefault(); document.getElementById('shPrev').click(); }
      else if(e.code==='ArrowRight'){ e.preventDefault(); document.getElementById('shNext').click(); }
      else if(e.key==='l'||e.key==='L'){ loopBtn.click(); }
    });

    renderPanel(cfg.sentences[0]);
    setActive();
  }

  /* ---------- 精确定时：墙钟定时器粗调度，atEnd 按 currentTime 校正到 e ---------- */
  function scheduleEnd(){
    clearTimeout(st.endTimer);
    if(!st.cfg || !st.audio || st.audio.paused) return;
    var t=st.cfg.sentences[st.i];
    if(!t) return;
    var rate=st.audio.playbackRate||st.rate||1;   // 跟随真实播放速率，别用墙钟猜测
    var ms=Math.max(0,(t.e-st.audio.currentTime)/rate*1000)+15;
    st.endTimer=setTimeout(atEnd,ms);
  }

  function atEnd(){
    var a=st.audio, cfg=st.cfg;
    if(!a || !cfg) return;
    var t=cfg.sentences[st.i];
    if(!t) return;
    clearTimeout(st.endTimer);
    // setTimeout 走墙钟，而音频起播/seek 有异步延迟：定时器常比媒体时间早到 0.2s。
    // 以真实 currentTime 校准，未到 e 就续等，绝不在句子中途暂停。
    if(!a.paused && a.currentTime < t.e-0.03 && ++st.endRetries<=40){
      var remain=(t.e-a.currentTime)/Math.max(0.1,a.playbackRate||1)*1000;
      st.endTimer=setTimeout(atEnd,Math.max(16,remain));
      return;
    }
    st.endRetries=0;
    if(st.loop){
      try{ a.currentTime=t.s; }catch(e){}
      scheduleEnd();
      return;
    }
    /* 连播：不暂停、不 seek，只把「当前句」推进到下一句，音频继续自然播放。
     * 句间 1 秒静音本来就编码在音轨里，连播会原样听到。 */
    if(st.cont){
      if(a.paused) return;                       // 手动暂停时停在原地，不推进
      st.finished=false;
      if(st.i+1<cfg.sentences.length){
        advanceSentence(st.i+1);
        scheduleEnd();
      }else{
        a.pause();
        try{ a.currentTime=t.e; }catch(e){}
        st.finished=true;
        setCont(false);
        if(st.updatePlay) st.updatePlay();
        if(st.setActive) st.setActive();
        if(st.updateProg) st.updateProg();
        if(st.setStatus) st.setStatus('全文播放结束 · 共 '+cfg.sentences.length+' 句；可重头再听或逐句跟读。');
      }
      return;
    }
    if(st.finished) return;
    a.pause();
    try{ a.currentTime=t.e; }catch(e){}
    st.finished=true;
    if(st.updatePlay) st.updatePlay();
    if(st.setActive) st.setActive();
    if(st.updateProg) st.updateProg();
  }

  function playSentence(i,autoplay){
    if(!st.cfg || !st.audio) return;
    var t=st.cfg.sentences[i];
    if(!t) return;
    st.i=i;
    st.finished=false;
    st.endRetries=0;
    clearTimeout(st.endTimer);
    st.audio.playbackRate=st.rate;
    try{ st.audio.currentTime=t.s; }catch(e){}
    if(st.renderPanel) st.renderPanel(t);
    if(st.setActive) st.setActive();
    if(st.updateProg) st.updateProg();
    if(autoplay) st.audio.play().catch(function(){});
    else st.audio.pause();
    if(st.updatePlay) st.updatePlay();
    if(autoplay) scheduleEnd();
  }

  function onTime(){
    var a=st.audio, cfg=st.cfg;
    if(!a || !cfg || st.finished) return;
    var t=cfg.sentences[st.i];
    if(!t) return;
    if(st.updateProg) st.updateProg();
    if(a.currentTime>=t.e-0.02){ atEnd(); return; }   // 定时器丢失时兜底
    var el=st.spans[st.i], p=el&&el.parentNode;
    if(p) p.classList.toggle('snt-speaking',!a.paused);
  }

  /* ---------- 断点：保存 + 恢复 ---------- */
  function currentPct(){
    var doc=document.documentElement, body=document.body;
    var max=Math.max(doc.scrollHeight,body.scrollHeight)-Math.max(doc.clientHeight,window.innerHeight,0);
    if(max<=0) return 0;
    var top=window.pageYOffset||doc.scrollTop||body.scrollTop||0;
    return Math.max(0,Math.min(100,Math.round(top/max*100)));
  }
  function saveLast(){
    try{ localStorage.setItem(LS_LAST,JSON.stringify({file:file,pct:currentPct(),t:Date.now()})); }catch(e){}
  }
  var scTimer=null;
  function bindScrollSave(){
    window.addEventListener('scroll',function(){
      if(scTimer) return;
      scTimer=setTimeout(function(){ scTimer=null; saveLast(); },500);
    },{passive:true});
    window.addEventListener('pagehide',saveLast);
  }
  function restorePosition(){
    var last=null;
    try{ last=JSON.parse(localStorage.getItem(LS_LAST)||'null'); }catch(e){}
    if(!last || last.file!==file || last.pct<4 || last.pct>97) return;
    var banner=document.createElement('div');
    banner.className='rdg-banner';
    banner.style.display='block';
    banner.innerHTML='上次读到 '+last.pct+'% —— <a href="#" id="rdgResume" style="color:var(--primary);font-weight:600">回到断点</a>　<a href="#" id="rdgDismiss" style="color:var(--text-soft)">从头看</a>';
    var nav=document.querySelector('.rdg-nav'), col=document.querySelector('.note-col');
    (nav||col).after(banner);
    document.getElementById('rdgResume').addEventListener('click',function(e){
      e.preventDefault();
      var doc=document.documentElement, body=document.body;
      var max=Math.max(doc.scrollHeight,body.scrollHeight)-Math.max(doc.clientHeight,window.innerHeight,0);
      window.scrollTo(0,Math.round(max*last.pct/100));
      banner.style.display='none';
    });
    document.getElementById('rdgDismiss').addEventListener('click',function(e){ e.preventDefault(); banner.style.display='none'; });
  }

  /* ---------- 读完本节 ----------
   * 完成态同时写「纯文件名」与「完整路径」两个 key：
   * 列表页 / 首页按 manifest 的纯文件名查，本页面按完整路径查；
   * 双写兼容旧数据，取消时两个一起删。 */
  function appendFinishButton(box){
    var short=file.replace(/^reading\//,'');
    function isDone(d){ return !!(d[short]||d[file]); }
    var done={};
    try{ done=JSON.parse(localStorage.getItem(LS_DONE)||'{}')||{}; }catch(e){ done={}; }
    var btn=document.createElement('button');
    btn.type='button';
    btn.className='rdg-finish';
    btn.textContent=isDone(done)?'✓ 本节已标记读完（再点取消）':'读完本节 ✓';
    btn.addEventListener('click',function(){
      var d2={};
      try{ d2=JSON.parse(localStorage.getItem(LS_DONE)||'{}')||{}; }catch(e){ d2={}; }
      if(isDone(d2)){
        delete d2[short]; delete d2[file];
        btn.textContent='读完本节 ✓';
      } else {
        var day=new Date().toISOString().slice(0,10);
        d2[short]=day; d2[file]=day;
        btn.textContent='✓ 本节已标记读完（再点取消）';
      }
      try{ localStorage.setItem(LS_DONE,JSON.stringify(d2)); }catch(e){}
    });
    box.appendChild(btn);
  }
})();
