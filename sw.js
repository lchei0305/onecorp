const C="onecorp-v3",F=["./","index.html","styles.css","app.js","office3d.js","three.min.js","config.js","manifest.webmanifest","icon.svg"];
self.addEventListener("install",e=>e.waitUntil(caches.open(C).then(c=>c.addAll(F))));
self.addEventListener("fetch",e=>e.respondWith(fetch(e.request).then(r=>{const c=r.clone();
  caches.open(C).then(x=>x.put(e.request,c));return r}).catch(()=>caches.match(e.request))));
