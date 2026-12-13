/* PDF preview: small thumbnails in file lists and a full-page viewer (pdf.js). Works on files and on generated results. */
(function(){
  var cache=new WeakMap(),dcache=new WeakMap();
  function el(t,c){var e=document.createElement(t);if(c)e.className=c;return e}
  function btn(t,label){var b=el('button','pvb');b.type='button';b.textContent=t;b.setAttribute('aria-label',label);return b}
  function isImg(f){return !!f&&(((f.type||'').indexOf('image/')===0)||/\.(jpe?g|png|webp|gif|bmp)$/i.test(f.name||''))}
  function bytesOf(src){
    if(typeof Blob!=='undefined'&&src instanceof Blob)return src.arrayBuffer().then(function(b){return new Uint8Array(b)});
    return Promise.resolve(src.bytes instanceof Uint8Array?src.bytes:new Uint8Array(src.bytes));
  }
  function loadPdf(src){
    if(!window.pdfjsLib)return Promise.reject(new Error('nolib'));
    return bytesOf(src).then(function(u8){return pdfjsLib.getDocument({data:u8.slice()}).promise});
  }
  /* one shared pdf.js document per file or result */
  function doc(src){
    if(dcache.has(src))return dcache.get(src);
    var d=loadPdf(src);dcache.set(src,d);return d;
  }
  /* draw page n into a canvas about w pixels wide; resolves to the page's width/height ratio */
  function page(d,n,canvas,w){
    return d.getPage(n).then(function(pg){
      var v1=pg.getViewport({scale:1}),sc=(w*(window.devicePixelRatio>1?1.5:1))/v1.width,vp=pg.getViewport({scale:sc});
      canvas.width=Math.ceil(vp.width);canvas.height=Math.ceil(vp.height);
      return pg.render({canvasContext:canvas.getContext('2d'),viewport:vp}).promise.then(function(){return v1.width/v1.height});
    });
  }
  /* small image of page 1 (cached per file and width) */
  function thumb(src,w){
    w=w||48;var m=cache.get(src);if(!m){m={};cache.set(src,m)}
    if(m[w])return m[w];
    m[w]=(async function(){
      if(isImg(src))return{url:URL.createObjectURL(src),pages:1};
      var d=await doc(src),c=document.createElement('canvas');
      await page(d,1,c,w*1.6);
      return{url:c.toDataURL('image/jpeg',.82),pages:d.numPages};
    })();
    return m[w];
  }
  /* full viewer in a window over the page */
  function open(src,title,onDownload,startPage){
    if(document.querySelector('.pv'))return;
    var ov=el('div','pv'),box=el('div','pvbox'),bar=el('div','pvbar'),body=el('div','pvbody'),pdf=null,io=null,z=1;
    ov.setAttribute('role','dialog');ov.setAttribute('aria-modal','true');ov.setAttribute('aria-label','Preview of '+title);
    var t=el('b','pvt');t.textContent=title;var cnt=el('span','pvc');var sp=el('span','sp');
    bar.appendChild(t);bar.appendChild(cnt);bar.appendChild(sp);
    var zo=btn('−','Zoom out'),zi=btn('+','Zoom in');bar.appendChild(zo);bar.appendChild(zi);
    if(onDownload){var d=btn('Download','Download this file');d.className='go';d.addEventListener('click',onDownload);bar.appendChild(d)}
    var x=btn('×','Close preview');x.className='pvb pvx';bar.appendChild(x);
    box.appendChild(bar);box.appendChild(body);ov.appendChild(box);document.body.appendChild(ov);
    var prev=document.activeElement;x.focus();
    function setZ(v){z=Math.max(.5,Math.min(1.5,v));body.style.setProperty('--z',z)}
    setZ(1);zo.addEventListener('click',function(){setZ(z-.25)});zi.addEventListener('click',function(){setZ(z+.25)});
    function close(){document.removeEventListener('keydown',key);if(io)io.disconnect();try{if(pdf)pdf.destroy()}catch(e){}ov.remove();if(prev&&prev.focus)prev.focus()}
    function key(e){if(e.key==='Escape')close()}
    document.addEventListener('keydown',key);x.addEventListener('click',close);
    ov.addEventListener('mousedown',function(e){if(e.target===ov)close()});
    if(isImg(src)){var im=el('img','pvimg');im.alt=title;im.src=URL.createObjectURL(src);body.appendChild(im);return}
    body.textContent='Loading…';
    loadPdf(src).then(function(doc){
      pdf=doc;body.textContent='';cnt.textContent=doc.numPages+' page'+(doc.numPages>1?'s':'');
      io=new IntersectionObserver(function(es){es.forEach(function(en){if(en.isIntersecting&&!en.target._done){en.target._done=true;render(en.target)}})},{root:body,rootMargin:'700px 0px'});
      doc.getPage(1).then(function(p1){
        var v=p1.getViewport({scale:1}),ratio=v.width+' / '+v.height;
        for(var k=1;k<=doc.numPages;k++){var h=el('div','pvpage');h._k=k;h.style.aspectRatio=ratio;var n=el('span','pvn');n.textContent='Page '+k;h.appendChild(n);body.appendChild(h);io.observe(h)}
        if(startPage>1){var tg=body.children[startPage-1];if(tg)tg.scrollIntoView({block:'start'})}
      });
    }).catch(function(e){body.textContent=e&&e.message==='nolib'?'The preview needs the PDF library. Check your internet connection and reload.':'This file could not be previewed.'});
    function render(h){
      pdf.getPage(h._k).then(function(pg){
        var v1=pg.getViewport({scale:1}),vp=pg.getViewport({scale:1100/v1.width}),c=document.createElement('canvas');
        c.width=Math.ceil(vp.width);c.height=Math.ceil(vp.height);h.style.aspectRatio=v1.width+' / '+v1.height;
        return pg.render({canvasContext:c.getContext('2d'),viewport:vp}).promise.then(function(){var n=h.querySelector('.pvn');h.textContent='';h.appendChild(c);if(n)h.appendChild(n)});
      });
    }
  }
  window.TBP={thumb:thumb,open:open,isImg:isImg,doc:doc,page:page};
})();
