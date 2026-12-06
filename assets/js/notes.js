/* notes.js — 列表页（阅读笔记 / AI财务 通用）：manifest + 全文搜索 + 分类筛选
 * 卡片渲染为「白底信息卡」（简约风 · 商务蓝）。
 * 页面 body 加 data-folder="ai-finance" 即切换为 AI财务 模块。 */
(function(){
  const FOLDER=document.body.dataset.folder||'notes';
  const listEl=document.getElementById('noteList');
  const tagsEl=document.getElementById('tagBar');
  const searchEl=document.getElementById('searchInput');
  let DATA=[]; let activeGenre=null;

  function stripMd(s){
    return s.replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n?/,'').replace(/[#*`>_=\-]/g,' ').replace(/\s+/g,' ').trim();
  }
  function esc(s){ return (s||'').replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c])); }

  fetch(FOLDER+'/manifest.json')
    .then(r=>r.json())
    .then(async manifest=>{
      const items=await Promise.all(manifest.map(async m=>{
        const raw=await (window.__loadContent
          ? window.__loadContent(FOLDER+'/'+m.file)
          : fetch(FOLDER+'/'+encodeURIComponent(m.file)).then(r=>r.text()));
        return Object.assign({}, m, { raw });
      }));
      DATA=items;
      // 分类（书架）筛选条：按 genre 去重
      const genres=[...new Set(items.map(i=>i.genre).filter(Boolean))].sort();
      tagsEl.innerHTML='<span class="tag all active" data-genre="">全部</span>'
        + genres.map(g=>'<span class="tag" data-genre="'+esc(g)+'">'+esc(g)+'</span>').join('');
      tagsEl.querySelectorAll('.tag').forEach(el=>el.onclick=()=>{
        const g=el.dataset.genre;
        if(activeGenre===g){ activeGenre=null; el.classList.remove('active'); tagsEl.querySelector('.tag.all').classList.add('active'); }
        else{ activeGenre=g; tagsEl.querySelectorAll('.tag').forEach(x=>x.classList.remove('active')); el.classList.add('active'); }
        render();
      });
      render();
      if(searchEl) searchEl.addEventListener('input', render);
    })
    .catch(e=>{ listEl.innerHTML='<div class="empty">加载失败：'+e.message+'</div>'; });

  function render(){
    const q=(searchEl?searchEl.value:'').trim().toLowerCase();
    const filtered=DATA.filter(m=>{
      if(activeGenre && (m.genre||'')!==activeGenre) return false;
      if(!q) return true;
      const hay=((m.title||'')+' '+(m.author||'')+' '+(m.tags||[]).join(' ')+' '+stripMd(m.raw)).toLowerCase();
      return hay.includes(q);
    });
    if(!filtered.length){ listEl.innerHTML='<div class="empty">没有匹配的笔记</div>'; return; }
    listEl.innerHTML=filtered.map(m=>{
      const tags=(m.tags||[]).map(t=>'<span class="tag">'+esc(t)+'</span>').join('');
      const title=esc(m.title||m.file);
      const id=m.book_id?'<span class="bookid">#'+esc(m.book_id)+'</span>':'';
      const metaBits=[esc(m.author||'佚名')];
      if(m.genre) metaBits.push(esc(m.genre));
      if(m.date) metaBits.push(esc(m.date));
      const sum=m.summary?'<div class="sum">'+esc(m.summary)+'</div>':'';
      return '<a class="note-card" href="note.html?file='+FOLDER+'/'+encodeURIComponent(m.file)+'">'
        +'<h3>'+title+id+'</h3>'
        +'<div class="meta">'+metaBits.join(' · ')+'</div>'
        +sum
        +'<div class="ctags">'+tags+'</div></a>';
    }).join('');
  }
})();
