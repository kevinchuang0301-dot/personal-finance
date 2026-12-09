
'use strict';
const VERSION='202612090016', CACHE='finance-static-'+VERSION;
const STATIC=['offline.html','offline-core.js?v='+VERSION,'offline-page.js?v='+VERSION,'icon-180.png','icon-192.png','assets/flags/tw.svg','assets/flags/jp.svg','assets/flags/kr.svg','assets/flags/hk.svg'];
const root=new URL(self.registration.scope),fallback=new URL('offline.html',root).href;
const allowed=new Set(STATIC.map(p=>new URL(p,root).href));
self.addEventListener('install',e=>e.waitUntil((async()=>{
	const cache=await caches.open(CACHE);
	await cache.addAll(STATIC.map(p=>new Request(new URL(p,root).href,{cache:'reload'})));
	await self.skipWaiting();
})()));
self.addEventListener('activate',e=>e.waitUntil((async()=>{
	for(const key of await caches.keys())if(key.startsWith('finance-static-')&&key!==CACHE)await caches.delete(key);
	await self.clients.claim();
})()));
self.addEventListener('message',e=>{if(e.data==='finance-offline-version')e.ports[0]?.postMessage(VERSION);});
self.addEventListener('fetch',e=>{
	const req=e.request,url=new URL(req.url);
	if(req.method!=='GET'||url.origin!==root.origin)return;
	if(req.mode==='navigate'&&(url.pathname===root.pathname||url.pathname===root.pathname+'index.html')){
		e.respondWith(fetch(req,{cache:'no-store'}).catch(async()=>await (await caches.open(CACHE)).match(fallback)||Response.error()));
		return;
	}
	if(allowed.has(url.href))e.respondWith((async()=>{
		const cache=await caches.open(CACHE),hit=await cache.match(req);
		return hit||fetch(req);
	})());
});
