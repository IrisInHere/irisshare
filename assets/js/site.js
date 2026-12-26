/* site.js — 深色切换 / 字号调节（持久化） / 导航高亮 */
(function(){
  const root=document.documentElement;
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
    themeBtn.textContent=root.getAttribute('data-theme')==='dark'?'☀︎':'☾';
    applyHljs();
    themeBtn.addEventListener('click',()=>{
      const next=root.getAttribute('data-theme')==='dark'?'light':'dark';
      root.setAttribute('data-theme',next);
      try{ localStorage.setItem('irisshare-theme',next); }catch(e){}
      themeBtn.textContent=next==='dark'?'☀︎':'☾';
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
  // 目录抽屉（含字号控件）：默认收起，左侧 << 把手滑出（<< 变 >>），再点收回
  const drawer=document.getElementById('tocDrawer');
  const tocFab=document.getElementById('tocFab');
  if(drawer && tocFab){
    const mq=window.matchMedia('(max-width:860px)');
    const backdrop=document.createElement('div');
    backdrop.className='toc-backdrop';
    document.body.appendChild(backdrop);
    // 移动端背景滚动锁：仅允许抽屉内部滚动，其余滑动一律拦截
    let isLocked=false;
    function lockScroll(){ isLocked=true; document.body.classList.add('toc-lock'); }
    function unlockScroll(){ isLocked=false; document.body.classList.remove('toc-lock'); }
    function onTouchMove(e){
      if(!isLocked) return;
      if(drawer.contains(e.target)) return; // 抽屉内：允许原生滚动
      e.preventDefault();                   // 背景：禁止滚动穿透
    }
    document.addEventListener('touchmove', onTouchMove, {passive:false});
    function openDrawer(){ drawer.classList.add('toc-open'); backdrop.classList.add('show'); tocFab.setAttribute('aria-expanded','true'); if(mq.matches) lockScroll(); }
    function closeDrawer(){ drawer.classList.remove('toc-open'); backdrop.classList.remove('show'); tocFab.setAttribute('aria-expanded','false'); unlockScroll(); }
    function toggleDrawer(){ drawer.classList.contains('toc-open')?closeDrawer():openDrawer(); }
    tocFab.addEventListener('click',toggleDrawer);
    backdrop.addEventListener('click',closeDrawer);
    // 移动端：点目录链接后自动收起抽屉
    drawer.addEventListener('click',e=>{ if(mq.matches && e.target.closest('a.toc-link')) closeDrawer(); });
    // 视口从移动切到桌面时解除锁定
    const onMq=()=>{ if(!mq.matches) unlockScroll(); };
    if(mq.addEventListener) mq.addEventListener('change',onMq); else if(mq.addListener) mq.addListener(onMq);
  }

  /* ---------- 内容保护（轻量层，2026-12-06） ----------
   * 拦复制 / 剪切 / 正文右键 / 正文拖拽；不禁用选中，划词查词与划词翻译必须可用。
   * 这一层只挡顺手复制，挡不住 DevTools、查看源代码、curl、截图 OCR——那是静态站的物理限制。 */
  (function(){
    const NOTICE='© 2026 友间自持 · 本站文章未经许可请勿转载、复制或搬运。';
    let toast=null, timer=null;
    const css=document.createElement('style');
    css.textContent='.cp-toast{position:fixed;left:50%;bottom:32px;transform:translate(-50%,12px);'
      +'z-index:9999;background:var(--accent-solid);color:var(--accent-on);padding:9px 18px;border-radius:2px;'
      +'font-size:13px;box-shadow:0 8px 24px rgba(0,0,0,.18);opacity:0;pointer-events:none;'
      +'transition:opacity .22s ease,transform .22s ease;max-width:88vw;text-align:center;}'
      +'.cp-toast.show{opacity:1;transform:translate(-50%,0);}'
      +'.site-footer .copyright-note{color:var(--text-soft);font-size:12px;}'
      +'.content-copyright{margin-top:40px;padding-top:16px;border-top:1px solid var(--border);'
      +'color:var(--text-soft);font-size:12.5px;line-height:1.7;}';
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
        hint('本页内容未经许可请勿复制');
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
      s.textContent='未经许可请勿转载、复制或搬运本站文章';
      inner.appendChild(s);
    });
  })();
})();
