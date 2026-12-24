/* Home page, tools bar, search and recently used */
(function(){
  var TB=window.TB;
  function svg(p){return '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+p+'</svg>'}
  var IC={
    home:'<path d="M3 11 12 3l9 8M5 10v10h14V10"/>',
    button:'<circle cx="12" cy="12" r="9"/><circle cx="9.5" cy="10" r=".8"/><circle cx="14.5" cy="10" r=".8"/><circle cx="9.5" cy="14" r=".8"/><circle cx="14.5" cy="14" r=".8"/>',
    share:'<path d="M21 3 3 10l7 3 3 7z"/><path d="M21 3 10 13"/>',
    ruler:'<path d="M3 17 17 3l4 4L7 21z"/><path d="M7 13l2 2M10 10l2 2M13 7l2 2"/>',
    calc:'<rect x="5" y="2" width="14" height="20" rx="2"/><path d="M8 6h8M8 11h2M14 11h2M8 15h2M14 15h2M8 19h2M14 19h2"/>'
  };
  var ALL=[
    {group:'Calculators',id:'calc',title:'GSM ↔ OZ Calculator',desc:'Convert fabric weight between GSM and ounces per square yard.',icon:'calc'},
    {group:'Calculators',id:'ligne',title:'Button Ligne ↔ MM',desc:'Convert button size between ligne (L) and millimeters.',icon:'button'},
    {group:'Calculators',id:'cons',title:'Consumption & Price Converter - Woven Fabric',desc:'Find new fabric consumption when width or shrinkage changes.',icon:'ruler'},
    {group:'Share files',id:'transfer',title:'One Click Sharing',desc:'Send files and text between your phone and computer on the same Wi-Fi. No code needed.',icon:'share'}
  ];
  var GC={'Share files':'#0f9bb0','Calculators':'#d1497a'};
  var SHORT={transfer:'Send files and text between your devices.',calc:'Fabric weight: GSM and ounces.',ligne:'Button size: ligne and millimeters.',cons:'Fabric consumption and price.'};

  /* ---------- home tool grid ---------- */
  var grid=document.getElementById('toolGrid');
  [['Converters',['Calculators']],['Share files',['Share files']]].forEach(function(d){
    var list=[];d[1].forEach(function(g){ALL.filter(function(x){return x.group===g}).forEach(function(x){list.push(x)})});
    var h=document.createElement('h3');h.className='grp';h.textContent=d[0];grid.appendChild(h);
    var c=document.createElement('div');c.className='cards';
    list.forEach(function(x){
      var b=document.createElement('button');b.className='card';b.type='button';b.style.setProperty('--g',GC[x.group]);
      b.innerHTML='<div class="ic">'+svg(IC[x.icon])+'</div><h3>'+x.title+'</h3><p>'+(SHORT[x.id]||x.desc)+'</p><span class="go-link">Open tool →</span>';
      b.title=(SHORT[x.id]||x.desc);b.addEventListener('click',function(){TB.show(x.id)});c.appendChild(b);
    });
    grid.appendChild(c);
  });

  /* ---------- tools bar: search, converters menu, sharing ---------- */
  var sb=document.getElementById('sidebar');
  if(sb){
    var CONV=ALL.filter(function(x){return x.group==='Calculators'}).map(function(x){return{t:x.title,id:x.id,ic:x.icon}});
    var EXCH='<path d="M17 3l4 4-4 4"/><path d="M3 7h18"/><path d="M7 21l-4-4 4-4"/><path d="M21 17H3"/>';
    function small(p){return svg(p).replace('width="24" height="24"','width="18" height="18"')}
    function item(it,color){
      var b=document.createElement('button');b.type='button';b.className='mi-row';b.dataset.id=it.id;
      b.innerHTML='<span class="mi mi-i" style="--c:'+color+'">'+small(IC[it.ic])+'</span><span></span>';
      b.querySelector('span:last-child').textContent=it.t;
      b.addEventListener('click',function(){TB.show(it.id)});
      return b;
    }
    var box=document.createElement('div');box.className='sblist';sb.appendChild(box);
    var bar=document.createElement('div');bar.className='sbsearch';
    bar.innerHTML='<input type="search" placeholder="Search tools…" aria-label="Search tools" autocomplete="off"><div class="sbresults" hidden></div>';
    box.appendChild(bar);
    var q=bar.querySelector('input'),res=bar.querySelector('.sbresults'),folders=[];
    var d=document.createElement('details');d.style.setProperty('--g','#d1497a');
    var sm=document.createElement('summary');sm.innerHTML='<i class="fi">'+small(EXCH)+'</i><span>ALL CONVERTERS</span>';d.appendChild(sm);
    var dd=document.createElement('div');dd.className='dd';CONV.forEach(function(it){dd.appendChild(item(it,'#d1497a'))});d.appendChild(dd);
    box.appendChild(d);folders.push(d);
    var shareItem=item({t:'One Click Sharing',id:'transfer',ic:'share'},'#0f9bb0');shareItem.classList.add('sbtop');box.appendChild(shareItem);

    var flat=CONV.map(function(it){return{it:it,c:'#d1497a'}}).concat([{it:{t:'One Click Sharing',id:'transfer',ic:'share'},c:'#0f9bb0'}]);
    function closeAll(){folders.forEach(function(x){x.open=false});res.hidden=true}
    q.addEventListener('input',function(){
      var v=q.value.trim().toLowerCase();res.textContent='';
      if(!v){res.hidden=true;return}
      folders.forEach(function(x){x.open=false});
      var found=flat.filter(function(x){return(x.it.t+' '+x.it.id).toLowerCase().indexOf(v)>=0});
      if(!found.length){var p=document.createElement('p');p.className='sbempty';p.textContent='No tools match your search.';res.appendChild(p)}
      found.forEach(function(x){var b=item(x.it,x.c);b.addEventListener('click',function(){q.value='';res.hidden=true});res.appendChild(b)});
      res.hidden=false;
    });
    document.addEventListener('click',function(e){if(!sb.contains(e.target))closeAll()});
    document.addEventListener('keydown',function(e){if(e.key==='Escape')closeAll()});
    TB.show('home');
  }

  /* ---------- home hero: rotating words and buttons ---------- */
  (function(){
    var r=document.getElementById('rot');if(!r)return;
    var words=['Convert GSM to OZ','Convert ligne to mm','Work out fabric consumption','Work out fabric price','Share files'],i=0;
    if(!matchMedia('(prefers-reduced-motion: reduce)').matches){
      setInterval(function(){i=(i+1)%words.length;r.classList.remove('swap');void r.offsetWidth;r.textContent=words[i];r.classList.add('swap')},2200);
    }
    var cc=document.getElementById('ctaConv'),cs=document.getElementById('ctaShare');
    if(cc)cc.addEventListener('click',function(e){
      e.stopPropagation();window.scrollTo({top:0,behavior:'smooth'});
      var x=document.querySelector('#sidebar details');if(x)x.open=true;
    });
    if(cs)cs.addEventListener('click',function(){TB.show('transfer')});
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
})();
