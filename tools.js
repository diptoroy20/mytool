/* Extra PDF tools built with pdf-lib: merge, split, remove, rotate, images to PDF, page numbers, watermark */
(function(){
  var TB=window.TB,PL=window.PDFLib;
  function svg(p){return '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+p+'</svg>'}
  var IC={
    merge:'<path d="M12 2 2 7l10 5 10-5z"/><path d="M2 17l10 5 10-5M2 12l10 5 10-5"/>',
    split:'<circle cx="6" cy="6" r="3"/><circle cx="6" cy="18" r="3"/><path d="M20 4 8.1 15.9M14.5 14.5 20 20M8.1 8.1 12 12"/>',
    remove:'<path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6M10 11v6M14 11v6"/>',
    rotate:'<path d="M23 4v6h-6"/><path d="M20.5 15a9 9 0 1 1-2.1-9.4L23 10"/>',
    img:'<rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><path d="M21 15l-5-5L5 21"/>',
    num:'<path d="M4 9h16M4 15h16M10 3 8 21M16 3l-2 18"/>',
    water:'<path d="M12 2.7 5.6 9.1a9 9 0 1 0 12.8 0z"/>',
    xls:'<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M3 9h18M3 15h18M9 3v18"/>',
    doc:'<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5M9 13h6M9 17h6"/>',
    home:'<path d="M3 11 12 3l9 8M5 10v10h14V10"/>',
    button:'<circle cx="12" cy="12" r="9"/><circle cx="9.5" cy="10" r=".8"/><circle cx="14.5" cy="10" r=".8"/><circle cx="9.5" cy="14" r=".8"/><circle cx="14.5" cy="14" r=".8"/>',
    share:'<path d="M21 3 3 10l7 3 3 7z"/><path d="M21 3 10 13"/>',
    ruler:'<path d="M3 17 17 3l4 4L7 21z"/><path d="M7 13l2 2M10 10l2 2M13 7l2 2"/>',
    calc:'<rect x="5" y="2" width="14" height="20" rx="2"/><path d="M8 6h8M8 11h2M14 11h2M8 15h2M14 15h2M8 19h2M14 19h2"/>'
  };

  function load(file){return file.arrayBuffer().then(function(b){return PL.PDFDocument.load(b)}).catch(function(){throw new Error(file.name+' is damaged or password protected')})}
  function parseRanges(str,n){
    var parts=str.split(',').map(function(x){return x.trim()}).filter(Boolean);
    if(!parts.length)throw new Error('Enter page numbers like 1-3,5');
    return parts.map(function(p){
      var m=p.match(/^(\d+)(?:\s*-\s*(\d+))?$/);if(!m)throw new Error('Not a valid range: '+p);
      var a=+m[1],b=m[2]?+m[2]:a;
      if(a<1||b<a||b>n)throw new Error('Page '+(b>n?b:a)+' is outside 1–'+n);
      var idx=[];for(var i=a;i<=b;i++)idx.push(i-1);
      return{idx:idx,label:p.replace(/\s/g,'')};
    });
  }
  function base(f){return f.name.replace(/\.[^.]+$/,'')}
  async function pick(src,idxs){var out=await PL.PDFDocument.create();(await out.copyPages(src,idxs)).forEach(function(p){out.addPage(p)});return out}
  async function bytesOf(doc){return await doc.save()}
  function imgBytes(file){
    return createImageBitmap(file).then(function(bm){
      var c=document.createElement('canvas');c.width=bm.width;c.height=bm.height;c.getContext('2d').drawImage(bm,0,0);
      return new Promise(function(r){c.toBlob(function(b){b.arrayBuffer().then(function(ab){r(new Uint8Array(ab))})},'image/png')});
    });
  }

  /* use OCR for pages that have no text (or for all pages when asked) */
  async function withOcr(d,o,progress,note){
    var mode=o('ocr')||'auto',idx=[];
    d.pages.forEach(function(p,i){if(mode==='always'||(mode==='auto'&&p.length===0))idx.push(i)});
    if(mode==='never'||!idx.length)return d;
    if(!window.TBC||!TBC.ocr)throw new Error('OCR is not available. Hard refresh the page (Ctrl+Shift+R). If it still fails, upload script.js to your site again.');
    await TBC.ocr(d,idx,o('olang')||'eng',function(r){progress(.2+r*.8)},note||function(){},o('otype')||'text');
    return d;
  }
  var TOOLS=[
    {group:'Organize PDF',id:'merge',title:'Merge PDF',icon:'merge',desc:'Combine several PDFs into one, in the order you choose.',accept:'pdf',order:true,min:2,kind:'all',label:'Merge PDFs',opts:'',
      async runAll(files){
        var out=await PL.PDFDocument.create();
        for(var f of files){var s=await load(f);(await out.copyPages(s,s.getPageIndices())).forEach(function(p){out.addPage(p)})}
        return[{name:'merged.pdf',bytes:await bytesOf(out)}];
      }},
    {group:'Organize PDF',id:'split',title:'Split PDF',icon:'split',desc:'Separate every page, or cut out the page ranges you pick.',accept:'pdf',kind:'each',zip:true,label:'Split PDF',
      opts:'<label>Split mode <select name="mode"><option value="every">Every page as its own PDF</option><option value="ranges">By page ranges</option></select></label><label>Ranges <input name="ranges" type="text" placeholder="1-3, 5, 8-10"></label>',
      async runOne(f,o){
        var s=await load(f),n=s.getPageCount(),b=base(f),out=[];
        if(o('mode')==='every'){for(var i=0;i<n;i++)out.push({name:b+'-page-'+(i+1)+'.pdf',bytes:await bytesOf(await pick(s,[i]))})}
        else{for(var r of parseRanges(o('ranges'),n))out.push({name:b+'-pages-'+r.label+'.pdf',bytes:await bytesOf(await pick(s,r.idx))})}
        return out;
      }},
    {group:'Organize PDF',id:'remove',title:'Remove pages',icon:'remove',desc:'Delete the pages you do not need and keep the rest.',accept:'pdf',kind:'each',label:'Remove pages',
      opts:'<label>Pages to remove <input name="pages" type="text" placeholder="2, 4-6"></label>',
      async runOne(f,o){
        var s=await load(f),n=s.getPageCount(),gone={};
        parseRanges(o('pages'),n).forEach(function(r){r.idx.forEach(function(i){gone[i]=1})});
        var keep=[];for(var i=0;i<n;i++)if(!gone[i])keep.push(i);
        if(!keep.length)throw new Error('That would remove every page');
        return[{name:base(f)+'-edited.pdf',bytes:await bytesOf(await pick(s,keep))}];
      }},
    {group:'Organize PDF',id:'rotate',title:'Rotate PDF',icon:'rotate',desc:'Turn all pages, or only some, by 90, 180 or 270 degrees.',accept:'pdf',kind:'each',label:'Rotate PDF',
      opts:'<label>Rotate <select name="angle"><option value="90">90° clockwise</option><option value="180">180°</option><option value="270">90° counter-clockwise</option></select></label><label>Pages <input name="pages" type="text" placeholder="All pages (or 1-3, 5)"></label>',
      async runOne(f,o){
        var d=await load(f),n=d.getPageCount(),pg=d.getPages(),want={},t=o('pages').trim();
        if(t)parseRanges(t,n).forEach(function(r){r.idx.forEach(function(i){want[i]=1})});
        pg.forEach(function(p,i){if(!t||want[i])p.setRotation(PL.degrees((p.getRotation().angle+(+o('angle')))%360))});
        return[{name:base(f)+'-rotated.pdf',bytes:await bytesOf(d)}];
      }},
    {group:'Convert to PDF',id:'img2pdf',title:'Images to PDF',icon:'img',desc:'Put JPG, PNG or WebP pictures into one PDF, one per page.',accept:'image',order:true,min:1,kind:'all',label:'Create PDF',
      opts:'<label>Page size <select name="size"><option value="fit">Same size as image</option><option value="a4">A4 portrait</option></select></label><label>Margin <select name="margin"><option value="0">None</option><option value="20">Small</option><option value="40">Large</option></select></label>',
      async runAll(files,o){
        var out=await PL.PDFDocument.create(),m=+o('margin');
        for(var f of files){
          var img=(f.type==='image/jpeg'||/\.jpe?g$/i.test(f.name))?await out.embedJpg(await f.arrayBuffer()):(f.type==='image/png'||/\.png$/i.test(f.name))?await out.embedPng(await f.arrayBuffer()):await out.embedPng(await imgBytes(f));
          var W,H,w=img.width,h=img.height,x,y,dw,dh;
          if(o('size')==='a4'){W=595.28;H=841.89;var k=Math.min((W-2*m)/w,(H-2*m)/h);dw=w*k;dh=h*k}
          else{dw=w;dh=h;W=w+2*m;H=h+2*m}
          var p=out.addPage([W,H]);p.drawImage(img,{x:(W-dw)/2,y:(H-dh)/2,width:dw,height:dh});
        }
        return[{name:'images.pdf',bytes:await bytesOf(out)}];
      }},
    {group:'Edit PDF',id:'pagenum',title:'Add page numbers',icon:'num',desc:'Stamp page numbers on every page, wherever you want them.',accept:'pdf',kind:'each',label:'Add page numbers',
      opts:'<label>Position <select name="pos"><option value="bc">Bottom center</option><option value="br">Bottom right</option><option value="bl">Bottom left</option><option value="tc">Top center</option><option value="tr">Top right</option><option value="tl">Top left</option></select></label><label>Style <select name="style"><option value="n">1, 2, 3</option><option value="of">Page 1 of 10</option></select></label><label>Start at <input name="start" type="number" value="1" min="0" style="width:80px"></label>',
      async runOne(f,o){
        var d=await load(f),font=await d.embedFont(PL.StandardFonts.Helvetica),pg=d.getPages(),st=parseInt(o('start'),10)||1,pos=o('pos');
        pg.forEach(function(p,i){
          var t=o('style')==='of'?'Page '+(st+i)+' of '+(st+pg.length-1):String(st+i),sz=11,w=font.widthOfTextAtSize(t,sz),s=p.getSize(),
              x=pos[1]==='c'?(s.width-w)/2:pos[1]==='r'?s.width-w-28:28,y=pos[0]==='b'?24:s.height-24-sz;
          p.drawText(t,{x:x,y:y,size:sz,font:font,color:PL.rgb(.2,.2,.2)});
        });
        return[{name:base(f)+'-numbered.pdf',bytes:await bytesOf(d)}];
      }},
    {group:'Edit PDF',id:'watermark',title:'Add watermark',icon:'water',desc:'Place a text watermark across every page of your PDFs.',accept:'pdf',kind:'each',label:'Add watermark',
      opts:'<label>Text <input name="text" type="text" value="CONFIDENTIAL" maxlength="40"></label><label>Size <select name="size"><option value="40">Small</option><option value="70" selected>Medium</option><option value="100">Large</option></select></label><label>Strength <select name="op"><option value="0.15">Light</option><option value="0.3" selected>Medium</option><option value="0.5">Strong</option></select></label><label>Angle <select name="ang"><option value="45">Diagonal</option><option value="0">Straight</option></select></label>',
      async runOne(f,o){
        var t=o('text').trim();if(!t)throw new Error('Enter the watermark text');
        var d=await load(f),font=await d.embedFont(PL.StandardFonts.HelveticaBold),sz=+o('size'),a=(+o('ang'))*Math.PI/180,w;
        try{w=font.widthOfTextAtSize(t,sz)}catch(e){throw new Error('Use English letters and numbers only')}
        d.getPages().forEach(function(p){
          var s=p.getSize(),ox=w/2*Math.cos(a)-sz*.3*Math.sin(a),oy=w/2*Math.sin(a)+sz*.3*Math.cos(a);
          p.drawText(t,{x:s.width/2-ox,y:s.height/2-oy,size:sz,font:font,color:PL.rgb(.45,.45,.45),opacity:+o('op'),rotate:PL.degrees(+o('ang'))});
        });
        return[{name:base(f)+'-watermarked.pdf',bytes:await bytesOf(d)}];
      }},
    {group:'Convert from PDF',id:'excel',title:'PDF to Excel',icon:'xls',desc:'Pull tables and lists from PDFs into spreadsheets.',accept:'pdf',kind:'convert',label:'Convert to Excel',
      opts:'<label>Layout <select name="xmode"><option value="sheets">One sheet per page</option><option value="one">All pages on one sheet</option></select></label><label>Column gap <span class="gaprow"><input name="gap" type="range" min="4" max="30" value="10"><span class="gapv">10</span></span></label>'+
        '<label>Scanned pages (OCR) <select name="ocr"><option value="auto">Automatic: read pages that have no text</option><option value="always">Always use OCR</option><option value="never">Never use OCR</option></select></label><label>Scan type <select name="otype"><option value="table">Table or list (removes lines)</option><option value="text">Text document</option></select></label><label>OCR language <select name="olang"><option value="eng">English</option><option value="ben">Bengali</option><option value="eng+ben">English + Bengali</option><option value="hin">Hindi</option><option value="ara">Arabic</option><option value="spa">Spanish</option><option value="fra">French</option><option value="deu">German</option><option value="chi_sim">Chinese (Simplified)</option></select></label>',
      async convertOne(f,o,progress,note){
        if(!window.XLSX)throw new Error('The Excel library did not load');
        var d=await withOcr(await TBC.readPdf(f,function(r){progress(r*.2)}),o,progress,note);
        if(!d.pages.some(function(p){return p.length}))throw new Error('No text could be read from this PDF.');
        var gap=+o('gap')||10,pages=d.pages.map(function(p){return TBC.rowsFor(p,gap)}),
            sheets=o('xmode')==='one'?[pages.reduce(function(a,b){return a.concat(b)},[])]:pages,wb=XLSX.utils.book_new(),pv=[];
        sheets.forEach(function(rows,i){
          var ws=XLSX.utils.aoa_to_sheet(rows),w=[];
          rows.forEach(function(r){r.forEach(function(v,c){var l=String(v).length+2;if(!w[c]||w[c].wch<l)w[c]={wch:Math.min(l,60)}})});
          ws['!cols']=w;var nm=sheets.length>1?'Page '+(i+1):'Data';XLSX.utils.book_append_sheet(wb,ws,nm);pv.push({name:nm,rows:rows.slice(0,300),total:rows.length});
        });
        var arr=XLSX.write(wb,{bookType:'xlsx',type:'array'});
        return[{name:base(f)+'.xlsx',blob:new Blob([arr],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}),preview:{kind:'sheets',sheets:pv}}];
      }},
    {group:'Convert from PDF',id:'docs',title:'PDF to Documents',icon:'doc',desc:'Turn PDFs into Word, text, HTML, CSV or images.',accept:'pdf',kind:'convert',label:'Convert',
      opts:'<label>Convert to <select class="fmt" name="fmt"><option value="docx">Word (.docx)</option><option value="txt">Plain text (.txt)</option><option value="html">Web page (.html)</option><option value="csv">CSV (.csv)</option><option value="jpg">Images (.jpg in a .zip)</option><option value="png">Images (.png in a .zip)</option></select></label>'+
        '<label>Scanned pages (OCR) <select name="ocr"><option value="auto">Automatic: read pages that have no text</option><option value="always">Always use OCR</option><option value="never">Never use OCR</option></select></label><label>Scan type <select name="otype"><option value="text">Text document</option><option value="table">Table or list (removes lines)</option></select></label><label>OCR language <select name="olang"><option value="eng">English</option><option value="ben">Bengali</option><option value="eng+ben">English + Bengali</option><option value="hin">Hindi</option><option value="ara">Arabic</option><option value="spa">Spanish</option><option value="fra">French</option><option value="deu">German</option><option value="chi_sim">Chinese (Simplified)</option></select></label>',
      async convertOne(f,o,progress,note){
        var fmt=o('fmt'),b=base(f),imgF=fmt==='jpg'||fmt==='png',d=await TBC.readPdf(f,function(r){progress(imgF?r:r*.2)});
        if(!imgF)d=await withOcr(d,o,progress,note);
        if(!imgF&&!d.pages.some(function(p){return p.length}))throw new Error('No text could be read from this PDF.');
        if(imgF){
          if(!window.JSZip)throw new Error('The zip library did not load');
          var z=new JSZip(),urls=[],n=d.pdf.numPages;
          for(var i=1;i<=n;i++){
            var pg=await d.pdf.getPage(i),vp=pg.getViewport({scale:2}),c=document.createElement('canvas');c.width=vp.width;c.height=vp.height;
            var cx=c.getContext('2d');if(fmt==='jpg'){cx.fillStyle='#fff';cx.fillRect(0,0,c.width,c.height)}
            await pg.render({canvasContext:cx,viewport:vp}).promise;
            var bl=await new Promise(function(r){c.toBlob(r,fmt==='jpg'?'image/jpeg':'image/png',0.92)});
            z.file(b+'-page-'+i+(fmt==='jpg'?'.jpg':'.png'),bl);urls.push(URL.createObjectURL(bl));progress(i/n);
          }
          return[{name:b+'-pages.zip',blob:await z.generateAsync({type:'blob'}),preview:{kind:'images',urls:urls}}];
        }
        var paras=d.pages.map(TBC.paragraphsFor);
        if(fmt==='docx'){if(!window.JSZip)throw new Error('The Word library did not load');return[{name:b+'.docx',blob:await TBC.docxBlob(paras),preview:{kind:'text',pages:paras}}]}
        if(fmt==='txt')return[{name:b+'.txt',blob:new Blob([paras.map(function(p){return p.join('\n\n')}).join('\n\n\f\n\n')],{type:'text/plain;charset=utf-8'}),preview:{kind:'text',pages:paras}}];
        if(fmt==='html'){
          var h='<!DOCTYPE html><html><head><meta charset="utf-8"><title>'+TBC.esc(b)+'</title></head><body>'+paras.map(function(p){return p.map(function(x){return'<p>'+TBC.esc(x)+'</p>'}).join('')}).join('<hr>')+'</body></html>';
          return[{name:b+'.html',blob:new Blob([h],{type:'text/html;charset=utf-8'}),preview:{kind:'text',pages:paras}}];
        }
        var rows=[];d.pages.forEach(function(p){rows=rows.concat(TBC.rowsFor(p,10))});
        return[{name:b+'.csv',blob:new Blob(['\ufeff'+TBC.csvText(d.pages)],{type:'text/csv;charset=utf-8'}),preview:{kind:'sheets',sheets:[{name:'Data',rows:rows.slice(0,300),total:rows.length}]}}];
      }}
  ];

  /* ---------- build sections: page workspace like iLovePDF ---------- */
  var TC={'Organize PDF':'#2f6fed','Convert from PDF':'#1f8a6e','Convert to PDF':'#d9822b','Edit PDF':'#7a4fd1'};
  var WS={
    merge:{ws:'files',info:'Add your PDFs, then use the arrows to put them in the order you want.'},
    split:{ws:'pages',sel:'ranges',info:'Choose “Every page”, or click pages to build the ranges you want to cut out. Hold Shift to select a range.'},
    remove:{ws:'pages',sel:'pages',tone:'#e5484d',info:'Click on pages to remove from the document. You can use the Shift key to select a range.'},
    rotate:{ws:'pages',sel:'pages',info:'Click pages to rotate only those. With nothing selected, every page is rotated.'},
    img2pdf:{ws:'files',info:'Add your pictures, then use the arrows to put them in the order you want.'},
    pagenum:{ws:'pages',info:'The preview shows where the page numbers will appear.'},
    watermark:{ws:'pages',info:'The preview shows your watermark on every page.'},
    excel:{ws:'pages',info:'Tables and lists are found from the text in your PDF. Scanned pages are read with OCR. If columns merge, lower the column gap. If one value splits, raise it.'},
    docs:{ws:'pages',info:'Word, text and HTML keep the text and paragraphs, not fonts or exact layout. Scanned pages are read with OCR. Choose Images when the layout matters.'}
  };
  function selText(set){
    var a=Array.from(set).sort(function(x,y){return x-y}),out=[],i=0;
    while(i<a.length){var j=i;while(j+1<a.length&&a[j+1]===a[j]+1)j++;out.push(a[i]===a[j]?String(a[i]+1):(a[i]+1)+'-'+(a[j]+1));i=j+1}
    return out.join(',');
  }
  function textSel(str,n){
    var s=new Set();(str||'').split(',').forEach(function(p){
      var m=p.trim().match(/^(\d+)(?:\s*-\s*(\d+))?$/);if(!m)return;
      var a=+m[1],b=m[2]?+m[2]:a;for(var k=a;k<=b;k++)if(k>=1&&(!n||k<=n))s.add(k-1);
    });
    return s;
  }
  var wrap=document.querySelector('main .content');
  TOOLS.forEach(function(t){
    var cfg=WS[t.id]||{},s=document.createElement('section');s.className='tool';s.id='t-'+t.id;s.hidden=true;
    var img=t.accept==='image';
    s.innerHTML='<h2>'+t.title+'</h2><p class="sub">'+t.desc+' Files are processed in your browser and never uploaded.</p>'+
      '<div class="drop" tabindex="0" role="button" aria-label="Choose files">'+svg('<path d="M12 16V4M7 9l5-5 5 5"/><path d="M4 16v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3"/>').replace('width="24" height="24"','width="38" height="38"')+
      '<b>Drop '+(img?'images':'PDFs')+' here or click to choose</b><span>'+(img?'JPG, PNG or WebP':'You can choose more than one file')+'</span><input type="file" multiple hidden accept="'+(img?'image/*':'application/pdf,.pdf')+'"></div>'+
      '<div class="ws" hidden><div class="wsmain"><div class="wsbar"></div><div class="wsgrid"></div></div>'+
      '<aside class="wspanel"><div class="wsedit"><h3>'+t.title+'</h3><div class="wsinfo">'+cfg.info+'</div><div class="wsmeta"></div>'+
      '<div class="wsopts">'+t.opts+'</div><div class="wsact"><button class="go big" type="button" disabled>'+t.label+'</button></div>'+
      '<div class="status" role="status"></div><div class="bar" hidden><i></i></div></div><div class="wsdone" hidden></div></aside></div>';
    wrap.appendChild(s);wireTool(s,t,cfg);
  });

  function wireTool(root,t,cfg){
    var drop=root.querySelector('.drop'),input=drop.querySelector('input'),ws=root.querySelector('.ws'),bar=root.querySelector('.wsbar'),
        grid=root.querySelector('.wsgrid'),meta=root.querySelector('.wsmeta'),pe=root.querySelector('.wsedit'),pd=root.querySelector('.wsdone'),
        go=root.querySelector('.go.big'),st=pe.querySelector('.status'),pbar=pe.querySelector('.bar'),fill=pbar.querySelector('i'),
        items=[],cur=0,busy=false,view='edit',outs=[],io=null,cells=[],last=-1,uid=0,
        img=t.accept==='image',selName=cfg.sel||'',filesMode=cfg.ws==='files';
    root.style.setProperty('--tc',cfg.tone||TC[t.group]||'#2f6fed');
    function o(n){var e=root.querySelector('[name="'+n+'"]');return e?e.value:''}
    function say(m,err){st.textContent=m;st.className='status'+(err?' err':'')}
    function ok(f){return img?(f.type.indexOf('image/')===0||/\.(jpe?g|png|webp|gif|bmp)$/i.test(f.name)):(f.type==='application/pdf'||/\.pdf$/i.test(f.name))}
    function selActive(){return !!selName&&!(t.id==='split'&&o('mode')==='every')}
    function el(tag,cls,txt){var e=document.createElement(tag);if(cls)e.className=cls;if(txt!=null)e.textContent=txt;return e}
    function btn(txt,cls,fn,label){var b=el('button',cls,txt);b.type='button';if(label)b.setAttribute('aria-label',label);b.addEventListener('click',fn);return b}
    function osz(x){return x.blob?x.blob.size:x.bytes.length}
    function ico(src,cb){return window.TBP?TBP.thumb(src,150).then(cb):Promise.reject()}

    /* ----- adding and removing files ----- */
    function add(files){
      var good=Array.prototype.slice.call(files||[]).filter(ok);
      if(!good.length){drop.querySelector('span').textContent='Choose '+(img?'image':'PDF')+' files.';return}
      if(view==='done'){view='edit';pd.hidden=true;pe.hidden=false;outs=[]}
      good.forEach(function(f){
        var it={id:++uid,file:f,sel:new Set(),n:0};items.push(it);
        if(!img&&window.TBP)TBP.doc(f).then(function(d){
          it.n=d.numPages;render();
          if(t.kind==='convert')d.getPage(1).then(function(p){return p.getTextContent()}).then(function(tc){it.scanned=!tc.items.some(function(x){return x.str&&x.str.trim()});render()}).catch(function(){});
        }).catch(function(){it.n=-1;render()});
      });
      cur=Math.min(cur,items.length-1);if(cur<0)cur=0;render();syncText();
    }
    drop.addEventListener('click',function(){input.click()});
    drop.addEventListener('keydown',function(e){if(e.key==='Enter'||e.key===' '){e.preventDefault();input.click()}});
    ['dragover','dragenter'].forEach(function(n){drop.addEventListener(n,function(e){e.preventDefault();drop.classList.add('over')})});
    ['dragleave','drop'].forEach(function(n){drop.addEventListener(n,function(e){e.preventDefault();drop.classList.remove('over')})});
    drop.addEventListener('drop',function(e){add(e.dataTransfer.files)});
    input.addEventListener('change',function(){var f=Array.prototype.slice.call(input.files);input.value='';add(f)});
    ws.addEventListener('dragover',function(e){e.preventDefault()});
    ws.addEventListener('drop',function(e){if(e.dataTransfer&&e.dataTransfer.files&&e.dataTransfer.files.length){e.preventDefault();add(e.dataTransfer.files)}});

    /* ----- selection helpers ----- */
    function syncText(){var e=selName?root.querySelector('[name="'+selName+'"]'):null;if(e&&items[cur])e.value=selText(items[cur].sel)}
    function rangesVis(){var r=root.querySelector('[name="ranges"]');if(r&&r.closest('label'))r.closest('label').hidden=o('mode')==='every'}

    /* ----- drawing the workspace ----- */
    function render(){
      if(!items.length){ws.hidden=true;drop.hidden=false;return}
      drop.hidden=true;ws.hidden=false;
      renderBar();
      if(view==='done')renderResult();else if(filesMode)renderFiles();else renderPages();
      var it=items[cur];
      meta.textContent='';
      if(filesMode){meta.append('Files: ');meta.appendChild(el('b',null,String(items.length)))}
      else if(it&&it.n>0){meta.append('Total pages: ');meta.appendChild(el('b',null,String(it.n)));if(it.scanned&&t.kind==='convert'){var sn=el('div','wsscan','This looks like a scanned PDF. OCR will read the text, which takes longer.');meta.appendChild(sn)}}
      go.disabled=busy||items.length<(t.min||1);rangesVis();paintAll();
    }
    function renderBar(){
      bar.textContent='';
      if(view==='done'){bar.appendChild(el('span','wsnote','Result preview'));return}
      if(!filesMode){
        items.forEach(function(it,i){
          var tab=el('div','wstab'+(i===cur&&view==='edit'?' on':''));
          var b=el('button','wsn',it.file.name);b.type='button';b.title=it.file.name;
          b.addEventListener('click',function(){if(view==='done')return;cur=i;last=-1;render();syncText()});tab.appendChild(b);
          tab.appendChild(btn('×','wsx',function(){items.splice(i,1);if(cur>=items.length)cur=Math.max(0,items.length-1);if(view==='done'){view='edit';pd.hidden=true;pe.hidden=false}render();syncText()},'Remove '+it.file.name));
          bar.appendChild(tab);
        });
      }
      bar.appendChild(btn('+ Add '+(img?'images':'files'),'wsadd',function(){input.click()}));
      if(filesMode&&items.length>1)bar.appendChild(btn('Clear all','wsadd',function(){items=[];cur=0;render()}));
    }
    function newGrid(cls){grid.textContent='';grid.className='wsgrid '+cls;grid.dataset.sel=t.id;if(io){io.disconnect();io=null}cells=[]}

    /* file cards (merge, images to PDF) */
    function renderFiles(){
      newGrid('files');
      items.forEach(function(it,i){
        var c=el('div','fc'),tb=el('div','fcth'),nm=el('div','fcn',it.file.name),mt=el('div','fcm',TB.size(it.file.size));
        ico(it.file,function(r){var im=new Image();im.alt='';im.src=r.url;tb.appendChild(im);if(r.pages>1)mt.textContent=TB.size(it.file.size)+' · '+r.pages+' pages'}).catch(function(){tb.textContent='PDF'});
        var ac=el('div','fca');
        var l=btn('◀','fcb',function(){if(i>0){items.splice(i-1,0,items.splice(i,1)[0]);render()}},'Move earlier');l.disabled=i===0;
        var r2=btn('▶','fcb',function(){if(i<items.length-1){items.splice(i+1,0,items.splice(i,1)[0]);render()}},'Move later');r2.disabled=i===items.length-1;
        ac.appendChild(l);ac.appendChild(r2);ac.appendChild(btn('View','fcb',function(){TBP.open(it.file,it.file.name)},'Preview '+it.file.name));
        ac.appendChild(btn('×','fcb',function(){items.splice(i,1);render()},'Remove '+it.file.name));
        c.appendChild(el('span','fcnum',String(i+1)));c.appendChild(tb);c.appendChild(nm);c.appendChild(mt);c.appendChild(ac);grid.appendChild(c);
      });
    }

    /* page thumbnails */
    function makeCells(src,n,interactive,startNumbering){
      io=new IntersectionObserver(function(es){es.forEach(function(en){if(en.isIntersecting){io.unobserve(en.target);draw(en.target)}})},{rootMargin:'500px'});
      for(var p=0;p<n;p++){
        var c=el('div','pg'),box=el('div','pgbox'),pg=el('div','pgpage'),cv=document.createElement('canvas'),ov=el('span','ov');
        pg.appendChild(cv);pg.appendChild(ov);box.appendChild(pg);c.appendChild(box);c.appendChild(el('span','pgl','Page '+(p+1)));
        var z=btn('⤢','zoom',(function(pp){return function(e){e.stopPropagation();TBP.open(src.file||src,src.name||(src.file&&src.file.name)||'Preview',null,pp+1)}})(p),'Preview page '+(p+1));c.appendChild(z);
        c._p=p;c._src=src.file||src;c._cv=cv;c._pg=pg;c._ov=ov;c._box=box;c._n=n;
        if(interactive){
          c.tabIndex=0;c.setAttribute('role','button');
          c.addEventListener('click',(function(cc){return function(e){pick(cc,e.shiftKey)}})(c));
          c.addEventListener('keydown',(function(cc){return function(e){if(e.key==='Enter'||e.key===' '){e.preventDefault();pick(cc,e.shiftKey)}}})(c));
        }
        grid.appendChild(c);cells.push(c);io.observe(c);
      }
    }
    function draw(c){
      if(!window.TBP)return;
      TBP.doc(c._src).then(function(d){return TBP.page(d,c._p+1,c._cv,190)}).then(function(r){c._ratio=r;layout(c)}).catch(function(){c._box.textContent='…'});
    }
    function pick(c,shift){
      if(!selActive())return;var it=items[cur],p=c._p;
      if(shift&&last>=0){var a=Math.min(last,p),b=Math.max(last,p);for(var k=a;k<=b;k++)it.sel.add(k)}
      else{if(it.sel.has(p))it.sel.delete(p);else it.sel.add(p);last=p}
      syncText();paintAll();
    }
    function renderPages(){
      var it=items[cur];newGrid('pages');
      if(!it)return;
      if(it.n===0){grid.appendChild(el('p','wsmsg','Reading your PDF…'));return}
      if(it.n<0||!window.TBP){grid.appendChild(el('p','wsmsg',it.n<0?'This PDF could not be shown (it may be protected). You can still use the tool.':'Page previews need the PDF library. Check your internet connection and reload.'));return}
      makeCells(it,it.n,selActive()||!!selName);
    }
    function layout(c){
      if(!c._ratio)return;
      var bw=(c._box.clientWidth||150)-6,bh=172,r=c._ratio,rot=c._rot||0,cw,ch;
      if(rot%180===0){ch=Math.min(bh,bw/r);cw=ch*r}else{cw=Math.min(bh,bw*r);ch=cw/r}
      c._pg.style.width=cw+'px';c._pg.style.height=ch+'px';c._pg.style.transform=rot?'rotate('+rot+'deg)':'';
      c._cw=cw;
      if(t.id==='watermark')c._ov.style.fontSize=Math.max(6,(+o('size')||70)/595*cw)+'px';
    }
    function paintAll(){
      var it=items[cur];if(!it||view!=='edit'||filesMode)return;
      var sa=selActive();grid.classList.toggle('selectable',sa);
      var ang=+o('angle')||0,pos=o('pos'),style=o('style'),start=parseInt(o('start'),10);if(isNaN(start))start=1;
      var wmT=o('text'),wmO=o('op'),wmA=+o('ang')||0;
      cells.forEach(function(c){
        var p=c._p;c.classList.toggle('sel',sa&&it.sel.has(p));c.setAttribute('aria-pressed',String(sa&&it.sel.has(p)));
        c._rot=(t.id==='rotate'&&(it.sel.size===0||it.sel.has(p)))?ang:0;
        if(t.id==='pagenum'){c._ov.className='ov pn '+pos;c._ov.textContent=style==='of'?'Page '+(start+p)+' of '+(start+c._n-1):String(start+p)}
        if(t.id==='watermark'){c._ov.className='ov wm';c._ov.textContent=wmT;c._ov.style.opacity=wmO;c._ov.style.transform='translate(-50%,-50%) rotate('+(-wmA)+'deg)'}
        layout(c);
      });
    }
    root.addEventListener('input',function(e){
      if(!e.target.closest('.wsopts'))return;
      if(e.target.name==='gap'){var gv=root.querySelector('.gapv');if(gv)gv.textContent=e.target.value}
      if(selName&&e.target.name===selName&&items[cur])items[cur].sel=textSel(e.target.value,items[cur].n);
      rangesVis();paintAll();
    });
    window.addEventListener('resize',function(){if(!root.hidden)paintAll()});

    /* ----- running the tool ----- */
    go.addEventListener('click',async function(){
      if(t.kind!=='convert'&&!window.PDFLib){say('The PDF library did not load. Reload the page.',true);return}
      if(t.kind==='convert'&&!window.TBC){say('The PDF reader did not load. Reload the page.',true);return}
      var needSel=t.id==='remove'||(t.id==='split'&&o('mode')==='ranges');
      if(needSel&&items.some(function(it){return !it.sel.size})){say('Click the pages you want first'+(items.length>1?' (in each file)':'')+'.',true);return}
      busy=true;go.disabled=true;pbar.hidden=false;fill.style.width='0';say('Working…');outs=[];var failed=[];
      try{
        if(t.kind==='all'){fill.style.width='40%';outs=await t.runAll(items.map(function(i){return i.file}),o)}
        else if(t.kind==='convert'){
          for(var q=0;q<items.length;q++){
            say('Converting '+(q+1)+' of '+items.length+'…');
            try{var co=await t.convertOne(items[q].file,o,function(r){fill.style.width=((q+Math.min(1,r))/items.length*100)+'%'},say);co.forEach(function(x){outs.push(x)})}
            catch(e){failed.push(items[q].file.name+': '+(e&&e.message?e.message:'error'))}
          }
        }
        else{
          var se=selName?root.querySelector('[name="'+selName+'"]'):null,keep=se?se.value:'';
          for(var k=0;k<items.length;k++){
            var it=items[k];say('Processing '+(k+1)+' of '+items.length+'…');if(se)se.value=selText(it.sel);
            try{var out=await t.runOne(it.file,o);out.forEach(function(x){outs.push(x)})}catch(e){failed.push(it.file.name+': '+(e&&e.message?e.message:'error'))}
            fill.style.width=((k+1)/items.length*100)+'%';
          }
          if(se)se.value=keep;
        }
      }catch(e){failed.push(e&&e.message?e.message:'Something went wrong.')}
      busy=false;pbar.hidden=true;go.disabled=items.length<(t.min||1);
      if(outs.length)showDone(failed);else say(failed.join(' · ')||'Nothing was produced.',true);
    });

    /* ----- result view ----- */
    function dl(o2){if(o2.blob)TB.download(o2.blob,o2.name);else TB.download(new Blob([o2.bytes],{type:'application/pdf'}),o2.name)}
    function showDone(failed){
      view='done';pe.hidden=true;pd.hidden=false;pd.textContent='';
      pd.appendChild(el('div','okmark','✓'));pd.appendChild(el('h3',null,'Your result is ready'));
      var info=el('p','wsmeta');
      if(outs.length===1)info.textContent=outs[0].name+' · '+TB.size(osz(outs[0]));else info.textContent=outs.length+' files ready';
      pd.appendChild(info);
      if(failed.length)pd.appendChild(el('p','status err',failed.length+' file'+(failed.length>1?'s':'')+' could not be processed: '+failed.join(' · ')));
      if(outs.length===1){pd.appendChild(btn('Download','go big',function(){dl(outs[0])}));if(outs[0].bytes)pd.appendChild(btn('Preview full size','go ghost wide',function(){TBP.open(outs[0],outs[0].name,function(){dl(outs[0])})}))}
      else if(window.JSZip){pd.appendChild(btn('Download all (ZIP)','go big',function(){
        var z=new JSZip();outs.forEach(function(x){z.file(x.name,x.blob||x.bytes)});
        z.generateAsync({type:'blob'}).then(function(b){TB.download(b,(items.length===1?items[0].file.name.replace(/\.[^.]+$/,'')+'-'+t.id:'pdf-results')+'.zip')});
      }))}
      pd.appendChild(btn('← Edit again','go ghost wide',function(){view='edit';pd.hidden=true;pe.hidden=false;outs=[];render();syncText()}));
      pd.appendChild(btn('Start over','go ghost wide',function(){items=[];cur=0;outs=[];view='edit';pd.hidden=true;pe.hidden=false;render()}));
      render();
      grid.scrollIntoView({behavior:'smooth',block:'nearest'});
    }
    var rsel=0,ssel=0;
    function renderResult(){
      if(outs.some(function(x){return !x.bytes})){renderConv();return}
      if(outs.length===1&&window.TBP){
        newGrid('pages');var o1=outs[0];
        TBP.doc(o1).then(function(d){if(view!=='done'||outs[0]!==o1)return;makeCells(o1,d.numPages,false)}).catch(function(){grid.appendChild(el('p','wsmsg','Result ready. Use Preview or Download.'))});
        return;
      }
      newGrid('files');
      outs.forEach(function(x,i){
        var c=el('div','fc'),tb=el('div','fcth'),mt=el('div','fcm',TB.size(x.bytes.length));
        if(window.TBP)TBP.thumb(x,150).then(function(r){var im=new Image();im.alt='';im.src=r.url;tb.appendChild(im);mt.textContent=TB.size(x.bytes.length)+' · '+r.pages+' page'+(r.pages>1?'s':'')}).catch(function(){tb.textContent='PDF'});
        var ac=el('div','fca');ac.appendChild(btn('Preview','fcb wide',function(){TBP.open(x,x.name,function(){dl(x)})}));ac.appendChild(btn('Download','fcb wide',function(){dl(x)}));
        c.appendChild(tb);c.appendChild(el('div','fcn',x.name));c.appendChild(mt);c.appendChild(ac);grid.appendChild(c);
      });
    }
    function renderConv(){
      newGrid('conv');if(rsel>=outs.length)rsel=0;
      if(outs.length>1){
        var row=el('div','rtabs');outs.forEach(function(x,i){row.appendChild(btn(x.name,'rtab'+(i===rsel?' on':''),function(){rsel=i;ssel=0;renderConv()}))});grid.appendChild(row);
      }
      var x=outs[rsel],pv=x.preview;
      if(!pv){grid.appendChild(el('p','wsmsg','Your file is ready. Click Download.'));return}
      if(pv.kind==='sheets'){
        if(ssel>=pv.sheets.length)ssel=0;
        if(pv.sheets.length>1){var st2=el('div','rtabs');pv.sheets.forEach(function(sh,i){st2.appendChild(btn(sh.name,'rtab'+(i===ssel?' on':''),function(){ssel=i;renderConv()}))});grid.appendChild(st2)}
        var sh=pv.sheets[ssel],wrapT=el('div','tblwrap'),tb=document.createElement('table');
        sh.rows.forEach(function(r){var tr=tb.insertRow();r.forEach(function(v){tr.insertCell().textContent=v})});
        wrapT.appendChild(tb);grid.appendChild(wrapT);
        if(sh.total>sh.rows.length)grid.appendChild(el('p','wsmsg','Showing the first '+sh.rows.length+' of '+sh.total+' rows. The downloaded file has all of them.'));
        if(!sh.rows.length)grid.appendChild(el('p','wsmsg','No rows were found on this page.'));
      }else if(pv.kind==='text'){
        var box=el('div','papers');pv.pages.forEach(function(paras,i){
          var pp=el('div','paper');pp.appendChild(el('span','pgl','Page '+(i+1)));
          if(!paras.length)pp.appendChild(el('p','wsmsg','(no text on this page)'));
          paras.slice(0,200).forEach(function(tx){pp.appendChild(el('p',null,tx))});box.appendChild(pp);
        });grid.appendChild(box);
      }else if(pv.kind==='images'){
        var gi=el('div','imgs');pv.urls.forEach(function(u,i){var f2=el('figure','imgf'),im=new Image();im.alt='Page '+(i+1);im.src=u;f2.appendChild(im);f2.appendChild(el('figcaption',null,'Page '+(i+1)));gi.appendChild(f2)});grid.appendChild(gi);
      }
    }
    rangesVis();
  }

  /* ---------- home tool grid ---------- */
  var ALL=TOOLS.map(function(t){return{group:t.group,id:t.id,title:t.title,desc:t.desc,icon:t.icon}});
  ALL.splice(4,0,
    {group:'Convert to PDF',id:'__',title:'',desc:'',icon:''});
  ALL=ALL.filter(function(x){return x.id!=='__'});
  ALL.push({group:'Share files',id:'transfer',title:'One Click Sharing',desc:'Send files between your phone and computer on the same Wi-Fi. No code needed.',icon:'share'},
           {group:'Calculators',id:'calc',title:'GSM ↔ OZ Calculator',desc:'Convert fabric weight between GSM and ounces per square yard.',icon:'calc'},
           {group:'Calculators',id:'ligne',title:'Button Ligne ↔ MM',desc:'Convert button size between ligne (L) and millimeters.',icon:'button'},
           {group:'Calculators',id:'cons',title:'Consumption & Price Converter - Woven Fabric',desc:'Find new fabric consumption when width or shrinkage changes.',icon:'ruler'});
  var GC={'Organize PDF':'#2f6fed','Convert from PDF':'#1f8a6e','Convert to PDF':'#d9822b','Edit PDF':'#7a4fd1','Share files':'#0f9bb0','Calculators':'#d1497a'};
  var order=['Organize PDF','Convert from PDF','Convert to PDF','Edit PDF','Share files','Calculators'],grid=document.getElementById('toolGrid');
  var SHORT={merge:'Combine several PDFs into one.',split:'Split every page or pick ranges.',remove:'Delete the pages you do not need.',rotate:'Turn pages by 90, 180 or 270°.',img2pdf:'Put JPG, PNG or WebP into one PDF.',pagenum:'Add page numbers anywhere.',watermark:'Stamp text across every page.',excel:'Pull tables out into a spreadsheet.',docs:'Word, text, HTML, CSV or images.',transfer:'Send files phone to computer on Wi-Fi.',calc:'Fabric weight: GSM and ounces.',ligne:'Button size: ligne and millimeters.',cons:'Fabric consumption and price.'};
  var DISP=[['Converters',['Calculators']],['Share files',['Share files']],['PDF tools',['Organize PDF','Convert from PDF','Convert to PDF','Edit PDF']]];
  DISP.forEach(function(d){
    var list=[];d[1].forEach(function(g){ALL.filter(function(x){return x.group===g}).forEach(function(x){list.push(x)})});
    if(!list.length)return;
    var collapsible=d[0]==='PDF tools',c=document.createElement('div');c.className='cards';
    list.forEach(function(x){
      var b=document.createElement('button');b.className='card';b.type='button';b.style.setProperty('--g',GC[x.group]);
      b.innerHTML='<div class="ic">'+svg(IC[x.icon])+'</div><h3>'+x.title+'</h3><p>'+(SHORT[x.id]||x.desc)+'</p><span class="go-link">Open tool →</span>';
      b.title=(SHORT[x.id]||x.desc);b.addEventListener('click',function(){TB.show(x.id)});c.appendChild(b);
    });
    if(collapsible){
      var qs=document.querySelector('.qs');if(qs)grid.appendChild(qs);
      c.className='cards compact';
      var h2=document.createElement('h3');h2.className='grp';h2.textContent=d[0];grid.appendChild(h2);grid.appendChild(c);
    }else{
      var h=document.createElement('h3');h.className='grp';h.textContent=d[0];grid.appendChild(h);grid.appendChild(c);
    }
  });

  /* ---------- horizontal tools bar with mega menu ---------- */
  var sb=document.getElementById('sidebar');
  if(sb){
    var CHIP={jpg:['JPG','#f5b400'],doc:['DOC','#2b579a'],ppt:['PPT','#d24726'],xls:['XLS','#217346'],htm:['HTM','#e8710a'],txt:['TXT','#6b7a90']};
    var MEGA=[
      {h:'Organize PDF',c:'#2f6fed',items:[{t:'Merge PDF',id:'merge',ic:'merge'},{t:'Split PDF',id:'split',ic:'split'},{t:'Remove pages',id:'remove',ic:'remove'},{t:'Rotate PDF',id:'rotate',ic:'rotate'}]},
      {h:'Convert to PDF',items:[{t:'JPG to PDF',id:'img2pdf',ch:'jpg'},{t:'WORD to PDF',ch:'doc',soon:1},{t:'POWERPOINT to PDF',ch:'ppt',soon:1},{t:'EXCEL to PDF',ch:'xls',soon:1},{t:'HTML to PDF',ch:'htm',soon:1}]},
      {h:'Convert from PDF',items:[{t:'PDF to JPG',id:'docs',p:'jpg',ch:'jpg'},{t:'PDF to WORD',id:'docs',p:'docx',ch:'doc'},{t:'PDF to EXCEL',id:'excel',ch:'xls'},{t:'PDF to TEXT',id:'docs',p:'txt',ch:'txt'},{t:'PDF to HTML',id:'docs',p:'html',ch:'htm'},{t:'PDF to POWERPOINT',ch:'ppt',soon:1}]},
      {h:'Edit PDF',c:'#7a4fd1',items:[{t:'Add page numbers',id:'pagenum',ic:'num'},{t:'Add watermark',id:'watermark',ic:'water'}]}
    ];
    var CONV=[{t:'GSM ↔ OZ Calculator',id:'calc',ic:'calc'},{t:'Button Ligne ↔ MM',id:'ligne',ic:'button'},{t:'Consumption & Price Converter - Woven Fabric',id:'cons',ic:'ruler'}];
    var ICONS={
      grid:'<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>',
      exch:'<path d="M17 3l4 4-4 4"/><path d="M3 7h18"/><path d="M7 21l-4-4 4-4"/><path d="M21 17H3"/>'
    };
    function small(p){return svg(p).replace('width="24" height="24"','width="18" height="18"')}
    function item(it,color){
      var b=document.createElement(it.soon?'div':'button'),chip;
      b.className='mi-row'+(it.soon?' soon':'');
      if(it.ch)chip='<span class="mi" style="--c:'+CHIP[it.ch][1]+'">'+CHIP[it.ch][0]+'</span>';
      else chip='<span class="mi mi-i" style="--c:'+(color||'#2f6fed')+'">'+small(IC[it.ic])+'</span>';
      b.innerHTML=chip+'<span>'+it.t+'</span>'+(it.soon?'<em class="sn">Soon</em>':'');
      if(!it.soon){
        b.type='button';b.dataset.id=it.id;
        b.addEventListener('click',function(){
          TB.show(it.id);
          if(it.p){var s=document.querySelector('#t-docs .fmt');s.value=it.p;s.dispatchEvent(new Event('input',{bubbles:true}));
            document.querySelectorAll('#sidebar [data-id="docs"]').forEach(function(x){x.classList.remove('on')});b.classList.add('on')}
        });
      }
      return b;
    }
    var box=document.createElement('div');box.className='sblist';sb.appendChild(box);
    var bar=document.createElement('div');bar.className='sbsearch';
    bar.innerHTML='<input type="search" placeholder="Search tools…" aria-label="Search tools" autocomplete="off"><div class="sbresults" hidden></div>';
    box.appendChild(bar);
    var q=bar.querySelector('input'),res=bar.querySelector('.sbresults');
    var folders=[];
    function folder(name,icon,color,mega,build){
      var d=document.createElement('details');d.style.setProperty('--g',color);if(mega)d.className='megad';
      var sm=document.createElement('summary');sm.innerHTML='<i class="fi">'+small(icon)+'</i><span>'+name+'</span>';d.appendChild(sm);
      var dd=document.createElement('div');dd.className='dd'+(mega?' mega':'');build(dd);d.appendChild(dd);
      d.addEventListener('toggle',function(){if(d.open)folders.forEach(function(o){if(o!==d)o.open=false})});
      box.appendChild(d);folders.push(d);
    }
    folder('ALL PDF TOOLS',ICONS.grid,'#2f6fed',true,function(dd){
      MEGA.forEach(function(col){
        var c=document.createElement('div');c.className='mcol';var h=document.createElement('h4');h.textContent=col.h;c.appendChild(h);
        col.items.forEach(function(it){c.appendChild(item(it,col.c))});dd.appendChild(c);
      });
    });
    folder('ALL CONVERTERS',ICONS.exch,'#d1497a',false,function(dd){CONV.forEach(function(it){dd.appendChild(item(it,'#d1497a'))})});
    var sh=ALL.filter(function(x){return x.group==='Share files'})[0];
    var shareItem=item({t:'One Click Sharing',id:sh.id,ic:sh.icon},'#0f9bb0');shareItem.classList.add('sbtop');box.appendChild(shareItem);

    var flat=[];
    MEGA.forEach(function(col){col.items.forEach(function(it){if(!it.soon)flat.push({it:it,c:col.c})})});
    CONV.forEach(function(it){flat.push({it:it,c:'#d1497a'})});
    flat.push({it:{t:'One Click Sharing',id:sh.id,ic:sh.icon},c:'#0f9bb0'});
    function closeAll(){folders.forEach(function(d){d.open=false});res.hidden=true}
    q.addEventListener('input',function(){
      var v=q.value.trim().toLowerCase();res.textContent='';
      if(!v){res.hidden=true;return}
      folders.forEach(function(d){d.open=false});
      var found=flat.filter(function(x){return(x.it.t+' '+x.it.id).toLowerCase().indexOf(v)>=0});
      if(!found.length){var p=document.createElement('p');p.className='sbempty';p.textContent='No tools match your search.';res.appendChild(p)}
      found.forEach(function(x){var b=item(x.it,x.c);b.addEventListener('click',function(){q.value='';res.hidden=true});res.appendChild(b)});
      res.hidden=false;
    });
    document.addEventListener('click',function(e){if(!sb.contains(e.target))closeAll()});
    document.addEventListener('keydown',function(e){if(e.key==='Escape')closeAll()});
    TB.show('home');
  }

  /* ---------- home hero: rotating word and buttons ---------- */
  (function(){
    var r=document.getElementById('rot');if(!r)return;
    var words=['Merge PDFs','Split PDFs','Convert PDF to Word','Convert GSM to OZ','Convert ligne to mm','Share files'],i=0;
    if(!matchMedia('(prefers-reduced-motion: reduce)').matches){
      setInterval(function(){i=(i+1)%words.length;r.classList.remove('swap');void r.offsetWidth;r.textContent=words[i];r.classList.add('swap')},2200);
    }
    document.getElementById('ctaTools').addEventListener('click',function(e){
      e.stopPropagation();window.scrollTo({top:0,behavior:'smooth'});
      var d=document.querySelector('#sidebar details.megad');if(d)d.open=true;
    });
    document.getElementById('ctaConv').addEventListener('click',function(e){
      e.stopPropagation();window.scrollTo({top:0,behavior:'smooth'});
      var d=document.querySelector('#sidebar details:not(.megad)');if(d)d.open=true;
    });
    document.getElementById('ctaShare').addEventListener('click',function(){TB.show('transfer')});
  })();

  /* ---------- home: recently used ---------- */
  function renderRecent(){
    var box=document.getElementById('recent');if(!box)return;
    var ids=[];try{ids=JSON.parse(localStorage.getItem('tbx-recent')||'[]')}catch(e){}
    var items=ids.map(function(id){return ALL.filter(function(x){return x.id===id})[0]}).filter(Boolean);
    box.textContent='';box.hidden=!items.length;if(!items.length)return;
    var h=document.createElement('span');h.className='rtitle';h.textContent='Recently used';box.appendChild(h);
    items.forEach(function(x){
      var b=document.createElement('button');b.type='button';b.className='rchip';b.style.setProperty('--g',GC[x.group]);
      b.innerHTML=svg(IC[x.icon]).replace('width="24" height="24"','width="16" height="16"')+'<span></span>';
      b.querySelector('span').textContent=x.title;b.addEventListener('click',function(){TB.show(x.id)});box.appendChild(b);
    });
  }
  TB.afterShow=function(t){if(t==='home')renderRecent()};
  renderRecent();

  /* ---------- home: quick start (drop files, then pick what to do) ---------- */
  (function(){
    var drop=document.getElementById('qsDrop');if(!drop)return;
    var inp=document.getElementById('qsIn'),act=document.getElementById('qsAct'),chips=document.getElementById('qsChips'),sum=document.getElementById('qsSum');
    var CH={doc:['DOC','#2b579a'],xls:['XLS','#217346'],jpg:['JPG','#f5b400'],txt:['TXT','#6b7a90']};
    var PDFA=[
      {t:'Merge PDF',id:'merge',ic:'merge',c:'#2f6fed',min:2},{t:'Split PDF',id:'split',ic:'split',c:'#2f6fed'},
      {t:'Rotate PDF',id:'rotate',ic:'rotate',c:'#2f6fed'},{t:'Remove pages',id:'remove',ic:'remove',c:'#2f6fed'},
      {t:'PDF to Word',id:'docs',p:'docx',ch:'doc'},{t:'PDF to Excel',id:'excel',ch:'xls'},
      {t:'PDF to JPG',id:'docs',p:'jpg',ch:'jpg'},{t:'PDF to Text',id:'docs',p:'txt',ch:'txt'},
      {t:'Add page numbers',id:'pagenum',ic:'num',c:'#7a4fd1'},{t:'Add watermark',id:'watermark',ic:'water',c:'#7a4fd1'}
    ];
    var IMGA=[{t:'Images to PDF',id:'img2pdf',ic:'img',c:'#d9822b'}];
    function chip(a,files){
      var b=document.createElement('button');b.type='button';b.className='qschip';
      var badge=a.ch?'<span class="mi" style="--c:'+CH[a.ch][1]+'">'+CH[a.ch][0]+'</span>':'<span class="mi mi-i" style="--c:'+a.c+'">'+svg(IC[a.ic]).replace('width="24" height="24"','width="18" height="18"')+'</span>';
      b.innerHTML=badge+'<span></span>';b.querySelector('span:last-child').textContent=a.t;
      b.addEventListener('click',function(){
        TB.show(a.id);
        if(a.p){var s=document.querySelector('#t-docs .fmt');if(s){s.value=a.p;s.dispatchEvent(new Event('input',{bubbles:true}))}}
        var fi=document.querySelector('#t-'+a.id+' input[type=file]');
        if(fi&&window.DataTransfer){var dt=new DataTransfer();files.forEach(function(f){dt.items.add(f)});fi.files=dt.files;fi.dispatchEvent(new Event('change',{bubbles:true}))}
      });
      return b;
    }
    function handle(list){
      var arr=Array.prototype.slice.call(list||[]);
      var pdfs=arr.filter(function(f){return f.type==='application/pdf'||/\.pdf$/i.test(f.name)});
      var imgs=arr.filter(function(f){return f.type.indexOf('image/')===0||/\.(jpe?g|png|webp|gif|bmp)$/i.test(f.name)});
      if(!pdfs.length&&!imgs.length){drop.querySelector('small').textContent='Please choose PDF files or images.';return}
      chips.textContent='';
      var parts=[];if(pdfs.length)parts.push(pdfs.length+' PDF'+(pdfs.length>1?'s':''));if(imgs.length)parts.push(imgs.length+' image'+(imgs.length>1?'s':''));
      sum.textContent=parts.join(' and ')+' ready. What would you like to do?';
      pdfs.length&&PDFA.forEach(function(a){if(!a.min||pdfs.length>=a.min)chips.appendChild(chip(a,pdfs))});
      imgs.length&&IMGA.forEach(function(a){chips.appendChild(chip(a,imgs))});
      drop.hidden=true;act.hidden=false;
    }
    drop.addEventListener('click',function(){inp.click()});
    drop.addEventListener('keydown',function(e){if(e.key==='Enter'||e.key===' '){e.preventDefault();inp.click()}});
    ['dragover','dragenter'].forEach(function(n){drop.addEventListener(n,function(e){e.preventDefault();drop.classList.add('over')})});
    ['dragleave','drop'].forEach(function(n){drop.addEventListener(n,function(e){e.preventDefault();drop.classList.remove('over')})});
    drop.addEventListener('drop',function(e){handle(e.dataTransfer.files)});
    inp.addEventListener('change',function(){var f=Array.prototype.slice.call(inp.files);inp.value='';handle(f)});
    document.getElementById('qsReset').addEventListener('click',function(){act.hidden=true;drop.hidden=false;drop.querySelector('small').textContent='We will show you what you can do with them'});
  })();
})();
