
(() => {
	'use strict';
	const VERSION='202612090016', CACHE='finance-static-'+VERSION;
	const supported=['TWD','JPY','KRW','HKD'];
	let access;
	function open(){
		if(!access)access=new Promise((resolve,reject)=>{
			const r=indexedDB.open('finance-offline-v1',1);
			r.onupgradeneeded=()=>{const db=r.result;db.createObjectStore('state');const drafts=db.createObjectStore('drafts',{keyPath:'id'});drafts.createIndex('owner','owner');};
			r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);r.onblocked=()=>reject(Error('請先關閉其他家庭記帳分頁，再重試。'));
		}).catch(e=>{access=null;throw e});
		return access;
	}
	async function transact(names,mode,fn){
		const db=await open();
		return new Promise((resolve,reject)=>{
			const t=db.transaction(names,mode);let result,error;
			t.oncomplete=()=>resolve(result);
			t.onabort=()=>reject(error||t.error||Error('本機儲存未完成'));
			t.onerror=()=>{};
			const fail=e=>{error=e;try{t.abort();}catch{reject(e);}};
			try{fn(t,v=>result=v,fail);}catch(e){fail(e);}
		});
	}
	const state=()=>transact(['state'],'readonly',(t,out)=>{const r=t.objectStore('state').get('active');r.onsuccess=()=>out(r.result||null);});
	const setState=(uid,trips,ledger)=>transact(['state'],'readwrite',t=>{t.objectStore('state').put({uid,trips,ledger},'active');});
	function forgetIf(predicate){
		return transact(['state'],'readwrite',t=>{const s=t.objectStore('state'),r=s.get('active');r.onsuccess=()=>{if(r.result&&predicate(r.result))s.delete('active');};});
	}
	const list=uid=>transact(['drafts'],'readonly',(t,out)=>{const r=t.objectStore('drafts').index('owner').getAll(uid);r.onsuccess=()=>out(r.result);});
	function saveDraft(uid,entry){
		return transact(['state','drafts'],'readwrite',(t,out,fail)=>{
			const r=t.objectStore('state').get('active');
			r.onsuccess=()=>{
				if(r.result?.uid!==uid){fail(Error('此裝置的離線帳號已變更，請連網確認。'));return;}
				const drafts=t.objectStore('drafts'),old=drafts.get(entry.id);
				old.onsuccess=()=>{
					if(old.result&&old.result.owner!==uid){fail(Error('無法修改這筆草稿'));return;}
					drafts.put({...entry,owner:uid,modified:crypto.randomUUID()});
				};
			};
		});
	}
	function remove(uid,items,offline=false){
		return transact(['state','drafts'],'readwrite',(t,out,fail)=>{
			const go=()=>{
				const s=t.objectStore('drafts');
				for(const d of items){
					const r=s.get(d.id);r.onsuccess=()=>{if(r.result?.owner===uid&&r.result.modified===d.modified)s.delete(d.id);};
				}
			};
			if(!offline){go();return;}
			const state=t.objectStore('state').get('active');
			state.onsuccess=()=>{if(state.result?.uid!==uid){fail(Error('離線帳號已變更'));return;}go();};
		});
	}
	const snapshot=trips=>trips.filter(t=>!t.archived&&supported.includes(t.currency)).map(({id,name,currency,rate})=>({id,name,currency,rate:rate??null}));

	function mergeEntries(data,entries){
		if(!data||!['bills','tx','plans','rules','skipped'].every(k=>Array.isArray(data[k])))throw Error('雲端帳本格式不正確，草稿仍保留。');
		const known=new Map(data.tx.filter(t=>t.type==='trip-profile').map(t=>[t.profile.id,t.profile]));
		if(!known.has('seoul-2027')&&data.tx.some(t=>t.travel?.trip==='seoul-2027'))known.set('seoul-2027',{currency:'KRW',archived:false});
		const seen=new Map(data.tx.map(t=>[t.id,t])),added=[];
		for(const t of entries){
			const old=seen.get(t.id);
			if(old){
				const sameBase=old.name===t.name&&old.date===t.date;
				const same=t.travel?(old.travel?.trip===t.travel.trip&&old.travel?.currency===t.travel.currency&&old.travel?.foreignMinor===t.travel.foreignMinor)
					:(!old.travel&&old.parts===1&&old.month===t.month&&old.amount===t.amount);
				if(!sameBase||!same)throw Error('有草稿可能已同步但內容不同，請先核對原紀錄；手機草稿仍保留。');
				continue;
			}
			seen.set(t.id,t);
			if(!t.travel){added.push(t);continue;}
			const trip=known.get(t.travel.trip);
			if(!trip||trip.archived||trip.currency!==t.travel.currency)throw Error(`「${t.travel.tripName}」已移除或幣別不符，未寫入；草稿仍保留。`);
			added.push({...t,travel:{...t.travel,tripName:trip.name||t.travel.tripName,rate:trip.currency==='TWD'?1:trip.rate??t.travel.rate??null}});
		}
		const next=added.length?{...data,tx:[...data.tx,...added]}:data;
		if(added.length&&new TextEncoder().encode(JSON.stringify(next)).length>600000)throw Error('帳本接近容量上限，尚未同步；草稿仍保留。');
		return {data:next,added:added.length};
	}

	async function controllerReady(controller){
		if(!controller)return false;
		return new Promise(resolve=>{
			const ch=new MessageChannel(),timer=setTimeout(()=>{ch.port1.close();resolve(false);},400);
			ch.port1.onmessage=e=>{clearTimeout(timer);ch.port1.close();resolve(e.data===VERSION);};
			try{controller.postMessage('finance-offline-version',[ch.port2]);}
			catch{clearTimeout(timer);ch.port1.close();resolve(false);}
		});
	}
	async function readyFiles(){
		if(!('serviceWorker' in navigator)||!window.caches||!window.indexedDB)throw Error('此瀏覽器不支援離線記帳');
		const reg=await navigator.serviceWorker.register('./sw.js',{updateViaCache:'none'});
		void reg.update().catch(()=>{});
		const deadline=Date.now()+18000;
		while(Date.now()<deadline){
			const installed=await caches.has(CACHE);
			if(installed&&await controllerReady(navigator.serviceWorker.controller))return;
			await new Promise(r=>setTimeout(r,400));
		}
		throw Error('離線檔案尚未備妥，請連網重新整理後再試。');
	}
	async function prepare(uid,trips,canPrepare,ledger=null){
		if(!uid)throw Error('請先在線上登入');
		const clean=snapshot(trips);
		await readyFiles();
		if(!canPrepare?.())throw Error('請連網登入原本帳號後再準備離線。');
		await setState(uid,clean,ledger);
		if(!canPrepare())await forgetIf(s=>s.uid===uid);
	}
	async function refresh(uid,trips,ledger){
		const clean=snapshot(trips);
		return transact(['state'],'readwrite',t=>{
			const s=t.objectStore('state'),r=s.get('active');r.onsuccess=()=>{if(r.result?.uid===uid)s.put({uid,trips:clean,ledger:r.result.ledger?ledger:null},'active');};
		});
	}
	const available=async uid=>{const s=await state();return !!(s?.uid===uid&&await caches.has(CACHE));};
	window.financeOffline={state,prepare,refresh,available,list,saveDraft,remove,forgetIf,mergeEntries};
})();
