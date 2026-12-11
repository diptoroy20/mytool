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

  var TOOLS=[
    {group:'Organize PDF',id:'merge',title:'Merge PDF',icon:'merge',desc:'Combine several PDFs into one, in the order you choose.',accept:'pdf',order:true,min:2,kind:'all',label:'Merge and save',opts:'',
      async runAll(files){
        var out=await PL.PDFDocument.create();
        for(var f of files){var s=await load(f);(await out.copyPages(s,s.getPageIndices())).forEach(function(p){out.addPage(p)})}
        return[{name:'merged.pdf',bytes:await bytesOf(out)}];
      }},
    {group:'Organize PDF',id:'split',title:'Split PDF',icon:'split',desc:'Separate every page, or cut out the page ranges you pick.',accept:'pdf',kind:'each',zip:true,label:'Split and save',
      opts:'<label>Split mode <select name="mode"><option value="every">Every page as its own PDF</option><option value="ranges">By page ranges</option></select></label><label>Ranges <input name="ranges" type="text" placeholder="1-3, 5, 8-10"></label>',
      async runOne(f,o){
        var s=await load(f),n=s.getPageCount(),b=base(f),out=[];
        if(o('mode')==='every'){for(var i=0;i<n;i++)out.push({name:b+'-page-'+(i+1)+'.pdf',bytes:await bytesOf(await pick(s,[i]))})}
        else{for(var r of parseRanges(o('ranges'),n))out.push({name:b+'-pages-'+r.label+'.pdf',bytes:await bytesOf(await pick(s,r.idx))})}
        return out;
      }},
    {group:'Organize PDF',id:'remove',title:'Remove pages',icon:'remove',desc:'Delete the pages you do not need and keep the rest.',accept:'pdf',kind:'each',label:'Remove and save',
      opts:'<label>Pages to remove <input name="pages" type="text" placeholder="2, 4-6"></label>',
      async runOne(f,o){
        var s=await load(f),n=s.getPageCount(),gone={};
        parseRanges(o('pages'),n).forEach(function(r){r.idx.forEach(function(i){gone[i]=1})});
        var keep=[];for(var i=0;i<n;i++)if(!gone[i])keep.push(i);
        if(!keep.length)throw new Error('That would remove every page');
        return[{name:base(f)+'-edited.pdf',bytes:await bytesOf(await pick(s,keep))}];
      }},
    {group:'Organize PDF',id:'rotate',title:'Rotate PDF',icon:'rotate',desc:'Turn all pages, or only some, by 90, 180 or 270 degrees.',accept:'pdf',kind:'each',label:'Rotate and save',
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
    {group:'Edit PDF',id:'pagenum',title:'Add page numbers',icon:'num',desc:'Stamp page numbers on every page, wherever you want them.',accept:'pdf',kind:'each',label:'Add numbers and save',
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
    {group:'Edit PDF',id:'watermark',title:'Add watermark',icon:'water',desc:'Place a text watermark across every page of your PDFs.',accept:'pdf',kind:'each',label:'Add watermark and save',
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
      }}
  ];

  /* ---------- build sections ---------- */
  var wrap=document.querySelector('main .content');
  TOOLS.forEach(function(t){
    var s=document.createElement('section');s.className='tool';s.id='t-'+t.id;s.hidden=true;
    var img=t.accept==='image';
    s.innerHTML='<h2>'+t.title+'</h2><p class="sub">'+t.desc+' Files are processed in your browser and never uploaded.</p>'+
      '<div class="drop" tabindex="0" role="button" aria-label="Choose files">'+svg('<path d="M12 16V4M7 9l5-5 5 5"/><path d="M4 16v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3"/>').replace('width="24" height="24"','width="38" height="38"')+
      '<b>Drop '+(img?'images':'PDFs')+' here or click to choose</b><span>'+(img?'JPG, PNG or WebP':'You can choose more than one file')+'</span><input type="file" multiple hidden accept="'+(img?'image/*':'application/pdf,.pdf')+'"></div>'+
      '<ul class="files" aria-live="polite"></ul><div class="opts">'+t.opts+'<button class="go" disabled>'+t.label+'</button></div>'+
      '<div class="status" role="status"></div><div class="result" hidden>'+svg('<path d="M20 6 9 17l-5-5"/>')+'<span></span></div><div class="bar" hidden><i></i></div>';
    wrap.appendChild(s);wireTool(s,t);
  });

  function wireTool(root,t){
    var drop=root.querySelector('.drop'),input=drop.querySelector('input'),go=root.querySelector('.go'),list=root.querySelector('.files'),
        st=root.querySelector('.status'),res=root.querySelector('.result'),bar=root.querySelector('.bar'),fill=bar.querySelector('i'),
        items=[],busy=false,img=t.accept==='image';
    function say(m,err){st.textContent=m;st.className='status'+(err?' err':'')}
    function o(n){var e=root.querySelector('[name="'+n+'"]');return e?e.value:''}
    function ok(f){return img?(f.type.indexOf('image/')===0||/\.(jpe?g|png|webp|gif|bmp)$/i.test(f.name)):(f.type==='application/pdf'||/\.pdf$/i.test(f.name))}
    function paint(){
      list.textContent='';
      items.forEach(function(it,i){
        var li=document.createElement('li');
        function sp(c,tx){var e=document.createElement('span');e.className=c;e.textContent=tx;li.appendChild(e)}
        function bt(tx,lbl,fn,dis){var b=document.createElement('button');b.type='button';b.className='fx';b.textContent=tx;b.setAttribute('aria-label',lbl);b.disabled=busy||dis;b.addEventListener('click',fn);li.appendChild(b)}
        sp('fn',it.file.name);sp('fs',TB.size(it.file.size));if(it.status)sp('fst '+(it.cls||''),it.status);
        if(t.order){bt('↑','Move up',function(){items.splice(i-1,0,items.splice(i,1)[0]);paint()},i===0);bt('↓','Move down',function(){items.splice(i+1,0,items.splice(i,1)[0]);paint()},i===items.length-1)}
        bt('×','Remove '+it.file.name,function(){items.splice(i,1);after()});
        list.appendChild(li);
      });
    }
    function after(){
      paint();go.disabled=busy||items.length<(t.min||1);drop.classList.toggle('has',items.length>0);
      if(items.length&&items.length<(t.min||1))say('Add at least '+t.min+' files.');
      else if(items.length)say(items.length+' file'+(items.length>1?'s':'')+' ready.');else say('');
    }
    function add(files){
      var good=Array.prototype.slice.call(files||[]).filter(ok);
      if(!good.length){say('Choose '+(img?'image':'PDF')+' files.',true);return}
      res.hidden=true;good.forEach(function(f){items.push({file:f})});after();
    }
    drop.addEventListener('click',function(){input.click()});
    drop.addEventListener('keydown',function(e){if(e.key==='Enter'||e.key===' '){e.preventDefault();input.click()}});
    ['dragover','dragenter'].forEach(function(n){drop.addEventListener(n,function(e){e.preventDefault();drop.classList.add('over')})});
    ['dragleave','drop'].forEach(function(n){drop.addEventListener(n,function(e){e.preventDefault();drop.classList.remove('over')})});
    drop.addEventListener('drop',function(e){add(e.dataTransfer.files)});
    input.addEventListener('change',function(){add(input.files);input.value=''});

    function save(out,zipName){
      if(out.length>1&&zipName){
        var z=new JSZip();out.forEach(function(x){z.file(x.name,x.bytes)});
        return z.generateAsync({type:'blob'}).then(function(b){TB.download(b,zipName)});
      }
      return out.reduce(function(p,x,i){return p.then(function(){TB.download(new Blob([x.bytes],{type:'application/pdf'}),x.name);return i<out.length-1?TB.sleep(700):0})},Promise.resolve());
    }
    go.addEventListener('click',async function(){
      if(!window.PDFLib){say('The PDF library did not load. Reload the page.',true);return}
      busy=true;go.disabled=true;res.hidden=true;bar.hidden=false;fill.style.width='0';items.forEach(function(i){i.status='';i.cls=''});paint();
      var saved=0,failed=0;
      try{
        if(t.kind==='all'){
          say('Working…');fill.style.width='40%';
          await save(await t.runAll(items.map(function(i){return i.file}),o));saved=1;items.forEach(function(i){i.status='Done';i.cls='good'});
        }else{
          for(var k=0;k<items.length;k++){
            var it=items[k];it.status='Working…';paint();say('Processing '+(k+1)+' of '+items.length+'…');
            try{
              var out=await t.runOne(it.file,o);
              await save(out,t.zip?base(it.file)+'-split.zip':null);saved++;it.status='Saved';it.cls='good';
            }catch(e){failed++;it.status='Failed: '+(e&&e.message?e.message:'error');it.cls='bad'}
            fill.style.width=((k+1)/items.length*100)+'%';paint();
            if(k<items.length-1)await TB.sleep(700);
          }
        }
      }catch(e){say(e&&e.message?e.message:'Something went wrong.',true);items.forEach(function(i){i.status='Failed';i.cls='bad'})}
      busy=false;go.disabled=items.length<(t.min||1);paint();
      if(saved){res.hidden=false;res.querySelector('span').textContent=(t.kind==='all'?'Your file was saved.':'Saved '+saved+' file'+(saved>1?'s':'')+(failed?', '+failed+' failed':'')+'.')+' Check your Downloads folder.';st.textContent=''}
    });
  }

  /* ---------- home tool grid ---------- */
  var ALL=TOOLS.map(function(t){return{group:t.group,id:t.id,title:t.title,desc:t.desc,icon:t.icon}});
  ALL.splice(4,0,
    {group:'Convert to PDF',id:'__',title:'',desc:'',icon:''});
  ALL=ALL.filter(function(x){return x.id!=='__'});
  ALL.push({group:'Share files',id:'transfer',title:'One Click Sharing',desc:'Send files between your phone and computer on the same Wi-Fi. No code needed.',icon:'share'},
           {group:'Convert from PDF',id:'excel',title:'PDF to Excel',desc:'Pull tables and lists from PDFs into spreadsheets.',icon:'xls'},
           {group:'Convert from PDF',id:'docs',title:'PDF to Documents',desc:'Turn PDFs into Word, text, HTML, CSV or images.',icon:'doc'},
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
