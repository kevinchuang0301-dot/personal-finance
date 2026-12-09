import {firebaseConfig} from './firebase-config.js';
const $ = id => document.getElementById(id);
const blank = () => ({bills:[],tx:[],plans:[],rules:[],skipped:[]});
let signingOut=false, remote=null, renderRemote=null, subscribedUid=null;
let pending = null, busy = false, failed = false, loaded = false, rev = 0, ref, auth, api, store;
const gate = (message) => {
	$('cloudGate').hidden=false; $('cloudMessage').textContent=message;
	$('cloudMain').hidden=true; $('nav').hidden=true; $('backup').hidden=true;
};
function lock(value) {
	for (const id of ['cloudMain','nav','modal','backup','logout']) $(id).inert=value;
}
function applyRemote() {
	if(!remote||remote.revision<=rev){remote=null;return;}
	if(!renderRemote||busy||pending||failed||signingOut||navigator.onLine===false||window.financeCloud?.offline||auth.currentUser?.uid!==subscribedUid)return;
	const latest=remote;
	if(!renderRemote(latest.data,()=>{rev=latest.revision;remote=null;})){
		$('syncStatus').textContent='另一台裝置有更新，關閉編輯後會同步到這裡。';
		return;
	}
	if(!busy)$('syncStatus').textContent='已讀取雲端資料';
}
function fail(error, snapshot) {
	failed=true; busy=false; pending=snapshot;
	if ($('modal').open) $('modal').close();
	lock(false);
	$('syncStatus').textContent='同步未完成，這台裝置的變更尚未確認寫入。';
	$('syncRecovery').hidden=false;
	$('view').inert=true; $('nav').inert=true;
	console.error(error);
}
$('reloadCloud').onclick=()=>{if(!pending || confirm('重新讀取會捨棄未同步的變更，確定已備份？')) location.reload();};
$('rescue').onclick=()=>{
	if (!pending) return;
	const url=URL.createObjectURL(new Blob([JSON.stringify(pending,null,2)],{type:'application/json'}));
	const a=document.createElement('a'); a.href=url; a.download='finance-unsynced.json'; a.click(); setTimeout(()=>URL.revokeObjectURL(url),1000);
};
$('syncRecoveryReload').onclick=$('reloadCloud').onclick;
$('syncRecoveryBackup').onclick=$('rescue').onclick;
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
		applyRemote();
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
	}finally{busy=false;lock(false);setTimeout(applyRemote,0);}
}
function smsConfig(uid){return api.doc(store,'users',uid,'sms','config');}
function watchSms(uid,onState,onItems,onError){
	const config=smsConfig(uid);
	const inbox=api.collection(store,'users',uid,'smsInbox');
	const stopConfig=api.onSnapshot(config,s=>onState(s.exists()?s.data().key:null),onError);
	const stopItems=api.onSnapshot(api.query(inbox,api.where('status','==','pending'),api.limit(100)),s=>onItems(s.docs.map(d=>{
		const {stamp,amount,received}=d.data();
		return {id:d.id,stamp,amount,received:received?.toMillis?.()||0};
	})),onError);
	return ()=>{stopConfig();stopItems();};
}
async function configureSms(uid,enable){
	if(!window.financeCloud.isSignedIn(uid)||window.financeCloud.offline)throw Error('請先連網。');
	const config=smsConfig(uid);
	if(!enable){await api.deleteDoc(config);return null;}
	const key=Array.from(crypto.getRandomValues(new Uint8Array(32)),x=>x.toString(16).padStart(2,'0')).join('');
	await api.setDoc(config,{key});return key;
}
function smsRequest(uid,key){
	return {url:'https://firestore.googleapis.com/v1/projects/'+firebaseConfig.projectId+'/databases/(default)/documents:commit',
		doc:'projects/'+firebaseConfig.projectId+'/databases/(default)/documents/users/'+uid+'/smsInbox/',key};
}
async function finishSms(uid,id,review){
	if(!window.financeCloud.isSignedIn(uid)||window.financeCloud.offline)throw Error('請先連網。');
	if(busy||pending||failed)throw Error('帳本正在同步，請稍後再試。');
	if(!/^[a-f0-9]{64}$/.test(id))throw Error('無效的簡訊草稿。');
	const msg=api.doc(store,'users',uid,'smsInbox',id),ledgerRef=ref;
	busy=true;lock(true);
	try{
		const result=await api.runTransaction(store,async t=>{
			const notice=await t.get(msg);
			if(!notice.exists()||notice.data().status!=='pending')return null;
			if(!review){t.update(msg,{status:'discarded',key:api.deleteField()});return null;}
			const snap=await t.get(ledgerRef), data=snap.exists()?snap.data().data:blank();
			const current=snap.exists()?snap.data().revision:0;
			const input=notice.data(),stamp=window.financeSms.parseStamp(input.stamp,input.received?.toMillis?.());
			if(!stamp||!Number.isSafeInteger(input.amount)||!window.financeSms.validAmount(input.amount)
				||!window.financeSms.validReview(review,stamp.date))throw Error('日期、金額或備註有誤，草稿仍保留。');
			if(!Number.isSafeInteger(current)||!['bills','tx','plans','rules','skipped'].every(k=>Array.isArray(data?.[k])))throw Error('雲端帳本格式不正確。');
			const item={id:'sms-'+id,name:review.name.trim(),date:stamp.date,month:review.month,amount:input.amount,parts:1,card:'未指定'};
			const exists=data.tx.some(x=>x.id===item.id);
			const next=exists?data:{...data,tx:[...data.tx,item]};
			if(!exists){
				if(new TextEncoder().encode(JSON.stringify(next)).length>600000)throw Error('帳本接近容量上限，草稿仍保留。');
				t.set(ledgerRef,{revision:current+1,data:next,updatedAt:api.serverTimestamp()});
			}
			t.update(msg,{status:'confirmed',key:api.deleteField()});
			return {data:next,revision:current+(exists?0:1)};
		});
		if(result)rev=result.revision;
		return result;
	}finally{busy=false;lock(false);setTimeout(applyRemote,0);}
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
			if(loaded&&user.uid===subscribedUid)return;
			await window.financeOffline?.forgetIf(s=>s.uid!==user.uid).catch(()=>{});
			$('login').disabled=true; $('logout').hidden=false;gate('正在讀取私人帳務資料…');
			try{
				ref=fire.doc(store,'users',user.uid,'ledger','main');
				const snap=await fire.getDocFromServer(ref);
				if(auth.currentUser?.uid!==user.uid)return;
				const data=snap.exists()?snap.data().data:blank(); rev=snap.exists()?snap.data().revision:0;
				if(!['bills','tx','plans','rules','skipped'].every(k=>Array.isArray(data?.[k]))||!Number.isSafeInteger(rev))throw new Error('資料格式錯誤');
				window.financeCloud={initial:data,uid:user.uid,account:user.email||user.displayName||'已登入',syncOffline,watchSms,configureSms,smsRequest,finishSms,connectRemote(handler){renderRemote=handler;applyRemote();},applyRemote,isSignedIn(id){return !signingOut&&navigator.onLine!==false&&auth.currentUser?.uid===id;},save(value){if(navigator.onLine===false||window.financeCloud.offline)return;pending=structuredClone(value);void flush();}};
				if(loaded){location.reload();return;}
				loaded=true; subscribedUid=user.uid; $('cloudGate').hidden=true; $('cloudMain').hidden=false; $('nav').hidden=false; $('backup').hidden=false; $('syncStatus').textContent='已讀取雲端資料';
				window.financeLoadApp();
				fire.onSnapshot(ref,{includeMetadataChanges:true},s=>{
					if(s.metadata.fromCache||s.metadata.hasPendingWrites||auth.currentUser?.uid!==user.uid||failed)return;
					const next=s.exists()?s.data():{data:blank(),revision:0};
					if(!Number.isSafeInteger(next.revision)||next.revision<=rev||!['bills','tx','plans','rules','skipped'].every(k=>Array.isArray(next.data?.[k])))return;
					if(!remote||next.revision>=remote.revision)remote=next;
					applyRemote();
				},e=>{if(!failed&&!busy&&!pending&&(navigator.onLine===false||['unavailable','deadline-exceeded'].includes(e.code))){window.dispatchEvent(new Event('finance-connection-lost'));}else if(!failed){gate('雲端連線中斷，請重新讀取。');$('reloadCloud').hidden=false;} console.error(e);});
			}catch(e){if(auth.currentUser?.uid===user.uid&&(navigator.onLine===false||['unavailable','deadline-exceeded'].includes(e.code))&&await window.financeStartOffline(user.uid))return;gate('無法讀取雲端資料，請確認 Firestore 與安全規則。');$('reloadCloud').hidden=false;console.error(e);}
		});
	}catch(e){if((!auth||auth.currentUser)&&await window.financeStartOffline(auth?.currentUser?.uid))return;gate('Firebase 初始化失敗：'+(e.code||e.message||'請檢查網路'));$('reloadCloud').hidden=false;console.error(e);}
}
start();
