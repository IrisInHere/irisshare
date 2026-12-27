/* site.js — 深色切换 / 字号调节（持久化） / 导航高亮 */
(function(){
  const root=document.documentElement;
  // 顶栏当天日期（DD.MM.YYYY，与 lixiaolai.com 一致），静态 HTML 中为兜底日期
  (function syncBrandDate(){
    const d=new Date(), p=n=>String(n).padStart(2,'0');
    const el=document.getElementById('brandDate');
    if(el) el.textContent=' — '+p(d.getDate())+'.'+p(d.getMonth()+1)+'.'+d.getFullYear();
    const hd=document.querySelector('.hm-date');
    if(hd) hd.textContent=p(d.getDate())+' '+['JAN','FEB','MAR','APR','MAY','JUN','JUL','AUG','SEP','OCT','NOV','DEC'][d.getMonth()]+' '+d.getFullYear();
  })();
  // 同步顶栏实际高度（手机端导航换行后更高），供吸顶工具栏定位
  function syncHeaderH(){
    const h=document.querySelector('.site-header');
    if(h) root.style.setProperty('--header-h', h.offsetHeight+'px');
  }
  syncHeaderH();
  window.addEventListener('resize', syncHeaderH);  function applyHljs(){
    const link=document.getElementById('hljs-theme');
    if(link) link.setAttribute('href', root.getAttribute('data-theme')==='dark'?'assets/css/hljs-dark.css':'assets/css/hljs-light.css');
  }
  const themeBtn=document.getElementById('themeToggle');
  if(themeBtn){
    applyHljs();
    themeBtn.addEventListener('click',()=>{
      const next=root.getAttribute('data-theme')==='dark'?'light':'dark';
      root.setAttribute('data-theme',next);
      try{ localStorage.setItem('irisshare-theme',next); }catch(e){}
      applyHljs();
    });
  }
  // 字号（笔记页）
  const dec=document.getElementById('fontDec');
  if(dec){
    const inc=document.getElementById('fontInc');
    const reset=document.getElementById('fontReset');
    const lbl=document.getElementById('fontLabel');
    const MIN=14,MAX=24,DEF=18;
    let px=parseInt(localStorage.getItem('irisshare-font')||DEF,10);
    function apply(v){
      px=Math.max(MIN,Math.min(MAX,v));
      document.querySelectorAll('.note-content').forEach(el=>el.style.setProperty('--content-font-size',px+'px'));
      if(lbl) lbl.textContent=px+'px';
      try{ localStorage.setItem('irisshare-font',px); }catch(e){}
    }
    apply(px);
    dec.onclick=()=>apply(px-1);
    inc.onclick=()=>apply(px+1);
    reset.onclick=()=>apply(DEF);
  }
  // 阅读进度（右侧目录底部 reading-meter，参考站点阵样式）
  const meter=document.querySelector('.reading-meter');
  if(meter){
    const fill=document.getElementById('rmFill');
    const rest=document.getElementById('rmRest');
    const pct=document.getElementById('rmPct');
    const body=document.getElementById('noteBody');
    const TOTAL=20, BLOCK='█', DOT='░';
    function updateMeter(){
      if(!body) return;
      const rect=body.getBoundingClientRect();
      const top=rect.top+window.scrollY;
      const denom=Math.max(1, rect.height-window.innerHeight*0.6);
      let ratio=(window.scrollY-top+window.innerHeight*0.4)/denom;
      ratio=Math.min(1,Math.max(0,ratio));
      const n=Math.round(ratio*TOTAL);
      if(fill) fill.textContent=BLOCK.repeat(Math.min(TOTAL,Math.max(0,n)));
      if(rest) rest.textContent=DOT.repeat(TOTAL-Math.min(TOTAL,Math.max(0,n)));
      if(pct){ const p=Math.round(ratio*100); pct.textContent=(p<10?'0':'')+p+'%'; }
    }
    updateMeter();
    window.addEventListener('scroll',updateMeter,{passive:true});
    window.addEventListener('resize',updateMeter);
  }

  // 手机端目录抽屉（<=900px）：右缘把手展开 / 收起按钮、遮罩、Esc、点条目自动收起
  const tocAside=document.getElementById('tocAside');
  const tocHandle=document.getElementById('tocHandle');
  if(tocAside && tocHandle){
    const scrim=document.getElementById('tocScrim');
    const closeBtn=document.getElementById('tocClose');
    const mq=window.matchMedia('(max-width:900px)');
    const isOpen=()=>tocAside.classList.contains('open');
    const openDrawer=()=>{ tocAside.classList.add('open'); if(scrim) scrim.classList.add('show'); tocHandle.setAttribute('aria-expanded','true'); };
    const closeDrawer=()=>{ tocAside.classList.remove('open'); if(scrim) scrim.classList.remove('show'); tocHandle.setAttribute('aria-expanded','false'); };
    tocHandle.addEventListener('click',()=>{ isOpen()?closeDrawer():openDrawer(); });
    if(closeBtn) closeBtn.addEventListener('click',closeDrawer);
    if(scrim) scrim.addEventListener('click',closeDrawer);
    document.addEventListener('keydown',e=>{ if(e.key==='Escape' && isOpen()) closeDrawer(); });
    // 点目录条目：先收起抽屉，再滚到对应小节（避免抽屉动画挡视线）
    tocAside.addEventListener('click',e=>{
      const a=e.target.closest && e.target.closest('a.toc-link');
      if(!a) return;
      if(mq.matches) closeDrawer();
      const el=document.getElementById((a.getAttribute('href')||'').slice(1));
      if(el){ e.preventDefault(); setTimeout(()=>el.scrollIntoView({behavior:'auto', block:'start'}), mq.matches?60:0); }
    });
    const onChange=()=>{ if(!mq.matches && isOpen()) closeDrawer(); };
    if(mq.addEventListener) mq.addEventListener('change',onChange); else if(mq.addListener) mq.addListener(onChange);
  }

  /* ---------- 内容保护（轻量层，2026-12-06） ----------
   * 拦复制 / 剪切 / 正文右键 / 正文拖拽；不禁用选中，划词查词与划词翻译必须可用。
   * 这一层只挡顺手复制，挡不住 DevTools、查看源代码、curl、截图 OCR——那是静态站的物理限制。 */
  (function(){
    const NOTICE='© 2026 Evolution · @IRIS (友间自持) · Original writing. Please do not reproduce without permission.';
    let toast=null, timer=null;
    const css=document.createElement('style');
    css.textContent='.cp-toast{position:fixed;left:50%;bottom:32px;transform:translate(-50%,12px);'
      +'z-index:9999;background:var(--paper);color:var(--link);border:1px solid var(--line-strong);padding:9px 18px;border-radius:var(--radius);'
      +'font-size:13px;opacity:0;pointer-events:none;'
      +'transition:opacity .22s ease,transform .22s ease;max-width:88vw;text-align:center;}'
      +'.cp-toast.show{opacity:1;transform:translate(-50%,0);}'
      +'.site-footer .copyright-note{color:var(--text-soft);font-size:12px;}'
      +'.content-copyright{margin:2.4em 0 0;padding-top:20px;border-top:1px dashed var(--line-strong);'
      +'color:var(--text-faint);font-size:.82rem;font-style:italic;line-height:1.6;}';
    document.head.appendChild(css);

    function hint(msg){
      if(!toast){ toast=document.createElement('div'); toast.className='cp-toast'; toast.setAttribute('role','status'); document.body.appendChild(toast); }
      toast.textContent=msg;
      toast.classList.add('show');
      clearTimeout(timer);
      timer=setTimeout(()=>toast.classList.remove('show'),2200);
    }
    function editable(t){
      const el=t&&t.nodeType===3?t.parentNode:t;
      if(!el) return false;
      if(el.isContentEditable) return true;
      const tag=el.tagName||'';
      return tag==='INPUT'||tag==='TEXTAREA'||!!(el.closest&&el.closest('input,textarea,[contenteditable]'));
    }
    ['copy','cut'].forEach(type=>{
      document.addEventListener(type,e=>{
        if(editable(e.target)) return;          // 搜索框等输入区域不拦
        e.preventDefault();
        if(e.clipboardData){ try{ e.clipboardData.setData('text/plain',NOTICE); }catch(err){} }
        hint('Original writing — please do not reproduce without permission.');
      },true);
    });
    ['contextmenu','dragstart'].forEach(type=>{
      document.addEventListener(type,e=>{
        const el=e.target&&e.target.nodeType===3?e.target.parentNode:e.target;
        if(!el||!el.closest||!el.closest('.note-content')) return;
        if(editable(e.target)) return;
        e.preventDefault();
        if(type==='contextmenu') hint('本页内容未经许可请勿复制');
      },true);
    });
    document.querySelectorAll('.site-footer .inner').forEach(inner=>{
      if(inner.querySelector('.copyright-note')) return;
      const s=document.createElement('span');
      s.className='copyright-note';
      s.textContent='Original writing · Please do not reproduce without permission';
      inner.appendChild(s);
    });
  })();
})();
