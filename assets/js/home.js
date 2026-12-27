/* home.js — 首页栏目计数与 Latest 更新流，由 synthesis / praxis / foray 三个 manifest 驱动，零手改 */
(function(){
  'use strict';
  function esc(s){ var d=document.createElement('div'); d.textContent=(s==null?'':String(s)); return d.innerHTML; }
  function byId(id){ return document.getElementById(id); }
  function getJSON(p){
    return fetch(p).then(function(r){ if(!r.ok) throw new Error(p+' '+r.status); return r.json(); })
                    .catch(function(){ return []; });
  }
  var COLUMNS=[
    { folder:'synthesis', name:'Synthesis' },
    { folder:'praxis',    name:'Praxis' },
    { folder:'foray',     name:'Foray' }
  ];

  Promise.all(COLUMNS.map(function(c){ return getJSON(c.folder+'/manifest.json'); }))
    .then(function(res){
      var rows=[], total=0;
      COLUMNS.forEach(function(c,i){
        var list=Array.isArray(res[i])?res[i]:[];
        total+=list.length;
        var foot=byId('hmCard'+c.name);
        if(foot){
          foot.textContent=list.length
            ? list.length+' '+(list.length===1?'entry':'entries')
            : 'New column · first entry coming soon';
        }
        list.forEach(function(m){
          rows.push({
            date:m.date||m.updated||'',
            title:m.title||m.file,
            col:c.name,
            href:'note.html?file='+c.folder+'/'+encodeURIComponent(m.file)
          });
        });
      });
      if(byId('hmFactEntries')) byId('hmFactEntries').textContent=total+' '+(total===1?'entry':'entries');
      rows.sort(function(a,b){ return String(b.date).localeCompare(String(a.date)); });
      rows=rows.slice(0,6);

      var j=byId('hmJournal');
      if(j){
        j.innerHTML=rows.length?rows.map(function(r){
          return '<a class="hm-jrow" href="'+esc(r.href)+'">'
            +'<time>'+esc(r.date)+'</time>'
            +'<span class="hm-jt">'+esc(r.title)+'</span>'
            +'<span class="hm-jm">'+esc(r.col)+'</span>'
            +'<span class="hm-ja">→</span></a>';
        }).join(''):'<div class="empty">First entries are being written. Check back soon.</div>';
      }
    });
})();
