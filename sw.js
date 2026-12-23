// 곤지암 Road View · Gi: 화면 파일만 잠깐 보관하고, 로그인·지도 자료는 늘 서버에서 새로 받음.
// 2026-11-06 첫 배포 · 2026-12-24 SW1224: 이 파일은 Gi(/gi/)도 맡고 있어, 켤 때 통신이 잠깐 끊기면 보관해 둔 옛 Gi 화면이 다시 떴음
const C='rv-shell-56',SHELL=['./','index.html','manifest.json','icon-192.png','icon-512.png','icon-maskable-512.png','apple-touch-icon.png','gi/','gi/logo-o.png'];
const GI=new URL('gi/',self.registration.scope).pathname,MK=id=>GI+'__old-'+id;
const isGi=u=>u.pathname===GI||u.pathname===GI+'index.html';
self.addEventListener('install',e=>{e.waitUntil(caches.open(C).then(c=>c.addAll(SHELL.map(x=>new Request(x,{cache:'reload'})))).then(()=>self.skipWaiting()))});
self.addEventListener('activate',e=>{e.waitUntil(caches.keys().then(ks=>Promise.all(ks.filter(k=>k!==C&&k.startsWith('rv-shell-')).map(k=>caches.delete(k)))).then(()=>self.clients.claim()))});
const keep=(k,r)=>{const cp=r.clone();return caches.open(C).then(c=>c.put(k,cp)).catch(()=>{})};
// Gi 화면을 열 때: 폰이 10분 붙들던 것도 쓰지 않고 늘 서버에 물음(안 바뀌었으면 304). 끊기면 한 번 더 묻고, 그래도 안 되면 마지막으로 받은 화면
async function giPage(e){const get=()=>fetch(e.request.url,{cache:'no-cache',credentials:'same-origin'}).then(r=>{if(!r.ok)return Promise.reject(r);keep(GI,r);return r});
  const net=get().catch(()=>new Promise(s=>setTimeout(s,700)).then(get));e.waitUntil(net.catch(()=>{}));
  // 폰: 약한 와이파이에서 답이 안 오면 4초 뒤 보관한 화면으로 열고, 받던 것은 뒤에서 마저 받아 다음에 씀. PC(모니터링 엔진 탭)는 옛 화면에 머물지 않게 끝까지 기다림
  const had=await caches.match(GI).catch(()=>null);if(!had||!/Android|iPhone|iPad/.test(self.navigator.userAgent))return net.catch(x=>had||(x instanceof Response?x:Response.error()));
  return Promise.race([net,new Promise(s=>setTimeout(()=>s(had),4000))]).catch(()=>had)}
self.addEventListener('fetch',e=>{const q=e.request,u=new URL(q.url);if(u.origin!==location.origin)return;
  // 12-24 05:44 전 Gi 화면만 보내는 새 판 확인(HEAD ?_h=) → 바뀐 것 없음으로 답해 가운데 「지금 적용」 창이 안 뜨게. 그 화면은 다음에 켤 때 새 화면으로 바뀜
  if(q.method==='HEAD'){if(isGi(u)&&u.searchParams.has('_h')){if(e.clientId)e.waitUntil(caches.open(C).then(c=>c.put(MK(e.clientId),new Response('1'))).catch(()=>{}));e.respondWith(new Response(null,{status:200}))}return}
  if(q.method!=='GET')return;
  if(u.pathname===GI+'app.json'&&u.searchParams.has('t')&&e.clientId){e.respondWith(caches.match(MK(e.clientId)).catch(()=>null).then(o=>o?new Response('{}',{headers:{'Content-Type':'application/json'}}):fetch(q)));return}
  if(q.mode==='navigate'&&isGi(u)){e.respondWith(giPage(e));return}
  // 물을 때마다 주소가 달라지는 것(?t= 등)과 큰 묶음·설치 파일은 보관하지 않음(끝없이 쌓였음). 지난 기록(gi/m/)은 예전처럼 보관
  if(u.pathname.startsWith(GI)&&(u.search||isGi(u)||/\.(json|apk|exe)$|\/app\.bin$/.test(u.pathname)))return;
  e.respondWith(fetch(q).then(r=>{if(r.ok)e.waitUntil(keep(q,r));return r}).catch(()=>caches.match(q).then(r=>r||(q.mode==='navigate'?caches.match('index.html'):null)||Response.error())));
});
