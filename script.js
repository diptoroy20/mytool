(function(){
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
  function size(n){return n>1048576?(n/1048576).toFixed(1)+' MB':Math.max(1,Math.round(n/1024))+' KB'}
  function sleep(ms){return new Promise(function(r){setTimeout(r,ms)})}
  window.TB={show:show,download:download,size:size,sleep:sleep};
  /* Direct tool links: support both query-string and hash routing. The hash
     fallback survives hosting/browser redirects that may strip query strings. */
  function openToolFromUrl(){
    var requestedTool='';
    try{
      requestedTool=new URLSearchParams(location.search).get('tool')||'';
      if(!requestedTool){var hm=location.hash.match(/^#(?:tool=)?([a-z0-9_-]+)$/i);if(hm)requestedTool=hm[1]}
      if(requestedTool&&document.getElementById('t-'+requestedTool))show(requestedTool);
    }catch(e){}
  }
  openToolFromUrl();
  window.addEventListener('hashchange',openToolFromUrl);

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

/* Keep the screen on while this page is visible. */
(function(){
  var lock=null,busy=false;
  function awake(){
    if(!navigator.wakeLock||lock||busy||document.visibilityState!=='visible')return;
    busy=true;
    navigator.wakeLock.request('screen').then(function(l){lock=l;busy=false;l.addEventListener('release',function(){lock=null;setTimeout(awake,1000)})},function(){busy=false});
  }
  ['visibilitychange','click','touchend'].forEach(function(e){document.addEventListener(e,awake)});
  awake();
})();
