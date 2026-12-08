(function(){
  if(window.pdfjsLib){pdfjsLib.GlobalWorkerOptions.workerSrc='https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';}

  /* ---------- tabs ---------- */
  var tabs=document.querySelectorAll('button.tab');
  function show(t){
    tabs.forEach(function(x){x.classList.toggle('on',x.dataset.t===t)});
    document.querySelectorAll('section.tool').forEach(function(s){s.hidden=(s.id!=='t-'+t)});
    window.scrollTo(0,0);
  }
  document.querySelectorAll('[data-t]').forEach(function(b){b.addEventListener('click',function(){show(b.dataset.t)})});
  document.getElementById('theme').addEventListener('click',function(){
    var r=document.documentElement,dark=r.getAttribute('data-theme')?r.getAttribute('data-theme')==='dark':matchMedia('(prefers-color-scheme: dark)').matches;
    r.setAttribute('data-theme',dark?'light':'dark');
  });

  /* ---------- shared helpers ---------- */
  function download(data,name,type){
    var blob=data instanceof Blob?data:new Blob([data],{type:type});
    var url=URL.createObjectURL(blob),a=document.createElement('a');
    a.href=url;a.download=name;document.body.appendChild(a);a.click();a.remove();
    setTimeout(function(){URL.revokeObjectURL(url)},1000);
  }
  function esc(s){return s.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;')}
  function baseName(f){return f.name.replace(/\.pdf$/i,'')}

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

  /* ---------- tool wiring ---------- */
  function wire(root,opts){
    var drop=root.querySelector('.drop'),input=drop.querySelector('input'),go=root.querySelector('.go'),
        st=root.querySelector('.status'),res=root.querySelector('.result'),bar=root.querySelector('.bar'),fill=bar.querySelector('i'),prev=root.querySelector('.preview'),
        state={file:null,data:null};
    function say(t,err){st.textContent=t;st.className='status'+(err?' err':'')}
    function done(t){res.hidden=false;res.querySelector('span').textContent=t;st.textContent=''}
    function size(n){return n>1048576?(n/1048576).toFixed(1)+' MB':Math.max(1,Math.round(n/1024))+' KB'}
    drop.addEventListener('click',function(){input.click()});
    drop.addEventListener('keydown',function(e){if(e.key==='Enter'||e.key===' '){e.preventDefault();input.click()}});
    ['dragover','dragenter'].forEach(function(n){drop.addEventListener(n,function(e){e.preventDefault();drop.classList.add('over')})});
    ['dragleave','drop'].forEach(function(n){drop.addEventListener(n,function(e){e.preventDefault();drop.classList.remove('over')})});
    drop.addEventListener('drop',function(e){pick(e.dataTransfer.files[0])});
    input.addEventListener('change',function(){pick(input.files[0])});
    async function pick(f){
      if(!f)return;
      if(f.type!=='application/pdf'&&!/\.pdf$/i.test(f.name)){say('That file is not a PDF. Choose a .pdf file.',true);return}
      if(!window.pdfjsLib){say('The PDF library did not load. Check your connection and reload.',true);return}
      state.file=f;state.data=null;go.disabled=true;prev.textContent='';res.hidden=true;drop.classList.remove('has');
      drop.querySelector('b').textContent=f.name;
      bar.hidden=false;fill.style.width='0';say('Reading PDF…');
      try{
        state.data=await readPdf(f,function(r){fill.style.width=(r*100)+'%'});
        var total=state.data.pages.reduce(function(a,b){return a+b.length},0);
        state.hasText=total>0;
        if(!total&&!opts.allowEmpty){say('No text found. This PDF looks scanned. Run OCR on it first, then try again.',true);state.data=null;return}
        drop.classList.add('has');say((total?'':'No text found, so only the Images option will work.'));var ch=document.createElement('div');ch.className='chips';[['Size',size(f.size)],['Pages',state.data.pdf.numPages],['Text items',total]].forEach(function(c){var e=document.createElement('span');e.className='chip';e.innerHTML=c[0]+': <b>'+c[1]+'</b>';ch.appendChild(e)});prev.appendChild(ch);
        go.disabled=false;if(opts.render)opts.render(root,state);
      }catch(err){say('Could not read this PDF: '+(err&&err.message?err.message:'unknown error'),true)}
    }
    root.addEventListener('input',function(e){if(state.data&&opts.render&&e.target.closest('.opts'))opts.render(root,state)});
    go.addEventListener('click',async function(){
      if(!state.data)return;
      go.disabled=true;
      try{await opts.run(root,state,say,function(r){bar.hidden=false;fill.style.width=(r*100)+'%'},done)}
      catch(e){say('Conversion failed: '+(e&&e.message?e.message:'unknown error'),true)}
      go.disabled=false;
    });
  }

  /* ---------- PDF to Excel ---------- */
  function excelSheets(root,state){
    var gap=+root.querySelector('.gap').value,mode=root.querySelector('.mode').value;
    var pages=state.data.pages.map(function(p){return rowsFor(p,gap)});
    return mode==='one'?[pages.reduce(function(a,b){return a.concat(b)},[])]:pages;
  }
  wire(document.getElementById('t-excel'),{
    render:function(root,state){
      root.querySelector('.gapv').textContent=root.querySelector('.gap').value;
      var t=document.createElement('table');
      excelSheets(root,state)[0].slice(0,12).forEach(function(r){var tr=t.insertRow();r.forEach(function(v){tr.insertCell().textContent=v})});
      var w=document.createElement('div');w.className='prev';w.appendChild(t);
      var p=root.querySelector('.preview'),old=p.querySelector('.prev');if(old)old.remove();p.appendChild(w);
    },
    run:async function(root,state,say,progress,done){
      if(!window.XLSX){say('The Excel library did not load. Reload the page.',true);return}
      var sheets=excelSheets(root,state),wb=XLSX.utils.book_new();
      var nrows=0;
      sheets.forEach(function(rows,i){
        var ws=XLSX.utils.aoa_to_sheet(rows),w=[];nrows+=rows.length;
        rows.forEach(function(r){r.forEach(function(v,c){var l=String(v).length+2;if(!w[c]||w[c].wch<l)w[c]={wch:Math.min(l,60)}})});
        ws['!cols']=w;XLSX.utils.book_append_sheet(wb,ws,sheets.length>1?'Page '+(i+1):'Data');
      });
      var name=baseName(state.file)+'.xlsx';
      download(XLSX.write(wb,{bookType:'xlsx',type:'array'}),name,'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
      done('Saved '+name+' with '+nrows+' rows on '+sheets.length+' sheet'+(sheets.length>1?'s':'')+'. Check your Downloads folder.');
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
    render:function(root,state){
      var p=root.querySelector('.preview'),fmt=root.querySelector('.fmt').value;
      var o=p.querySelector('.prev');if(o)o.remove();
      if(fmt==='png'||!state.hasText)return;
      var paras=paragraphsFor(state.data.pages[0]).slice(0,8).join('\n\n');
      var d=document.createElement('div');d.className='prev text';d.textContent=paras;p.appendChild(d);
    },
    run:async function(root,state,say,progress,done){
      var fmt=root.querySelector('.fmt').value,base=baseName(state.file),pages=state.data.pages;
      if(fmt!=='png'&&!state.hasText){say('No text found in this PDF. Choose Images, or run OCR first.',true);return}
      if(fmt==='docx'){
        if(!window.JSZip){say('The Word library did not load. Reload the page.',true);return}
        download(await docxBlob(pages.map(paragraphsFor)),base+'.docx');
      }else if(fmt==='txt'){
        download(pages.map(function(p){return paragraphsFor(p).join('\n\n')}).join('\n\n\f\n\n'),base+'.txt','text/plain;charset=utf-8');
      }else if(fmt==='html'){
        var h='<!DOCTYPE html><html><head><meta charset="utf-8"><title>'+esc(base)+'</title></head><body>'+pages.map(function(p){return paragraphsFor(p).map(function(t){return'<p>'+esc(t)+'</p>'}).join('')}).join('<hr>')+'</body></html>';
        download(h,base+'.html','text/html;charset=utf-8');
      }else if(fmt==='csv'){
        download('\ufeff'+csvText(pages),base+'.csv','text/csv;charset=utf-8');
      }else{
        if(!window.JSZip){say('The zip library did not load. Reload the page.',true);return}
        var z=new JSZip(),n=state.data.pdf.numPages;
        for(var i=1;i<=n;i++){
          say('Rendering page '+i+' of '+n+'…');
          var pg=await state.data.pdf.getPage(i),vp=pg.getViewport({scale:2}),c=document.createElement('canvas');
          c.width=vp.width;c.height=vp.height;
          await pg.render({canvasContext:c.getContext('2d'),viewport:vp}).promise;
          var blob=await new Promise(function(r){c.toBlob(r,'image/png')});
          z.file(base+'-page-'+i+'.png',blob);progress(i/n);
        }
        download(await z.generateAsync({type:'blob'}),base+'-pages.zip');
      }
      done('Done. Your '+fmt.toUpperCase()+' file was saved. Check your Downloads folder.');
    }
  });
})();
