/* content.js — 文章正文加载器（源仓库与部署产物共用）
 * 部署产物里不再放可读的 .md：正文以 UTF-8 base64 存于 content/<栏目>/<文件名>.txt。
 * URL 上的 ?file=reading/xxx.md、各 manifest 的 file 字段、localStorage 断点全部沿用原样，
 * 这里只做「逻辑路径 → 实际内容文件」映射 + 解码，其余代码零改动。
 * 注意：这是提高取用门槛，不是加密。浏览器能显示的内容，访客总能拿到。 */
(function(){
  'use strict';
  function contentPath(file){
    var f=String(file||'').replace(/^\/+/,'');
    var m=/^(reading|notes|ai-finance)\/(.+)\.md$/i.exec(f);
    if(!m) return f;                       // 非文章文件（兜底）：原样请求
    return 'content/'+m[1]+'/'+encodeURIComponent(m[2])+'.txt';
  }
  function decode(b64){
    var bin=atob(String(b64).replace(/\s/g,''));
    var bytes=new Uint8Array(bin.length);
    for(var i=0;i<bin.length;i++) bytes[i]=bin.charCodeAt(i);
    if(window.TextDecoder) return new TextDecoder('utf-8').decode(bytes);
    return decodeURIComponent(escape(bin));
  }
  window.__contentPath=contentPath;
  window.__loadContent=function(file){
    var url=contentPath(file);
    return fetch(url).then(function(r){
      if(!r.ok) throw new Error(r.status);
      return r.text();
    }).then(function(t){
      return /\.txt$/i.test(url) ? decode(t) : t;
    }).catch(function(err){
      // 本地直接预览源仓库时没有 content/ 产物，回退读原始 .md；
      // 公开产物仓库里不存在 .md，这个回退永远不会命中，不会泄漏原文。
      if(url===file) throw err;
      return fetch(file).then(function(r){ if(!r.ok) throw err; return r.text(); });
    });
  };
})();
