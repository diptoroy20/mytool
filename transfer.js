/* Device-to-device file transfer using WebRTC (PeerJS). Files go directly between the two devices. */
(function(){
  var sec=document.getElementById('t-transfer');if(!sec)return;
  function $(i){return document.getElementById(i)}
  var TB=window.TB,myStatus=$('myStatus'),connState=$('connState'),sendBox=$('sendBox'),list=$('xfers'),btn=$('connectBtn'),peerIn=$('peerCode');
  var ADJ=['Calm','Brave','Quick','Bright','Happy','Lucky','Silent','Swift','Gentle','Clever'],ANI=['Falcon','Otter','Panda','Tiger','Eagle','Koala','Fox','Whale','Heron','Lynx'];
  var myName=ADJ[Math.floor(Math.random()*ADJ.length)]+' '+ANI[Math.floor(Math.random()*ANI.length)];
  $('myName').textContent=myName;
  var ALPH='ABCDEFGHJKLMNPQRSTUVWXYZ23456789',CH=65536;
  var peer=null,conn=null,code='',peerName='',recv={},autoCode=null;
  var m=location.hash.match(/^#connect=([A-Za-z0-9]{6})$/);if(m)autoCode=m[1].toUpperCase();

  function setConn(t,err){connState.textContent=t;connState.className='status'+(err?' err':'')}
  function newCode(){var s='';for(var i=0;i<6;i++)s+=ALPH[Math.floor(Math.random()*ALPH.length)];return s}
  function linkFor(c){return location.href.split('#')[0]+'#connect='+c}

  function start(){
    if(!window.Peer){myStatus.textContent='The connection library did not load. Check your internet and reload.';myStatus.className='err';return}
    if(peer){try{peer.destroy()}catch(e){}}
    code=newCode();peer=new Peer('tbx-'+code);
    peer.on('open',function(){
      $('myCode').textContent=code;myStatus.textContent='Ready. Waiting for another device.';myStatus.className='';
      var url=linkFor(code),q=$('qr');q.textContent='';
      try{var qr=qrcode(0,'M');qr.addData(url);qr.make();q.innerHTML=qr.createSvgTag({cellSize:4,margin:2,scalable:true})}catch(e){}
      if(autoCode){peerIn.value=autoCode;var c=autoCode;autoCode=null;TB.show('transfer');connect(c)}
    });
    peer.on('connection',function(c){attach(c,false)});
    peer.on('disconnected',function(){try{peer.reconnect()}catch(e){}});
    peer.on('error',function(e){
      if(e.type==='unavailable-id'){start();return}
      btn.disabled=false;
      if(e.type==='peer-unavailable')setConn('That code was not found. Check it, and make sure the other device has this page open.',true);
      else{myStatus.textContent='Could not reach the connection service. Check your internet and reload.';myStatus.className='err';setConn('Connection failed. Try again.',true)}
    });
  }

  function connect(c){
    c=(c||'').trim().toUpperCase();
    if(c.length!==6){setConn('Enter the 6-character code from the other device.',true);return}
    if(c===code){setConn('That is this device’s own code. Enter the code shown on the other device.',true);return}
    if(!peer||!peer.open){setConn('Still getting ready. Try again in a moment.',true);return}
    btn.disabled=true;setConn('Connecting…');
    attach(peer.connect('tbx-'+c,{reliable:true}),true);
  }

  function attach(c,outgoing){
    if(conn&&conn!==c){try{conn.close()}catch(e){}}
    conn=c;
    c.on('open',function(){
      btn.disabled=false;c.send({t:'hello',name:myName});
      setConn('Connected. You can send files now.');sendBox.hidden=false;
      myStatus.textContent='Connected';
    });
    c.on('data',onData);
    c.on('close',function(){if(conn===c){conn=null;sendBox.hidden=true;btn.disabled=false;peerName='';setConn('The other device disconnected.',true);myStatus.textContent='Ready. Waiting for another device.'}});
    c.on('error',function(){btn.disabled=false;setConn('Connection problem. Try again.',true)});
  }

  function row(name,size,label){
    var li=document.createElement('li');
    function sp(c,t){var e=document.createElement('span');e.className=c;e.textContent=t;li.appendChild(e);return e}
    sp('fn',name);sp('fs',TB.size(size));var st=sp('fst',label);list.insertBefore(li,list.firstChild);
    return{li:li,st:st};
  }

  function onData(d){
    if(!d||!d.t)return;
    if(d.t==='hello'){peerName=d.name;setConn('Connected to '+d.name+'. You can send files now.')}
    else if(d.t==='meta'){var r=row(d.name,d.size,'Receiving 0%');recv[d.id]={name:d.name,size:d.size,type:d.type,chunks:[],got:0,row:r}}
    else if(d.t==='chunk'){var x=recv[d.id];if(!x)return;x.chunks.push(d.d);x.got+=d.d.byteLength;x.row.st.textContent='Receiving '+Math.min(100,Math.round(x.got/Math.max(1,x.size)*100))+'%'}
    else if(d.t==='end'){
      var y=recv[d.id];if(!y)return;
      var blob=new Blob(y.chunks,{type:y.type||'application/octet-stream'});
      y.row.st.textContent='Received';y.row.st.className='fst good';
      var b=document.createElement('button');b.type='button';b.className='go';b.textContent='Save';b.style.padding='6px 14px';
      b.addEventListener('click',function(){TB.download(blob,y.name)});y.row.li.appendChild(b);
      delete recv[d.id];
    }
  }

  async function sendFile(f){
    var id=Math.random().toString(36).slice(2),r=row(f.name,f.size,'Sending 0%');
    try{
      conn.send({t:'meta',id:id,name:f.name,size:f.size,type:f.type});
      for(var o=0;o<f.size;o+=CH){
        var buf=await f.slice(o,o+CH).arrayBuffer();
        while(conn&&conn.dataChannel&&conn.dataChannel.bufferedAmount>4000000)await TB.sleep(40);
        if(!conn||!conn.open)throw new Error('closed');
        conn.send({t:'chunk',id:id,d:buf});
        r.st.textContent='Sending '+Math.min(100,Math.round((o+CH)/Math.max(1,f.size)*100))+'%';
      }
      conn.send({t:'end',id:id});r.st.textContent='Sent';r.st.className='fst good';
    }catch(e){r.st.textContent='Failed';r.st.className='fst bad'}
  }
  async function sendAll(files){
    if(!conn||!conn.open){setConn('Not connected.',true);return}
    for(var i=0;i<files.length;i++)await sendFile(files[i]);
  }

  var drop=$('xdrop'),inp=$('xin');
  drop.addEventListener('click',function(){inp.click()});
  drop.addEventListener('keydown',function(e){if(e.key==='Enter'||e.key===' '){e.preventDefault();inp.click()}});
  ['dragover','dragenter'].forEach(function(n){drop.addEventListener(n,function(e){e.preventDefault();drop.classList.add('over')})});
  ['dragleave','drop'].forEach(function(n){drop.addEventListener(n,function(e){e.preventDefault();drop.classList.remove('over')})});
  drop.addEventListener('drop',function(e){sendAll(Array.prototype.slice.call(e.dataTransfer.files))});
  inp.addEventListener('change',function(){var f=Array.prototype.slice.call(inp.files);inp.value='';sendAll(f)});
  btn.addEventListener('click',function(){connect(peerIn.value)});
  peerIn.addEventListener('keydown',function(e){if(e.key==='Enter')connect(peerIn.value)});
  $('copyLink').addEventListener('click',function(){
    var b=this;if(navigator.clipboard&&code)navigator.clipboard.writeText(linkFor(code)).then(function(){b.textContent='Copied';setTimeout(function(){b.textContent='Copy link'},1200)},function(){});
  });
  start();
})();
