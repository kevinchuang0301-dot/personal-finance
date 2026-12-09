import {firebaseConfig} from './firebase-config.js';
const $ = id => document.getElementById(id);
const blank = () => ({bills:[],tx:[],plans:[],rules:[],skipped:[]});
let signingOut=false;
let pending = null, busy = false, failed = false, loaded = false, rev = 0, ref, auth, api, store;
const gate = (message) => {
	$('cloudGate').hidden=false; $('cloudMessage').textContent=message;
	$('cloudMain').hidden=true; $('nav').hidden=true; $('backup').hidden=true;
};
function lock(value) {
	for (const id of ['cloudMain','nav','modal','backup','logout']) $(id).inert=value;
}
function fail(error, snapshot) {
	failed=true; busy=false; pending=snapshot;
	if ($('modal').open) $('modal').close();
	gate('同步失敗：資料尚未確認寫入。請先下載備份，再重新讀取雲端資料。');
	$('rescue').hidden=false; $('reloadCloud').hidden=false; lock(false);
	console.error(error);
}
$('reloadCloud').onclick=()=>{if(!pending || confirm('重新讀取會捨棄未同步的變更，確定已備份？')) location.reload();};
$('rescue').onclick=()=>{
	if (!pending) return;
	const url=URL.createObjectURL(new Blob([JSON.stringify(pending,null,2)],{type:'application/json'}));
	const a=document.createElement('a'); a.href=url; a.download='finance-unsynced.json'; a.click(); setTimeout(()=>URL.revokeObjectURL(url),1000);
};
window.addEventListener('beforeunload',e=>{if(busy||pending){e.preventDefault();e.returnValue='';}});
async function flush() {
	if(busy||failed||!pending)return;
	busy=true; lock(true); $('syncStatus').textContent='正在同步…';
	const snapshot=pending; pending=null;
	try {
		const next=await api.runTransaction(store,async t=>{
			const current=await t.get(ref); const version=current.exists()?current.data().revision:0;
			if(version!==rev)throw new Error('其他裝置已修改資料');
			t.set(ref,{revision:version+1,data:snapshot,updatedAt:api.serverTimestamp()}); return version+1;
		});
		rev=next; busy=false;
		if(pending) {void flush();return;}
		lock(false); $('syncStatus').textContent='已同步至雲端';window.dispatchEvent(new CustomEvent('finance-cloud-committed',{detail:snapshot}));
	} catch(e){fail(e,pending||snapshot);}
}

async function syncOffline(uid,entries){
	if(signingOut||!uid||uid!==auth?.currentUser?.uid||!loaded||!ref)throw Error('請連網登入原本的帳號，草稿尚未同步。');
	if(busy||pending||failed)throw Error('帳本還有變更處理中，請等候或重新讀取後再同步。');
	const target=ref;
	busy=true;lock(true);$('syncStatus').textContent='正在同步離線草稿…';
	try{
		const result=await api.runTransaction(store,async t=>{
			if(auth.currentUser?.uid!==uid)throw Error('登入帳號已變更，草稿未同步。');
			const snapshot=await t.get(target);
			const version=snapshot.exists()?snapshot.data().revision:0;
			if(!Number.isSafeInteger(version)||version<0)throw Error('雲端帳本版本不正確。');
			const merged=window.financeOffline.mergeEntries(snapshot.exists()?snapshot.data().data:blank(),entries);
			if(merged.added)t.set(target,{revision:version+1,data:merged.data,updatedAt:api.serverTimestamp()});
			return {...merged,revision:version+(merged.added?1:0)};
		});
		rev=result.revision;
		$('syncStatus').textContent='已同步至雲端';
		return result;
	}catch(e){
		$('syncStatus').textContent='草稿未確認同步，仍保留在裝置。';
		throw e;
	}finally{busy=false;lock(false);}
}
async function start(){
	if(!firebaseConfig.apiKey||!firebaseConfig.projectId||!firebaseConfig.authDomain||!firebaseConfig.appId){gate('尚未設定 Firebase。請先完成專案設定。');return;}
	try {
		const base='https://www.gstatic.com/firebasejs/13.4.0/';
		const [app,authApi,fire]=await Promise.all([import(base+'firebase-app.js'),import(base+'firebase-auth.js'),import(base+'firebase-firestore.js')]);
		api=fire; const firebase=app.initializeApp(firebaseConfig); auth=authApi.getAuth(firebase); store=fire.getFirestore(firebase);
		// Prefer durable storage, but never let storage restrictions disable sign-in.
		for(const persistence of [authApi.indexedDBLocalPersistence,authApi.browserLocalPersistence,authApi.browserSessionPersistence,authApi.inMemoryPersistence]){
			if(!persistence)continue;
			try{await authApi.setPersistence(auth,persistence);break;}
			catch(error){console.warn('Auth persistence unavailable',error.code||error.message);}
		}
		$('login').onclick=async()=>{ $('login').disabled=true;try{await authApi.signInWithPopup(auth,new authApi.GoogleAuthProvider());}catch(e){gate('登入失敗：'+(e.code||'請檢查網路後重試'));$('login').disabled=false;$('reloadCloud').hidden=false;console.error(e);} };
		$('logout').onclick=async()=>{if(busy||pending||signingOut)return;signingOut=true;gate('正在登出…');try{await window.financeOffline?.forgetIf(()=>true);await authApi.signOut(auth);location.reload();}catch(e){gate('登出失敗，請重新整理。');}};
		authApi.onAuthStateChanged(auth,async user=>{
			if(!user){await window.financeOffline?.forgetIf(()=>true).catch(()=>{});if(loaded){location.reload();return;}gate('請使用 Google 帳號登入。');$('login').disabled=false;return;}
			await window.financeOffline?.forgetIf(s=>s.uid!==user.uid).catch(()=>{});
			$('login').disabled=true; $('logout').hidden=false;gate('正在讀取私人帳務資料…');
			try{
				ref=fire.doc(store,'users',user.uid,'ledger','main');
				const snap=await fire.getDocFromServer(ref);
				if(auth.currentUser?.uid!==user.uid)return;
				const data=snap.exists()?snap.data().data:blank(); rev=snap.exists()?snap.data().revision:0;
				if(!['bills','tx','plans','rules','skipped'].every(k=>Array.isArray(data?.[k]))||!Number.isSafeInteger(rev))throw new Error('資料格式錯誤');
				window.financeCloud={initial:data,uid:user.uid,account:user.email||user.displayName||'已登入',syncOffline,isSignedIn(id){return !signingOut&&navigator.onLine!==false&&auth.currentUser?.uid===id;},save(value){if(navigator.onLine===false||window.financeCloud.offline)return;pending=structuredClone(value);void flush();}};
				if(loaded){location.reload();return;}
				loaded=true; $('cloudGate').hidden=true; $('cloudMain').hidden=false; $('nav').hidden=false; $('backup').hidden=false; $('syncStatus').textContent='已讀取雲端資料';
				window.financeLoadApp();
				fire.onSnapshot(ref,{includeMetadataChanges:true},s=>{if(s.metadata.fromCache||s.metadata.hasPendingWrites||busy||pending||failed)return;if((s.exists()?s.data().revision:0)!==rev){gate('其他裝置已更新資料，請重新讀取。');$('reloadCloud').hidden=false;}},e=>{if(!failed&&!busy&&!pending&&(navigator.onLine===false||['unavailable','deadline-exceeded'].includes(e.code))){window.dispatchEvent(new Event('finance-connection-lost'));}else if(!failed){gate('雲端連線中斷，請重新讀取。');$('reloadCloud').hidden=false;} console.error(e);});
			}catch(e){if(auth.currentUser?.uid===user.uid&&(navigator.onLine===false||['unavailable','deadline-exceeded'].includes(e.code))&&await window.financeStartOffline(user.uid))return;gate('無法讀取雲端資料，請確認 Firestore 與安全規則。');$('reloadCloud').hidden=false;console.error(e);}
		});
	}catch(e){if((!auth||auth.currentUser)&&await window.financeStartOffline(auth?.currentUser?.uid))return;gate('Firebase 初始化失敗：'+(e.code||e.message||'請檢查網路'));$('reloadCloud').hidden=false;console.error(e);}
}
start();
