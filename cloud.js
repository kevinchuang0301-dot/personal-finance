import {firebaseConfig} from './firebase-config.js';
const $ = id => document.getElementById(id);
const blank = () => ({bills:[],tx:[],plans:[],rules:[],skipped:[]});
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
		lock(false); $('syncStatus').textContent='已同步至雲端';
	} catch(e){fail(e,pending||snapshot);}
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
		$('logout').onclick=async()=>{if(busy||pending)return;gate('正在登出…');try{await authApi.signOut(auth);location.reload();}catch(e){gate('登出失敗，請重新整理。');}};
		authApi.onAuthStateChanged(auth,async user=>{
			if(!user){if(loaded){location.reload();return;}gate('請使用 Google 帳號登入。');$('login').disabled=false;return;}
			$('login').disabled=true; $('logout').hidden=false;gate('正在讀取私人帳務資料…');
			try{
				ref=fire.doc(store,'users',user.uid,'ledger','main');
				const snap=await fire.getDocFromServer(ref);
				if(auth.currentUser?.uid!==user.uid)return;
				const data=snap.exists()?snap.data().data:blank(); rev=snap.exists()?snap.data().revision:0;
				if(!['bills','tx','plans','rules','skipped'].every(k=>Array.isArray(data?.[k]))||!Number.isSafeInteger(rev))throw new Error('資料格式錯誤');
				window.financeCloud={initial:data,account:user.email||user.displayName||'已登入',save(value){pending=structuredClone(value);void flush();}};
				if(loaded){location.reload();return;}
				loaded=true; $('cloudGate').hidden=true; $('cloudMain').hidden=false; $('nav').hidden=false; $('backup').hidden=false; $('syncStatus').textContent='已讀取雲端資料';
				const script=document.createElement('script');script.src='./app.js?v=202612090002';script.onerror=()=>gate('網頁載入失敗，請重新整理。');document.body.append(script);
				fire.onSnapshot(ref,{includeMetadataChanges:true},s=>{if(s.metadata.fromCache||s.metadata.hasPendingWrites||busy||pending||failed)return;if((s.exists()?s.data().revision:0)!==rev){gate('其他裝置已更新資料，請重新讀取。');$('reloadCloud').hidden=false;}},e=>{if(!failed){gate('雲端連線中斷，請重新讀取。');$('reloadCloud').hidden=false;} console.error(e);});
			}catch(e){gate('無法讀取雲端資料，請確認 Firestore 與安全規則。');$('reloadCloud').hidden=false;console.error(e);}
		});
	}catch(e){gate('Firebase 初始化失敗：'+(e.code||e.message||'請檢查網路'));$('reloadCloud').hidden=false;console.error(e);}
}
start();
