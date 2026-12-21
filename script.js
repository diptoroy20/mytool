(function(){
  if(window.pdfjsLib){pdfjsLib.GlobalWorkerOptions.workerSrc='https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';}

  /* ---------- tabs and theme ---------- */
  var tabs=document.querySelectorAll('button.tab');
  function show(t){
    tabs.forEach(function(x){x.classList.toggle('on',x.dataset.t===t)});
    document.querySelectorAll('section.tool').forEach(function(s){s.hidden=(s.id!=='t-'+t)});
    document.querySelectorAll('#sidebar [data-id]').forEach(function(a){a.classList.toggle('on',a.dataset.id===t)});
    document.querySelectorAll('#sidebar details').forEach(function(d){d.classList.toggle('has-on',!!d.querySelector('.on'));d.open=false});
    try{if(t!=='home'){var rc=JSON.parse(localStorage.getItem('tbx-recent')||'[]');rc=[t].concat(rc.filter(function(x){return x!==t})).slice(0,4);localStorage.setItem('tbx-recent',JSON.stringify(rc))}}catch(e){}
    window.scrollTo(0,0);
    if(window.TB&&TB.afterShow)TB.afterShow(t);
  }
  document.querySelectorAll('[data-t]').forEach(function(b){b.addEventListener('click',function(){show(b.dataset.t)})});

  /* ---------- shared helpers ---------- */
  function download(data,name,type){
    var blob=data instanceof Blob?data:new Blob([data],{type:type});
    var url=URL.createObjectURL(blob),a=document.createElement('a');
    a.href=url;a.download=name;document.body.appendChild(a);a.click();a.remove();
    setTimeout(function(){URL.revokeObjectURL(url)},1500);
  }
  function esc(s){return s.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;')}
  function baseName(f){return f.name.replace(/\.pdf$/i,'')}
  function size(n){return n>1048576?(n/1048576).toFixed(1)+' MB':Math.max(1,Math.round(n/1024))+' KB'}
  function sleep(ms){return new Promise(function(r){setTimeout(r,ms)})}
  window.TB={show:show,download:download,size:size,sleep:sleep};

  async function readPdf(file,onProgress){
    var buf=await file.arrayBuffer();
    var pdf=await pdfjsLib.getDocument({data:buf}).promise;
    var pages=[];
    for(var p=1;p<=pdf.numPages;p++){
      var page=await pdf.getPage(p);
      var tc=await page.getTextContent();
      pages.push(tc.items.filter(function(i){return i.str&&i.str.trim()}).map(function(i){return{s:i.str,x:i.transform[4],y:i.transform[5],w:i.width}}));
      onProgress(p/pdf.numPages);
    }
    return{pdf:pdf,pages:pages};
  }
  function groupLines(items){
    var sorted=items.slice().sort(function(a,b){return b.y-a.y||a.x-b.x});
    var lines=[],cur=null;
    sorted.forEach(function(it){
      if(cur&&Math.abs(cur.y-it.y)<=3){cur.items.push(it)}else{cur={y:it.y,items:[it]};lines.push(cur)}
    });
    lines.forEach(function(l){l.items.sort(function(a,b){return a.x-b.x})});
    return lines;
  }
  function rowsFor(items,gap){
    return groupLines(items).map(function(l){
      var cells=[],c=null,end=0;
      l.items.forEach(function(it){
        if(c!==null&&it.x-end<=gap){c+=(it.x-end>1?' ':'')+it.s}else{if(c!==null)cells.push(c);c=it.s}
        end=it.x+it.w;
      });
      if(c!==null)cells.push(c);
      return cells.map(function(v){
        var t=v.trim();
        if(/^-?[\d,]*\.?\d+$/.test(t)&&!isNaN(t.replace(/,/g,''))){
          var pl=t.replace(/,/g,'');
          if(/^-?0\d/.test(pl)||pl.replace(/[-.]/g,'').length>15)return t;   /* keep phone numbers, IDs and codes as text */
          return Number(pl);
        }
        return t;
      });
    });
  }
  function paragraphsFor(items){
    var lines=groupLines(items).map(function(l){
      var t='',end=null;
      l.items.forEach(function(it){t+=(end!==null&&it.x-end>1?' ':'')+it.s;end=it.x+it.w});
      return{y:l.y,t:t.trim()};
    });
    var gaps=[];for(var i=1;i<lines.length;i++)gaps.push(lines[i-1].y-lines[i].y);
    var med=gaps.length?gaps.slice().sort(function(a,b){return a-b})[Math.floor(gaps.length/2)]:0;
    var paras=[],cur='';
    lines.forEach(function(l,i){
      if(i>0&&med>0&&(lines[i-1].y-l.y)>med*1.5){paras.push(cur);cur=l.t}else{cur+=(cur?' ':'')+l.t}
    });
    if(cur)paras.push(cur);
    return paras;
  }

  /* ---------- PDF to Documents ---------- */
  function docxBlob(pagesParas){
    var body='';
    pagesParas.forEach(function(paras,i){
      if(i>0)body+='<w:p><w:r><w:br w:type="page"/></w:r></w:p>';
      paras.forEach(function(t){body+='<w:p><w:r><w:t xml:space="preserve">'+esc(t)+'</w:t></w:r></w:p>'});
    });
    var z=new JSZip();
    z.file('[Content_Types].xml','<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>');
    z.file('_rels/.rels','<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>');
    z.file('word/document.xml','<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>'+body+'</w:body></w:document>');
    return z.generateAsync({type:'blob',mimeType:'application/vnd.openxmlformats-officedocument.wordprocessingml.document'});
  }
  function csvText(pages){
    var rows=[];pages.forEach(function(p){rows=rows.concat(rowsFor(p,10))});
    return rows.map(function(r){return r.map(function(v){v=String(v);return /[",\n]/.test(v)?'"'+v.replace(/"/g,'""')+'"':v}).join(',')}).join('\r\n');
  }
  window.TBC={readPdf:readPdf,rowsFor:rowsFor,paragraphsFor:paragraphsFor,docxBlob:docxBlob,csvText:csvText,esc:esc};

  /* ---------- reversible converters ---------- */
  function converter(c){
    var A=document.getElementById(c.a),B=document.getElementById(c.b);if(!A)return;
    var wrap=A.closest('.calc'),F=document.getElementById(c.id+'F'),R=document.getElementById(c.id+'R'),
        live=document.getElementById(c.id+'Live'),tb=document.getElementById(c.id+'Table'),rev=false,idle='Type a value to see the calculation.';
    function fmt(n){return String(parseFloat(n.toFixed(2)))}
    function src(){return rev?B:A}function dst(){return rev?A:B}
    function times(){return rev?!c.mul:c.mul}
    function conv(v){return times()?v*c.k:v/c.k}
    function apply(){
      wrap.classList.toggle('rev',rev);F.classList.toggle('on',!rev);R.classList.toggle('on',rev);
      F.setAttribute('aria-pressed',String(!rev));R.setAttribute('aria-pressed',String(rev));
      src().readOnly=false;dst().readOnly=true;
      src().closest('.field').querySelector('.role').textContent='You type';
      dst().closest('.field').querySelector('.role').textContent='Result';
    }
    function update(){
      var v=parseFloat(src().value);
      if(!isFinite(v)||v<0){dst().value='';live.textContent=idle;return}
      var r=conv(v);dst().value=fmt(r);
      live.textContent=fmt(v)+' '+(rev?c.ub:c.ua)+(times()?' × ':' ÷ ')+c.kd+' = '+fmt(r)+' '+(rev?c.ua:c.ub);
    }
    function setDir(r){if(r===rev)return;var val=dst().value;rev=r;apply();src().value=val;update();src().focus()}
    F.addEventListener('click',function(){setDir(false)});R.addEventListener('click',function(){setDir(true)});
    document.getElementById(c.id+'Swap').addEventListener('click',function(){setDir(!rev)});
    A.addEventListener('input',function(){if(!rev)update()});B.addEventListener('input',function(){if(rev)update()});
    document.getElementById(c.clear).addEventListener('click',function(){A.value='';B.value='';live.textContent=idle;src().focus()});
    document.getElementById(c.copy).addEventListener('click',function(){
      if(!dst().value)return;var b=this;
      if(navigator.clipboard)navigator.clipboard.writeText(live.textContent).then(function(){b.textContent='Copied';setTimeout(function(){b.textContent='Copy result'},1200)},function(){});
    });
    c.rows.forEach(function(a){
      var bv=fmt(c.mul?a*c.k:a/c.k),tr=tb.insertRow();tr.tabIndex=0;
      tr.insertCell().textContent=a+' '+c.ua;tr.insertCell().textContent=bv+' '+c.ub;
      function pick(){src().value=rev?bv:String(a);update();src().scrollIntoView({behavior:'smooth',block:'center'})}
      tr.addEventListener('click',pick);tr.addEventListener('keydown',function(e){if(e.key==='Enter')pick()});
    });
    apply();
  }
  converter({id:'gsm',a:'gsm',b:'oz',k:33.90575,kd:'33.906',mul:false,ua:'GSM',ub:'OZ',clear:'calcClear',copy:'calcCopy',rows:[50,100,150,200,250,300,350,400,450,500,1000]});
  converter({id:'ligne',a:'ligne',b:'mm',k:0.635,kd:'0.635',mul:true,ua:'L',ub:'mm',clear:'ligneClear',copy:'ligneCopy',rows:[14,16,18,20,22,24,28,30,32,36,40]});

  /* ---------- consumption converter ---------- */
  (function(){
    function $(i){return document.getElementById(i)}
    if(!$('cOldW'))return;
    function num(i){var v=parseFloat($(i).value);return isFinite(v)?v:NaN}
    function f2(n){return n.toFixed(2)}
    function g(n){return String(parseFloat(n.toFixed(2)))}
    var from=$('fromC'),newC=NaN,baseC=NaN,finalC=NaN,note1='',note2='',manual=false,newP=NaN,noteP='';
    function fp(n){var s=n.toFixed(4).replace(/0+$/,'');var d=s.split('.')[1]||'';while(d.length<2){d+='0'}return s.split('.')[0]+'.'+d}
    function calcPrice(){
      var ow=num('pOldW'),nw=num('pNewW'),op=num('pOldP'),l=$('pLive');
      if(ow>0&&nw>0&&op>=0){
        newP=op*(nw/ow);$('pNewP').textContent=fp(newP);
        noteP=fp(op)+' × ('+g(nw)+' ÷ '+g(ow)+') = '+fp(newP)+' $';l.textContent=noteP;
      }else{
        newP=NaN;noteP='';$('pNewP').textContent='—';
        l.textContent=(ow<=0||nw<=0)?'Widths must be more than 0.':'Type the old width, new width and old price.';
      }
    }
    function shrink(l,w,t,r){
      var a=num(l),b=num(w);a=isNaN(a)?0:a;b=isNaN(b)?0:b;
      var tot=a+b,rem=1-tot/100;
      $(t).textContent=f2(tot);$(r).textContent=f2(rem);
      return{tot:tot,rem:rem,bad:a<0||b<0||rem<=0};
    }
    function setManual(m){
      manual=m;from.classList.toggle('manual',m);
      $('fromLab').textContent=m?'Consumption (typed by you)':'Consumption (from above)';
      $('fromReset').hidden=!m;
    }
    function calc(e){
      if(e&&e.target===from)setManual(from.value.trim()!=='');
      calcPrice();
      var ow=num('cOldW'),oc=num('cOldC'),nw=num('cNewW'),l1=$('cLive1'),l2=$('cLive2');
      if(ow>0&&nw>0&&oc>=0){
        newC=oc*(ow/nw);$('cNewC').textContent=f2(newC);
        note1=g(oc)+' × ('+g(ow)+' ÷ '+g(nw)+') = '+f2(newC)+' Yds';l1.textContent=note1;
      }else{
        newC=NaN;$('cNewC').textContent='—';note1='';
        l1.textContent=(ow<=0||nw<=0)?'Widths must be more than 0.':'Type the old width, old consumption and new width.';
      }
      if(!manual)from.value=isNaN(newC)?'':f2(newC);
      baseC=manual?num('fromC'):newC;
      var o=shrink('sOldL','sOldW','sOldT','sOldR'),n=shrink('sNewL','sNewW','sNewT','sNewR');
      function stop(msg){finalC=NaN;note2='';$('finalC').textContent='—';l2.textContent=msg}
      if(isNaN(baseC))return stop(manual?'Type a consumption in the box, or use the value from above.':'Fill in the consumption section first, or type a consumption in the box.');
      if(baseC<0)return stop('Consumption cannot be negative.');
      if(o.bad||n.bad)return stop('Shrinkage cannot be negative, and each total must be below 100%.');
      finalC=baseC*(o.rem/n.rem);$('finalC').textContent=f2(finalC);
      note2=f2(baseC)+' × ('+f2(o.rem)+' ÷ '+f2(n.rem)+') = '+f2(finalC)+' Yds';l2.textContent=note2;
    }
    $('t-cons').addEventListener('input',calc);
    $('fromReset').addEventListener('click',function(){from.value='';setManual(false);calc();});
    $('cClear').addEventListener('click',function(){
      $('t-cons').querySelectorAll('input').forEach(function(x){x.value=''});setManual(false);calc();$('cOldW').focus();
    });
    $('cCopy').addEventListener('click',function(){
      if(isNaN(newC)&&isNaN(finalC)&&isNaN(newP))return;var b=this,lines=[];
      if(!isNaN(newC))lines.push('New consumption: '+f2(newC)+' Yds ('+note1+')');
      if(!isNaN(finalC))lines.push('Final consumption with shrinkage: '+f2(finalC)+' Yds ('+note2+')');
      if(!isNaN(newP))lines.push('New price: '+fp(newP)+' $ ('+noteP+')');
      if(navigator.clipboard)navigator.clipboard.writeText(lines.join('\n')).then(function(){b.textContent='Copied';setTimeout(function(){b.textContent='Copy result'},1300)},function(){});
    });
    setManual(false);calc();
  })();
})();

/* OCR for scanned PDFs (Tesseract.js, loaded only when needed). Each page is cleaned up first (straightened, uneven
   lighting removed, table lines removed), then read. The recognised words become the same text items that digital
   PDFs give, so PDF to Excel and PDF to Documents work the same way afterwards. */
(function(){
  var SRC='https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js';
  function loadLib(){
    return new Promise(function(res,rej){
      if(window.Tesseract){res();return}
      var s=document.createElement('script');s.src=SRC;s.onload=res;
      s.onerror=function(){rej(new Error('The OCR library could not be loaded. Check your internet connection.'))};
      document.head.appendChild(s);
    });
  }
  /* works with the result shapes of different Tesseract.js versions */
  function linesOf(data){
    var lines=[];
    if(data&&data.lines&&data.lines.length)lines=data.lines;
    else if(data&&data.blocks)data.blocks.forEach(function(b){(b.paragraphs||[]).forEach(function(p){(p.lines||[]).forEach(function(l){lines.push(l)})})});
    return lines;
  }
  /* pixels (top-left origin) to PDF points (bottom-left origin); a word's height centre keeps table rows together */
  function toItems(lines,H,s){
    var out=[];
    lines.forEach(function(l){
      (l.words||[]).forEach(function(w){
        var t=(w.text||'').trim();
        if(!t||!w.bbox||!/[A-Za-z0-9\u0980-\u09FF\u0900-\u097F\u0600-\u06FF\u4e00-\u9fff]/.test(t))return;
        if(typeof w.confidence==='number'&&w.confidence<30)return;
        out.push({s:t,x:w.bbox.x0*s,y:(H-(w.bbox.y0+w.bbox.y1)/2)*s,w:(w.bbox.x1-w.bbox.x0)*s});
      });
    });
    return out;
  }

  /* ---------- picture clean-up ---------- */
  function grayOf(c){
    var cx=c.getContext('2d'),w=c.width,h=c.height,d=cx.getImageData(0,0,w,h).data,g=new Uint8Array(w*h);
    for(var i=0,j=0;j<g.length;i+=4,j++)g[j]=(d[i]*77+d[i+1]*150+d[i+2]*29)>>8;
    return g;
  }
  /* local-average threshold: copes with shadows, creases and uneven lighting; returns 1 for ink */
  function binarize(g,w,h,win,k){
    var W=w+1,I=new Uint32Array(W*(h+1)),x,y,row;
    for(y=1;y<=h;y++){row=0;for(x=1;x<=w;x++){row+=g[(y-1)*w+x-1];I[y*W+x]=I[(y-1)*W+x]+row}}
    var half=win>>1,bw=new Uint8Array(w*h);
    for(y=0;y<h;y++){
      var y0=Math.max(0,y-half),y1=Math.min(h,y+half+1);
      for(x=0;x<w;x++){
        var x0=Math.max(0,x-half),x1=Math.min(w,x+half+1),n=(x1-x0)*(y1-y0);
        var m=(I[y1*W+x1]-I[y0*W+x1]-I[y1*W+x0]+I[y0*W+x0])/n;
        bw[y*w+x]=g[y*w+x]<m*k?1:0;
      }
    }
    return bw;
  }
  /* find the small tilt of a scan from how sharply the text rows line up */
  function skewAngle(c){
    var sc=Math.min(1,1400/c.width),sw=Math.max(1,Math.round(c.width*sc)),sh=Math.max(1,Math.round(c.height*sc));
    var t=document.createElement('canvas');t.width=sw;t.height=sh;var tx=t.getContext('2d');tx.drawImage(c,0,0,sw,sh);
    var g=grayOf(t),bw=binarize(g,sw,sh,Math.max(15,sw>>5|1),.85),px=[],i;
    for(i=0;i<bw.length;i++)if(bw[i])px.push(i%sw,(i/sw)|0);
    if(px.length<400)return 0;
    function score(a){
      var sn=Math.sin(a),cs=Math.cos(a),hist=new Float64Array(sh*2+sw+10),off=sw+5,s2=0;
      for(var k=0;k<px.length;k+=2){var yy=Math.round(px[k]*sn+px[k+1]*cs)+off;if(yy>=0&&yy<hist.length)hist[yy]++}
      for(var j=0;j<hist.length;j++)s2+=hist[j]*hist[j];return s2;
    }
    var best=0,bs=-1,a;
    for(a=-4;a<=4.001;a+=.5){var s1=score(a*Math.PI/180);if(s1>bs){bs=s1;best=a}}
    var fine=best;for(a=best-.5;a<=best+.501;a+=.1){var s3=score(a*Math.PI/180);if(s3>bs){bs=s3;fine=a}}
    var f2=fine;for(a=fine-.1;a<=fine+.101;a+=.02){var s4=score(a*Math.PI/180);if(s4>bs){bs=s4;f2=a}}
    return Math.abs(f2)<.08?0:f2*Math.PI/180;
  }
  function rotated(c,a){
    if(!a)return c;
    var r=document.createElement('canvas');r.width=c.width;r.height=c.height;var x=r.getContext('2d');
    x.fillStyle='#fff';x.fillRect(0,0,r.width,r.height);x.translate(r.width/2,r.height/2);x.rotate(a);x.drawImage(c,-c.width/2,-c.height/2);return r;
  }
  /* erase long straight runs of ink (table borders) so they do not get read as characters */
  function dropLines(bw,w,h){
    var L=Math.max(60,Math.round(w*.035)),x,y,s,last,gap;
    for(y=0;y<h;y++){s=-1;last=-1;gap=0;
      for(x=0;x<=w;x++){
        var on=x<w&&bw[y*w+x];
        if(on){if(s<0)s=x;last=x;gap=0}
        else if(s>=0){gap++;if(gap>3||x===w){if(last-s+1>=L)for(var q=s;q<=last;q++)bw[y*w+q]=2;s=-1}}
      }
    }
    for(x=0;x<w;x++){s=-1;last=-1;gap=0;
      for(y=0;y<=h;y++){
        var on2=y<h&&bw[y*w+x];
        if(on2){if(s<0)s=y;last=y;gap=0}
        else if(s>=0){gap++;if(gap>3||y===h){if(last-s+1>=L)for(var q2=s;q2<=last;q2++)bw[q2*w+x]=2;s=-1}}
      }
    }
    /* ink hugging an erased line (the thin leftovers of a slightly tilted border) goes too */
    var R=3,i,k;
    for(y=0;y<h;y++)for(x=0;x<w;x++){
      if(bw[y*w+x]!==1)continue;
      var near=false;
      for(k=1;k<=R&&!near;k++){
        if(y-k>=0&&bw[(y-k)*w+x]===2)near=true;else if(y+k<h&&bw[(y+k)*w+x]===2)near=true;
        else if(x-k>=0&&bw[y*w+x-k]===2)near=true;else if(x+k<w&&bw[y*w+x+k]===2)near=true;
      }
      if(near)bw[y*w+x]=3;
    }
    for(i=0;i<bw.length;i++)if(bw[i]===2||bw[i]===3)bw[i]=0;
  }
  function clean(c,type){
    var cc=rotated(c,skewAngle(c)),w=cc.width,h=cc.height,g=grayOf(cc),bw=binarize(g,w,h,Math.max(25,(w/45)|1),.88);
    if(type==='table')dropLines(bw,w,h);
    var o=document.createElement('canvas');o.width=w;o.height=h;var ox=o.getContext('2d'),im=ox.createImageData(w,h),d=im.data;
    for(var i=0,j=0;i<bw.length;i++,j+=4){var v=bw[i]?0:255;d[j]=d[j+1]=d[j+2]=v;d[j+3]=255}
    ox.putImageData(im,0,0);return o;
  }

  var NICE={'loading tesseract core':'Loading the OCR engine…','initializing tesseract':'Starting the OCR engine…','loading language traineddata':'Downloading language data (first time only)…','initializing api':'Getting ready…'};
  async function run(d,idx,lang,progress,note,type){
    type=type||'text';
    note('Loading the OCR engine…');await loadLib();
    var cur=0,total=idx.length;
    var worker=await Tesseract.createWorker(lang,1,{logger:function(m){
      if(m.status==='recognizing text')progress((cur+(m.progress||0))/total);
      else if(NICE[m.status])note(NICE[m.status]);
    }});
    try{
      try{await worker.setParameters({tessedit_pageseg_mode:type==='table'?'6':'3',preserve_interword_spaces:'1',user_defined_dpi:'300'})}catch(e){}
      for(var k=0;k<total;k++){
        cur=k;var i=idx[k];
        note('Reading page '+(i+1)+' with OCR ('+(k+1)+' of '+total+')…');
        var pg=await d.pdf.getPage(i+1),v1=pg.getViewport({scale:1}),sc=Math.min(4,Math.max(1.5,(type==='table'?2600:2000)/v1.width)),vp=pg.getViewport({scale:sc});
        var c=document.createElement('canvas');c.width=Math.ceil(vp.width);c.height=Math.ceil(vp.height);
        var cx=c.getContext('2d');cx.fillStyle='#fff';cx.fillRect(0,0,c.width,c.height);
        await pg.render({canvasContext:cx,viewport:vp}).promise;
        note('Cleaning page '+(i+1)+' ('+(k+1)+' of '+total+')…');await new Promise(function(r){setTimeout(r,20)});
        var cleaned;try{cleaned=clean(c,type)}catch(e){cleaned=c}
        note('Reading page '+(i+1)+' with OCR ('+(k+1)+' of '+total+')…');
        var r=await worker.recognize(cleaned);
        d.pages[i]=toItems(linesOf(r.data),cleaned.height,1/sc);
        progress((k+1)/total);
      }
    }finally{try{await worker.terminate()}catch(e){}}
  }
  window.TBC=window.TBC||{};window.TBC.ocr=run;window.TBC.ocrToItems=toItems;window.TBC.ocrLines=linesOf;window.TBC.ocrClean=clean;
})();
