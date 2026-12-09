
(() => {
	'use strict';
	const $=id=>document.getElementById(id),db=window.financeOffline;
	const flags={TWD:'tw',JPY:'jp',KRW:'kr',HKD:'hk'};
	const nm=new Intl.NumberFormat('zh-TW');
	let active,sessionOwner=null,drafts=[],editing=null;
	const digits=c=>c==='HKD'?2:0;
	const scale=c=>10**digits(c);
	const fmt=(n,c)=>c==='TWD'?'NT$ '+nm.format(n):new Intl.NumberFormat('zh-TW',{style:'currency',currency:c,currencyDisplay:c==='KRW'?'narrowSymbol':'symbol'}).format(n/scale(c));
	const today=()=>{const d=new Date();return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');};
	const err=e=>$('message').textContent=e instanceof Error?e.message:String(e);
	const elem=(tag,cls,txt)=>{const e=document.createElement(tag);if(cls)e.className=cls;if(txt!=null)e.textContent=txt;return e;};
	const label=d=>active.trips.find(p=>p.id===d.trip)?.name||d.tripName;
	function button(text,run,cls){
		const b=elem('button',cls,text);b.type='button';b.onclick=run;return b;
	}
	async function show(){
		try{
			const s=await db.state();
			if(!s||(sessionOwner&&s.uid!==sessionOwner)){active=null;drafts=[];$('entry').hidden=true;$('draft-list').replaceChildren();$('trip-list').replaceChildren();$('contents').hidden=true;err('這台裝置還沒準備離線記帳。請連網登入後，到「設定 → 準備離線記帳」。');return;}
			active=s;sessionOwner=s.uid;drafts=(await db.list(active.uid)).sort((a,b)=>b.date.localeCompare(a.date)||b.id.localeCompare(a.id));
			$('contents').hidden=false;
			$('trip-list').replaceChildren(...active.trips.map(trip=>{
				const b=button('',()=>open(trip), 'trip');
				if(flags[trip.currency]){const img=elem('img');img.src='./assets/flags/'+flags[trip.currency]+'.svg';img.alt='';img.width=24;img.height=18;b.append(img);}
				b.append(elem('span','grow',trip.name),elem('span','muted','＋ 記一筆'));return b;
			}));
			if(!active.trips.length)$('trip-list').append(elem('p','muted','沒有可新增的旅程。'));
			$('draft-count').textContent=drafts.length+' 筆待同步';
			$('draft-list').replaceChildren(...drafts.map(d=>{
				const row=elem('article','draft'),meta=elem('div','grow'),actions=elem('div','row');
				meta.append(elem('strong','',d.name),elem('small','muted',label(d)+' · '+d.date));
				actions.append(button('編輯',()=>open(active.trips.find(p=>p.id===d.trip)||{id:d.trip,name:d.tripName,currency:d.currency,rate:null},d)),button('刪除',async()=>{if(confirm('刪除這筆手機上的草稿？'))try{await db.remove(active.uid,[d],true);await show();}catch(e){err(e);}},'danger'));
				row.append(meta,elem('strong','money',fmt(d.foreignMinor,d.currency)),actions);return row;
			}));
		}catch(e){err(e);}
	}
	function open(trip,d=null){
		editing={trip,d,uid:active.uid};
		$('selection').textContent=trip.name+' · '+trip.currency;
		$('name').value=d?.name||'';$('date').value=d?.date||today();
		const n=$('amount'),unit=1/scale(trip.currency);
		n.value=d?String(d.foreignMinor/scale(trip.currency)):'';n.min=String(unit);n.step=String(unit);n.inputMode=digits(trip.currency)?'decimal':'numeric';
		$('entry').hidden=false;$('name').focus();
	}
	$('cancel').onclick=()=>{$('entry').hidden=true;editing=null;};
	$('entry').addEventListener('submit',async e=>{
		e.preventDefault();
		if(!editing)return;
		const {trip,d,uid}=editing,name=$('name').value.trim(),date=$('date').value,amount=Number($('amount').value),minor=Math.round(amount*scale(trip.currency));
		if(!name||!/^\d{4}-\d{2}-\d{2}$/.test(date)||!Number.isSafeInteger(minor)||minor<1||amount>100000000){err('請填名稱、日期及有效金額。');return;}
		const save=$('save');save.disabled=true;
		try{
			if(!d&&drafts.length>=100)throw Error('這台裝置已有 100 筆草稿，請先連線同步。');
			await db.saveDraft(uid,{id:d?.id||'off-'+crypto.randomUUID(),trip:trip.id,tripName:trip.name,currency:trip.currency,name,date,foreignMinor:minor});
			editing=null;$('entry').hidden=true;err('已存成這台裝置的草稿，還沒同步。');await show();
		}catch(error){err(error);}finally{save.disabled=false;}
	});
	window.addEventListener('focus',()=>void show());
	window.addEventListener('online',()=>{$('network').textContent='已恢復連線，可以回線上同步。';});
	$('network').textContent=navigator.onLine?'可回到線上帳本手動同步。':'目前離線。';
	void show();
})();
