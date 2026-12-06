/* home.js — 首页「正在读 / 目录数字 / 最新更新」由四个 manifest 驱动，零手改
 * 数据源：reading / notes / ai-finance / links 的 manifest.json
 * 进度口径与阅读页一致：localStorage irisshare-reading-v2-done / -last
 * 单个 manifest 失败只降级为空数组，不影响其余区块渲染。
 * links/manifest.json 是对象（categories + items），与其余三个数组型不同，读取时做兼容。
 * 2026-12-05d：断点里存的是完整路径 reading/xxx.md，manifest 里是纯文件名；
 *   继续阅读链接必须先规范化再用 manifest 校验，否则拼出 reading/reading/… → 404。 */
(function(){
  'use strict';
  var LS_DONE='irisshare-reading-v2-done';
  var LS_LAST='irisshare-reading-v2-last';

  function esc(s){ var d=document.createElement('div'); d.textContent=(s==null?'':String(s)); return d.innerHTML; }
  function byId(id){ return document.getElementById(id); }
  function getJSON(p){
    return fetch(p).then(function(r){ if(!r.ok) throw new Error(p+' '+r.status); return r.json(); })
                    .catch(function(){ return []; });
  }
  function readLS(k){ try{ return JSON.parse(localStorage.getItem(k)||'null'); }catch(e){ return null; } }

  /* 路径规范化：解码 → 反斜杠转正 → 折叠重复的相邻目录名（reading/reading/→reading/）
   * → 剥掉 reading/ 前缀，得到 manifest 里的纯文件名。 */
  function normPath(raw){
    var f=String(raw==null?'':raw).trim();
    try{ f=decodeURIComponent(f); }catch(e){}
    f=f.replace(/\\/g,'/').replace(/^\/+/,'');
    var parts=f.split('/').filter(function(x){ return x && x!=='.'; });
    for(var i=1;i<parts.length;i++){ if(parts[i]===parts[i-1]){ parts.splice(i,1); i--; } }
    return parts.join('/');
  }
  function readShort(raw){ return normPath(raw).replace(/^reading\//,''); }

  Promise.all([
    getJSON('reading/manifest.json'),
    getJSON('notes/manifest.json'),
    getJSON('ai-finance/manifest.json'),
    getJSON('links/manifest.json')
  ]).then(function(res){
    var rd=res[0]||[], nt=res[1]||[], ai=res[2]||[], lkRaw=res[3];
    var lkItems=(lkRaw && lkRaw.items) ? lkRaw.items : (Array.isArray(lkRaw)?lkRaw:[]);
    var lkCats=(lkRaw && lkRaw.categories) ? lkRaw.categories : [];
    var last=rd[rd.length-1]||{};

    /* ① 事实小标签：数字自动 */
    if(byId('hmFactLessons')) byId('hmFactLessons').textContent=rd.length?rd.length+' 节':'—';
    if(byId('hmFactNotes'))  byId('hmFactNotes').textContent=nt.length?nt.length+' 篇':'—';

    /* ② 正在读：章节 / 进度 / 继续阅读入口 */
    var chapter=[last.chapter,last.chapter_en,last.chapter_title].filter(Boolean).join(' · ');
    if(byId('hmChapter')) byId('hmChapter').textContent=chapter||'讲义整理中…';
    var done=readLS(LS_DONE)||{};
    /* 完成态可能是纯文件名（新）或完整路径（旧数据），两种都算 */
    var nDone=rd.filter(function(m){ return !!(done[m.file]||done['reading/'+m.file]); }).length;
    var pct=rd.length?Math.round(nDone/rd.length*100):0;
    if(byId('hmBar')) byId('hmBar').style.width=pct+'%';
    if(byId('hmBarMeta')){
      byId('hmBarMeta').textContent='已上线 '+rd.length+' 节 · 已完成 '+nDone+' / '+rd.length+' 节'
        +(last.next?' · 下一节 '+last.next:'');
    }
    var cont=byId('hmContinue');
    if(cont){
      var lastRead=readLS(LS_LAST);
      var f=readShort(lastRead&&lastRead.file?lastRead.file:(last.file||''));
      /* 断点可能指向已下线的旧讲义：只用 manifest 里确实存在的文件名，否则回退最新一节 */
      if(!f || !rd.some(function(m){ return m.file===f; })) f=last.file||'';
      cont.href=f?('note.html?file=reading/'+encodeURIComponent(f)):'reading.html';
    }

    /* ③ 目录卡底部：条数 + 精选（常用网站显示站数 / 分类数） */
    if(byId('hmCardReading')){
      byId('hmCardReading').textContent='已上线 '+rd.length+' 节'+(last.unit?' · '+last.unit:'');
    }
    if(byId('hmCardNotes')){
      var top=nt.slice().sort(function(a,b){ return String(b.date||'').localeCompare(String(a.date||'')); }).slice(0,3);
      var h=esc(nt.length+' 篇');
      if(top.length){
        h+='<br><span class="hm-mini">最近：'
          +top.map(function(m){ return esc(m.title||m.file); }).join(' · ')+'</span>';
      }
      byId('hmCardNotes').innerHTML=h;
    }
    if(byId('hmCardAI')) byId('hmCardAI').textContent=ai.length+' 篇';
    if(byId('hmCardLinks')){
      byId('hmCardLinks').textContent=lkItems.length+' 个网站'
        +(lkCats.length?' · '+lkCats.length+' 类':'');
    }

    /* ④ 最新更新：三个内容 manifest 合并按日期倒序取 5 条（Journal 式纯列表）
     * 常用网站是外部链接清单、无内容日期，不进入更新流。 */
    var rows=[];
    function push(list,mod,folder){
      (list||[]).forEach(function(m){
        rows.push({
          date:m.date||'',
          title:m.title||m.file,
          mod:mod,
          href:'note.html?file='+folder+'/'+encodeURIComponent(m.file)
        });
      });
    }
    push(rd,'英文阅读','reading');
    push(nt,'阅读笔记','notes');
    push(ai,'AI财务','ai-finance');
    rows.sort(function(a,b){ return String(b.date).localeCompare(String(a.date)); });
    rows=rows.slice(0,5);

    var j=byId('hmJournal');
    if(j){
      j.innerHTML=rows.length?rows.map(function(r){
        return '<a class="hm-jrow" href="'+esc(r.href)+'">'
          +'<time>'+esc(r.date)+'</time>'
          +'<span class="hm-jt">'+esc(r.title)+'</span>'
          +'<span class="hm-jm">'+esc(r.mod)+'</span>'
          +'<span class="hm-ja">→</span></a>';
      }).join(''):'<div class="empty">暂无更新</div>';
    }
  });
})();
