const CACHE="vayura64-313b9833d3", FILES=["./", "index.html", "local.js", "manifest.webmanifest", "icon-192.png", "icon-512.png", "icon-maskable.png"];
self.addEventListener("install",e=>e.waitUntil(caches.open(CACHE).then(c=>c.addAll(FILES.map(f=>new Request(f,{cache:"reload"})))).then(()=>self.skipWaiting())));
self.addEventListener("activate",e=>e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(x=>x.startsWith("vayura64-")&&x!==CACHE).map(x=>caches.delete(x)))).then(()=>self.clients.claim())));
self.addEventListener("fetch",e=>{ if(e.request.method!=="GET"||!e.request.url.startsWith("http"))return;
 e.respondWith(caches.match(e.request,{ignoreSearch:true}).then(hit=>hit||fetch(e.request).then(r=>{ if(/fonts\.(googleapis|gstatic)\.com/.test(e.request.url)){const copy=r.clone();caches.open(CACHE).then(c=>c.put(e.request,copy));} return r; })));});
