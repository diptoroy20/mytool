/* One Click Sharing: send files between devices on the same Wi-Fi (WebRTC through PeerJS).
   Devices sharing the same public IP find each other automatically. One device acts as a small lobby.
   Incoming files are accepted automatically. Files sent together can be downloaded with one click. */
(function(){
  var sec=document.getElementById('t-transfer');if(!sec)return;
  function $(i){return document.getElementById(i)}
  var VER="2026-12-31i";
  /* If the browser mixes an old cached page with new scripts, say so instead of failing silently. */
  var need=['txtBox','txtIn','txtTo','txtSend','txtPaste','txtState','asks','altBtn','altPanel','myCode','qr','copyLink','peerCode','connectBtn','connState','checkBtn','diagBox','myName','nameInput','editName','meAv','radar','pill','retryBtn','netTag','pageQr','nearStatus','devices','emptyDev','xin','xfers','autosave'];
  var missing=need.filter(function(i){return !document.getElementById(i)});
  var vmeta=document.querySelector('meta[name="tbx-version"]');
  if(missing.length||!vmeta||vmeta.content!==VER){
    var warn=document.createElement('div');warn.className='xwarn';
    warn.innerHTML='<b>Your browser is showing an older copy of this page.</b> Press <b>Ctrl + Shift + R</b> (Windows) or <b>Cmd + Shift + R</b> (Mac) to refresh it completely. On a phone, close the tab and open the site again.';
    sec.insertBefore(warn,sec.firstChild);
    if(missing.length)return;
  }
  var TB=window.TB;
  /* STUN finds each device's public address. TURN relays data when two networks cannot connect directly,
     which is common with mobile data. For dependable sharing between different networks, create a free
     account at metered.ca, make a TURN credential and paste its username and password here. */
  var MY_TURN={username:'',credential:''};
  var ICE=[
    {urls:'stun:stun.l.google.com:19302'},{urls:'stun:stun1.l.google.com:19302'},
    /* PeerJS public relay: a free fallback with no guarantee */
    {urls:['turn:eu-0.turn.peerjs.com:3478','turn:us-0.turn.peerjs.com:3478'],username:'peerjs',credential:'peerjsp'}
  ];
  if(MY_TURN.username&&MY_TURN.credential)ICE.push({urls:['turn:global.relay.metered.ca:80','turn:global.relay.metered.ca:80?transport=tcp','turn:global.relay.metered.ca:443','turns:global.relay.metered.ca:443?transport=tcp'],username:MY_TURN.username,credential:MY_TURN.credential});
  var CFG={iceServers:ICE,iceCandidatePoolSize:4};
  /* Same Metered relay as share.js: used when the router blocks device-to-device traffic. */
  function loadTurn(){
    var ctl=new AbortController(),t=setTimeout(function(){ctl.abort()},5000);
    return fetch('https://dipto-ezywork.metered.live/api/v1/turn/credentials?apiKey=1cad699d7c5ec75b3efe9203951c5e07fda7',{cache:'no-store',signal:ctl.signal})
      .then(function(r){if(!r.ok)throw new Error(r.status);return r.json()})
      .then(function(l){if(Array.isArray(l))Array.prototype.push.apply(ICE,l)})
      .catch(function(){diag('turn','Relay server could not be loaded',false)})
      .then(function(){clearTimeout(t)});
  }
  /* A link or QR from another device can carry its lobby, so different public IPs still meet. */
  var linkRoom=(new URLSearchParams(location.search).get('room')||'').match(/^tbxroom[0-9a-f]{16}$/);
  var slot=0,joinFails=0;
  function lobbyId(){return roomId+(slot?'-'+slot:'')}
  var ADJ=['Calm','Brave','Quick','Bright','Happy','Lucky','Silent','Swift','Gentle','Clever'],ANI=['Falcon','Otter','Panda','Tiger','Eagle','Koala','Fox','Whale','Heron','Lynx'];
  var NAMEKEY='tbx-device-name',myName='';
  try{myName=localStorage.getItem(NAMEKEY)||''}catch(e){}
  if(!myName){myName=ADJ[Math.floor(Math.random()*ADJ.length)]+' '+ANI[Math.floor(Math.random()*ANI.length)];try{localStorage.setItem(NAMEKEY,myName)}catch(e){}}
  var PFX='diptotbx-',CH=16000;
  var peer=null,code='',myId='',roomId='',hubPeer=null,isHub=false,ctrl=null,members={},roster=[],conns={},allowed={},asks={},curIds=[],pendingOut={},recv={},batches={},target=null,hubTimer=null,restartTimer=null,tries=0;
  var hashM=location.hash.match(/^#connect=(\d{4})$/),autoCode=hashM?hashM[1]:null;
  $('myName').textContent=myName;
  var list=$('xfers'),devs=$('devices'),xin=$('xin');

  /* ---------- small helpers ---------- */
  function initials(n){return n.split(' ').map(function(w){return w[0]}).join('').slice(0,2)}
  function hue(n){var h=0;for(var i=0;i<n.length;i++)h=(h*31+n.charCodeAt(i))%360;return h}
  $('meAv').textContent=initials(myName);
  function toast(t){
    var e=document.createElement('div');e.className='toast';e.textContent=t;document.body.appendChild(e);
    requestAnimationFrame(function(){e.classList.add('on')});
    setTimeout(function(){e.classList.remove('on');setTimeout(function(){e.remove()},300)},3600);
  }
  var diagRows={};
  function diag(k,text,ok){
    var ul=$('diag');if(!ul)return;var li=diagRows[k];
    if(!li){li=document.createElement('li');diagRows[k]=li;ul.appendChild(li)}
    li.textContent=(ok===true?'✓ ':ok===false?'✗ ':'… ')+text;li.style.color=ok===false?'var(--err)':'';
  }
  function setPill(state,text){var p=$('pill');p.className='pill '+state;$('myStatus').textContent=text;$('retryBtn').hidden=state!=='err';$('checkBtn').hidden=state!=='err'}
  var lastErr='';
  function setNear(t,err){var e=$('nearStatus');e.textContent=t;e.className='status'+(err?' err':'')}
    function newCode(){return String(Math.floor(Math.random()*10000)).padStart(4,'0')}
    function nameOf(id){if(conns[id]&&conns[id].name)return conns[id].name;for(var i=0;i<roster.length;i++)if(roster[i].id===id)return roster[i].name;return 'Another device'}
  function mb(bytes,ms){return ms>300?(bytes/1048576/(ms/1000)).toFixed(1)+' MB/s':''}

  /* ---------- own peer, with automatic retry ---------- */
  function resetNet(){
    clearTimeout(hubTimer);clearTimeout(hintTimer);isHub=false;ctrl=null;members={};roster=[];roomId='';$('netTag').hidden=true;
    if(hubPeer){try{hubPeer.destroy()}catch(e){}hubPeer=null}
    renderDevices();
  }
  function scheduleRestart(){
    clearTimeout(restartTimer);tries++;
    var wait=Math.min(4000*tries,20000);
    setPill('err','Cannot reach the connection service. Retrying…');
    setNear('Cannot reach the connection service. Retrying automatically…',true);
    restartTimer=setTimeout(start,wait);
  }
  function start(){
    clearTimeout(restartTimer);
    if(!window.Peer){diag('lib','Connection library did not load (check internet and that index.html lists the PeerJS script)',false);setPill('err','Connection library did not load');setNear('Not available right now. Reload the page.',true);return}
    diag('lib','Connection library loaded',true);diag('service','Contacting connection service…');
    setPill('search','Connecting…');resetNet();
    if(peer){try{peer.destroy()}catch(e){}}
    code=newCode();myId=PFX+code;
    peer=new Peer(myId,{config:CFG});
    peer.on('open',function(){
      tries=0;setPill('search','Online. Looking for devices…');diag('service','Connection service reachable',true);
      $('myCode').textContent=code;renderPageQr();if(!$('altPanel').hidden)renderQr();
      discover();
      if(autoCode){var ac=autoCode;autoCode=null;$('peerCode').value=ac;$('altPanel').hidden=false;$('emptyDev').hidden=false;TB.show('transfer');renderQr();connectCode(ac)}
    });
    peer.on('connection',function(c){register(c,false)});
    peer.on('disconnected',function(){try{peer.reconnect()}catch(e){}});
    peer.on('error',onPeerError);
  }
  function onPeerError(e){
    var msg=e.message||'';
    if(e.type==='unavailable-id'){start();return}
    if(e.type==='peer-unavailable'){
      if(roomId&&msg.indexOf(roomId)>=0){ctrl=null;hubSoon(800);return}
      Object.keys(pendingOut).forEach(function(k){if(msg.indexOf(k)>=0){var f=pendingOut[k];delete pendingOut[k];f(new Error('notfound'))}});
      return;
    }
    if(['network','server-error','socket-error','socket-closed'].indexOf(e.type)>=0){
      lastErr=e.type;
      diag('service','Connection service not reachable ('+e.type+')',false);
      if(!peer||!peer.open)scheduleRestart();
    }
  }
  $('retryBtn').addEventListener('click',function(){tries=0;start()});

  /* Step-by-step check: shows whether the internet, the PeerJS service and a live connection work from this browser. */
  function probeHttp(url){
    return new Promise(function(res){
      var ctl=window.AbortController?new AbortController():null,tm=setTimeout(function(){if(ctl)ctl.abort();res(false)},7000);
      fetch(url,{mode:'no-cors',cache:'no-store',signal:ctl?ctl.signal:undefined}).then(function(){clearTimeout(tm);res(true)},function(){clearTimeout(tm);res(false)});
    });
  }
  function probeWs(){
    return new Promise(function(res){
      var done=false,w;
      function fin(v){if(done)return;done=true;try{w.close()}catch(e){}res(v)}
      try{w=new WebSocket('wss://0.peerjs.com/peerjs?key=peerjs&id=chk'+Math.random().toString(36).slice(2,10)+'&token='+Math.random().toString(36).slice(2,10));
        w.onopen=function(){fin(true)};w.onerror=function(){fin(false)};w.onclose=function(){fin(false)};setTimeout(function(){fin(false)},8000)}catch(e){fin(false)}
    });
  }
  $('checkBtn').addEventListener('click',async function(){
    var box=$('diagBox'),b=this;b.disabled=true;box.hidden=false;box.textContent='Checking…';
    function line(ok,t){var d=document.createElement('div');d.textContent=(ok?'✓ ':'✗ ')+t;d.className=ok?'ok':'bad';box.appendChild(d)}
    var net=await probeHttp('https://www.gstatic.com/generate_204');
    box.textContent='';line(net,net?'Your internet connection works.':'No internet connection was detected.');
    var web=await probeHttp('https://0.peerjs.com/');line(web,web?'The PeerJS connection service answers.':'The PeerJS connection service cannot be reached.');
    var ws=web?await probeWs():false;if(web)line(ws,ws?'A live connection to the service works.':'The live (WebSocket) connection to the service is blocked.');
    var adv=document.createElement('p');adv.className='advice';
    if(!net)adv.textContent='Connect to the internet and press Retry now.';
    else if(!web)adv.textContent='The service is either down right now or blocked on this network. Try: a different network (for example your phone’s hotspot), turn off any VPN, ad blocker or privacy extension for this site, then press Retry now. If it works on another network, the first network blocks it.';
    else if(!ws)adv.textContent='Your network allows the website but blocks live connections. Try a different network, or turn off any VPN or firewall filter, then press Retry now.';
    else adv.textContent='Everything works from here, so the service had a short outage. Press Retry now.';
    if(lastErr){var le=document.createElement('p');le.className='advice small';le.textContent='Last error reported by the browser: '+lastErr;box.appendChild(adv);box.appendChild(le)}else box.appendChild(adv);
    b.disabled=false;
  });
  window.addEventListener('online',function(){if(!peer||!peer.open){tries=0;start()}});

  /* ---------- finding devices on the same Wi-Fi ---------- */
  /* Find this network's public address three ways at once (STUN first, then two web lookups).
     STUN does not depend on any website, so ad blockers cannot stop it. */
  function stunIp(){
    return new Promise(function(res){
      var done=false,pc,v4='',v6='';
      function fin(v){if(done)return;done=true;try{pc.close()}catch(e){}res(v)}
      try{
        pc=new RTCPeerConnection({iceServers:[{urls:'stun:stun.l.google.com:19302'},{urls:'stun:stun1.l.google.com:19302'}]});
        pc.createDataChannel('x');
        pc.onicecandidate=function(e){
          if(!e.candidate){fin(v4||v6);return}
          var p=e.candidate.candidate.split(' ');
          if(p.indexOf('srflx')>=0){if(p[4].indexOf(':')<0){v4=p[4];fin(v4)}else v6=p[4]}
        };
        pc.createOffer().then(function(o){return pc.setLocalDescription(o)}).catch(function(){fin('')});
        setTimeout(function(){fin(v4||v6)},5000);
      }catch(e){fin('')}
    });
  }
  function webIp(url,json){
    return new Promise(function(res){
      var ctl=window.AbortController?new AbortController():null,t=setTimeout(function(){if(ctl)ctl.abort();res('')},5000);
      fetch(url,ctl?{signal:ctl.signal}:{}).then(function(r){return json?r.json().then(function(j){return j.ip}):r.text()})
        .then(function(v){clearTimeout(t);res((v||'').trim())},function(){clearTimeout(t);res('')});
    });
  }
  function detectIp(){
    return new Promise(function(resolve){
      var jobs=[['STUN',stunIp()],['ipify',webIp('https://api.ipify.org?format=json',true)],['icanhazip',webIp('https://ipv4.icanhazip.com',false)]],left=jobs.length,best=null;
      jobs.forEach(function(j){j[1].then(function(ip){
        if(ip){var r={ip:ip,how:j[0]};if(ip.indexOf(':')<0){resolve(r);return}if(!best)best=r}
        if(--left===0)resolve(best);
      })});
    });
  }
  function v6prefix(ip){
    var p=ip.split('::'),a=p[0]?p[0].split(':'):[],b=p[1]?p[1].split(':'):[],mid=[];
    for(var i=0;i<8-a.length-b.length;i++)mid.push('0');
    return a.concat(mid,b).slice(0,4).map(function(h){return parseInt(h||'0',16).toString(16)}).join(':');
  }
  var hintTimer=null;
  async function setRoom(key,label){
    var buf=await crypto.subtle.digest('SHA-256',new TextEncoder().encode('tbx-room-v1|'+key));
    roomId='tbxroom'+Array.prototype.map.call(new Uint8Array(buf),function(b){return('0'+b.toString(16)).slice(-2)}).join('').slice(0,16);
    var tag=roomId.slice(-4).toUpperCase();$('netTag').textContent='Network '+tag;$('netTag').hidden=false;
    diag('net',label+' Network tag: '+tag+' (devices that should see each other must show the same tag)',true);
    renderPageQr();tryHub();
    clearTimeout(hintTimer);
    hintTimer=setTimeout(function(){if(!roster.length)setNear('Still looking. Open this page on your other device on the same Wi-Fi, and compare the Network tag on both screens. They must match.',true)},20000);
  }
  function showRoom(label){
    var tag=roomId.slice(-4).toUpperCase();$('netTag').textContent='Network '+tag;$('netTag').hidden=false;
    diag('net',label+' Network tag: '+tag,true);
  }
  async function discover(){
    if(linkRoom){roomId=linkRoom[0];showRoom('Joined from a link.');tryHub();renderPageQr();return}
    setNear('Looking for devices on your Wi-Fi…');
    var r=await detectIp();
    if(!r){diag('net','Could not detect your network address',false);setNear('Could not detect your network. Check your internet, or allow this page in your ad blocker.',true);return}
    await setRoom(r.ip.indexOf(':')<0?'v4:'+r.ip:'v6:'+v6prefix(r.ip),'Network detected ('+r.how+').');
  }
  function hubSoon(ms){clearTimeout(hubTimer);hubTimer=setTimeout(tryHub,ms)}
  function tryHub(){
    if(!roomId||!peer||!peer.open)return;
    if(isHub||ctrl)return;
    if(hubPeer){try{hubPeer.destroy()}catch(e){}hubPeer=null}
    var hp=new Peer(lobbyId(),{config:CFG});hubPeer=hp;
    hp.on('open',function(){diag('lobby','This device is hosting the lobby for your network',true);isHub=true;joinFails=0;broadcast()});
    hp.on('connection',onCtrlIn);
    hp.on('disconnected',function(){try{hp.reconnect()}catch(e){}});
    hp.on('close',function(){if(hubPeer===hp){isHub=false;hubPeer=null;members={};setRoster([]);hubSoon(1500)}});
    hp.on('error',function(e){
      if(e.type==='unavailable-id'){try{hp.destroy()}catch(x){}hubPeer=null;isHub=false;diag('lobby','Another device hosts the lobby. Joining it…');joinHub()}
      else diag('lobby','Lobby problem ('+e.type+')',false);
    });
  }
  function joinHub(){
    var c=peer.connect(lobbyId(),{reliable:true});ctrl=c;
    var t=setTimeout(function(){if(ctrl===c&&!c.open){if(++joinFails>=2){slot=(slot+1)%3;joinFails=0}try{c.close()}catch(e){}ctrl=null;diag('lobby','Could not reach the lobby device. Retrying…',false);hubSoon(1500)}},9000);
    c.on('open',function(){clearTimeout(t);joinFails=0;diag('lobby','Joined the lobby',true);c.send({t:'join',id:myId,name:myName})});
    c.on('data',function(d){if(d&&d.t==='roster')setRoster(d.list)});
    c.on('close',function(){if(ctrl!==c)return;ctrl=null;setRoster([]);hubSoon(800+Math.random()*1500)});
  }
  function onCtrlIn(c){
    c.on('data',function(d){if(d&&d.t==='join'){members[c.connectionId]={id:d.id,name:d.name,conn:c};broadcast()}});
    c.on('close',function(){delete members[c.connectionId];broadcast()});
  }
  function broadcast(){
    var l=[{id:myId,name:myName}];
    Object.keys(members).forEach(function(k){l.push({id:members[k].id,name:members[k].name})});
    Object.keys(members).forEach(function(k){try{members[k].conn.send({t:'roster',list:l})}catch(e){}});
    setRoster(l);
  }
  function setRoster(l){roster=(l||[]).filter(function(x){return x.id!==myId});Object.keys(asks).forEach(function(id){if(trusted(id))approve(id,true)});renderDevices()}
  document.addEventListener('visibilitychange',function(){if(!document.hidden)hubSoon(300)});
  window.addEventListener('pagehide',function(){try{if(hubPeer)hubPeer.destroy();if(peer)peer.destroy()}catch(e){}});

  /* ---------- device cards ---------- */
  function renderDevices(){
    var ids=roster.map(function(x){return x.id});
    Object.keys(conns).forEach(function(k){if(conns[k].conn&&conns[k].conn.open&&trusted(k)&&ids.indexOf(k)<0)ids.push(k)});
    devs.textContent='';
    ids.forEach(function(id){
      var n=nameOf(id),h=hue(n),b=document.createElement('button');b.type='button';b.className='dev';
      b.innerHTML='<span class="av"></span><b></b><small></small><span class="dot"></span>';
      var av=b.querySelector('.av');av.textContent=initials(n);av.style.background='hsl('+h+' 70% 90%)';av.style.color='hsl('+h+' 55% 28%)';
      b.querySelector('b').textContent=n;
      var sm=b.querySelector('small'),idle='Tap or drop files to send';sm.textContent=idle;
      var cn=conns[id],isRoster=roster.some(function(r){return r.id===id}),waiting=!isRoster&&cn&&!cn.ready;
      if(waiting){sm.textContent='Waiting for approval…';idle=sm.textContent;b.classList.add('wait');b.disabled=true}
      b.addEventListener('click',function(){target=id;xin.click()});
      b.addEventListener('dragover',function(e){e.preventDefault();b.classList.add('over');sm.textContent='Drop to send'});
      b.addEventListener('dragleave',function(){b.classList.remove('over');sm.textContent=idle});
      b.addEventListener('drop',function(e){e.preventDefault();b.classList.remove('over');sm.textContent=idle;sendFiles(id,Array.prototype.slice.call(e.dataTransfer.files))});
      devs.appendChild(b);
    });
    curIds=ids.filter(function(id){var cn=conns[id];return roster.some(function(r){return r.id===id})||(cn&&cn.ready)});
    fillTextTargets();
    $('radar').classList.toggle('found',ids.length>0);
    $('emptyDev').hidden=ids.length>0||!peer||!peer.open;
    diag('devices',ids.length+' other device'+(ids.length===1?'':'s')+' found',ids.length?true:undefined);
    if(ids.length){setPill('ok',ids.length+' device'+(ids.length>1?'s':'')+' nearby');setNear(ids.length+' device'+(ids.length>1?'s':'')+' available. Tap one to send files.')}
    else if(roomId){if(peer&&peer.open){if(isHub||(ctrl&&ctrl.open))setPill('ok','Ready. Waiting for other devices');else setPill('search','Connecting to your network…')}setNear('No other devices found yet. Open this page on your other device.')}
  }
  xin.addEventListener('change',function(){var f=Array.prototype.slice.call(xin.files);xin.value='';if(target&&f.length)sendFiles(target,f)});

  /* ---------- data connections ---------- */
  function register(c,outgoing){
    if(outgoing)allowed[c.peer]=true;
    c.on('open',function(){conns[c.peer]=conns[c.peer]||{};conns[c.peer].conn=c;c.send({t:'hello',name:myName});renderDevices()});
    c.on('data',function(d){onData(c,d)});
    c.on('close',function(){Object.keys(recv).forEach(function(k){if(recv[k].conn===c)recv[k].r.st.textContent='Interrupted. Waiting for sender to resume'});if(conns[c.peer]&&conns[c.peer].conn===c)delete conns[c.peer];if(asks[c.peer]&&asks[c.peer].c===c){delete asks[c.peer];renderAsks()}renderDevices()});
    c.on('error',function(){});
  }
  function getConn(id){
    return new Promise(function(res,rej){
      var e=conns[id];if(e&&e.conn&&e.conn.open){res(e.conn);return}
      var c=peer.connect(id,{reliable:true}),done=false;
      function fail(err){if(done)return;done=true;clearTimeout(timer);delete pendingOut[id];try{c.close()}catch(x){}rej(err)}
      var timer=setTimeout(function(){fail(new Error('timeout'))},25000);
      pendingOut[id]=fail;register(c,true);
      try{var pc=c.peerConnection;if(pc)pc.addEventListener('iceconnectionstatechange',function(){if(pc.iceConnectionState==='failed')fail(new Error('ice'))})}catch(x){}
      c.on('open',function(){if(done)return;done=true;clearTimeout(timer);delete pendingOut[id];res(c)});
      c.on('error',function(){fail(new Error('error'))});
    });
  }

  /* ---------- transfer cards ---------- */
  function makeCard(dir,title){
    var none=list.querySelector('.xnone');if(none)none.remove();
    var el=document.createElement('div');el.className='xb';
    el.innerHTML='<div class="xbh"><span class="xdir"></span><b></b><span class="xsub"></span></div><ul class="files"></ul>';
    el.querySelector('.xdir').textContent=dir==='up'?'↑':'↓';
    el.querySelector('b').textContent=title;
    list.insertBefore(el,list.firstChild);
    var head=el.querySelector('.xbh');
    return{el:el,head:head,ul:el.querySelector('.files'),sub:function(t){el.querySelector('.xsub').textContent=t}};
  }
  function addRow(ul,name,size){
    var li=document.createElement('li');
    function sp(c,t){var e=document.createElement('span');e.className=c;e.textContent=t;li.appendChild(e);return e}
    sp('fn',name);sp('fs',TB.size(size));var st=sp('fst','Waiting');
    var bar=document.createElement('i');bar.className='xp';li.appendChild(bar);ul.appendChild(li);
    return{li:li,st:st,bar:bar};
  }
  function headBtn(card,text,cls,fn){var b=document.createElement('button');b.type='button';b.className=cls;b.textContent=text;b.style.padding='7px 14px';b.addEventListener('click',fn);card.head.appendChild(b);return b}
  function uniq(files){
    var seen={};return files.map(function(f){var n=f.name;if(seen[n]){var d=n.lastIndexOf('.');n=d>0?n.slice(0,d)+' ('+seen[f.name]+')'+n.slice(d):n+' ('+seen[f.name]+')';seen[f.name]++}else seen[n]=1;return{name:n,blob:f.blob}});
  }

  /* ---------- receiving (automatic) ---------- */
  function onData(c,d){
    if(!d||!d.t)return;
    var from=nameOf(c.peer);
    if(d.t==='hello'){
      conns[c.peer]=conns[c.peer]||{conn:c};conns[c.peer].name=d.name;
      if(trusted(c.peer)){try{c.send({t:'ready'})}catch(e){}}else askApproval(c,d.name);
      renderDevices();return;
    }
    if(d.t==='ready'){conns[c.peer]=conns[c.peer]||{conn:c};conns[c.peer].ready=true;renderDevices();return}
    if(!trusted(c.peer))return;
    if(false){}
    else if(d.t==='text'){
      if(typeof d.text!=='string'||d.text.length>100000)return;
      showText('down','Text from '+from,d.text);toast('Text received from '+from);
    }
    else if(d.t==='have'){waits['have'+d.id]=d.got}
    else if(d.t==='ok'){waits['ok'+d.id]=true}
    else if(d.t==='meta'){
      if(doneIds[d.id]){c.send({t:'have',id:d.id,got:d.size});return}
      var old=recv[d.id];
      if(old){old.conn=c;old.t0=Date.now();old.r.st.textContent='Resuming…';c.send({t:'have',id:d.id,got:old.got});return}
      var bt=batches[d.batch];
      if(!bt){
        bt=batches[d.batch]={card:makeCard('down',(d.bn>1?d.bn+' files':'1 file')+' from '+from),total:d.bn,done:0,files:[]};
        bt.card.sub('Receiving…');
        if(d.bn>1){
          bt.zipBtn=headBtn(bt.card,'Download all (ZIP)','go',function(){
            var z=new JSZip();uniq(bt.files).forEach(function(f){z.file(f.name,f.blob)});
            z.generateAsync({type:'blob'}).then(function(b){TB.download(b,'files-from-'+from.replace(/\s+/g,'-')+'.zip')});
          });
          bt.sepBtn=headBtn(bt.card,'Save separately','go ghost',function(){
            bt.files.reduce(function(p,f,i){return p.then(function(){TB.download(f.blob,f.name);return TB.sleep(700)})},Promise.resolve());
          });
          bt.zipBtn.disabled=bt.sepBtn.disabled=true;
        }
      }
      var r=addRow(bt.card.ul,d.name,d.size);r.st.textContent='Receiving 0%';
      recv[d.id]={name:d.name,size:d.size,type:d.type,chunks:[],got:0,r:r,bt:bt,t0:Date.now(),from:from,conn:c};
      c.send({t:'have',id:d.id,got:0});
    }
    else if(d.t==='chunk'){
      var x=recv[d.id];if(!x||x.conn!==c)return;x.chunks.push(d.d);x.got+=d.d.byteLength;
      var p=Math.min(100,Math.round(x.got/Math.max(1,x.size)*100));
      x.r.st.textContent='Receiving '+p+'%'+(mb(x.got,Date.now()-x.t0)?' · '+mb(x.got,Date.now()-x.t0):'');x.r.bar.style.width=p+'%';
    }
    else if(d.t==='end'){
      if(doneIds[d.id]){c.send({t:'ok',id:d.id});return}
      var y=recv[d.id];if(!y||y.conn!==c)return;
      if(y.got<y.size)return;
      doneIds[d.id]=true;c.send({t:'ok',id:d.id});
      var blob=new Blob(y.chunks,{type:y.type||'application/octet-stream'});
      y.r.st.textContent='Received';y.r.st.className='fst good';y.r.bar.style.width='100%';
      var b=document.createElement('button');b.type='button';b.className='go';b.textContent='Save';b.style.padding='6px 14px';
      b.addEventListener('click',function(){TB.download(blob,y.name)});y.r.li.appendChild(b);
      y.bt.files.push({name:y.name,blob:blob});y.bt.done++;
      y.bt.card.sub(y.bt.done+' of '+y.bt.total+' received');
      if($('autosave').checked&&y.bt.total===1)TB.download(blob,y.name);
      if(y.bt.done===y.bt.total){
        y.bt.card.sub(y.bt.total>1?'All '+y.bt.total+' files received':'Received');
        if(y.bt.zipBtn){y.bt.zipBtn.disabled=y.bt.sepBtn.disabled=false;
          if($('autosave').checked)y.bt.zipBtn.click()}
        toast('Received '+(y.bt.total>1?y.bt.total+' files':y.name)+' from '+y.from);
      }
      delete recv[d.id];
    }
  }

  /* ---------- sending, with resume ---------- */
  var waits={},doneIds={};
  function reply(key,c,ms){
    return new Promise(function(res,rej){
      var t0=Date.now();
      (function chk(){
        if(key in waits){var v=waits[key];delete waits[key];return res(v)}
        if(!c.open||Date.now()-t0>ms)return rej(new Error('lost'));
        setTimeout(chk,100);
      })();
    });
  }
  async function sendFiles(id,files){
    if(!files.length)return;
    var n=files.length,to=nameOf(id),card=makeCard('up',(n>1?n+' files':'1 file')+' to '+to);
    var job={peer:id,to:to,card:card,bid:Math.random().toString(36).slice(2),items:files.map(function(f){return{f:f,id:Math.random().toString(36).slice(2),r:addRow(card.ul,f.name,f.size),done:false}})};
    job.btn=headBtn(card,'Resume','go',function(){runJob(job)});
    runJob(job);
  }
  async function runJob(job){
    var n=job.items.length,c=null;job.btn.hidden=true;job.card.sub('Connecting…');
    function count(){return job.items.filter(function(x){return x.done}).length}
    try{
      c=await getConn(job.peer);
      if(!(await waitReady(job.peer,20000)))throw new Error('notready');
      for(var i=0;i<n;i++){
        if(job.items[i].done)continue;
        job.card.sub(count()+' of '+n+' sent');
        await sendFile(c,job.items[i],job.bid,n);
      }
      job.tries=0;job.card.sub(n>1?'All '+n+' files sent':'Sent');toast('Sent to '+job.to);
    }catch(e){
      if(c){try{c.close()}catch(x){}if(conns[job.peer]&&conns[job.peer].conn===c)delete conns[job.peer]}
      job.items.forEach(function(x){if(!x.done){x.r.st.textContent='Interrupted';x.r.st.className='fst bad'}});
      renderDevices();job.tries=(job.tries||0)+1;
      if(job.tries<=3){job.card.sub('Connection lost ('+e.message+'). Retrying '+job.tries+' of 3…');setTimeout(function(){runJob(job)},3000);return}
      job.tries=0;job.card.sub(count()+' of '+n+' sent. Stopped: '+e.message+'. Press Resume.');job.btn.hidden=false;
    }
  }
  async function sendFile(c,x,bid,n){
    var f=x.f,r=x.r;r.st.className='fst';
    delete waits['have'+x.id];delete waits['ok'+x.id];
    c.send({t:'meta',id:x.id,batch:bid,bn:n,name:f.name,size:f.size,type:f.type});
    var from=await reply('have'+x.id,c,20000),t0=Date.now();
    var block,base=0;
    for(var o=from;o<f.size;o+=CH){
      if(!block||o>=base+block.byteLength){
        base=o;
        try{block=await f.slice(o,o+CH*64).arrayBuffer()}
        catch(err){throw new Error('phone could not read this file. Save it to the phone and pick it again')}
      }
      var buf=block.slice(o-base,o-base+CH),stall=Date.now();
      while(c.open&&c.dataChannel&&c.dataChannel.bufferedAmount>1000000){
        if(Date.now()-stall>20000)throw new Error('stalled');
        await TB.sleep(40);
      }
      if(!c.open)throw new Error('closed');
      c.send({t:'chunk',id:x.id,d:buf});
      var end=Math.min(f.size,o+CH),p=Math.round(end/Math.max(1,f.size)*100),sp=mb(end-from,Date.now()-t0);
      r.st.textContent='Sending '+p+'%'+(sp?' · '+sp:'');r.bar.style.width=p+'%';
    }
    c.send({t:'end',id:x.id});
    await reply('ok'+x.id,c,60000);
    x.done=true;r.st.textContent='Sent';r.st.className='fst good';r.bar.style.width='100%';
  }

  /* ---------- sending and receiving text ---------- */
  var txtPicked=false;
  function fillTextTargets(){
    var sel=$('txtTo'),prev=sel.value;sel.textContent='';
    if(curIds.length>1){var all=document.createElement('option');all.value='all';all.textContent='All devices ('+curIds.length+')';sel.appendChild(all)}
    curIds.forEach(function(id){var op=document.createElement('option');op.value=id;op.textContent=nameOf(id);sel.appendChild(op)});
    if(txtPicked&&prev&&Array.prototype.some.call(sel.options,function(o){return o.value===prev}))sel.value=prev;else if(sel.options.length)sel.selectedIndex=0;
    sel.parentNode.hidden=curIds.length<2;
    $('txtBox').hidden=curIds.length===0;
  }
  function isUrl(t){return /^https?:\/\/\S+$/i.test(t.trim())}
  function showText(dir,title,text){
    var card=makeCard(dir,title);card.ul.remove();
    var body=document.createElement('div');body.className='txtmsg';
    if(isUrl(text)){var a=document.createElement('a');a.href=text.trim();a.target='_blank';a.rel='noopener noreferrer';a.textContent=text.trim();body.appendChild(a)}
    else body.textContent=text;
    card.el.appendChild(body);card.sub(text.length+' characters');
    headBtn(card,'Copy','go ghost',function(){
      var b=this;
      function done(){b.textContent='Copied';setTimeout(function(){b.textContent='Copy'},1200)}
      if(navigator.clipboard&&navigator.clipboard.writeText)navigator.clipboard.writeText(text).then(done,function(){selectNode(body)});else selectNode(body);
    });
  }
  function selectNode(n){try{var r=document.createRange();r.selectNodeContents(n);var s=window.getSelection();s.removeAllRanges();s.addRange(r)}catch(e){}}
  function tstate(m,err){var e=$('txtState');e.textContent=m;e.className='status'+(err?' err':'')}
  async function sendText(){
    var v=$('txtIn').value;
    if(!v.trim()){tstate('Type or paste some text first.',true);return}
    if(v.length>100000){tstate('That text is too long (100,000 characters at most). Send it as a file instead.',true);return}
    var sel=$('txtTo').value,targets=curIds.length===1?curIds.slice():(sel==='all'?curIds.slice():[sel]);
    if(!targets.length||!targets[0]){tstate('No device is ready to receive.',true);return}
    var btn=$('txtSend');btn.disabled=true;tstate('Sending…');var sent=[],names=[];
    for(var i=0;i<targets.length;i++){
      try{
        var c=await getConn(targets[i]);
        if(!(await waitReady(targets[i],15000))){console.warn('text: device not ready',targets[i]);continue}
        c.send({t:'text',id:Math.random().toString(36).slice(2),text:v});sent.push(targets[i]);names.push(nameOf(targets[i]));
      }catch(e){console.warn('text: send failed',targets[i],e&&e.message)}
    }
    btn.disabled=false;
    if(!sent.length){tstate('Could not send. Check that the other device still has this page open.',true);return}
    showText('up','Text to '+names.join(', '),v);$('txtIn').value='';tstate('Sent to '+names.join(', ')+'.');
    toast('Text sent to '+names.join(', '));
  }
  $('txtTo').addEventListener('change',function(){txtPicked=true});
  $('txtSend').addEventListener('click',sendText);
  $('txtIn').addEventListener('keydown',function(e){if((e.ctrlKey||e.metaKey)&&e.key==='Enter'){e.preventDefault();sendText()}});
  $('txtPaste').addEventListener('click',function(){
    if(navigator.clipboard&&navigator.clipboard.readText)navigator.clipboard.readText().then(function(t){if(t){$('txtIn').value=t;tstate('Pasted. Click Send text.')}else tstate('Your clipboard is empty.',true)},function(){tstate('Your browser did not allow reading the clipboard. Press Ctrl+V (or paste with a long press) in the box instead.',true)});
    else tstate('Paste with Ctrl+V (or a long press on a phone) in the box.',true);
  });

  /* ---------- sharing with a different network: approval, code and link ---------- */
  function trusted(id){return !!allowed[id]||roster.some(function(r){return r.id===id})}
  function waitReady(id,ms){
    return new Promise(function(res){
      var t0=Date.now();
      (function chk(){
        var e=conns[id];
        if(e&&e.ready)return res(true);
        if(!e&&!roster.some(function(r){return r.id===id}))return res(false);
        if(roster.some(function(r){return r.id===id})&&e&&e.conn&&e.conn.open&&Date.now()-t0>3000)return res(true);
        if(Date.now()-t0>ms)return res(false);
        setTimeout(chk,150);
      })();
    });
  }
  function askApproval(c,name){
    setTimeout(function(){
      if(!c.open)return;
      if(trusted(c.peer)){try{c.send({t:'ready'})}catch(e){}return}
      asks[c.peer]={c:c,name:name||'Another device'};TB.show('transfer');renderAsks();$('asks').scrollIntoView({block:'center'});
    },1500);
  }
  function approve(id,quiet){
    var a=asks[id];allowed[id]=true;delete asks[id];
    if(a){try{a.c.send({t:'ready'})}catch(e){}}
    renderAsks();renderDevices();if(!quiet)toast('Connected to '+((a&&a.name)||'the device'));
  }
  function renderAsks(){
    var box=$('asks');box.textContent='';
    Object.keys(asks).forEach(function(id){
      var a=asks[id],row=document.createElement('div');row.className='ask';
      var tx=document.createElement('span');tx.innerHTML='<b></b> wants to connect from another network.';tx.querySelector('b').textContent=a.name;row.appendChild(tx);
      var ok=document.createElement('button');ok.type='button';ok.className='go';ok.textContent='Allow';ok.addEventListener('click',function(){approve(id)});
      var no=document.createElement('button');no.type='button';no.className='go ghost';no.textContent='Decline';no.addEventListener('click',function(){try{a.c.close()}catch(e){}delete asks[id];renderAsks()});
      row.appendChild(ok);row.appendChild(no);box.appendChild(row);
    });
  }
  function setConn(t,err){var e=$('connState');e.textContent=t;e.className='status'+(err?' err':'')}
  function linkFor(c){return location.href.split('#')[0]+'#connect='+c}
  var qrTried=false,qrCallbacks=[];
  function withQrLibrary(callback){
    if(window.qrcode){callback();return}
    qrCallbacks.push(callback);
    if(qrTried)return;
    qrTried=true;
    var s=document.createElement('script');
    s.src='https://cdn.jsdelivr.net/npm/qrcode-generator@1.4.4/qrcode.js';
    s.onload=function(){var jobs=qrCallbacks.slice();qrCallbacks.length=0;jobs.forEach(function(fn){fn()})};
    s.onerror=function(){qrCallbacks.length=0;var q=$('pageQr');if(q)q.textContent='QR code could not load. Check your internet connection.'};
    document.head.appendChild(s);
  }
  function drawQr(target,value){
    if(!target||!value)return;
    withQrLibrary(function(){
      try{var qr=qrcode(0,'M');qr.addData(value);qr.make();target.innerHTML=qr.createSvgTag({cellSize:4,margin:2,scalable:true})}
      catch(e){target.textContent='Could not create QR code.'}
    });
  }
  function renderQr(){
    var q=$('qr');if(q)q.textContent='';if(!code)return;
    drawQr(q,linkFor(code));
  }
  function renderPageQr(){
    var q=$('pageQr');if(!q)return;
    /* Include both direct-tool routes. The query is the primary route; the
       hash is a fallback if a host/browser drops the query string. */
    var pageUrl=new URL(location.href);
    pageUrl.searchParams.set('tool','transfer');
    pageUrl.hash='tool=transfer';
    if(roomId)pageUrl.searchParams.set('room',roomId);
    drawQr(q,pageUrl.toString());
  }
  async function connectCode(v){
    var btn=$('connectBtn');v=(v||'').trim();
    if(!/^\d{4}$/.test(v)){setConn('Enter the 4-digit code from the other device.',true);return}
    if(v===code){setConn('That is this device’s own code. Enter the code shown on the other device.',true);return}
    if(!peer||!peer.open){setConn('Still getting ready. Try again in a moment.',true);return}
    btn.disabled=true;setConn('Connecting…');
    try{
      await getConn(PFX+v);
      setConn('Connected. Waiting for the other device to tap Allow…');
      var ok=await waitReady(PFX+v,90000);
      setConn(ok?'Connected.':'The other device did not allow the connection.',!ok);
    }catch(e){setConn(e&&e.message==='notfound'?'That code was not found. Check it, and make sure the other device has this page open.':'Could not connect. These two networks may need a relay server. Try again, or switch one device to another network.',true)}
    btn.disabled=false;
  }
  $('altBtn').addEventListener('click',function(){location.href='share.html#create'});
  $('peerCode').addEventListener('input',function(){this.value=this.value.replace(/\D/g,'').slice(0,4)});
  $('connectBtn').addEventListener('click',function(){connectCode($('peerCode').value)});
  $('peerCode').addEventListener('keydown',function(e){if(e.key==='Enter')connectCode($('peerCode').value)});
  $('copyLink').addEventListener('click',function(){
    var b=this;if(navigator.clipboard&&code)navigator.clipboard.writeText(linkFor(code)).then(function(){b.textContent='Copied';setTimeout(function(){b.textContent='Copy link'},1200)},function(){});
  });

  /* ---------- device name (saved on this device) ---------- */
  var nameEl=$('myName'),editBtn=$('editName'),nameIn=$('nameInput');
  function announceName(){
    if(isHub)broadcast();else if(ctrl&&ctrl.open){try{ctrl.send({t:'join',id:myId,name:myName})}catch(e){}}
    Object.keys(conns).forEach(function(k){var c=conns[k].conn;if(c&&c.open){try{c.send({t:'hello',name:myName})}catch(e){}}});
  }
  function editing(on){nameEl.hidden=on;nameIn.hidden=!on;editBtn.textContent=on?'Save':'Edit';if(on){nameIn.value=myName;nameIn.focus();nameIn.select()}}
  function commitName(){
    var v=nameIn.value.trim().replace(/\s+/g,' ').slice(0,24);
    if(!v){nameIn.focus();return}
    if(v!==myName){
      myName=v;try{localStorage.setItem(NAMEKEY,myName)}catch(e){}
      nameEl.textContent=myName;$('meAv').textContent=initials(myName);announceName();toast('Device name changed to '+myName);
    }
    editing(false);
  }
  editBtn.addEventListener('click',function(){if(nameIn.hidden)editing(true);else commitName()});
  nameIn.addEventListener('keydown',function(e){if(e.key==='Enter'){e.preventDefault();commitName()}else if(e.key==='Escape')editing(false)});
  loadTurn().then(start);
})();
