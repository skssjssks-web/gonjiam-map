/* Gi 기기 안 글자 인식(12-08) — 사진을 서버·지니에게 보내지 않고 폰/PC 안에서 읽음.
   PP-OCRv5 한글 인식기(무료, Apache-2.0)를 onnxruntime-web(wasm)으로 돌림. 돈·서버 안 씀.
   GiOcr.init({ort, load(name)->ArrayBuffer})  →  GiOcr.read(img{data,width,height}, {onStep}) → items[{x,y,w,h,t,s,alt,un}]
   두 번 읽기: ① 원래 크기 ② 작은 글씨 구역 2배 확대해 다시 → 다르면 un(자신 없음) 표시. */
(function(root){
'use strict';
const G={v:'1230ip',ready:false};
let ort=null,det=null,rec=null,chars=null;
G.init=async function(o){if(G.ready)return;ort=o.ort;const step=o.onStep||function(){};
  const so={executionProviders:['wasm'],graphOptimizationLevel:'all'};
  step('글자 찾기 모델 받는 중…');const d=await o.load('det.onnx');
  step('한글 읽기 모델 받는 중…');const r=await o.load('rec.onnx');
  const dict=new TextDecoder().decode(await o.load('dict.txt'));
  chars=[''].concat(dict.replace(/\r/g,'').replace(/\n$/,'').split('\n'));chars.push(' ');
  step('모델 여는 중…');det=await ort.InferenceSession.create(d,so);rec=await ort.InferenceSession.create(r,so);G.ready=true};
/* ---- 그림 도구 (RGBA Uint8ClampedArray) ---- */
function crop(im,x,y,w,h){x=Math.max(0,x|0);y=Math.max(0,y|0);w=Math.min(im.width-x,w|0);h=Math.min(im.height-y,h|0);const o=new Uint8ClampedArray(w*h*4);
  for(let r=0;r<h;r++)o.set(im.data.subarray(((y+r)*im.width+x)*4,((y+r)*im.width+x+w)*4),r*w*4);return{data:o,width:w,height:h}}
function resize(im,W,H){W=Math.max(1,W|0);H=Math.max(1,H|0);const o=new Uint8ClampedArray(W*H*4),sw=im.width,sh=im.height,s=im.data,fx=sw/W,fy=sh/H;
  if(fx>1.5||fy>1.5){/* 줄일 때: 구역 평균 */
    for(let y=0;y<H;y++){const y0=Math.floor(y*fy),y1=Math.max(y0+1,Math.min(sh,Math.floor((y+1)*fy)));for(let x=0;x<W;x++){const x0=Math.floor(x*fx),x1=Math.max(x0+1,Math.min(sw,Math.floor((x+1)*fx)));let r=0,g=0,b=0,n=0;
      for(let yy=y0;yy<y1;yy++)for(let xx=x0;xx<x1;xx++){const i=(yy*sw+xx)*4;r+=s[i];g+=s[i+1];b+=s[i+2];n++}const j=(y*W+x)*4;o[j]=r/n;o[j+1]=g/n;o[j+2]=b/n;o[j+3]=255}}return{data:o,width:W,height:H}}
  for(let y=0;y<H;y++){let sy=(y+.5)*fy-.5;if(sy<0)sy=0;const y0=Math.min(sh-1,sy|0),y1=Math.min(sh-1,y0+1),wy=sy-y0;
    for(let x=0;x<W;x++){let sx=(x+.5)*fx-.5;if(sx<0)sx=0;const x0=Math.min(sw-1,sx|0),x1=Math.min(sw-1,x0+1),wx=sx-x0,a=(y0*sw+x0)*4,b=(y0*sw+x1)*4,c=(y1*sw+x0)*4,d=(y1*sw+x1)*4,j=(y*W+x)*4;
      for(let k=0;k<3;k++)o[j+k]=(s[a+k]*(1-wx)+s[b+k]*wx)*(1-wy)+(s[c+k]*(1-wx)+s[d+k]*wx)*wy;o[j+3]=255}}
  return{data:o,width:W,height:H}}
G._crop=crop;G._resize=resize;
/* ---- 글자 줄 찾기 (DB) : 한 조각 ---- */
async function detTile(im){const W=Math.max(32,Math.round(im.width/32)*32),H=Math.max(32,Math.round(im.height/32)*32),r=(im.width===W&&im.height===H)?im:resize(im,W,H),n=W*H,f=new Float32Array(3*n),s=r.data;
  const M=[0.485,0.456,0.406],S=[0.229,0.224,0.225];/* 순서 B,G,R (원 모델 학습 순서) */
  for(let i=0;i<n;i++){const j=i*4;f[i]=(s[j+2]/255-M[0])/S[0];f[n+i]=(s[j+1]/255-M[1])/S[1];f[2*n+i]=(s[j]/255-M[2])/S[2]}
  const out=await det.run({[det.inputNames[0]]:new ort.Tensor('float32',f,[1,3,H,W])}),p=out[det.outputNames[0]].data;
  /* 0.3 넘는 점 + 2x2 넓히기 */
  const bm=new Uint8Array(n);for(let i=0;i<n;i++)if(p[i]>0.3){bm[i]=1;const x=i%W;if(x+1<W)bm[i+1]=1;if(i+W<n){bm[i+W]=1;if(x+1<W)bm[i+W+1]=1}}
  const lab=new Uint8Array(n),st=new Int32Array(n),bx=[],kx=im.width/W,ky=im.height/H;
  for(let i=0;i<n;i++){if(!bm[i]||lab[i])continue;let top=0;st[top++]=i;lab[i]=1;let x0=W,y0=H,x1=0,y1=0,sum=0,c=0;
    while(top){const q=st[--top],x=q%W,y=(q-x)/W;if(x<x0)x0=x;if(x>x1)x1=x;if(y<y0)y0=y;if(y>y1)y1=y;sum+=p[q];c++;
      for(let dy=-1;dy<=1;dy++){const yy=y+dy;if(yy<0||yy>=H)continue;for(let dx=-1;dx<=1;dx++){const xx=x+dx;if(xx<0||xx>=W)continue;const z=yy*W+xx;if(bm[z]&&!lab[z]){lab[z]=1;st[top++]=z}}}}
    const w=x1-x0+1,h=y1-y0+1;if(Math.min(w,h)<3)continue;if(sum/c<0.5)continue;
    const d=w*h*1.6/(2*(w+h));bx.push({x:(x0-d)*kx,y:(y0-d)*ky,w:(w+2*d)*kx,h:(h+2*d)*ky})}
  return bx}
/* ---- 글자 읽기 (CTC) ---- */
async function recOne(im,b){const pad=0,c=crop(im,Math.floor(b.x-pad),Math.floor(b.y-pad),Math.ceil(b.w+2*pad),Math.ceil(b.h+2*pad));if(c.width<2||c.height<2)return{t:'',s:0};
  const H=48,W=Math.max(16,Math.min(2400,Math.ceil(H*c.width/c.height))),r=resize(c,W,H),n=W*H,f=new Float32Array(3*n),s=r.data;
  for(let i=0;i<n;i++){const j=i*4;f[i]=s[j+2]/127.5-1;f[n+i]=s[j+1]/127.5-1;f[2*n+i]=s[j]/127.5-1}
  const out=await rec.run({[rec.inputNames[0]]:new ort.Tensor('float32',f,[1,3,H,W])}),o=out[rec.outputNames[0]],T=o.dims[1],C=o.dims[2],p=o.data;
  let t='',ss=0,k=0,last=0;const cs=[];
  for(let i=0;i<T;i++){let m=0,mv=-1;const off=i*C;for(let j=0;j<C;j++){const v=p[off+j];if(v>mv){mv=v;m=j}}
    if(m!==0&&m!==last){const ch=chars[m]||'';t+=ch;ss+=mv;k++;cs.push(mv)}last=m}
  return{t:t,s:k?ss/k:0,cs:cs}}
function iou(a,b){const x=Math.max(a.x,b.x),y=Math.max(a.y,b.y),X=Math.min(a.x+a.w,b.x+b.w),Y=Math.min(a.y+a.h,b.y+b.h);if(X<=x||Y<=y)return 0;const i=(X-x)*(Y-y);return i/Math.min(a.w*a.h,b.w*b.h)}
/* 큰 그림은 세로로 겹치게 잘라 찾음(폰 메모리) */
async function detAll(im,onStep){const TH=1280,OV=160,out=[];let y=0,k=0;const total=Math.max(1,Math.ceil((im.height-OV)/(TH-OV)));
  for(;;){const h=Math.min(TH,im.height-y),t=y===0&&h===im.height?im:crop(im,0,y,im.width,h);onStep&&onStep(++k,total);
    const b=await detTile(t);b.forEach(q=>{q.y+=y;/* 조각 경계에 걸린 줄은 다음 조각에서 */if(y+h<im.height&&q.y+q.h>y+h-6)return;if(y>0&&q.y<y+6&&out.some(z=>iou(z,q)>.3))return;if(!out.some(z=>iou(z,q)>.5))out.push(q)});
    if(y+h>=im.height)break;y+=TH-OV}
  return out}
const norm=t=>String(t||'').replace(/\s+/g,'');
/* 읽기: 두 번(원래 크기 + 작은 글씨 2배) */
G.read=async function(im,o){o=o||{};const step=o.onStep||function(){};
  if(im.width>1600){const k=1600/im.width;im=resize(im,1600,Math.round(im.height*k))}
  const b1=await detAll(im,(a,b)=>step('글자 줄 찾는 중 '+a+'/'+b));const A=[];
  for(let i=0;i<b1.length;i++){if(i%10===0)step('읽는 중(1회차) '+i+'/'+b1.length);const r=await recOne(im,b1[i]);if(norm(r.t))A.push(Object.assign({},b1[i],r))}
  /* 2회차: 2배 확대 */
  let B=[];if(o.twice!==false){const big=resize2x(im);const b2=await detAll(big,(a,b)=>step('다시 찾는 중(2배) '+a+'/'+b));
    for(let i=0;i<b2.length;i++){if(i%10===0)step('읽는 중(2회차) '+i+'/'+b2.length);const r=await recOne(big,b2[i]);if(norm(r.t))B.push({x:b2[i].x/2,y:b2[i].y/2,w:b2[i].w/2,h:b2[i].h/2,t:r.t,s:r.s,cs:r.cs})}}
  const out=G.merge(A,B,o.twice!==false),un=out.filter(x=>x.un===1&&x.alt);
  for(let i=0;i<un.length;i++){if(i%5===0)step('다른 곳만 다시 읽는 중(3회차) '+i+'/'+un.length);const it=un[i],p=3,c=crop(im,Math.floor(it.x-p),Math.floor(it.y-p),Math.ceil(it.w+2*p),Math.ceil(it.h+2*p));if(c.width<2||c.height<2)continue;
    const big=resize2x(resize2x(c)),r=await recOne(big,{x:0,y:0,w:big.width,h:big.height});it.t3=r.t.trim();const k=nk(it.t3);
    if(k&&k===nk(it.t))it.maj=1;else if(k&&k===nk(it.alt)){const t=it.t;it.t=it.alt;it.alt=t;it.maj=1}}
  return out};
const nk=t=>norm(t).toLowerCase();
function resize2x(im){/* 부드러운 2배(쌍입방) */const W=im.width*2,H=im.height*2,o=new Uint8ClampedArray(W*H*4),s=im.data,sw=im.width,sh=im.height;
  const cub=t=>{const a=-0.5,t2=t*t,t3=t2*t;return[a*t3-2*a*t2+a*t,(a+2)*t3-(a+3)*t2+1,-(a+2)*t3+(2*a+3)*t2-a*t,-a*t3+a*t2]};
  const wt=[cub(0.75),cub(0.25)];/* 짝·홀 */
  const tmp=new Float32Array(W*sh*3);
  for(let y=0;y<sh;y++)for(let x=0;x<W;x++){const sx=(x+.5)/2-.5,x0=Math.floor(sx),w=wt[x&1];let r=0,g=0,b=0;
    for(let k=0;k<4;k++){let xx=x0-1+k;if(xx<0)xx=0;else if(xx>=sw)xx=sw-1;const i=(y*sw+xx)*4;r+=s[i]*w[k];g+=s[i+1]*w[k];b+=s[i+2]*w[k]}const j=(y*W+x)*3;tmp[j]=r;tmp[j+1]=g;tmp[j+2]=b}
  for(let y=0;y<H;y++){const sy=(y+.5)/2-.5,y0=Math.floor(sy),w=wt[y&1];for(let x=0;x<W;x++){let r=0,g=0,b=0;
    for(let k=0;k<4;k++){let yy=y0-1+k;if(yy<0)yy=0;else if(yy>=sh)yy=sh-1;const i=(yy*W+x)*3;r+=tmp[i]*w[k];g+=tmp[i+1]*w[k];b+=tmp[i+2]*w[k]}const j=(y*W+x)*4;o[j]=r;o[j+1]=g;o[j+2]=b;o[j+3]=255}}
  return{data:o,width:W,height:H}}
/* 두 번 읽은 것 맞춰 보기: 같은 자리 글이 같으면 확정, 다르면 un */
G.merge=function(A,B,twice){const used=new Set(),out=[];
  A.forEach(a=>{let best=null,bi=-1,bv=0;B.forEach((b,i)=>{const v=iou(a,b);if(v>bv){bv=v;best=b;bi=i}});
    const it={x:a.x,y:a.y,w:a.w,h:a.h,t:a.t.trim(),s:a.s,un:0};
    if(!twice){out.push(it);return}
    if(best&&bv>.45){const cov=Math.min(a.w,best.w)/Math.max(a.w,best.w);
      if(cov>.7){used.add(bi);if(nk(best.t)!==nk(a.t)){it.alt=best.t.trim();it.s2=best.s;it.un=1}else{it.s=Math.max(a.s,best.s);if(best.t.trim().length>it.t.length)it.t=best.t.trim()}}
      else{/* 한쪽이 줄을 다르게 나눔: 겹치는 2회차 조각을 이어 붙여 비교 */const parts=B.map((b,i)=>({b,i})).filter(q=>iou(a,q.b)>.45&&q.b.w<=a.w*1.15).sort((p,q)=>p.b.x-q.b.x);
        if(parts.length){parts.forEach(q=>used.add(q.i));const j=parts.map(q=>q.b.t).join('');if(nk(j)!==nk(a.t)){it.alt=parts.map(q=>q.b.t.trim()).join(' ');it.un=1}}else{it.un=1;it.alt=best.t.trim();used.add(bi)}}}
    else{it.un=2}/* 2회차에서 못 찾음 */
    out.push(it)});
  if(twice)B.forEach((b,i)=>{if(used.has(i))return;if(out.some(a=>iou(a,b)>.3))return;out.push({x:b.x,y:b.y,w:b.w,h:b.h,t:b.t.trim(),s:b.s,un:3})});/* 1회차가 놓친 줄 */
  out.sort((p,q)=>(p.y+p.h/2)-(q.y+q.h/2)||p.x-q.x);return out};
/* 줄로 묶기: 세로 가운데가 비슷한 조각을 한 줄로 */
G.lines=function(items){const L=[];items.slice().sort((a,b)=>(a.y+a.h/2)-(b.y+b.h/2)).forEach(it=>{const c=it.y+it.h/2;let l=null;for(let i=L.length-1;i>=0&&i>=L.length-6;i--){const q=L[i];if(Math.abs(q.c-c)<Math.min(q.h,it.h)*0.55){l=q;break}}
    if(!l){l={c:c,h:it.h,it:[]};L.push(l)}l.it.push(it);l.c=(l.c*(l.it.length-1)+c)/l.it.length;l.h=Math.max(l.h,it.h)});
  L.forEach(l=>l.it.sort((a,b)=>a.x-b.x));L.sort((a,b)=>a.c-b.c);return L};

/* ================= 중계 인수인계 표 읽기 =================
   pages = [items…] (사진마다) → {date,fields[],kind}. fields = [{k,sec,label,v,red,why}] : 마스터가 고칠 수 있는 칸 목록.
   🔴 기준: 두 번 읽기가 다르고 검산으로도 못 정함 / 칸 모양이 안 맞음 / 합계 안 맞음 / 사진 안 두 곳 값이 다름 / 못 찾음. */
function lev(a,b){const m=a.length,n=b.length;if(!m)return n;if(!n)return m;let p=[];for(let j=0;j<=n;j++)p[j]=j;for(let i=1;i<=m;i++){const c=[i];for(let j=1;j<=n;j++)c[j]=Math.min(p[j]+1,c[j-1]+1,p[j-1]+(a[i-1]===b[j-1]?0:1));p=c}return p[n]}
function nearIt(it,list){let best=null;cands(it).forEach(c=>{list.forEach((w,i)=>{const d=lev(c.toLowerCase(),norm(w).toLowerCase()),lim=norm(w).length<=2?1:2;if(d<=lim&&(!best||d<best.d||(d===best.d&&i<best.i)))best={w,d,i}})});return best}
function near(t,list,max){t=norm(t).toLowerCase();let best=null,bd=99;list.forEach(w=>{const d=lev(t,norm(w).toLowerCase());if(d<bd){bd=d;best=w}});return best&&bd<=(max==null?Math.max(1,Math.floor(norm(best).length/2)):max)?{w:best,d:bd}:null}
const OPS=['예정대수','곤무콘','일반무분류','무분류PLT','하차기','소형인덕션','시작~하차마감','필요생산성'];
const STF=['소계','상차','하차','정렬기','중소형','휠소터','통제실','설비','기타','PLT환적','추가인원'];
const SUBS=[['강원권역','영월Sub'],['강원권역','정선Sub'],['강원권역','강릉Sub'],['강원권역','춘천Sub'],['강원권역','동해Sub'],['강원권역','속초Sub'],['강원권역','인제Sub'],['강원권역','평창Sub'],['강원권역','홍천Sub'],['강원권역','철원Sub'],['인천권역','강화Sub'],['경기동부권역','양평Sub'],['경기북부권역','가평Sub'],['경기북부권역','포천Sub'],['경기동부권역','이천2Sub'],['경기북부권역','용산1Sub'],['경기남부권역','분당BSub'],['충북권역','음성Sub'],['충북권역','진천Sub'],['충북권역','증평Sub'],['충북권역','상당Sub'],['충북권역','흥덕Sub'],['천안·아산권역','천안동Sub'],['천안·아산권역','천안서Sub'],['세종·공주권역','세종Sub'],['세종·공주권역','공주Sub'],['천안·아산권역','아산Sub'],['대전권역','대전중Sub'],['대전권역','대전동Sub'],['대전권역','대전서Sub'],['대전권역','유성Sub'],['대전권역','대덕Sub']];
/* IP1230 있을 때도 없을 때도 있는 노선(빠져도 🔴 아님) */const SUBOPT=['철원Sub'];
const AREAS=[...new Set(SUBS.map(x=>x[0]))];
const cands=it=>it?[it.t].concat(it.alt?[it.alt]:[]).map(x=>norm(x)):[];
/* 숫자 칸: 모양(re)에 맞는 후보만. 하나면 확정, 둘이면 {amb} */
function numCell(it,re){if(!it)return{v:null,miss:1};const c=[...new Set(cands(it).map(x=>{const m=x.match(re);return m?m[1]:null}).filter(x=>x!=null))];
  if(!c.length)return{v:null,raw:it.t,raws:cands(it).concat(it.t3?[norm(it.t3)]:[]),bad:1};if(c.length>1)return{v:c[0],amb:c,raw:it.t};return{v:c[0],low:it.s<0.6?1:0,fixed:it.un===1&&cands(it).length>1?1:0}}
/* 「기」가 71·7 로 읽히는 버릇: 68기→6871 */
function giCell(it){if(!it)return{v:null,miss:1};const out=[];cands(it).forEach(x=>{let m=x.match(/^(\d{1,3})기1?$/);if(m){out.push({n:m[1],sure:1});return}m=x.match(/^(\d{1,3})7[1lI|\]]?$/);if(m)out.push({n:m[1],sure:0})});
  return out.length?{c:out}:{v:null,bad:1,raw:it.t}}
G.relay=function(pages){const F=[];F._miss=[];const add=(k,sec,label,v,red,why)=>{F.push({k,sec,label,v:v==null?'':String(v),red:red?1:0,why:why||''})};
  const all=pages.map(p=>G.lines(p.filter(it=>it.t&&!(it.un>=2&&norm(it.t).length<=1))));const txt=l=>l.it.map(x=>x.t).join(' ');
  let date='',wk='';const dates=[];
  all.forEach(L=>L.forEach(l=>{const s=norm(txt(l));let m=s.match(/(\d{2})년(\d{1,2})월(\d{1,2})일\(([월화수목금토일])\)/);if(m)dates.push({m:+m[2],d:+m[3],w:m[4],src:'머리',l});m=s.match(/^(\d{1,2})\/(\d{1,2})\(([월화수목금토일])\)(중계인수인계)?/);if(m)dates.push({m:+m[1],d:+m[2],w:m[3],src:m[4]?'제목':'표',l})}));
  const tt=dates.find(x=>x.src==='제목')||dates[0];pages.forEach((p,i)=>p.forEach(it=>{it.pg=i}));if(tt){date=String(tt.m).padStart(2,'0')+'/'+String(tt.d).padStart(2,'0');wk=tt.w}
  const dbad=tt&&dates.some(x=>x.m!==tt.m||x.d!==tt.d);add('title','제목','제목',tt?date+'('+wk+') 중계 인수인계':'',!tt||dbad,!tt?'날짜를 못 찾음':dbad?'사진 안 날짜가 서로 다름: '+dates.map(x=>x.m+'/'+x.d).join(', '):'');
  /* ---- 글 구역 ---- */
  const T={};let sec='';const msgs=[];const sh=[];let direct=null;const remain=[];
  all.forEach(L=>{let on=false,rm=false;L.forEach(l=>{const raw=txt(l).trim(),s=norm(raw),s2=norm(l.it.map(x=>x.un===1&&x.alt?x.alt:x.t).join(' ')),hasAlt=l.it.some(x=>x.un===1&&x.alt),pz=x=>x.replace(/[^0-9A-Za-z가-힣]/g,'').toLowerCase(),dg=x=>x.replace(/\D/g,''),soft=l.it.every(x=>!(x.un===1&&x.alt)||x.maj);let un=hasAlt&&pz(s)!==pz(s2)&&!(soft&&dg(s)===dg(s2));const both=re=>{const a=s.match(re),b=hasAlt?s2.match(re):a;if(a||b)un=hasAlt&&!(a&&b&&a.slice(1).join('|')===b.slice(1).join('|'))&&!(soft&&dg(s)===dg(s2));return a||b};
    if(/안성잔류/.test(s)){rm=true;return}
    if(rm){const body=raw.replace(/^[.·•\-\s]+/,'');const m=body.match(/^(\S+)\s+(\d{1,2})\s*톤$/)||body.match(/^(\D+?)(\d{1,2})톤$/);if(m){const tight=!/\s/.test(body)&&/\d/.test(m[1]+m[2].slice(0,-1));remain.push({n:m[1],t:m[2],l,un:un||tight,why:tight?'띄어쓰기가 없어 이름·톤 경계가 불확실':un?'두 번 읽기가 다름':''});return}if(pz(s).length<=1)return;rm=false}
    if(/중계인수인계/.test(s)){on=true;sec='';return}if(!on)return;if(/곤지암Hub/i.test(s)||/^구분/.test(s)){on=false;return}
    if(/가동계획/.test(s)&&s.length<10){sec='plan';return}if(/입고계획/.test(s)&&s.length<20){sec='un';return}if(/^.?(지방권|[셔서][틀들를]계획)/.test(s)&&s.length<12){sec='sh';return}if(/전달사항/.test(s)&&s.length<8){sec='msg';return}
    let m;
    if((m=both(/입고기준[:;]?(\d{2,4})대\(([^)]*)\)/))){T.in={v:m[1]+'대 ('+m[2].replace(/배차(\d)차/,'배차 $1차')+')',n:+m[1],un,l}}
    else if((m=both(/출고배차[:;]?(\d{2,4})대\((\d{1,4})대?\/(\d{1,4})대?\)/))){T.out={v:m[1]+'대 ('+m[2]+' / '+m[3]+')',n:+m[1],a:+m[2],b:+m[3],un,l}}
    else if((m=both(/하차기[:;]?(\d{1,3})기,소형(\d{1,3})기/))){T.unl={v:m[1]+'기 · 소형 '+m[2]+'기',a:+m[1],b:+m[2],un,l}}
    else if((m=both(/무분류(콘솔|일반|환적)[:;]?(\d{1,3})대/))){T['u'+m[1]]={n:+m[2],un,l}}
    else if(/^[※*\-–·]?직출고/.test(s)){const p=raw.replace(/^[※*\-–·\s]+/,'').split('/').map(x=>x.trim().replace(/^직출고[\s\-:]*/,'')).filter(Boolean);direct={v:p.map(x=>x.replace(/(벌크)(미진행)/,'$1 $2')).join(' · '),un,l}}
    else if((sec==='sh'||sec==='un')&&(m=both(/^(?:\d[.)])?[\-–]?(대전|옥천|청원|이천)[:;]?(\d{1,3})대(.*)$/))){const rr=raw.match(/(대전|옥천|청원|이천)\s*[:;]?\s*\d{1,3}\s*대\s*(.*)$/);let det=rr?rr[2].trim():'';const one=det.match(/^\(([^()]*)\)$/);if(one)det=one[1].trim();
        const parts=det?det.split(/[\/,]/).map(x=>{const q=norm(x).match(/^(일반|PLT)(\d{1,3})대?$/i);return q?{k:q[1].toUpperCase()==='PLT'?'PLT':'일반',n:+q[2]}:null}):[];const std=parts.length>0&&parts.every(Boolean);
        sh.push({h:m[1],n:+m[2],det:std?parts.map(x=>x.k+' '+x.n).join(' / '):det,sum:std?parts.reduce((a,x)=>a+x.n,0):null,un,l})}
    else if(sec){const body=raw.replace(/^[\-·−–—\s]+/,'');if(/^[;:]/.test(raw)&&msgs.length){const last=msgs[msgs.length-1];last.v+=(last.c++?' · ':' — ')+raw.replace(/^[;:]\s*/,'');last.un=last.un||un}else if(pz(body).length>1)msgs.push({v:body,un,c:0,l})}})});
  const noText=!T.in&&!T.out&&!T['u콘솔']&&!T['u일반']&&!msgs.length,noRelay=all.some(L=>L.some(l=>/인수인계내역없음/.test(norm(txt(l)))));
  if(noText)add('notext','가동계획','글 구역',noRelay?'인수인계 내역 없음':'',!noRelay,noRelay?'':'가동계획·무분류 입고계획 글을 못 찾음(사진에 없거나 못 읽음)');
  if(!noText){add('plan.in','가동계획','입고기준',T.in&&T.in.v,!T.in||T.in.un,!T.in?'못 찾음':T.in.un?'두 번 읽기가 다름':'');
  const outBad=T.out&&T.out.a+T.out.b!==T.out.n;add('plan.out','가동계획','출고배차',T.out&&T.out.v,!T.out||T.out.un||outBad,!T.out?'못 찾음':outBad?'합 안 맞음 '+T.out.a+'+'+T.out.b+'≠'+T.out.n:T.out.un?'두 번 읽기가 다름':'');
  if(T.unl)add('plan.unl','가동계획','하차기',T.unl.v,T.unl.un,T.unl.un?'두 번 읽기가 다름':'');
  ['콘솔','일반','환적'].forEach(n=>{const q=T['u'+n];add('un.'+n,'무분류 입고계획',n,q?q.n:'',!q||q.un,!q?'못 찾음':q.un?'두 번 읽기가 다름':'')});
  sh.forEach((q,i)=>{const bad=q.sum!=null&&q.sum!==q.n;add('sh.'+i+'.n','지방권 셔틀계획',q.h,q.n,bad||q.un,bad?'내역 합 '+q.sum+'≠'+q.n:q.un?'두 번 읽기가 다름':'');add('sh.'+i+'.d','지방권 셔틀계획',q.h+' 내역',q.det,bad,'')});
  add('direct','가동계획','직출고',direct?direct.v:'',direct&&direct.un,direct&&direct.un?'두 번 읽기가 다름':'')}
  msgs.forEach((q,i)=>add('msg.'+i,'전달사항','전달 '+(i+1),q.v,q.un,q.un?'두 번 읽기가 다름(글자 확인)':''));
  remain.forEach((q,i)=>add('rm.'+i,'안성잔류',q.n,q.t,q.un,q.why));F._rm=remain.map(q=>q.n);
  /* ---- 배차 기준 표 ---- */
  let ops=null,stf=null,hub=null,sub=null;
  all.forEach(L=>{for(let i=0;i<L.length;i++){const l=L[i],s=norm(txt(l));
    if(!ops&&/배차기준/.test(s)){ops={rows:{},cmp:null};for(let j=i+1;j<Math.min(L.length,i+12);j++){const r=L[j],a=r.it;if(!a.length)continue;const lab=nearIt(a[0],OPS.filter(n=>!ops.rows[n]).concat(['구분','인력']));if(!lab)continue;if(lab.w==='인력')break;
        if(lab.w==='구분'){const c=a.find(x=>/\d{1,2}\/\d{1,2}/.test(x.t));if(c){const m=cands(c).map(x=>x.match(/(\d{1,2})\/(\d{1,2})[(\[]([월화수목금토일])/)).find(Boolean);ops.cmp=m?{v:m[1]+'/'+m[2]+'('+m[3]+')'}:{v:c.t,bad:1}}continue}
        ops.rows[lab.w]=a.slice(1)}}
    if(!stf){const a=l.it;if(a.length>=3&&near(a[0].t,['인력'],1)&&a.some(x=>/기준/.test(x.t))&&a.some(x=>/실투입/.test(norm(x.t)))){const cx=q=>q.x+q.w/2,h={a:a.find(x=>/기준/.test(x.t)),b:a.find(x=>/실투입/.test(norm(x.t))),c:a.find(x=>/\d{1,2}\/\d{1,2}/.test(x.t)),m:a.find(x=>/비고/.test(x.t))};
        const dx=h.b&&h.a?cx(h.b)-cx(h.a):90,C=[h.a?cx(h.a):0,h.b?cx(h.b):0,h.c?cx(h.c):(h.b?cx(h.b)+dx:0)];stf={rows:{},cmp:h.c?h.c.t:'',C};
        for(let j=i+1;j<Math.min(L.length,i+14);j++){const r=L[j].it;if(!r.length)continue;const lab=nearIt(r[0],STF.filter(n=>!stf.rows[n]));if(!lab){if(/곤지암|인수인계|내용/.test(norm(r[0].t)))break;continue}const row=[null,null,null,null];
          r.slice(1).forEach(q=>{const c=cx(q);let k=-1,bd=dx*0.5;C.forEach((v,z)=>{const d=Math.abs(c-v);if(d<bd){bd=d;k=z}});if(k<0&&q.x>C[2]+dx*0.3)k=3;if(k>=0){if(k===3&&row[3])row[3]=Object.assign({},row[3],{t:row[3].t+' '+q.t});else row[k]=q}});stf.rows[lab.w]=row}}}
    if(!hub&&/곤지암Hub/i.test(s)&&/출발/.test(s)){hub=[];for(let j=i+1;j<Math.min(L.length,i+7);j++){const a=L[j].it,k=a.findIndex(x=>/^(대전|청원|옥천)Hub$/i.test(norm(x.t)));if(k<0)continue;const rest=a.slice(k+1),tm=rest.filter(x=>cands(x).some(c=>/^\d\d:\d\d$/.test(c))),nt=rest.filter(x=>!tm.includes(x));hub.push({h:norm(a[k].t).replace(/hub/i,'Hub'),t:tm[0],note:nt.map(x=>x.t).join(' '),mv:tm[1],un:nt.some(x=>noteUn(x))})}}
    if(/Sub$/i.test(s.replace(/\d\d:\d\d$|\d{1,2}분전$/,''))||l.it.some(x=>/Sub$/i.test(norm(x.t)))){const a=l.it,k=a.findIndex(x=>/Sub$/i.test(norm(x.t)));if(k>=0){sub=sub||[];const nm=near(a[k].t,SUBS.map(x=>x[1]),1),alt=a[k].alt?near(a[k].alt,SUBS.map(x=>x[1]),1):null,ar=k>0?near(a[k-1].t,AREAS,2):null,tm=a[k+1];
        sub.push({area:ar?ar.w:(k>0?a[k-1].t:''),areaBad:!ar,raw:norm(a[k].t),nl:a[k],name:nm&&nm.d===0?nm.w:alt&&alt.d===0?alt.w:nm?nm.w:a[k].t,nameBad:!(nm&&nm.d===0)&&!(alt&&alt.d===0),tm:tm})}}}});
  if(ops){const R=ops.rows,two=(name,unit)=>{const r=R[name]||[],o=[];for(let z=0;z<2;z++){const c=numCell(r[z],unit);o.push(c)}return o};
    add('ops.cmp','배차 기준','비교일',ops.cmp?ops.cmp.v:'',!ops.cmp||ops.cmp.bad,!ops.cmp?'못 찾음':ops.cmp.bad?'날짜 모양이 아님':'');
    const put=(name,cs,chk)=>cs.forEach((c,z)=>{let red=c.miss||c.bad||c.amb||c.low,why=c.miss?'칸을 못 찾음':c.bad?'읽은 글 「'+c.raw+'」 모양이 안 맞음':c.amb?'두 번 읽기가 다름: '+c.amb.join(' 또는 '):c.low?'글자가 흐림':'';
      if(!red&&z===0&&chk&&chk.n!=null&&+c.v!==chk.n){why='ℹ 사진 속 글에는 '+chk.label+' '+chk.n+' · 원청 사진에 원래 다르게 적힘(표 값 그대로)'}add('ops.'+name+'.'+z,'배차 기준',name+(z?' 비교일':' 당일'),c.v,red,why)});
    const putIf=(n,cs,chk)=>{if(R[n])put(n,cs,chk);else F._miss.push('배차 기준 표 「'+n+'」 줄')};
    putIf('예정대수',two('예정대수',/^(\d{2,4})대/),T.in&&{n:T.in.n,label:'입고기준'});putIf('곤무콘',two('곤무콘',/^(\d{1,3})대/),T['u콘솔']&&{n:T['u콘솔'].n,label:'무분류 콘솔'});putIf('일반무분류',two('일반무분류',/^(\d{1,3})대/),T['u일반']&&{n:T['u일반'].n,label:'무분류 일반'});putIf('무분류PLT',two('무분류PLT',/^(\d{1,3})대/));
    [['하차기',T.unl&&T.unl.a],['소형인덕션',T.unl&&T.unl.b]].forEach(([name,ref])=>{if(!R[name]){F._miss.push('배차 기준 표 「'+name+'」 줄');return}const r=R[name]||[];for(let z=0;z<2;z++){const g=giCell(r[z]);let v='',red=0,why='';
        if(!g.c){red=1;why=g.miss?'칸을 못 찾음':'읽은 글 「'+g.raw+'」 모양이 안 맞음'}else{const ns=[...new Set(g.c.map(x=>x.n))],sure=g.c.filter(x=>x.sure).map(x=>x.n);
          if(ref!=null&&ns.includes(String(ref))){v=String(ref)}else if(sure.length&&new Set(sure).size===1&&ns.length===1){v=sure[0]}else{v=ns[0];red=1;why='「기」 글자가 흐려 숫자가 불확실: '+ns.join(' 또는 ')+(ref!=null?' (글에는 '+ref+'기)':'')}
          if(!red&&z===0&&ref!=null&&+v!==ref){why='ℹ 사진 속 글에는 '+ref+' · 원청 사진에 원래 다르게 적힘(표 값 그대로)'}}
        add('ops.'+name+'.'+z,'배차 기준',name+(z?' 비교일':' 당일'),v,red,why)}});
    const r1=R['시작~하차마감']||[],r2=R['필요생산성']||[],tc=(it,re,k,label)=>{const c=numCell(it,re);add(k,'배차 기준',label,c.v,c.miss||c.bad||c.amb||c.low,c.miss?'칸을 못 찾음':c.bad?'읽은 글 「'+c.raw+'」 모양이 안 맞음':c.amb?'두 번 읽기가 다름: '+c.amb.join(' 또는 '):c.low?'글자가 흐림':'')};
    if(!R['시작~하차마감']||!R['필요생산성'])F._miss.push('배차 기준 표 「시작~하차마감·필요생산성」 줄');else{tc(r1[0],/^(\d\d:\d\d)$/,'ops.시작','시작');tc(r1[1],/^(\d\d:\d\d)$/,'ops.하차마감','하차마감');tc(r2[0],/^(\d{1,2}\.\d)h$/i,'ops.시간.0','가동시간 당일');tc(r1[2],/^(\d{1,2}\.\d)h$/i,'ops.시간.1','가동시간 비교일');tc(r2[1],/^(\d{1,3}\.\d)대/,'ops.필요생산성.0','필요생산성 당일');tc(r2[2],/^(\d{1,3}\.\d)대/,'ops.필요생산성.1','필요생산성 비교일')}}
  {const fo=k=>F.find(x=>x.k===k),clr=(k)=>{const x=fo(k);if(x&&x.red&&x.why==='두 번 읽기가 다름'){x.red=0;x.why=''}};const ov=k=>{const x=fo(k);return x&&!x.red?x.v:null};
    if(T.unl&&ov('ops.하차기.0')==T.unl.a&&ov('ops.소형인덕션.0')==T.unl.b)clr('plan.unl');if(T['u콘솔']&&ov('ops.곤무콘.0')==T['u콘솔'].n)clr('un.콘솔');if(T['u일반']&&ov('ops.일반무분류.0')==T['u일반'].n)clr('un.일반');if(T.out&&T.out.a+T.out.b===T.out.n)clr('plan.out')}
  /* ---- 인력 표: 소계 = 아래 줄 합 으로 검산, 두 후보면 합이 맞는 쪽 ---- */
  if(stf){const cmpM=cands({t:stf.cmp}).map(x=>x.match(/(\d{1,2})\/(\d{1,2})[(\[]([월화수목금토일])/)).find(Boolean);add('stf.cmp','인력','비교일',cmpM?cmpM[1]+'/'+cmpM[2]+'('+cmpM[3]+')':stf.cmp,!cmpM,cmpM?'':'날짜 모양이 아님');
    const cell={};STF.forEach(n=>{cell[n]=[0,1,2].map(z=>{const it=(stf.rows[n]||[])[z];if(!it)return{v:null,miss:1};if(/^[\-−–—]$/.test(norm(it.t)))return{v:null,dash:1};return numCell(it,/^(\d{1,4})명$/)})});
    for(let z=0;z<3;z++){const tot=cell['소계'][z],parts=STF.slice(1).map(n=>cell[n][z]);const amb=[tot].concat(parts).filter(c=>c.amb);
      const sumOf=()=>parts.reduce((a,c)=>a+(c.v==null?0:+c.v),0);let ok=tot.v!=null&&sumOf()===+tot.v;
      if(!ok&&amb.length&&amb.length<=3){/* 후보 조합 중 합이 맞는 것이 딱 하나면 확정 */const sol=[];const rec=(i)=>{if(i===amb.length){if(tot.v!=null&&sumOf()===+tot.v)sol.push(amb.map(c=>c.v));return}const c=amb[i],keep=c.v;c.amb.forEach(x=>{c.v=x;rec(i+1)});c.v=keep};rec(0);if(sol.length===1){amb.forEach((c,i)=>{c.v=sol[0][i];c.solved=1;delete c.amb});ok=true}}
      else if(ok)amb.forEach(c=>{c.solved=1;delete c.amb});
      if(!ok&&tot.v!=null&&!amb.length){const badc=parts.filter((c,i)=>c.bad||(c.miss&&STF[i+1]!=='추가인원'));
        if(badc.length&&badc.length<=3){const opt=badc.map(c=>{const o=new Set();(c.raws||[]).forEach(x=>{[['7','9'],['71','91'],['7','91'],['71','9']].forEach(m=>{const y=x.replace(/기/g,m[0]).replace(/위/g,m[1]).replace(/[lI|]/g,'1'),q=y.match(/^(\d{1,4})명$/);if(q)o.add(q[1])})});return [...o]}),rest=parts.filter(c=>!badc.includes(c)).reduce((a,c)=>a+(c.v==null?0:+c.v),0),sol=[];
          const go=(i,acc,sum)=>{if(i===badc.length){if(rest+sum===+tot.v)sol.push(acc.slice());return}opt[i].forEach(v=>{acc.push(v);go(i+1,acc,sum+ +v);acc.pop()})};if(opt.every(o=>o.length))go(0,[],0);
          if(sol.length===1){badc.forEach((c,i)=>{c.v=sol[0][i];c.weakOk=1;delete c.bad;delete c.miss});ok=true}
          else if(badc.length===1){const d=+tot.v-rest;if(d>=0){badc[0].v=String(d);badc[0].calc=1;delete badc[0].bad;delete badc[0].miss;ok=true}}}}
      [tot].concat(parts).forEach(c=>{c.sumOk=ok})}
    STF.forEach(n=>{const row=stf.rows[n]||[];for(let z=0;z<3;z++){const c=cell[n][z],blankOk=n==='추가인원'&&(c.miss||c.dash);let red=0,why='';
        if(!row.length&&n!=='추가인원'){red=1;why='줄을 못 찾음'}else if(blankOk){}else if(c.miss){red=1;why='칸을 못 찾음'}else if(c.bad){red=1;why='읽은 글 「'+c.raw+'」 모양이 안 맞음'}else if(c.calc){red=1;why='글자를 못 읽어 「소계 − 나머지」로 계산한 값'}else if(c.amb){red=1;why='두 번 읽기가 다름: '+c.amb.join(' 또는 ')+' · 합계로도 못 정함'}else if(!c.sumOk&&n==='소계'){red=1;why='소계 ≠ 아래 줄 합 → 이 열('+['기준','실투입','비교일'][z]+') 숫자를 사진과 비교해 주세요'}
        add('stf.'+n+'.'+z,'인력',n+' '+['기준','실투입','비교일'][z],blankOk?'':c.v,red,why)}
      const m=row[3];add('stf.'+n+'.3','인력',n+' 비고',m?fixNote(m.t):'',noteUn(m),noteUn(m)?'두 번 읽기가 다름(글자 확인)':'')})}
  if(hub)hub.forEach((q,i)=>{const c=numCell(q.t,/^(\d\d:\d\d)$/),c2=q.mv?numCell(q.mv,/^(\d\d:\d\d)$/):null;add('hub.'+i+'.t','곤지암Hub 셔틀 출발시간',q.h,c.v,c.miss||c.bad||c.amb,c.miss?'시간을 못 찾음':c.amb?'두 번 읽기가 다름: '+c.amb.join(' 또는 '):'');
    add('hub.'+i+'.note','곤지암Hub 셔틀 출발시간',q.h+' 비고',fixNote(q.note),q.un,q.un?'두 번 읽기가 다름(글자 확인)':'');add('hub.'+i+'.mv','곤지암Hub 셔틀 출발시간',q.h+' 이동시간',c2?c2.v:'',c2&&(c2.bad||c2.amb),c2&&c2.amb?'두 번 읽기가 다름':'')});
  
  if(sub){sub.forEach((q,i)=>{let v='',red=0,why='';if(q.tm){const c=cands(q.tm).filter(x=>/^\d\d:\d\d$|^\d{1,2}분(전|우선출발)$/.test(x)).map(x=>x.replace('분우선출발','분 우선출발')),u=[...new Set(c)];if(u.length===1)v=u[0];else if(u.length>1){v=u[0];red=1;why='두 번 읽기가 다름: '+u.join(' 또는 ')}else{v=q.tm.t;red=1;why='시간 모양이 아님'}}
      const exp=SUBS.find(x=>x[1]===q.name),ordBad=!exp||exp[0]!==q.area;add('sub.'+i,'Sub 출발계획',q.area+' '+q.name,v,red,why);if(q.nameBad||q.areaBad||ordBad){add('subn.'+i,'Sub 출발계획','└ 위 줄 노선 이름',q.name,1,q.nameBad?'노선 이름이 불확실(읽은 글 「'+q.raw+'」)':q.areaBad?'권역 이름이 불확실 「'+q.area+'」':'평소 권역·노선 짝과 다름 「'+q.area+'」');F[F.length-1].raw=q.raw}});
    const gone=SUBS.map(x=>x[1]).filter(n=>!SUBOPT.includes(n)&&!sub.some(q=>q.name===n));if(gone.length)add('sub.n','Sub 출발계획','줄 수',sub.length,1,'못 읽은 노선 '+gone.length+'곳: '+gone.slice(0,6).map(n=>n.replace('Sub','')).join('·')+(gone.length>6?' …':''));F._sub=sub.map(q=>[q.area,q.name])}
  /* ---- IP1230 직출고 명단(「상차 직출고 N개 운영」 아래 반·레인·노선(도착지) 도크 · 미진행) ---- */
  const dcl=[];let dcN=null;all.forEach(L=>{let tm='';L.forEach(l=>{const cs=[norm(txt(l))];if(l.it.some(x=>x.un===1&&x.alt))cs.push(norm(l.it.map(x=>x.un===1&&x.alt?x.alt:x.t).join(' ')));let m=cs[0].match(/직출고(\d{1,2})개운영/);if(m){dcN=+m[1];return}m=cs.map(c=>c.match(/(\d{1,2})시(\d{2}분)?출차/)).find(Boolean);if(m){tm=m[1]+'시'+(m[2]||'');return}
      const P=cs.map(c=>c.match(/(\d-\d)반([NS]\d{2})(.+?)\(([^()]+)\)(.*)$/)).filter(Boolean).map(z=>({b:z[1],ln:z[2],n:z[3],to:z[4],no:/미진행/.test(z[5])?1:0}));if(!P.length)return;const q=P[0],o=P[1],df=o&&['b','ln','n','to','no'].some(k=>o[k]!==q[k]);dcl.push(Object.assign({tm,l,un:df?P.map(z=>z.ln+' '+z.n+'('+z.to+')'+(z.no?' 미진행':'')).join(' 또는 '):''},q))})});
  dcl.forEach((q,i)=>add('dc.'+i,'직출고 명단',q.b+'반 '+q.ln+' '+q.n+' → '+q.to+(q.tm?' · '+q.tm:''),q.no?'미진행':'진행',q.un?1:0,q.un?'두 번 읽기가 다름: '+q.un:''));
  if(dcl.length&&dcN!=null){const go=dcl.filter(q=>!q.no).length;if(go!==dcN){const f0=F.find(x=>x.k==='dc.0');if(f0&&!f0.why)f0.why='ℹ 사진 제목은 '+dcN+'개 · 읽은 진행 줄은 '+go+'개'}}
  /* 칸마다 사진 속 자리(at)와 배우는 이름(lk): 자리 번호가 날마다 밀려도 같은 칸으로 배움 */
  {const bx=a=>{if(!a)return null;const A=(Array.isArray(a)?a:a.it||[a]).filter(Boolean);if(!A.length||A[0].pg==null)return null;const x=Math.min(...A.map(t=>t.x)),y=Math.min(...A.map(t=>t.y));return{p:A[0].pg,x:Math.round(x),y:Math.round(y),w:Math.round(Math.max(...A.map(t=>t.x+t.w))-x),h:Math.round(Math.max(...A.map(t=>t.y+t.h))-y)}},O=ops&&ops.rows||{},S1=O['시작~하차마감']||[],S2=O['필요생산성']||[];
    const A={title:tt&&tt.l,'plan.in':T.in&&T.in.l,'plan.out':T.out&&T.out.l,'plan.unl':T.unl&&T.unl.l,direct:direct&&direct.l,'ops.시작':S1[0],'ops.하차마감':S1[1],'ops.시간.1':S1[2],'ops.시간.0':S2[0],'ops.필요생산성.0':S2[1],'ops.필요생산성.1':S2[2]},K={};
    F.forEach(f=>{const q=f.k.split('.'),i=+q[1];let a=A[f.k];if(!a){if(q[0]==='un')a=T['u'+q[1]]&&T['u'+q[1]].l;else if(q[0]==='sh'&&sh[i]){a=sh[i].l;K[f.k]='sh.'+sh[i].h+'.'+q[2]}else if(q[0]==='msg'&&msgs[i]){a=msgs[i].l;K[f.k]='msg'}else if(q[0]==='rm'&&remain[i]){a=remain[i].l;K[f.k]='rm.'+remain[i].n}
        else if(q[0]==='ops'&&O[q[1]])a=O[q[1]][+q[2]];else if(q[0]==='stf'&&stf&&stf.rows[q[1]])a=stf.rows[q[1]][+q[2]]||(+q[2]<3?stf.rows[q[1]].filter(Boolean):null);else if(q[0]==='hub'&&hub&&hub[i]){a=q[2]==='mv'?hub[i].mv:hub[i].t;K[f.k]='hub.'+hub[i].h+'.'+q[2]}
        else if(q[0]==='sub'&&sub&&sub[i]){a=[sub[i].nl,sub[i].tm];K[f.k]='sub.'+sub[i].name}else if(q[0]==='subn'&&sub[i]){a=sub[i].nl;K[f.k]='subn'}else if(q[0]==='dc'&&dcl[i]){a=dcl[i].l;K[f.k]='dc.'+dcl[i].ln}}
      f.at=bx(a);if(K[f.k])f.lk=K[f.k]})}
  F._dc=dcl.map(q=>[q.tm,q.n,q.to]);
  const miss=[];if(!ops)miss.push('배차 기준 표');if(!stf)miss.push('인력 표');if(!hub)miss.push('Hub 셔틀 출발시간');if(!sub)miss.push('Sub 출발계획');if(!sh.length)miss.push('지방권 셔틀계획');
  return{kind:'relay',date:tt?{m:tt.m,d:tt.d,w:tt.w}:null,fields:F.filter(Boolean),sub:F._sub||null,rm:F._rm||[],dc:F._dc||[],miss:miss.concat(F._miss)}};
function noteUn(m){if(!m||m.un!==1||!m.alt)return 0;const pz=x=>norm(x).replace(/[^0-9A-Za-z가-힣]/g,'').toLowerCase(),dg=x=>String(x).replace(/\D/g,'');if(pz(m.t)===pz(m.alt))return 0;return m.maj&&dg(m.t)===dg(m.alt)?0:1}
function fixNote(t){return String(t||'').replace(/\(기준\s*-/,'(기준 比 -').replace(/\s*,\s*/g,', ').replace(/([가-힣A-Za-z0-9])([+\-−]\d)/g,'$1 $2').replace(/\s+/g,' ').replace(/(\d)이전도착필요/,'$1 이전 도착 필요').trim()}
/* 칸 목록 → 저장 모양(prov relay 와 같은 모양) + 요약 글 */
G.relayBuild=function(R,src){const f={};R.fields.forEach(x=>f[x.k]=x.v);const has=p=>R.fields.some(x=>x.k.indexOf(p)===0),num=v=>v===''||v==null?null:isNaN(+v)?v:+v,rel={title:f.title||'',plan:[],unsorted:[],shuttle:[],extra:[],direct:f.direct||'',msgs:[]};
  if(f['plan.in'])rel.plan.push(['입고기준',f['plan.in']]);if(f['plan.out'])rel.plan.push(['출고배차',f['plan.out']]);if(f['plan.unl'])rel.plan.push(['하차기',f['plan.unl']]);
  ['콘솔','일반','환적'].forEach(n=>{if(f['un.'+n]!=='')rel.unsorted.push([n,num(f['un.'+n])])});
  for(let i=0;has('sh.'+i+'.');i++){const h=R.fields.find(x=>x.k==='sh.'+i+'.n').label;rel.shuttle.push([h,num(f['sh.'+i+'.n'])]);rel.extra.push([h+' 셔틀 '+f['sh.'+i+'.n']+'대',f['sh.'+i+'.d']])}
  for(let i=0;has('msg.'+i);i++)if(f['msg.'+i])rel.msgs.push(f['msg.'+i]);
  if(has('ops.')){const two=n=>[num(f['ops.'+n+'.0']),num(f['ops.'+n+'.1'])],o={'비교일':f['ops.cmp']||''};['예정대수','곤무콘','일반무분류','무분류PLT','하차기','소형인덕션'].forEach(n=>{if(has('ops.'+n+'.'))o[n]=two(n)});
    if(has('ops.시작')){o['시작']=f['ops.시작'];o['하차마감']=f['ops.하차마감'];o['시간']=[f['ops.시간.0']+'h',f['ops.시간.1']+'h'];o['필요생산성']=[f['ops.필요생산성.0']+'대',f['ops.필요생산성.1']+'대']}rel.ops=o}
  if(has('stf.')){rel.staff={'열':['기준','실투입',f['stf.cmp'],'비고']};STF.forEach(n=>{rel.staff[n]=[num(f['stf.'+n+'.0']),num(f['stf.'+n+'.1']),num(f['stf.'+n+'.2']),f['stf.'+n+'.3']||'']})}
  if(has('hub.0')){rel.hubShuttle=[];for(let i=0;has('hub.'+i+'.t');i++){const h=R.fields.find(x=>x.k==='hub.'+i+'.t').label;rel.hubShuttle.push([h,f['hub.'+i+'.t'],f['hub.'+i+'.note']||'',f['hub.'+i+'.mv']||''])}}
  if(R.sub){rel.subDepart=R.sub.map((q,i)=>{const n=f['subn.'+i]||q[1],e=SUBS.find(x=>x[1]===n);return[f['subn.'+i]&&e?e[0]:q[0],n,f['sub.'+i]||'']})}
  if(R.dc&&R.dc.length){const G2=[];R.dc.forEach((q,i)=>{let g=G2.find(x=>x.t===q[0]);if(!g){g={t:q[0],a:[],b:[]};G2.push(g)}(f['dc.'+i]==='미진행'?g.b:g.a).push(q[1]+'('+q[2]+')')});G2.forEach(g=>rel.extra.push(['직출고'+(g.t?' '+g.t+' 출차':''),[g.a.join(' · '),g.b.length?'미진행: '+g.b.join(' · '):''].filter(Boolean).join(' / ')]))}
  if(R.rm&&R.rm.length)rel.remain=R.rm.map((n,i)=>[n,f['rm.'+i]+'톤']);
  rel.src=src||'Gi 기기 안 판독';
  const L=[rel.title];if(rel.plan.length)L.push('■ 가동계획: '+rel.plan.map(p=>p[0]+' '+p[1]).join(' · '));if(rel.unsorted.length)L.push('■ 무분류 입고계획: '+rel.unsorted.map(p=>p[0]+' '+p[1]).join(' · '));
  if(rel.shuttle.length)L.push('■ 셔틀: '+rel.extra.filter(p=>/ 셔틀 /.test(p[0])).map(p=>p[0].replace(' 셔틀','').replace(/대$/,'')+'('+p[1]+')').join(' · '));if(rel.direct)L.push('■ 직출고: '+rel.direct);if(rel.msgs.length)L.push('■ 전달: '+rel.msgs.join(' · '));
  if(rel.ops)L.push('■ 배차 기준(당일 / 비교일 '+rel.ops['비교일']+'): '+['예정대수','곤무콘','일반무분류','무분류PLT','하차기','소형인덕션'].filter(n=>rel.ops[n]).map(n=>n+' '+rel.ops[n].join('/')).join(' · ')+(rel.ops['시작']?' · '+rel.ops['시작']+'~'+rel.ops['하차마감']+' ('+rel.ops['시간'].join(' / ')+') · 필요생산성 '+rel.ops['필요생산성'].join('/'):''));
  if(rel.staff)L.push('■ 인력(기준/실투입/'+rel.staff['열'][2]+'): '+STF.map(n=>n+' '+rel.staff[n].slice(0,3).map(v=>v==null?'-':v).join('/')).join(' · '));
  if(rel.hubShuttle)L.push('■ 곤지암Hub 셔틀 출발시간: '+rel.hubShuttle.map(h=>h[0]+' '+h[1]).join(' · '));
  if(R.dc&&R.dc.length)L.push('■ 직출고 명단: '+rel.extra.filter(p=>/^직출고/.test(p[0])).map(p=>p[0].replace(/^직출고 ?/,'')+' '+p[1]).join(' | '));
  if(rel.remain)L.push('■ 안성잔류: '+rel.remain.map(r=>r[0]+' '+r[1]).join(' · '));
  if(rel.subDepart)L.push('■ Sub 출발계획: '+rel.subDepart.filter(s=>s[2]).map(s=>s[1].replace(/Sub$/,'')+' '+s[2]).join(' · ')+' · 나머지 '+rel.subDepart.filter(s=>!s[2]).length+'곳 빈칸');
  return{rel,text:L.join('\n')}};
if(typeof module!=='undefined'&&module.exports)module.exports=G;else root.GiOcr=G;
})(typeof self!=='undefined'?self:this);
