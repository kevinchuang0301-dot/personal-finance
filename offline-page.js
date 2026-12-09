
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
	const label=d=>d.kind==='card'?'一般刷卡':active.trips.find(p=>p.id===d.trip)?.name||d.tripName;
	const regular={id:null,name:'一般刷卡',currency:'TWD',rate:1};
	function button(text,run,cls){
		const b=elem('button',cls,text);b.type='button';b.onclick=run;return b;
	}

	function drawSnapshot(){
		const s=active?.ledger,panel=$('ledger-snapshot'),details=$('snapshot-rows');
		panel.hidden=!s;
		details.replaceChildren();
		if(!s)return;
		const selected=$('snapshot-month').value||today().slice(0,7);
		const monthIndex=m=>Number(m.slice(0,4))*12+Number(m.slice(5));
		const monthNumber=monthIndex(selected);
		const bills=s.bills.filter(t=>t.month===selected),tx=s.tx.filter(t=>t.month===selected);
		const plans=s.plans.flatMap(t=>{
			const i=monthNumber-monthIndex(t.month);
			if(i<0||i>=t.parts)return [];
			const base=t.firstAmount??Math.floor(t.amount/t.parts);
			return [{...t,current:i===t.parts-1?t.amount-base*(t.parts-1):base,installment:i+1}];
		});
		const sum=(rows,pick)=>rows.reduce((total,row)=>total+pick(row),0);
		const billing=sum(bills,t=>t.amount),installments=sum(plans,t=>t.current);
		const credit=sum(tx.filter(t=>!t.pending),t=>t.amount)+sum(plans.filter(t=>!t.historyThrough||selected>t.historyThrough),t=>t.current);
		$('snapshot-updated').textContent='上次更新：'+new Date(s.time).toLocaleString('zh-TW')+'。不含這台手機的待同步草稿。';
		$('snapshot-totals').textContent='已記錄刷卡 '+fmt(credit,'TWD')+'（含本期分期）｜分期 '+fmt(installments,'TWD')+'｜生活繳費 '+fmt(billing,'TWD')+'。各欄不相加。';
		const addGroup=(title,rows,suffix,amount)=>{
			const group=elem('details','snapshot-group'),label=elem('summary','',title+'（'+rows.length+'）');
			group.append(label);
			for(const t of rows){const row=elem('div','draft'),meta=elem('div','grow');meta.append(elem('strong','',t.name),elem('small','muted',suffix(t)));row.append(meta,elem('span','money',amount(t)));group.append(row);}
			if(!rows.length)group.append(elem('p','muted','這個月沒有紀錄。'));
			details.append(group);
		};
		addGroup('刷卡',tx,t=>t.pending?'待入帳':t.date,t=>t.pending?'—':fmt(t.amount,'TWD'));
		addGroup('分期',plans,t=>`第 ${t.installment}／${t.parts} 期（不代表已繳）`,t=>fmt(t.current,'TWD'));
		addGroup('生活繳費',bills,t=>t.paid?'已繳':'未繳',t=>fmt(t.amount,'TWD'));
	}

	async function show(){
		try{
			const s=await db.state();
			if(!s||(sessionOwner&&s.uid!==sessionOwner)){active=null;drafts=[];$('entry').hidden=true;$('draft-list').replaceChildren();$('trip-list').replaceChildren();$('contents').hidden=true;err('這台裝置還沒準備離線記帳。請連網登入後，到「設定 → 準備離線記帳」。');return;}
			active=s;sessionOwner=s.uid;drafts=(await db.list(active.uid)).sort((a,b)=>b.date.localeCompare(a.date)||b.id.localeCompare(a.id));
			$('contents').hidden=false;
			$('trip-list').replaceChildren(button('＋ 新增一般刷卡',()=>open(regular,null,'card'),'trip regular'),...active.trips.map(trip=>{
				const b=button('',()=>open(trip), 'trip');
				if(flags[trip.currency]){const img=elem('img');img.src='./assets/flags/'+flags[trip.currency]+'.svg';img.alt='';img.width=24;img.height=18;b.append(img);}
				b.append(elem('span','grow',trip.name),elem('span','muted','＋ 記一筆'));return b;
			}));
			$('draft-count').textContent=drafts.length+' 筆待同步';
			$('draft-list').replaceChildren(...drafts.map(d=>{
				const row=elem('article','draft'),meta=elem('div','grow'),actions=elem('div','row');
				meta.append(elem('strong','',d.name),elem('small','muted',label(d)+' · '+d.date));
				actions.append(button('編輯',()=>d.kind==='card'?open(regular,d,'card'):open(active.trips.find(p=>p.id===d.trip)||{id:d.trip,name:d.tripName,currency:d.currency,rate:null},d)),button('刪除',async()=>{if(confirm('刪除這筆手機上的草稿？'))try{await db.remove(active.uid,[d],true);await show();}catch(e){err(e);}},'danger'));
				row.append(meta,elem('strong','money',d.kind==='card'?fmt(d.amount,'TWD'):fmt(d.foreignMinor,d.currency)),actions);return row;
			}));
			drawSnapshot();
		}catch(e){err(e);}
	}
	function open(trip,d=null,kind='travel'){
		editing={trip,d,uid:active.uid,kind};
		$('selection').textContent=kind==='card'?'新增一般刷卡草稿':trip.name+' · '+trip.currency;
		$('draft-billing').hidden=kind!=='card';$('billing-month').value=d?.month||'';
		$('name').value=d?.name||'';$('date').value=d?.date||today();
		const n=$('amount'),unit=1/scale(trip.currency);
		n.value=d?String(kind==='card'?d.amount:d.foreignMinor/scale(trip.currency)):'';n.min=String(unit);n.step=String(unit);n.inputMode=digits(trip.currency)?'decimal':'numeric';
		$('entry').hidden=false;$('name').focus();
	}
	$('cancel').onclick=()=>{$('entry').hidden=true;editing=null;};
	$('entry').addEventListener('submit',async e=>{
		e.preventDefault();
		if(!editing)return;
		const {trip,d,uid,kind}=editing,name=$('name').value.trim(),date=$('date').value,amount=Number($('amount').value),minor=Math.round(amount*scale(trip.currency));
		if(!name||!/^\d{4}-\d{2}-\d{2}$/.test(date)||!Number.isSafeInteger(minor)||minor<1||amount>100000000){err('請填名稱、日期及有效金額。');return;}
		const save=$('save');save.disabled=true;
		try{
			if(!d&&drafts.length>=100)throw Error('這台裝置已有 100 筆草稿，請先連線同步。');
			const id=d?.id||'off-'+crypto.randomUUID(),month=$('billing-month').value||date.slice(0,7);
			if(kind==='card'&&month<date.slice(0,7))throw Error('入帳月份不能早於消費月份。');
			const draft=kind==='card'?{id,kind,name,date,month,amount:minor}:{id,kind,trip:trip.id,tripName:trip.name,currency:trip.currency,name,date,foreignMinor:minor};
			await db.saveDraft(uid,draft);
			editing=null;$('entry').hidden=true;err('已存成這台裝置的草稿，還沒同步。');await show();
		}catch(error){err(error);}finally{save.disabled=false;}
	});
	window.addEventListener('focus',()=>void show());
	window.addEventListener('online',()=>{$('network').textContent='已恢復連線，可以回線上同步。';});
	$('snapshot-month').value=today().slice(0,7);
	$('snapshot-month').addEventListener('change',drawSnapshot);
	$('network').textContent=navigator.onLine?'可回到線上帳本手動同步。':'目前離線。';
	void show();
})();
