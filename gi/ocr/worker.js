/* Gi 기기 안 사진 판독 일꾼(12-08): 화면이 안 멈추게 따로 돎. 사진은 이 기기 밖으로 안 나감. */
importScripts('ort.wasm.min.js','giocr.js?v=1230ip');
ort.env.wasm.numThreads=1;ort.env.wasm.wasmPaths=self.location.href.replace(/[^\/]*$/,'');
const step=t=>postMessage({k:'step',t:t});
const SIZE={'det.onnx':4.7,'rec.onnx':13.4,'dict.txt':0.05};
async function load(n){const url=self.location.href.replace(/[^\/]*$/,'')+n+'?v=1';let c=null;try{c=await caches.open('gi-ocr-1');const h=await c.match(url);if(h)return await h.arrayBuffer()}catch(e){}
  const r=await fetch(url);if(!r.ok)throw new Error('판독 준비물을 못 받았습니다('+n+')');const total=+r.headers.get('content-length')||SIZE[n]*1048576,rd=r.body&&r.body.getReader?r.body.getReader():null;let buf;
  if(rd){const parts=[];let got=0,last=0;for(;;){const x=await rd.read();if(x.done)break;parts.push(x.value);got+=x.value.length;if(got-last>524288){last=got;step('판독 준비물 받는 중 '+n.replace('det.onnx','1/2').replace('rec.onnx','2/2')+' · '+(got/1048576).toFixed(1)+'/'+(total/1048576).toFixed(1)+'MB (처음 한 번만)')}}
    const u=new Uint8Array(got);let o=0;parts.forEach(p=>{u.set(p,o);o+=p.length});buf=u.buffer}else buf=await r.arrayBuffer();
  try{c&&await c.put(url,new Response(buf.slice(0),{headers:{'content-type':'application/octet-stream'}}))}catch(e){}
  return buf}
let chain=Promise.resolve();
onmessage=e=>{const m=e.data;chain=chain.then(async()=>{try{if(!GiOcr.ready){step('판독 도구 여는 중…');await GiOcr.init({ort:ort,load:load,onStep:step})}
    if(m.k==='warm'){postMessage({k:'done',id:m.id,items:[]});return}
    const t=Date.now(),items=await GiOcr.read({data:new Uint8ClampedArray(m.buf),width:m.w,height:m.h},{onStep:x=>step((m.tag||'')+x)});postMessage({k:'done',id:m.id,items:items,ms:Date.now()-t})}
  catch(err){postMessage({k:'err',id:m.id,t:String(err&&err.message||err)})}})};
