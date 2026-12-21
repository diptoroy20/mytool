/* OCR for scanned PDFs (Tesseract.js, loaded only when needed). Turns recognised words into the same text items
   that digital PDFs give, so PDF to Excel and PDF to Documents work the same way afterwards. */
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
  /* pixels (top-left origin) to PDF points (bottom-left origin); every word in a line shares the line's baseline */
  function toItems(lines,H,s){
    var out=[];
    lines.forEach(function(l){
      if(!l.bbox)return;
      var y=(H-l.bbox.y1)*s;
      (l.words||[]).forEach(function(w){
        var t=(w.text||'').trim();
        if(!t||!w.bbox||(typeof w.confidence==='number'&&w.confidence<15))return;
        out.push({s:t,x:w.bbox.x0*s,y:y,w:(w.bbox.x1-w.bbox.x0)*s});
      });
    });
    return out;
  }
  var NICE={'loading tesseract core':'Loading the OCR engine…','initializing tesseract':'Starting the OCR engine…','loading language traineddata':'Downloading language data (first time only)…','initializing api':'Getting ready…'};
  async function run(d,idx,lang,progress,note){
    note('Loading the OCR engine…');await loadLib();
    var cur=0,total=idx.length;
    var worker=await Tesseract.createWorker(lang,1,{logger:function(m){
      if(m.status==='recognizing text')progress((cur+(m.progress||0))/total);
      else if(NICE[m.status])note(NICE[m.status]);
    }});
    try{
      for(var k=0;k<total;k++){
        cur=k;var i=idx[k];
        note('Reading page '+(i+1)+' with OCR ('+(k+1)+' of '+total+')…');
        var pg=await d.pdf.getPage(i+1),v1=pg.getViewport({scale:1}),sc=Math.min(3.2,Math.max(1.5,1800/v1.width)),vp=pg.getViewport({scale:sc});
        var c=document.createElement('canvas');c.width=Math.ceil(vp.width);c.height=Math.ceil(vp.height);
        var cx=c.getContext('2d');cx.fillStyle='#fff';cx.fillRect(0,0,c.width,c.height);
        await pg.render({canvasContext:cx,viewport:vp}).promise;
        var r=await worker.recognize(c);
        d.pages[i]=toItems(linesOf(r.data),c.height,1/sc);
        progress((k+1)/total);
      }
    }finally{try{await worker.terminate()}catch(e){}}
  }
  window.TBC=window.TBC||{};window.TBC.ocr=run;window.TBC.ocrToItems=toItems;window.TBC.ocrLines=linesOf;
})();
