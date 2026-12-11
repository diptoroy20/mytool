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
      return cells.map(function(v){var t=v.trim();return(/^-?[\d,]*\.?\d+$/.test(t)&&!isNaN(t.replace(/,/g,'')))?Number(t.replace(/,/g,'')):t});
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

  /* ---------- multi-file tool wiring ---------- */
  function wire(root,opts){
    var drop=root.querySelector('.drop'),input=drop.querySelector('input'),go=root.querySelector('.go'),
        st=root.querySelector('.status'),res=root.querySelector('.result'),bar=root.querySelector('.bar'),
        fill=bar.querySelector('i'),prev=root.querySelector('.preview'),list=root.querySelector('.files'),
        state={items:[]},busy=false,title=drop.querySelector('b').textContent;
    function say(t,err){st.textContent=t;st.className='status'+(err?' err':'')}
    function done(t){res.hidden=false;res.querySelector('span').textContent=t;st.textContent=''}
    function first(){return state.items.filter(function(i){return i.ok})[0]}
    function paint(){
      list.textContent='';
      state.items.forEach(function(it,idx){
        var li=document.createElement('li');
        var n=document.createElement('span');n.className='fn';n.textContent=it.file.name;
        var z=document.createElement('span');z.className='fs';z.textContent=size(it.file.size);
        var s=document.createElement('span');s.className='fst '+it.cls;s.textContent=it.status;
        var x=document.createElement('button');x.type='button';x.className='fx';x.textContent='×';
        x.setAttribute('aria-label','Remove '+it.file.name);x.disabled=busy;
        x.addEventListener('click',function(){state.items.splice(idx,1);after()});
        li.appendChild(n);li.appendChild(z);li.appendChild(s);li.appendChild(x);list.appendChild(li);
      });
    }
    function refresh(){
      var g=root.querySelector('.gap');if(g)root.querySelector('.gapv').textContent=g.value;
      prev.textContent='';var f=first();if(f&&opts.render)opts.render(root,f,prev);
    }
    function after(){
      paint();go.disabled=busy||!first();
      drop.classList.toggle('has',state.items.length>0);
      drop.querySelector('b').textContent=state.items.length?state.items.length+' PDF'+(state.items.length>1?'s':'')+' selected. Click to add different files':title;
      refresh();
    }
    drop.addEventListener('click',function(){input.click()});
    drop.addEventListener('keydown',function(e){if(e.key==='Enter'||e.key===' '){e.preventDefault();input.click()}});
    ['dragover','dragenter'].forEach(function(n){drop.addEventListener(n,function(e){e.preventDefault();drop.classList.add('over')})});
    ['dragleave','drop'].forEach(function(n){drop.addEventListener(n,function(e){e.preventDefault();drop.classList.remove('over')})});
    drop.addEventListener('drop',function(e){pick(e.dataTransfer.files)});
    input.addEventListener('change',function(){pick(input.files);input.value=''});
    root.addEventListener('input',function(e){if(e.target.closest('.opts'))refresh()});

    async function pick(files){
      var pdfs=Array.prototype.slice.call(files||[]).filter(function(f){return f.type==='application/pdf'||/\.pdf$/i.test(f.name)});
      if(!pdfs.length){say('Choose one or more PDF files.',true);return}
      if(!window.pdfjsLib){say('The PDF library did not load. Check your connection and reload.',true);return}
      res.hidden=true;busy=true;go.disabled=true;
      state.items=pdfs.map(function(f){return{file:f,data:null,ok:false,status:'Waiting',cls:''}});
      bar.hidden=false;fill.style.width='0';say('Reading '+pdfs.length+' file'+(pdfs.length>1?'s':'')+'…');paint();
      var n=state.items.length;
      for(var i=0;i<n;i++){
        var it=state.items[i];it.status='Reading…';paint();
        try{
          it.data=await readPdf(it.file,function(r){fill.style.width=((i+r)/n*100)+'%'});
          var total=it.data.pages.reduce(function(a,b){return a+b.length},0);
          it.hasText=total>0;
          if(!total&&!opts.allowEmpty){it.status='No text (scanned)';it.cls='bad'}
          else{it.ok=true;it.status=total?it.data.pdf.numPages+' pg · Ready':'Ready (images only)';it.cls='good'}
        }catch(e){it.status='Cannot read';it.cls='bad'}
        paint();
      }
      busy=false;
      var ok=state.items.filter(function(x){return x.ok}).length;
      after();
      say(ok?ok+' of '+n+' file'+(n>1?'s':'')+' ready. Click convert to save each one separately.':'None of these files can be converted.',!ok);
    }

    go.addEventListener('click',async function(){
      var todo=state.items.filter(function(i){return i.ok});
      if(!todo.length)return;
      busy=true;go.disabled=true;res.hidden=true;bar.hidden=false;paint();
      var saved=0;
      for(var k=0;k<todo.length;k++){
        var it=todo[k];it.status='Converting…';it.cls='';paint();
        say('Converting '+(k+1)+' of '+todo.length+'…');
        try{
          await opts.run(root,it,function(r){fill.style.width=((k+r)/todo.length*100)+'%'});
          it.status='Saved';it.cls='good';saved++;
        }catch(e){it.status='Failed: '+(e&&e.message?e.message:'error');it.cls='bad'}
        fill.style.width=((k+1)/todo.length*100)+'%';paint();
        if(k<todo.length-1)await sleep(700);
      }
      busy=false;after();
      if(saved)done('Saved '+saved+' of '+todo.length+' file'+(todo.length>1?'s':'')+', each as its own download. If your browser asks, choose Allow for multiple downloads.');
      else say('No files were saved. See the status next to each file.',true);
    });
  }

  /* ---------- PDF to Excel ---------- */
  function excelSheets(root,item){
    var gap=+root.querySelector('.gap').value,mode=root.querySelector('.mode').value;
    var pages=item.data.pages.map(function(p){return rowsFor(p,gap)});
    return mode==='one'?[pages.reduce(function(a,b){return a.concat(b)},[])]:pages;
  }
  wire(document.getElementById('t-excel'),{
    render:function(root,item,box){
      var t=document.createElement('table');
      excelSheets(root,item)[0].slice(0,12).forEach(function(r){var tr=t.insertRow();r.forEach(function(v){tr.insertCell().textContent=v})});
      var w=document.createElement('div');w.className='prev';w.appendChild(t);
      var cap=document.createElement('div');cap.className='cap';cap.textContent='Preview of '+item.file.name;
      box.appendChild(cap);box.appendChild(w);
    },
    run:async function(root,item,progress){
      if(!window.XLSX)throw new Error('Excel library missing');
      var sheets=excelSheets(root,item),wb=XLSX.utils.book_new();
      sheets.forEach(function(rows,i){
        var ws=XLSX.utils.aoa_to_sheet(rows),w=[];
        rows.forEach(function(r){r.forEach(function(v,c){var l=String(v).length+2;if(!w[c]||w[c].wch<l)w[c]={wch:Math.min(l,60)}})});
        ws['!cols']=w;XLSX.utils.book_append_sheet(wb,ws,sheets.length>1?'Page '+(i+1):'Data');
      });
      download(XLSX.write(wb,{bookType:'xlsx',type:'array'}),baseName(item.file)+'.xlsx','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
      progress(1);
    }
  });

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
  wire(document.getElementById('t-docs'),{
    allowEmpty:true,
    render:function(root,item,box){
      if(['png','jpg'].indexOf(root.querySelector('.fmt').value)>=0||!item.hasText)return;
      var cap=document.createElement('div');cap.className='cap';cap.textContent='Preview of '+item.file.name;
      var d=document.createElement('div');d.className='prev text';
      d.textContent=paragraphsFor(item.data.pages[0]).slice(0,8).join('\n\n');
      box.appendChild(cap);box.appendChild(d);
    },
    run:async function(root,item,progress){
      var fmt=root.querySelector('.fmt').value,base=baseName(item.file),pages=item.data.pages;
      if(fmt!=='png'&&fmt!=='jpg'&&!item.hasText)throw new Error('no text, try Images');
      if(fmt==='docx'){
        if(!window.JSZip)throw new Error('Word library missing');
        download(await docxBlob(pages.map(paragraphsFor)),base+'.docx');
      }else if(fmt==='txt'){
        download(pages.map(function(p){return paragraphsFor(p).join('\n\n')}).join('\n\n\f\n\n'),base+'.txt','text/plain;charset=utf-8');
      }else if(fmt==='html'){
        var h='<!DOCTYPE html><html><head><meta charset="utf-8"><title>'+esc(base)+'</title></head><body>'+pages.map(function(p){return paragraphsFor(p).map(function(t){return'<p>'+esc(t)+'</p>'}).join('')}).join('<hr>')+'</body></html>';
        download(h,base+'.html','text/html;charset=utf-8');
      }else if(fmt==='csv'){
        download('\ufeff'+csvText(pages),base+'.csv','text/csv;charset=utf-8');
      }else{
        if(!window.JSZip)throw new Error('zip library missing');
        var z=new JSZip(),n=item.data.pdf.numPages;
        for(var i=1;i<=n;i++){
          var pg=await item.data.pdf.getPage(i),vp=pg.getViewport({scale:2}),c=document.createElement('canvas');
          c.width=vp.width;c.height=vp.height;
          var cx=c.getContext('2d');if(fmt==='jpg'){cx.fillStyle='#fff';cx.fillRect(0,0,c.width,c.height)}
          await pg.render({canvasContext:cx,viewport:vp}).promise;
          var blob=await new Promise(function(r){c.toBlob(r,fmt==='jpg'?'image/jpeg':'image/png',0.92)});
          z.file(base+'-page-'+i+(fmt==='jpg'?'.jpg':'.png'),blob);progress(i/n);
        }
        download(await z.generateAsync({type:'blob'}),base+'-pages.zip');
      }
    }
  });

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
