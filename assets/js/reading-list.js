/* reading-list.js — 英文阅读列表页（reading.html）
 * 从 reading/manifest.json 渲染章节进度地图；读断点/完成态（localStorage）
 * v2：换书后进度 key 与旧书隔离；支持 manifest.no（列表序号）与 manifest.audio（含逐句跟读标记）
 * 2026-12-05d：断点 / 完成态里的 file 常是完整路径 reading/xxx.md，
 *   manifest 里是纯文件名，匹配与统计必须先规范化，否则继续阅读卡不显示、进度恒为 0。 */
(function(){
  var LS_LAST='irisshare-reading-v2-last';
  var LS_DONE='irisshare-reading-v2-done';
  var listEl=document.getElementById('lessonList');
  var contEl=document.getElementById('continueBox');
  var progressEl=document.getElementById('progressBar');
  var metaEl=document.getElementById('progressMeta');
  if(!listEl) return;

  function esc(s){ var d=document.createElement('div'); d.textContent=s||''; return d.innerHTML; }
  function readLast(){ try{ return JSON.parse(localStorage.getItem(LS_LAST)||'null'); }catch(e){ return null; } }
  function readDone(){ try{ return JSON.parse(localStorage.getItem(LS_DONE)||'{}')||{}; }catch(e){ return {}; } }

  function normPath(raw){
    var f=String(raw==null?'':raw).trim();
    try{ f=decodeURIComponent(f); }catch(e){}
    f=f.replace(/\\/g,'/').replace(/^\/+/,'');
    var parts=f.split('/').filter(function(x){ return x && x!=='.'; });
    for(var i=1;i<parts.length;i++){ if(parts[i]===parts[i-1]){ parts.splice(i,1); i--; } }
    return parts.join('/');
  }
  function shortOf(raw){ return normPath(raw).replace(/^reading\//,''); }
  function isDoneKey(d,f){ return !!(d[f]||d['reading/'+f]); }

  fetch('reading/manifest.json').then(function(r){return r.json();}).then(function(manifest){
    var last=readLast(), done=readDone();
    var lastShort=last&&last.file?shortOf(last.file):'';
    var byChapter={}, order=[];
    manifest.forEach(function(m){
      var ch=(m.chapter||'Ch');
      if(!m.chapter){ var mm=/^(Ch\d+)/.exec(m.file); if(mm) ch=mm[1]; }
      if(!byChapter[ch]){ byChapter[ch]=[]; order.push(ch); }
      byChapter[ch].push(m);
    });

    /* 继续阅读卡 */
    var cur=null;
    if(lastShort){
      manifest.forEach(function(m){ if(m.file===lastShort) cur=m; });
    }
    if(cur && contEl){
      var pct=(last&&last.pct!=null)?last.pct:0;
      contEl.style.display='flex';
      contEl.querySelector('.t2').textContent='继续阅读 · '+(cur.title||cur.file.replace(/\.md$/,''));
      contEl.querySelector('.pct').textContent=pct+'%';
      contEl.href='note.html?file=reading/'+encodeURIComponent(cur.file);
    }

    /* 章节列表 */
    var html='';
    order.forEach(function(ch){
      var items=byChapter[ch].sort(function(a,b){ return a.file.localeCompare(b.file); });
      var chTitle=(items[0]&&(items[0].chapter_title||items[0].book||''))||ch;
      var en=(items[0]&&items[0].chapter_en)||'';
      html+='<section class="rdg-chapter"><h2>'+esc(chTitle)
        +(en?' <span class="en">'+esc(en)+'</span>':'')+'</h2>';
      items.forEach(function(m){
        var f=m.file, fname=f.replace(/\.md$/,'');
        var isDone=isDoneKey(done,f);
        var isCur=cur && cur.file===f;
        var title=m.title||fname;
        var sub=[];
        if(m.pages) sub.push('原文 '+esc(m.pages));
        if(m.words) sub.push(esc(m.words));
        if(m.audio) sub.push('逐句人声');
        if(m.word_audio) sub.push('点词发音');
        if(isDone) sub.push('已完成');
        html+='<a class="rdg-lesson'+(isDone?' done':'')+(isCur?' current':'')+'" href="note.html?file=reading/'+encodeURIComponent(f)+'">'
          +'<span class="no">'+esc(isDone?'✓':(m.no||fname.replace(/^Ch\d+-/,'')))+'</span>'
          +'<span class="t">'+esc(title)+'<small>'+sub.join(' · ')+'</small></span>'
          +'<span class="pages">'+(isCur&&last&&last.pct!=null?(last.pct+'%'):'')+'</span>'
          +'<span class="arrow">→</span></a>';
      });
      html+='</section>';
    });
    listEl.innerHTML=html||'<div class="empty">讲义尚未发布。告诉 Iris 产出第一节。</div>';

    /* 总进度 */
    var total=manifest.length;
    var nDone=manifest.filter(function(m){ return isDoneKey(done,m.file); }).length;
    if(progressEl) progressEl.style.width=total?Math.round(nDone/total*100)+'%':'0%';
    if(metaEl) metaEl.innerHTML='<span>已完成 '+nDone+' / '+total+' 节</span><span>'+(total?Math.round(nDone/total*100):0)+'%</span>';
  }).catch(function(e){
    listEl.innerHTML='<div class="empty">讲义加载失败：'+esc(e.message)+'</div>';
  });
})();
