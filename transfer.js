/* Send files between devices on the same Wi-Fi (no code needed), using WebRTC through PeerJS.
   Devices that share the same public IP address find each other automatically. One of them acts as a
   small "lobby" and shares the list of devices. Files themselves travel directly between devices.
   A code or QR connection is kept as a backup. */
(function(){
  var sec=document.getElementById('t-transfer');if(!sec)return;
  function $(i){return document.getElementById(i)}
  var TB=window.TB;
  /* STUN finds each device's public address. TURN relays data when a direct link is blocked.
     The free public TURN may be slow or stop working. For dependable use, replace it with your own
     free credentials (for example from metered.ca). */
  var CFG={iceServers:[
    {urls:'stun:stun.l.google.com:19302'},{urls:'stun:stun1.l.google.com:19302'},{urls:'stun:global.stun.twilio.com:3478'},
    {urls:['turn:openrelay.metered.ca:80','turn:openrelay.metered.ca:443','turns:openrelay.metered.ca:443?transport=tcp'],username:'openrelayproject',credential:'openrelayproject'}
  ],iceCandidatePoolSize:4};
  var ADJ=['Calm','Brave','Quick','Bright','Happy','Lucky','Silent','Swift','Gentle','Clever'],ANI=['Falcon','Otter','Panda','Tiger','Eagle','Koala','Fox','Whale','Heron','Lynx'];
  var myName=ADJ[Math.floor(Math.random()*ADJ.length)]+' '+ANI[Math.floor(Math.random()*ANI.length)];
  var ALPH='ABCDEFGHJKLMNPQRSTUVWXYZ23456789',CH=65536;
  var peer=null,code='',myId='',roomId='',hubPeer=null,isHub=false,ctrl=null,members={},roster=[],conns={},pendingOut={},recv={},ack={},target=null,hubTimer=null,autoCode=null;
  var m=location.hash.match(/^#connect=([A-Za-z0-9]{6})$/);if(m)autoCode=m[1].toUpperCase();
  $('myName').textContent=myName;
  var list=$('xfers'),devs=$('devices'),xin=$('xin');

  var diagRows={};
  function diag(k,text,ok){
    var ul=$('diag');if(!ul)return;var li=diagRows[k];
    if(!li){li=document.createElement('li');diagRows[k]=li;ul.appendChild(li)}
    li.textContent=(ok===true?'✓ ':ok===false?'✗ ':'… ')+text;li.style.color=ok===false?'var(--err)':'';
  }
  function setNear(t,err){var e=$('nearStatus');e.textContent=t;e.className='status'+(err?' err':'')}
  function setConn(t,err){var e=$('connState');e.textContent=t;e.className='status'+(err?' err':'')}
  function setMe(t,err){var e=$('myStatus');e.textContent=t;e.className=err?'err':''}
  function newCode(){var s='';for(var i=0;i<6;i++)s+=ALPH[Math.floor(Math.random()*ALPH.length)];return s}
  function linkFor(c){return location.href.split('#')[0]+'#connect='+c}
  function nameOf(id){if(conns[id]&&conns[id].name)return conns[id].name;for(var i=0;i<roster.length;i++)if(roster[i].id===id)return roster[i].name;return 'Another device'}

  /* ---------- own peer ---------- */
  function start(){
    if(!window.Peer){diag('lib','Connection library did not load (check internet, or that index.html lists the PeerJS script)',false);setMe('The connection library did not load. Check your internet and reload.',true);setNear('Not available right now.',true);return}
    if(peer){try{peer.destroy()}catch(e){}}
    diag('lib','Connection library loaded',true);diag('service','Contacting connection service…');
    code=newCode();myId='tbx-'+code;
    peer=new Peer(myId,{config:CFG});
    peer.on('open',function(){
      $('myCode').textContent=code;setMe('Online');diag('service','Connection service reachable',true);
      var q=$('qr');q.textContent='';
      try{var qr=qrcode(0,'M');qr.addData(linkFor(code));qr.make();q.innerHTML=qr.createSvgTag({cellSize:4,margin:2,scalable:true})}catch(e){}
      discover();
      if(autoCode){var c=autoCode;autoCode=null;$('peerCode').value=c;TB.show('transfer');connectCode(c)}
    });
    peer.on('connection',register);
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
    if(['network','server-error','socket-error','socket-closed'].indexOf(e.type)>=0){diag('service','Connection service not reachable ('+e.type+')',false);setMe('Cannot reach the connection service. Check your internet.',true);setNear('Cannot reach the connection service. Check your internet and reload.',true)}
  }

  /* ---------- finding devices on the same Wi-Fi ---------- */
  async function getIp(){
    var urls=['https://api.ipify.org?format=json','https://api64.ipify.org?format=json'];
    for(var i=0;i<urls.length;i++){try{var r=await fetch(urls[i]);var j=await r.json();if(j&&j.ip)return j.ip}catch(e){}}
    return '';
  }
  async function discover(){
    setNear('Looking for devices on your Wi-Fi…');
    var ip=await getIp();
    if(!ip){diag('net','Could not detect your network address',false);setNear('Could not detect your network. Use the code option below instead.',true);return}
    var buf=await crypto.subtle.digest('SHA-256',new TextEncoder().encode('tbx-room-v1|'+ip));
    roomId='tbxroom'+Array.prototype.map.call(new Uint8Array(buf),function(b){return('0'+b.toString(16)).slice(-2)}).join('').slice(0,16);
    diag('net','Network detected. Network tag: '+roomId.slice(-4).toUpperCase()+' (devices on the same Wi-Fi must show the same tag)',true);
    tryHub();
  }
  function hubSoon(ms){clearTimeout(hubTimer);hubTimer=setTimeout(tryHub,ms)}
  function tryHub(){
    if(!roomId||!peer||!peer.open)return;
    if(isHub||(ctrl&&ctrl.open))return;
    if(hubPeer){try{hubPeer.destroy()}catch(e){}hubPeer=null}
    var hp=new Peer(roomId,{config:CFG});hubPeer=hp;
    hp.on('open',function(){diag('lobby','This device is hosting the lobby for your network',true);isHub=true;members={};hp.on('connection',onCtrlIn);broadcast()});
    hp.on('disconnected',function(){try{hp.reconnect()}catch(e){}});
    hp.on('close',function(){if(hubPeer===hp){isHub=false;hubPeer=null;members={};setRoster([]);hubSoon(1500)}});
    hp.on('error',function(e){
      if(e.type==='unavailable-id'){try{hp.destroy()}catch(x){}hubPeer=null;isHub=false;diag('lobby','Another device hosts the lobby. Joining it…');joinHub()}
      else diag('lobby','Lobby problem ('+e.type+')',false);
    });
  }
  function joinHub(){
    var c=peer.connect(roomId,{reliable:true});ctrl=c;
    var t=setTimeout(function(){if(!c.open){try{c.close()}catch(e){}ctrl=null;diag('lobby','Could not reach the lobby device. Retrying…',false);hubSoon(1500)}},9000);
    c.on('open',function(){clearTimeout(t);diag('lobby','Joined the lobby',true);c.send({t:'join',id:myId,name:myName})});
    c.on('data',function(d){if(d&&d.t==='roster')setRoster(d.list)});
    c.on('close',function(){ctrl=null;setRoster([]);hubSoon(800+Math.random()*1500)});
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
  function setRoster(l){roster=(l||[]).filter(function(x){return x.id!==myId});renderDevices()}
  document.addEventListener('visibilitychange',function(){if(!document.hidden)hubSoon(300)});
  window.addEventListener('pagehide',function(){try{if(hubPeer)hubPeer.destroy();if(peer)peer.destroy()}catch(e){}});

  /* ---------- device cards ---------- */
  function initials(n){return n.split(' ').map(function(w){return w[0]}).join('').slice(0,2)}
  function renderDevices(){
    var ids=roster.map(function(x){return x.id});
    Object.keys(conns).forEach(function(k){if(conns[k].conn.open&&ids.indexOf(k)<0)ids.push(k)});
    devs.textContent='';
    ids.forEach(function(id){
      var b=document.createElement('button');b.type='button';b.className='dev';
      var open=conns[id]&&conns[id].conn.open;
      b.innerHTML='<span class="av"></span><b></b><small></small>';
      b.querySelector('.av').textContent=initials(nameOf(id));
      b.querySelector('b').textContent=nameOf(id);
      b.querySelector('small').textContent=open?'Connected · tap to send':'Tap to send files';
      b.addEventListener('click',function(){target=id;xin.click()});
      b.addEventListener('dragover',function(e){e.preventDefault();b.classList.add('over')});
      b.addEventListener('dragleave',function(){b.classList.remove('over')});
      b.addEventListener('drop',function(e){e.preventDefault();b.classList.remove('over');sendFiles(id,Array.prototype.slice.call(e.dataTransfer.files))});
      devs.appendChild(b);
    });
    diag('devices',ids.length+' other device'+(ids.length===1?'':'s')+' found',ids.length?true:undefined);
    if(ids.length)setNear(ids.length+' device'+(ids.length>1?'s':'')+' available. Tap one to send files.');
    else if(roomId)setNear('No other devices found yet. Open this page on your other device while it is on the same Wi-Fi.');
  }
  xin.addEventListener('change',function(){var f=Array.prototype.slice.call(xin.files);xin.value='';if(target&&f.length)sendFiles(target,f)});

  /* ---------- data connections ---------- */
  function register(c){
    c.on('open',function(){conns[c.peer]=conns[c.peer]||{};conns[c.peer].conn=c;c.send({t:'hello',name:myName});renderDevices()});
    c.on('data',function(d){onData(c,d)});
    c.on('close',function(){if(conns[c.peer]&&conns[c.peer].conn===c)delete conns[c.peer];renderDevices()});
    c.on('error',function(){});
  }
  function getConn(id){
    return new Promise(function(res,rej){
      var e=conns[id];if(e&&e.conn&&e.conn.open){res(e.conn);return}
      var c=peer.connect(id,{reliable:true}),done=false;
      function fail(err){if(done)return;done=true;clearTimeout(timer);delete pendingOut[id];try{c.close()}catch(x){}rej(err)}
      var timer=setTimeout(function(){fail(new Error('timeout'))},25000);
      pendingOut[id]=fail;register(c);
      try{var pc=c.peerConnection;if(pc)pc.addEventListener('iceconnectionstatechange',function(){if(pc.iceConnectionState==='failed')fail(new Error('ice'))})}catch(x){}
      c.on('open',function(){if(done)return;done=true;clearTimeout(timer);delete pendingOut[id];res(c)});
      c.on('error',function(){fail(new Error('error'))});
    });
  }

  /* ---------- transfers ---------- */
  function row(name,size,label){
    var li=document.createElement('li');
    function sp(c,t){var e=document.createElement('span');e.className=c;e.textContent=t;li.appendChild(e);return e}
    sp('fn',name);sp('fs',TB.size(size));var st=sp('fst',label);list.insertBefore(li,list.firstChild);
    return{li:li,st:st};
  }
  function btnIn(li,text,cls,fn){var b=document.createElement('button');b.type='button';b.className=cls;b.textContent=text;b.style.padding='6px 14px';b.addEventListener('click',fn);li.appendChild(b);return b}

  function onData(c,d){
    if(!d||!d.t)return;
    if(d.t==='hello'){conns[c.peer]=conns[c.peer]||{conn:c};conns[c.peer].name=d.name;renderDevices();setConn('Connected to '+d.name+'.')}
    else if(d.t==='meta'){
      var r=row(d.name,d.size,'From '+nameOf(c.peer)+'. Accept?'),btns=[];
      function clear(){btns.forEach(function(b){b.remove()})}
      btns.push(btnIn(r.li,'Accept','go',function(){clear();r.st.textContent='Receiving 0%';recv[d.id]={name:d.name,size:d.size,type:d.type,chunks:[],got:0,row:r};c.send({t:'ok',id:d.id})}));
      btns.push(btnIn(r.li,'Decline','go ghost',function(){clear();r.st.textContent='Declined';c.send({t:'no',id:d.id})}));
    }
    else if(d.t==='ok'||d.t==='no'){if(ack[d.id]){var f=ack[d.id];delete ack[d.id];f(d.t==='ok')}}
    else if(d.t==='chunk'){var x=recv[d.id];if(!x)return;x.chunks.push(d.d);x.got+=d.d.byteLength;x.row.st.textContent='Receiving '+Math.min(100,Math.round(x.got/Math.max(1,x.size)*100))+'%'}
    else if(d.t==='end'){
      var y=recv[d.id];if(!y)return;
      var blob=new Blob(y.chunks,{type:y.type||'application/octet-stream'});
      y.row.st.textContent='Received';y.row.st.className='fst good';
      btnIn(y.row.li,'Save','go',function(){TB.download(blob,y.name)});
      delete recv[d.id];
    }
  }
  async function sendFiles(id,files){
    var c;
    try{c=await getConn(id)}catch(e){
      setNear(e&&e.message==='notfound'?'That device is no longer online.':'Could not connect to that device. Try the same Wi-Fi, turn off any VPN, or use the code option below.',true);return;
    }
    for(var i=0;i<files.length;i++)await sendFile(c,files[i],nameOf(id));
  }
  async function sendFile(c,f,to){
    var id=Math.random().toString(36).slice(2),r=row(f.name,f.size,'Waiting for '+to+' to accept…');
    try{
      var accepted=await new Promise(function(res){
        ack[id]=res;c.send({t:'meta',id:id,name:f.name,size:f.size,type:f.type});
        setTimeout(function(){if(ack[id]){delete ack[id];res(false)}},120000);
      });
      if(!accepted){r.st.textContent='Declined or no answer';r.st.className='fst bad';return}
      for(var o=0;o<f.size;o+=CH){
        var buf=await f.slice(o,o+CH).arrayBuffer();
        while(c.dataChannel&&c.dataChannel.bufferedAmount>4000000)await TB.sleep(40);
        if(!c.open)throw new Error('closed');
        c.send({t:'chunk',id:id,d:buf});
        r.st.textContent='Sending '+Math.min(100,Math.round((o+CH)/Math.max(1,f.size)*100))+'%';
      }
      c.send({t:'end',id:id});r.st.textContent='Sent';r.st.className='fst good';
    }catch(e){r.st.textContent='Failed';r.st.className='fst bad'}
  }

  /* ---------- backup: connect with a code ---------- */
  async function connectCode(v){
    var btn=$('connectBtn');v=(v||'').trim().toUpperCase();
    if(v.length!==6){setConn('Enter the 6-character code from the other device.',true);return}
    if(v===code){setConn('That is this device’s own code. Enter the code shown on the other device.',true);return}
    if(!peer||!peer.open){setConn('Still getting ready. Try again in a moment.',true);return}
    btn.disabled=true;setConn('Connecting…');
    try{await getConn('tbx-'+v);setConn('Connected. The device now appears under Devices on your Wi-Fi.')}
    catch(e){setConn(e&&e.message==='notfound'?'That code was not found. Check it, and make sure the other device has this page open.':'Could not connect. Try both devices on the same Wi-Fi and turn off any VPN.',true)}
    btn.disabled=false;
  }
  $('connectBtn').addEventListener('click',function(){connectCode($('peerCode').value)});
  $('peerCode').addEventListener('keydown',function(e){if(e.key==='Enter')connectCode($('peerCode').value)});
  $('copyLink').addEventListener('click',function(){
    var b=this;if(navigator.clipboard&&code)navigator.clipboard.writeText(linkFor(code)).then(function(){b.textContent='Copied';setTimeout(function(){b.textContent='Copy link'},1200)},function(){});
  });
  start();
})();
