/* links.js — 常用网站：links/manifest.json 驱动，按分类分组 + 筛选 + 搜索
 * 卡片沿用站点「白底信息卡」；外链一律新标签页打开并带 noopener/noreferrer。 */
(function(){
  'use strict';
  var listEl=document.getElementById('linkGroups');
  var tagsEl=document.getElementById('tagBar');
  var searchEl=document.getElementById('searchInput');
  var DATA={categories:[],items:[]};
  var activeCat=null;

  function esc(s){ return (s==null?'':String(s)).replace(/[&<>"]/g,function(c){
    return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c];
  }); }
  function safeUrl(u){ return /^https?:\/\//i.test(u||'') ? u : '#'; }
  function catName(key){
    var c=DATA.categories.filter(function(x){ return x.key===key; })[0];
    return c?c.name:key;
  }

  fetch('links/manifest.json')
    .then(function(r){ if(!r.ok) throw new Error(r.status); return r.json(); })
    .then(function(m){
      DATA.categories=(m&&m.categories)||[];
      DATA.items=(m&&m.items)||[];
      buildTags();
      render();
      if(searchEl) searchEl.addEventListener('input',render);
    })
    .catch(function(e){ listEl.innerHTML='<div class="empty">加载失败：'+esc(e.message)+'</div>'; });

  function buildTags(){
    tagsEl.innerHTML='<span class="tag all active" data-cat="">全部</span>'
      + DATA.categories.map(function(c){
          return '<span class="tag" data-cat="'+esc(c.key)+'">'+esc(c.name)+'</span>';
        }).join('');
    tagsEl.querySelectorAll('.tag').forEach(function(el){
      el.onclick=function(){
        var k=el.dataset.cat;
        if(activeCat===k){ activeCat=null; }
        else{ activeCat=k||null; }
        tagsEl.querySelectorAll('.tag').forEach(function(x){ x.classList.remove('active'); });
        var target=activeCat?tagsEl.querySelector('.tag[data-cat="'+activeCat+'"]'):tagsEl.querySelector('.tag.all');
        if(target) target.classList.add('active');
        render();
      };
    });
  }

  function render(){
    var q=(searchEl?searchEl.value:'').trim().toLowerCase();
    var html='', shown=0;

    DATA.categories.forEach(function(c){
      if(activeCat && activeCat!==c.key) return;
      var matched=DATA.items.filter(function(x){
        if(x.cat!==c.key) return false;
        if(!q) return true;
        var hay=[x.name,x.en,x.desc,x.domain,catName(x.cat)].join(' ').toLowerCase();
        return hay.indexOf(q)>=0;
      });
      if(!matched.length) return;
      shown+=matched.length;
      html+='<section class="lk-group">'
        +'<div class="lk-group-head"><h2>'+esc(c.name)+'</h2>'
        +'<span class="lk-group-en">'+esc(c.en||'')+'</span>'
        +'<span class="lk-group-count">'+matched.length+' 个 · '+esc(c.desc||'')+'</span></div>'
        +'<div class="lk-grid">'
        + matched.map(function(x){
            return '<a class="lk-card" href="'+esc(safeUrl(x.url))+'" target="_blank" rel="noopener noreferrer">'
              +'<div class="lk-card-top"><h3>'+esc(x.name)+'</h3><span class="lk-arrow" aria-hidden="true">↗</span></div>'
              +(x.en?'<div class="lk-en">'+esc(x.en)+'</div>':'')
              +(x.desc?'<p class="lk-desc">'+esc(x.desc)+'</p>':'')
              +'<div class="lk-foot"><span class="lk-domain">'+esc(x.domain||'')+'</span>'
              +'<span class="lk-cat">'+esc(c.name)+'</span></div></a>';
          }).join('')
        +'</div></section>';
    });

    listEl.innerHTML=shown?html:'<div class="empty">没有匹配的网站</div>';
  }
})();
