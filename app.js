'use strict';
const $=id=>document.getElementById(id), key='household-finance-demo-v1', now=new Date(), localMonth=()=>`${now.getFullYear()}-${String(now.getMonth()+1).padStart(2,'0')}`, uid=()=>globalThis.crypto?.randomUUID?.()||Date.now().toString(36)+Math.random().toString(36).slice(2), money=n=>'NT$ '+Number(n).toLocaleString('zh-TW'), esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let month=localMonth(),page='home',edit=null,kind='',manageBills=false;
function shift(m,n){let [y,k]=m.split('-').map(Number);let d=new Date(y,k-1+n,1);return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}`}
const templates=[['房貸',25000],['信貸',18000],['信用卡 A',32000],['信用卡 B',8000],['管理費',2400],['水電瓦斯',1800]];
let db=window.financeCloud.initial;
let confirmed=structuredClone(db),cachedAt=window.financeCloud.cachedAt||null,offlineMode=!!window.financeCloud.offline;
const isOffline=()=>offlineMode||navigator.onLine===false;
if(!Array.isArray(db.rules)){db.rules=[];for(const b of db.bills){if(!db.rules.some(r=>r.name===b.name))db.rules.push({id:uid(),name:b.name,amount:b.amount,months:[1,2,3,4,5,6,7,8,9,10,11,12],start:b.month});b.ruleId=db.rules.find(r=>r.name===b.name).id;} }if(!Array.isArray(db.skipped))db.skipped=[];
function due(r,m){return m>=r.start&&r.months.includes(Number(m.slice(5)))}
function ensureBills(m){
	if(isOffline())return;
	let changed=false;
	const normalized=n=>String(n??'').normalize('NFKC').trim();
	for(const r of db.rules){
		const groups=new Map();
		for(const b of db.bills){
			if(b.ruleId===r.id||(!b.ruleId&&normalized(b.name)===normalized(r.name))||normalized(b.name)===normalized(r.name)){
				if(!groups.has(b.month))groups.set(b.month,[]);
				groups.get(b.month).push(b);
			}
		}
		for(const [period,items] of groups){
			if(items.length===1){
				const b=items[0];
				if(!b.ruleId&&due(r,period)){b.ruleId=r.id;b.manual=true;changed=true;}
				continue;
			}
			const protectedRows=items.filter(b=>b.paid||b.manual||b.sourcePaymentUnknown||!b.ruleId||String(b.id).startsWith('import'));
			const generated=items.filter(b=>!protectedRows.includes(b)&&b.ruleId===r.id&&b.amount===r.amount);
			const keep=protectedRows.length?protectedRows:(items.length===generated.length?[generated[0]]:items.filter(b=>!generated.includes(b)));
			const remove=generated.filter(b=>!keep.includes(b));
			if(remove.length){const ids=new Set(remove.map(b=>b.id));db.bills=db.bills.filter(b=>!ids.has(b.id));changed=true;}
			if(keep.length===1&&!keep[0].ruleId&&due(r,period)){keep[0].ruleId=r.id;keep[0].manual=true;changed=true;}
		}
		if(due(r,m)&&!db.skipped.includes(r.id+':'+m)&&!db.bills.some(b=>b.month===m&&(b.ruleId===r.id||normalized(b.name)===normalized(r.name)))){
			db.bills.push({id:uid(),ruleId:r.id,name:r.name,amount:r.amount,month:m,paid:false});changed=true;
		}
	}
	if(changed)save();
}
function save(){if(!isOffline())window.financeCloud.save(db);}
function installment(p,m){let i=(+m.slice(0,4)-+p.month.slice(0,4))*12+(+m.slice(5)-+p.month.slice(5));if(i<0||i>=p.parts)return 0;let base=p.firstAmount??Math.floor(p.amount/p.parts);return i===p.parts-1?p.amount-base*(p.parts-1):base}
function forecast(m){return db.plans.reduce((s,p)=>s+installment(p,m),0)}
function ruleIndex(b){let i=db.rules.findIndex(r=>r.id===b.ruleId);if(i<0)i=db.rules.findIndex(r=>r.name===b.name);return i<0?db.rules.length:i;}
function rows(m){return db.bills.filter(b=>b.month===m).sort((a,b)=>ruleIndex(a)-ruleIndex(b))}
function billColor(x){const c=x.color||db.rules.find(r=>r.id===x.ruleId||r.name===x.name)?.color;return /^#[0-9a-fA-F]{6}$/.test(c||'')?c:'#f5f8f6';}
function ruleRow(r){return `<div class="line rule-row" data-rule-row="${esc(r.id)}" style="background:${billColor(r)}"><span class="drag-handle" draggable="true" data-drag-rule="${esc(r.id)}" title="拖曳排序">⠿</span><div class="grow"><strong>${esc(r.name)}</strong><br><span class="muted">${r.months.length===12?'每月':r.months.join('、')+' 月'} · ${r.amount?money(r.amount):'僅提醒'}</span></div>${action('rules',esc(r.id))}</div>`;}
function reorderRule(from,to,after=false){if(isOffline())return;let i=db.rules.findIndex(r=>r.id===from);if(i<0||from===to)return;let j=db.rules.findIndex(r=>r.id===to);if(j<0)return;let [r]=db.rules.splice(i,1);j=db.rules.findIndex(x=>x.id===to);db.rules.splice(j+(after?1:0),0,r);save();render();}function total(m){return rows(m).reduce((s,b)=>s+b.amount,0)}
function bar(v){return `<div class="bar"><i style="width:${Math.max(0,Math.min(100,v))}%"></i></div>`}function empty(t){return `<div class="empty">${t}</div>`}function action(k,id){return `<button class="mini" data-edit="${k}:${id}">編輯</button><button class="mini danger" data-del="${k}:${id}">刪除</button>`}
function listBills(items){return items.map(b=>`<div class="line bill-entry ${b.paid?'bill-paid':''}" style="background:${billColor(b)}"><input aria-label="${esc(b.name)} 已繳費" type="checkbox" data-paid="${esc(b.id)}" ${b.paid?'checked':''}><div class="grow"><strong>${esc(b.name)}</strong>${b.sourcePaymentUnknown&&!b.paid?'<div class="muted">歷史付款未確認</div>':''}</div><div class="bill-amount"><span>NT$</span><input type="number" min="0" max="100000000" step="1" inputmode="numeric" aria-label="${esc(b.name)} 金額" data-bill-amount="${esc(b.id)}" value="${b.amount||b.paid?esc(b.amount):''}" placeholder="輸入金額" ${b.paid?'disabled':''}></div></div>`).join('')||empty('沒有項目')}
function cardRows(m){return db.tx.filter(t=>t.parts===1&&t.month===m&&(!t.travel||t.travel.posted!==null)).map(t=>({...t,display:t.amount,source:'tx'})).concat(db.plans.filter(p=>installment(p,m)>0&&(!p.historyThrough||m>p.historyThrough)).map(p=>({...p,month:m,date:'',display:installment(p,m),source:'plans',name:p.name+'（分期）'})))}
function planCard(p){
	const n=(+month.slice(0,4)-+p.month.slice(0,4))*12+(+month.slice(5)-+p.month.slice(5))+1;
	const elapsed=Math.max(0,Math.min(p.parts,n)),inPeriod=n>=1&&n<=p.parts;
	const state=inPeriod?`第 ${n} 期帳單・此期之後還有 ${p.parts-elapsed} 期`:n<1?`尚未開始・共 ${p.parts} 期`:'分期排程已結束';
	const amount=inPeriod?installment(p,month):(p.firstAmount??Math.floor(p.amount/p.parts));
	return `<div class="plan"><div class="topline"><div class="grow"><strong>${esc(p.name)}</strong><div class="muted">總額 ${money(p.amount)} · ${esc(p.card)}</div></div><div class="amount">${money(amount)}<div class="muted">${inPeriod?'本期帳單金額':'每期基準'}</div></div></div>
	<div class="plan-dates muted"><span>消費日期 ${p.date?esc(p.date.replaceAll('-','/')):'未填'}</span><span>首期帳單 ${esc(p.month)}</span></div>
	<div class="topline plan-progress"><span>分期進度</span><strong>${elapsed}／${p.parts} 期</strong></div>${bar(elapsed/p.parts*100)}
	<div class="topline plan-schedule muted"><span>${state}</span><span>末期帳單 ${esc(shift(p.month,p.parts-1))}</span></div><div class="plan-actions">${action('plans',p.id)}</div></div>`;
}
function updateSimulation(){let price=Number($('simPrice')?.value),parts=Number($('simParts')?.value),start=$('simStart')?.value;if(!Number.isSafeInteger(price)||price<1||price>100000000||!Number.isInteger(parts)||parts<2||parts>120||!/^\d{4}-\d{2}$/.test(start||'')){$('simResult').textContent='請輸入有效金額、期數及首期月份。';return;}let p={amount:price,parts,month:start};let items=Array.from({length:6},(_,i)=>{let m=shift(start,i);return [m,forecast(m),installment(p,m)]});let max=Math.max(1,...items.map(x=>x[1]+x[2]));$('simResult').innerHTML=`<div class="grid"><div><div class="muted">每期增加（首期）</div><div class="sim-money">${money(installment(p,start))}</div></div><div><div class="muted">首期合計負擔</div><div class="sim-money">${money(forecast(start)+installment(p,start))}</div></div></div><p class="muted">■ 原有分期　<span class="gold">■ 模擬新增</span></p>${items.map(([m,v,x])=>`<div class="chartrow"><span class="muted">${m}</span><div class="stack"><i style="width:${v/max*100}%"></i><b style="width:${x/max*100}%"></b></div><span class="amount">${money(v+x)}</span></div>`).join('')}`;}
function charts(items){let max=Math.max(1,...items.map(x=>x[1]));return items.map(([m,n])=>`<div class="chartrow"><span class="muted">${esc(m)}</span>${bar(n/max*100)}<span class="amount">${money(n)}</span></div>`).join('')}
function monthControls(){
	const [y,m]=month.split('-').map(Number);
	return `<div class="summary-month"><button type="button" data-month-step="-1" aria-label="上個月">‹</button><button type="button" class="month-open" data-month-open="1" aria-label="選擇年份與月份"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><rect x="3" y="5" width="18" height="16" rx="3"/><path d="M7 3v4M17 3v4M3 10h18"/></svg><span>${y} 年 ${m} 月</span></button><button type="button" data-month-step="1" aria-label="下個月">›</button></div>`;
}
function pageSummary(title,value,action='',footer='',extra=''){
	return `<section class="card hero page-summary ${extra}"><div class="page-summary-top"><h2>${title}</h2>${monthControls()}</div><div class="page-summary-main"><div class="page-summary-value">${value}</div>${action}</div><div class="page-summary-footer">${footer}</div></section>`;
}
function homeSummary(cardTotal,planTotal,planCount){
	return `<section class="card hero page-summary home-unified-summary"><div class="page-summary-top"><h2>每月財務總覽</h2>${monthControls()}</div><div class="home-summary-values"><div class="home-summary-column"><span>本月刷卡消費</span><div class="page-summary-value">${money(cardTotal)}</div></div><div class="home-summary-column"><span>本月分期負擔</span><div class="page-summary-value">${money(planTotal)}</div></div></div><div class="page-summary-footer home-summary-footer"><span>僅已記錄金額，含本月分期</span><span>${planCount} 筆分期入帳</span></div></section>`;
}
function openMonthPicker(){
	const dialog=$('monthPicker');
	const [year,mon]=month.split('-').map(Number);
	$('pickYear').value=year;
	drawMonthOptions(mon);
	dialog.showModal();
}
function drawMonthOptions(selected){
	$('pickMonths').innerHTML=Array.from({length:12},(_,i)=>`<button type="button" class="pick-month ${i+1===selected?'selected':''}" data-pick-month="${i+1}">${i+1} 月</button>`).join('');
}
const compactViewport=window.matchMedia('(max-width:600px)');
let stickyFrame=0, stickySummary=null;
function mountStickySummary(view){
	stickySummary=null;
	const card=view.firstElementChild;
	if(!card?.classList.contains('page-summary'))return;
	const footer=card.querySelector('.page-summary-footer');
	if(!footer)return;
	const anchor=document.createElement('div'),shell=document.createElement('div');
	anchor.className='summary-sticky-anchor';
	anchor.setAttribute('aria-hidden','true');
	shell.className='summary-sticky-shell';
	card.before(anchor,shell);
	shell.append(card);
	stickySummary={anchor,shell,card,footer};
	updateStickySummary();
	scheduleStickySummary();
}
function updateStickySummary(){
	if(!stickySummary||!compactViewport.matches||$('cloudMain').hidden)return;
	const {shell,anchor,card,footer}=stickySummary;
	const full=card.getBoundingClientRect();
	const distance=shell.getBoundingClientRect().top-anchor.getBoundingClientRect().top;
	const limit=Math.max(0,full.bottom-footer.getBoundingClientRect().top);
	// The layout height stays fixed; only the visible rounded edge moves.
	const cut=Math.min(limit,Math.max(0,distance));
	const value=cut+'px';
	if(shell.style.getPropertyValue('--summary-cut')!==value)shell.style.setProperty('--summary-cut',value);
}
function scheduleStickySummary(){
	if(stickyFrame)return;
	stickyFrame=requestAnimationFrame(()=>{stickyFrame=0;updateStickySummary();});
}
window.addEventListener('scroll',scheduleStickySummary,{passive:true});
window.addEventListener('resize',scheduleStickySummary,{passive:true});
function statsTrend(points,selected){
	const max=Math.max(1,...points.map(p=>p.amount));
	return points.map(p=>`<div class="chartrow stats-month${p.month===selected?' stats-selected':''}"${p.month===selected?' aria-current="true"':''}><span class="stats-month-label">${esc(p.month)}${p.month===selected?`<small>${p.month===localMonth()?'本月':'所選月份'}</small>`:''}</span><div class="stats-track" aria-hidden="true">${bar(p.amount/max*100)}</div><span class="amount">${p.count?money(p.amount):'無紀錄'}</span></div>`).join('');
}
function statsCardTotals(items){return items.reduce((total,t)=>total+t.display,0);}
function renderStats(selected){
	const periods=Array.from({length:6},(_,i)=>shift(selected,i-5)), previousMonth=shift(selected,-1);
	const cardMonths=periods.map(m=>{const items=cardRows(m);return {month:m,items,count:items.length,amount:statsCardTotals(items)};});
	const billMonths=periods.map(m=>{const items=rows(m);return {month:m,items,count:items.length,amount:items.reduce((sum,b)=>sum+b.amount,0)};});
	const current=cardMonths.at(-1),previous=cardMonths.at(-2),bills=billMonths.at(-1);
	const comparable=!!(current.count&&previous.count),delta=current.amount-previous.amount;
	const comparison=!comparable?'有月份無刷卡紀錄，暫不比較':delta===0?'與前一月相同':`比前一月${delta>0?'多':'少'} ${money(Math.abs(delta))}`;
	const largest=current.items.slice().sort((a,b)=>b.display-a.display).slice(0,5);
	const paid=bills.items.filter(b=>b.paid).reduce((sum,b)=>sum+b.amount,0);
	return `<section class="card hero page-summary home-unified-summary stats-summary"><div class="page-summary-top"><h2>支出統計</h2>${monthControls()}</div><div class="home-summary-values"><div class="home-summary-column"><span>刷卡消費</span><div class="page-summary-value">${current.count?money(current.amount):'—'}</div></div><div class="home-summary-column"><span>生活繳費</span><div class="page-summary-value">${bills.count?money(bills.amount):'—'}</div></div></div><div class="page-summary-footer home-summary-footer"><span>僅已記錄刷卡，含本期分期</span><span>繳費已完成 ${money(paid)}</span></div></section>
	${travelSwitcher('stats')}<section class="card stats-card"><div class="topline"><div class="grow"><h2>刷卡消費｜近 6 個月</h2><p class="muted stats-caption">依入帳月份統計，含本期分期，不另加分期金額。僅統計已記錄的刷卡，非完整帳單。</p></div></div><div class="stats-comparison"><strong>${comparison}</strong><span>${esc(previousMonth)}：${previous.count?money(previous.amount):'無紀錄'}</span></div>${statsTrend(cardMonths,selected)}</section>
	<section class="card stats-card"><h2>所選月份金額最高的 5 筆刷卡</h2>${largest.map(t=>`<div class="line stats-line"><div class="grow"><strong>${esc(t.name)}</strong><div class="muted">${esc(t.date||selected)}</div></div><span class="amount">${money(t.display)}</span></div>`).join('')||empty('沒有已記錄的刷卡')}
	</section>
	<section class="card stats-card"><h2>生活繳費｜近 6 個月</h2><p class="muted stats-caption">依「繳費」頁的項目加總。若你有列入信用卡帳單，可能與已記錄的刷卡消費重疊，兩欄不能直接相加。</p>${statsTrend(billMonths,selected)}<h3>所選月份繳費分布</h3>${charts(bills.items.map(b=>[b.name,b.amount]))||empty('沒有生活繳費紀錄')}</section>`;
}


const legacyTrip={id:'seoul-2027',name:'2027 首爾旅遊',currency:'KRW',rate:null};
const travelCategories=['餐飲','交通','購物','滑雪','住宿','其他'];
const travelMode={tx:null,stats:null};
const travelCurrencies={TWD:'台幣',JPY:'日圓',KRW:'韓元',HKD:'港幣'};
const isCurrency=x=>typeof x==='string'&&Object.hasOwn(travelCurrencies,x);
const isTripRate=x=>x===null||(typeof x==='number'&&Number.isFinite(x)&&x>0&&x<=1000000);
const isTripProfile=t=>t?.type==='trip-profile';
const currencyDigits=c=>c==='TWD'?0:new Intl.NumberFormat('zh-TW',{style:'currency',currency:c}).resolvedOptions().maximumFractionDigits;
const currencyScale=c=>10**currencyDigits(c);
const foreignValue=(m,c)=>c==='TWD'?money(m):new Intl.NumberFormat('zh-TW',{style:'currency',currency:c,currencyDisplay:c==='KRW'?'narrowSymbol':'code'}).format(m/currencyScale(c));
const amountMinor=t=>t.travel.foreignMinor??t.travel.krw;
const sumTravel=(items,pick)=>items.reduce((s,t)=>s+pick(t),0);
const localDay=()=>{const d=new Date();return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`};
function readLegacyRate(){
	try{const v=Number(localStorage.getItem('finance-seoul-krw-twd-rate'));return v>0&&isTripRate(v)?v:null;}catch{return null;}
}
function tripProfiles(){
	const profiles=new Map();
	for(const t of db.tx){
		if(t.travel&&!profiles.has(t.travel.trip))profiles.set(t.travel.trip,t.travel.trip===legacyTrip.id?{...legacyTrip,rate:readLegacyRate()}:{id:t.travel.trip,name:t.travel.tripName||t.travel.trip,currency:t.travel.currency,rate:t.travel.rate});
	}
	for(const t of db.tx)if(isTripProfile(t))profiles.set(t.profile.id,t.profile);
	return [...profiles.values()];
}
function getTrip(id){return tripProfiles().find(p=>p.id===id);}
const rowsForTrip=id=>db.tx.filter(t=>t.travel?.trip===id).sort((a,b)=>b.date.localeCompare(a.date)||b.id.localeCompare(a.id));

function activeTripProfiles(){return tripProfiles().filter(p=>!p.archived);}
function rateForTrip(trip,entry=null){
	if(trip.currency==='TWD')return 1;
	if(trip.id===legacyTrip.id&&!db.tx.some(t=>t.id==='meta-'+trip.id))return trip.rate??entry?.travel?.rate??null;
	return trip.rate;
}
function travelSwitcher(tab){
	const profiles=activeTripProfiles(),curr=travelMode[tab];
	const btn=(label,id)=>`<button type="button" data-travel-page="${tab}" data-travel-trip="${esc(id)}" aria-pressed="${curr===id||(!curr&&!id)}">${esc(label)}</button>`;
	return `<div class="travel-switch" role="group" aria-label="${tab==='tx'?'刷卡範圍':'統計範圍'}"><div class="travel-tabs">${btn(tab==='tx'?'全部':'月份','')}${profiles.map(p=>btn(p.name,p.id)).join('')}</div>${tab==='tx'?'<button type="button" class="travel-plus" data-trip-add="1" aria-label="新增旅程" title="新增旅程">＋</button>':''}</div>`;
}
function removeTrip(id){
	const trip=getTrip(id);
	if(!trip||trip.archived)return;
	const count=rowsForTrip(id).length,meta='meta-'+id;
	const message=count?`要刪除「${trip.name}」頁籤嗎？已有的 ${count} 筆刷卡會保留，可回「全部」查看。`:`要刪除空的旅程「${trip.name}」嗎？`;
	if(!confirm(message))return;
	if(navigator.onLine===false){alert('目前離線，請連線後再刪除。');return;}
	db.tx=db.tx.filter(t=>t.id!==meta);
	if(count)db.tx.push({id:meta,type:'trip-profile',name:trip.name,amount:0,parts:0,profile:{...trip,archived:true}});
	for(const tab of ['tx','stats'])if(travelMode[tab]===id)travelMode[tab]=null;
	if(profileDialog.open)profileDialog.close();
	save();render();
}
function travelLabel(t){
	const trip=getTrip(t.travel.trip);
	return `<span class="travel-badge travel-source">旅遊刷卡 · ${esc(trip?.name||t.travel.tripName||'旅程')}</span>`;
}
function monthlyTravelPending(selected){
	const pending=db.tx.filter(t=>t.travel?.posted===null&&t.month===selected).sort((a,b)=>b.date.localeCompare(a.date));
	return pending.length?`<div class="travel-pending"><h3>外幣刷卡待入帳</h3><p class="muted travel-copy">尚未計入本月台幣金額。</p>${travelRows(pending,true)}</div>`:'';
}
function travelRows(items,showSource=false){
	const profiles=new Map(tripProfiles().map(t=>[t.id,t]));
	return items.map(t=>{
		const x=t.travel,posted=x.posted!==null,trip=profiles.get(x.trip);
		const rate=trip?rateForTrip(trip,t):x.rate;
		const estimate=rate!==null&&rate>0?`約 ${money(Math.round(amountMinor(t)/currencyScale(x.currency)*rate))}`:'未設定試算匯率';
		return `<div class="line travel-row"><div class="grow"><strong>${esc(t.name)}</strong><div class="muted">${esc(t.date)}${posted?` · 帳單 ${esc(t.month)}`:''}</div>${showSource?travelLabel(t):''}</div><div class="travel-values"><strong>${foreignValue(amountMinor(t),x.currency)}</strong><div class="muted"><span class="travel-badge ${posted?'travel-posted':'travel-wait'}">${posted?'已入帳':'待入帳'}</span> ${posted?money(t.amount):estimate}</div></div><div class="travel-actions"><button type="button" class="mini" data-edit="tx:${esc(t.id)}">${posted?'編輯':'編輯／補入帳'}</button><button type="button" class="mini danger" data-del="tx:${esc(t.id)}">刪除</button></div></div>`;
	}).join('');
}
const travelFlags={TWD:['tw','台灣'],JPY:['jp','日本'],KRW:['kr','韓國'],HKD:['hk','香港']};
function travelFlag(currency,showCode=true){
	const flag=Object.hasOwn(travelFlags,currency)?travelFlags[currency]:null;
	return flag?`<span class="travel-flag-label"><img class="travel-flag" src="./assets/flags/${flag[0]}.svg" alt="${flag[1]}旗幟" width="32" height="24">${showCode?`<span aria-hidden="true">${flag[0].toUpperCase()}</span>`:''}</span>`:'';
}

function homeTravelActions(){
	const trips=activeTripProfiles();
	if(!trips.length)return '';
	const totals=new Map();
	for(const t of db.tx)if(t.travel)totals.set(t.travel.trip,(totals.get(t.travel.trip)||0)+amountMinor(t));
	return `<div class="home-travel-actions" role="group" aria-label="旅遊刷卡快速操作">${trips.map(trip=>{
		const total=totals.get(trip.id)||0;
		const amount=trip.currency==='TWD'||trip.currency==='KRW'?foreignValue(total,trip.currency):new Intl.NumberFormat('zh-TW',{style:'currency',currency:trip.currency}).format(total/currencyScale(trip.currency));
		return `<button type="button" class="home-travel-action" data-home-trip="${esc(trip.id)}" aria-label="${esc(`新增${trip.name}旅遊刷卡，原幣累積 ${amount}`)}">${travelFlag(trip.currency,false)}<span class="home-travel-name" title="${esc(trip.name)}">${esc(trip.name)}</span><span class="home-travel-amount">${esc(amount)}</span></button>`;
	}).join('')}</div>`;
}

function travelSummary(items,tab,trip){
	const posted=items.filter(t=>t.travel.posted!==null);
	if(tab==='tx'){
		const count=items.length,percent=count?posted.length/count*100:0;
		const amount=foreignValue(sumTravel(items,amountMinor),trip.currency);
		const progress=`<div class="summary-progress"><div class="summary-progress-label"><span>已入帳 ${count?`${posted.length} / ${count}`:'0'} 筆</span><span>進度 ${Math.round(percent)}%</span></div>${bar(percent)}</div>`;
		return `<section class="card hero page-summary travel-tx-summary"><div class="page-summary-top"><h2 class="travel-title">${esc(trip.name)}</h2>${travelFlag(trip.currency)}</div><div class="page-summary-main"><div class="page-summary-value">${amount}</div><button class="tx-add" type="button" data-travel-new="1">＋ 新增外幣刷卡</button></div><div class="page-summary-footer">${progress}</div></section>`;
	}

	return `<section class="card hero page-summary home-unified-summary"><div class="page-summary-top"><h2 class="travel-title">${esc(trip.name)}</h2></div><div class="home-summary-values"><div class="home-summary-column"><span>${esc(trip.currency)} 刷卡總額</span><div class="page-summary-value">${foreignValue(sumTravel(items,amountMinor),trip.currency)}</div></div><div class="home-summary-column"><span>已入帳台幣</span><div class="page-summary-value">${posted.length?money(sumTravel(posted,t=>t.amount)):'—'}</div></div></div><div class="page-summary-footer home-summary-footer"><span>待入帳 ${items.length-posted.length} 筆</span><span>依旅程統計，不分月份</span></div></section>`;
}
function travelPage(tab){
	const trip=getTrip(travelMode[tab]);
	if(!trip){travelMode[tab]=null;return tab==='stats'?renderStats(month):'';}
	const items=rowsForTrip(trip.id);
	const summary=travelSummary(items,tab,trip)+travelSwitcher(tab);
	if(tab==='tx')return summary+`<section class="card"><div class="topline"><div class="grow"><h2>旅程刷卡明細</h2><span class="muted">${items.length} 筆 · ${trip.rate?esc('旅程匯率 1 '+trip.currency+' ≈ NT$ '+trip.rate):'未設定預設匯率'}</span></div><button class="mini" type="button" data-trip-edit="${esc(trip.id)}">編輯旅程</button></div><p class="muted travel-copy">輸入外幣金額和名稱即可先記下來。銀行入帳後編輯原本那一筆，不必新增。</p>${travelRows(items)||empty('還沒有這趟旅程的刷卡紀錄')}</section>`;
	return summary+`<section class="card"><h2>旅程刷卡明細</h2>${travelRows(items)||empty('還沒有紀錄，可到「刷卡」的旅程頁新增。')}</section>`;
}
const travelDialog=document.createElement('dialog');
travelDialog.id='travelDialog';
travelDialog.className='tx-modal';
document.body.append(travelDialog);
let travelEdit=null;

const profileDialog=document.createElement('dialog');
profileDialog.className='tx-modal';
profileDialog.id='profileDialog';
document.body.append(profileDialog);
function openTripProfile(id=null){
	if(isOffline())return;
	const current=id?getTrip(id):null;
	const locked=!!current;
	profileDialog.innerHTML=`<form id="tripProfileForm"><h2>${current?'編輯旅程':'新增旅程'}</h2>
	<label for="profile-name">名稱</label><input required id="profile-name" name="name" maxlength="40" placeholder="例如：東京春遊" value="${esc(current?.name||'')}">
	<label for="profile-currency">幣別</label><select required id="profile-currency" name="currency" ${locked?'disabled':''}><option value="">請選擇</option>${Object.entries(travelCurrencies).map(([c,label])=>`<option value="${c}"${current?.currency===c?' selected':''}>${label}（${c}）</option>`).join('')}</select>
	${locked?'<p class="muted travel-copy">已建立的旅程固定使用同一幣別；要用另一種幣別，請新增旅程。</p>':''}
	<label for="profile-rate">預設匯率（1 外幣＝多少台幣，選填）</label><input type="number" inputmode="decimal" min="0.00000001" max="1000000" step="any" id="profile-rate" name="rate" value="${esc(current?.rate??'')}">
	<p class="muted travel-copy">跟著帳本同步，套用到這個旅程的所有待入帳試算，不會改動已入帳金額。</p><p role="alert" class="travel-error" id="profile-error"></p>
	<div class="actions${current?' profile-edit-actions':''}">
	${current?`<button type="button" class="trip-delete-link" data-trip-delete="${esc(current.id)}"><svg aria-hidden="true" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M4 7h16M10 11v6m4-6v6M6 7l1 13h10l1-13M9 7V4h6v3"/></svg><span>刪除旅程</span></button>`:''}
	<button type="button" id="profile-cancel">取消</button><button type="submit" class="primary">儲存</button></div></form>`;
	const currencyField=$('profile-currency'),rateField=$('profile-rate');
	const updateProfileRate=()=>{
		const local=currencyField.value==='TWD';
		if(local){if(!rateField.readOnly)rateField.dataset.previous=rateField.value;rateField.value='1';}
		else if(rateField.readOnly){rateField.value=rateField.dataset.previous||'';}
		rateField.readOnly=local;
	};
	currencyField.addEventListener('change',updateProfileRate);updateProfileRate();
	$('profile-cancel').onclick=()=>profileDialog.close();
	$('tripProfileForm').addEventListener('submit',e=>{
		e.preventDefault();
		const d=Object.fromEntries(new FormData(e.target)),err=$('profile-error');
		const currency=locked?current.currency:d.currency;
		const profile={id:current?.id||'trip-'+uid(),name:d.name.trim(),currency,rate:currency==='TWD'?1:d.rate===''?null:Number(d.rate)};
		const item={id:'meta-'+profile.id,type:'trip-profile',name:profile.name,amount:0,parts:0,profile};
		if(!validTripProfile(item)){err.textContent='請確認名稱、三碼幣別及匯率。';return;}
		if(isOffline()){err.textContent='目前離線，請連線後再儲存。';return;}
		const idx=db.tx.findIndex(t=>t.id===item.id);
		if(idx>=0)db.tx[idx]=item;else db.tx.push(item);
		travelMode.tx=profile.id;
		profileDialog.close();save();render();
	});
	profileDialog.showModal();
}
function validTripProfile(t){
	const p=t.profile;
	return !!(p&&validId(p.id)&&t.id==='meta-'+p.id&&validName(p.name)&&p.name.length<=40&&t.name===p.name
	&&isCurrency(p.currency)&&isTripRate(p.rate)&&(p.currency!=='TWD'||p.rate===1)&&(p.archived==null||typeof p.archived==='boolean')&&t.parts===0&&t.amount===0&&!t.travel);
}

function openTravelForm(record=null,tripId=null,draft=null){
	if(isOffline()&&record)return;
	const local=isOffline()||!!draft;
	travelEdit=record?.id||null;
	const x=record?.travel,date=draft?.date||record?.date||localDay(),trip=getTrip(x?.trip||draft?.trip||tripId||travelMode.tx);
	if(!trip||(!record&&trip.archived))return;
	const currency=x?.currency||trip.currency,scale=currencyScale(currency),rate=rateForTrip(trip,record);
	const postedBefore=!!x&&x.posted!==null;
	const billingMonth=postedBefore?record.month:[localDay().slice(0,7),date.slice(0,7)].sort().at(-1);
	const primary=`<div class="field"><label for="trip-name">買了什麼</label><input id="trip-name" name="name" required maxlength="100" value="${esc(draft?.name||record?.name||'')}" placeholder="例如：弘大烤肉"></div>
	<div class="field"><label for="trip-foreign">外幣金額（${esc(currency)}）</label><input id="trip-foreign" name="foreign" type="number" inputmode="${scale===1?'numeric':'decimal'}" min="${1/scale}" max="100000000" step="${1/scale}" required value="${draft?esc(draft.foreignMinor/scale):record?esc(amountMinor(record)/scale):''}"></div>
	<div class="field"><label for="trip-date">消費日期</label><input id="trip-date" name="date" type="date" required value="${esc(date)}"></div>`;
	const billing=`<div class="field"><label for="trip-posted">信用卡帳單金額（台幣）</label><input id="trip-posted" name="posted" type="number" inputmode="numeric" min="1" max="100000000" step="1" value="${postedBefore?esc(record.amount):''}" placeholder="未收到帳單可留空"></div><p class="muted travel-copy">填帳單上的台幣金額；若要一併計入手續費，直接填合計。<span id="trip-month-note">${esc(billingMonth)}</span> 入帳。</p>`;
	travelDialog.innerHTML=`<form id="travelForm"><h2>${local?(draft?'編輯離線草稿':'新增外幣刷卡'):(record?'編輯／補入帳':'新增外幣刷卡')}</h2><p class="muted travel-copy">${esc(trip.name)} · ${esc(currency)}${rate?esc(' · 旅程匯率 1 '+currency+' ≈ NT$ '+rate):''}</p>
	${record?billing+`<details><summary>調整原始消費內容</summary>${primary}</details>`:primary}
	${local?'<p class="muted">離線儲存為草稿，連網後再同步。</p>':record?`<details><summary>調整入帳月份（選填）</summary><label for="trip-month">入帳月份</label><input id="trip-month" name="month" type="month" value="${esc(billingMonth)}"></details>`:`<details><summary>已有信用卡帳單？</summary>${billing}</details>`}
	<p id="trip-estimate" class="muted travel-copy" aria-live="polite"></p><p id="trip-error" class="travel-error" role="alert"></p>
	<div class="actions"><button type="button" id="trip-cancel">取消</button><button class="primary" type="submit">儲存</button></div></form>`;
	const form=$('travelForm');
	const update=()=>{
		const amount=Number(form.elements.foreign.value),nowMonth=localDay().slice(0,7),dateMonth=form.elements.date.value.slice(0,7);
		if($('trip-month-note'))$('trip-month-note').textContent=form.elements.month?.value||[nowMonth,dateMonth].sort().at(-1);
		$('trip-estimate').textContent=amount>0&&rate>0&&!form.elements.posted?.value&&currency!=='TWD'?`依旅程匯率約 ${money(Math.round(amount*rate))}`:'';
	};
	form.addEventListener('input',update);update();
	form.addEventListener('submit',async e=>{
		e.preventDefault();
		const err=$('trip-error'),data=Object.fromEntries(new FormData(form)),name=data.name.trim();
		const foreign=Number(data.foreign),foreignMinor=Math.round(foreign*scale),posted=data.posted===''||data.posted==null?null:Number(data.posted);
		if(!name||!Number.isSafeInteger(foreignMinor)||foreignMinor<=0||foreign>100000000||!validTravelDate(data.date)){err.textContent='請確認消費名稱、外幣金額和日期。';return;}
		if(local){await storeDraft(form,travelDialog,{id:draft?.id,kind:'travel',name,date:data.date,trip:trip.id,tripName:trip.name,currency,foreignMinor});return;}
		const dateMonth=data.date.slice(0,7);
		const billMonth=posted===null?dateMonth:(data.month||[localDay().slice(0,7),dateMonth].sort().at(-1));
		if(posted!==null&&(!validMonth(billMonth)||billMonth<dateMonth)){err.textContent='入帳月份不能早於消費月份。';return;}
		const item={id:travelEdit||uid(),name,date:data.date,month:billMonth,amount:posted??0,parts:1,card:record?.card||'未指定',travel:{trip:trip.id,tripName:trip.name,currency,foreignMinor,rate,category:x?.category||'',posted,fee:0}};
		if(!validTravel(item)){err.textContent='請確認金額或日期格式。';return;}
		if(isOffline()){err.textContent='目前離線，未儲存。請保留表單，連線後再儲存。';return;}
		const index=db.tx.findIndex(t=>t.id===item.id);
		if(index<0)db.tx.push(item);else db.tx[index]=item;
		travelDialog.close();save();render();
	});
	$('trip-cancel').onclick=()=>travelDialog.close();
	travelDialog.showModal();
}
function validTravelDate(value){
	if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(value))return false;
	const d=new Date(value+'T00:00:00Z');
	return Number.isFinite(d.getTime())&&d.toISOString().slice(0,10)===value;
}
function validTravel(t){
	const x=t.travel;
	return !!(x&&validId(x.trip)&&isCurrency(x.currency)&&validTravelDate(t.date)
	&& (x.foreignMinor!=null
		?validName(x.tripName)&&x.tripName.length<=40&&Number.isSafeInteger(x.foreignMinor)&&x.foreignMinor>0&&x.foreignMinor<=100000000*currencyScale(x.currency)
		:x.trip===legacyTrip.id&&x.currency==='KRW'&&validMoney(x.krw)&&x.krw>0)
	&& isTripRate(x.rate)&&(x.currency!=='TWD'||x.rate===1)
	&& (x.category===''||travelCategories.includes(x.category))
	&& validMoney(x.fee)&&(x.posted===null?x.fee===0:validMoney(x.posted)&&x.posted>0)
	&& validMoney(t.amount)&&t.amount===(x.posted??0)+x.fee&& (x.posted===null?t.month===t.date.slice(0,7):validMonth(t.month)&&t.month>=t.date.slice(0,7)));
}
document.addEventListener('click',e=>{
	const button=e.target.closest('button');if(!button)return;
	const tab=button.dataset.travelPage,id=button.dataset.travelTrip;
	if((tab==='tx'||tab==='stats')&&(!id||activeTripProfiles().some(p=>p.id===id))){travelMode[tab]=id||null;window.scrollTo(0,0);render();}
	if(button.dataset.tripAdd)openTripProfile();
	if(button.dataset.tripEdit)openTripProfile(button.dataset.tripEdit);
	if(button.dataset.tripDelete)removeTrip(button.dataset.tripDelete);
	if(button.dataset.travelNew)openTravelForm();
	if(page==='home'&&button.dataset.homeTrip)openTravelForm(null,button.dataset.homeTrip);
});



let offlineBusy=false,offlineNotice='',offlineReady=false,offlineFault=false,offlineEpoch=0,localEdit=null;
function offlineBlock(settings=false){
	return `<section class="card offline-card" ${settings?'':'hidden'} data-offline-panel><div class="topline"><div class="grow"><h2>${settings?'離線記帳':'離線草稿'}</h2><div class="muted" data-offline-state></div></div><div class="offline-actions"><button class="primary" type="button" data-offline-sync="1" hidden>同步草稿</button></div></div><div data-offline-drafts></div></section>`;
}
function updateOfflineBanner(){
	const banner=$('offlineBanner'),btn=$('offlineReconnect');
	banner.hidden=!isOffline();$('cloudMain').toggleAttribute('data-ledger-offline',isOffline());
	btn.disabled=navigator.onLine===false;
	const time=cachedAt?new Date(cachedAt).toLocaleString('zh-TW',{month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit'}):'';
	$('offlineBannerMessage').textContent='離線中 · '+(time?'顯示 '+time+' 的帳本':'顯示上次同步的帳本');
	if(isOffline())$('syncStatus').textContent='離線中，正式帳本唯讀';
}
const offlineAllowed='[data-page],[data-month-step],[data-month-open],[data-travel-page],[data-manage],[data-new="tx"],[data-home-trip],[data-travel-new],[data-local-edit],[data-local-delete]';
function applyOfflineControls(){
	if(!isOffline())return;
	document.querySelectorAll('#view button,#view input[data-paid],#view input[data-bill-amount],#view [data-drag-rule]').forEach(el=>{
		if(el.matches(offlineAllowed))return;
		el.dataset.offlineDisabled='1';
		if(el.matches('button,input'))el.disabled=true;
		else{el.draggable=false;el.setAttribute('aria-disabled','true');}
	});
}
async function refreshOfflineUI(){
	const panel=document.querySelector('[data-offline-panel]'),owner=window.financeCloud.uid,offline=window.financeOffline,epoch=++offlineEpoch;
	if(!panel||!offline)return;
	try{
		const drafts=await offline.list(owner);
		if(epoch!==offlineEpoch||!panel.isConnected)return;
		panel.hidden=page!=='settings'&&!drafts.length&&!offlineNotice;
		panel.querySelector('[data-offline-state]').textContent=offlineNotice||(
			drafts.length?`${drafts.length} 筆待同步 · 不計入正式帳本`:
			isOffline()?'一般與旅遊刷卡可先存草稿。':
			offlineReady?'可離線使用 · 已自動保留上次同步的帳本':
			offlineFault?'此裝置尚未備妥，請連網重新整理。':
			mobileLedger()?'正在自動準備離線資料…':'手機連網登入後，會自動保留上次同步的帳本。');
		const button=panel.querySelector('[data-offline-sync]');
		button.hidden=!drafts.length;
		button.disabled=offlineBusy||isOffline();
		const shown=page==='tx'&&travelMode.tx?drafts.filter(d=>d.trip===travelMode.tx):drafts;
		panel.querySelector('[data-offline-drafts]').innerHTML=shown.sort((a,b)=>b.date.localeCompare(a.date)).map(d=>{
			const sum=d.kind==='card'?money(d.amount):esc(d.currency)+' '+Number(d.foreignMinor/currencyScale(d.currency)).toLocaleString('zh-TW');
			return `<div class="line"><div class="grow"><strong>${esc(d.name)}</strong><div class="muted">${esc(d.date)}${d.tripName?' · '+esc(d.tripName):''}</div></div><span class="amount">${sum}</span><button type="button" class="mini" data-local-edit="${esc(d.id)}">編輯</button><button type="button" class="mini danger" data-local-delete="${esc(d.id)}">刪除</button></div>`;
		}).join('');
		applyOfflineControls();
	}catch{if(panel.isConnected)panel.querySelector('[data-offline-state]').textContent='此裝置無法讀取離線草稿。';}
}
async function storeDraft(form,dialog,entry){
	const button=form.querySelector('[type=submit]');
	if(button.disabled)return;
	button.disabled=true;
	try{
		await window.financeOffline.saveDraft(window.financeCloud.uid,{...entry,id:entry.id||'off-'+uid()});
		offlineNotice='';dialog.close();render();
	}catch(e){alert(e?.message||'草稿未儲存，請重試。');}
	finally{button.disabled=false;}
}
function mobileLedger(){return matchMedia('(max-width: 760px), (pointer: coarse)').matches;}
async function refreshOfflineSnapshot(){
	const cloud=window.financeCloud;
	if(isOffline()||!mobileLedger()||!window.financeOffline||!cloud.isSignedIn?.(cloud.uid))return;
	cachedAt=new Date().toISOString();
	try{
		await window.financeOffline.refresh(cloud.uid,activeTripProfiles(),{time:cachedAt,data:confirmed},()=>cloud.isSignedIn(cloud.uid)&&!isOffline());
		offlineReady=true;offlineFault=false;
	}catch{offlineFault=true;}
	void refreshOfflineUI();
}
function activateOffline(){
	if(offlineMode||$('cloudMain').hidden)return;
	offlineMode=true;window.financeCloud.offline=true;
	db=structuredClone(confirmed);
	for(const dialog of [profileDialog,travelDialog,dataDialog,$('modal')])if(dialog.open)dialog.close();
	updateOfflineBanner();render();
}
function verifyLocalAccess(){
	if(!offlineMode)return;
	void window.financeOffline.state().then(state=>{
		if(state?.uid===window.financeCloud.uid)return;
		$('cloudMain').hidden=true;$('nav').hidden=true;$('cloudGate').hidden=false;
		$('view').replaceChildren();
		for(const dialog of [profileDialog,travelDialog,dataDialog,$('modal'),$('monthPicker')])if(dialog.open)dialog.close();
		$('cloudMessage').textContent='這台裝置的離線帳本已清除，請連網登入。';$('reloadCloud').hidden=false;
	}).catch(()=>{});
}
window.addEventListener('finance-cloud-committed',e=>{confirmed=structuredClone(e.detail);void refreshOfflineSnapshot();});
window.addEventListener('finance-connection-lost',activateOffline);
window.addEventListener('offline',activateOffline);
window.addEventListener('online',updateOfflineBanner);
window.addEventListener('focus',verifyLocalAccess);
window.addEventListener('finance-local-access',verifyLocalAccess);
window.addEventListener('pageshow',verifyLocalAccess);
document.addEventListener('visibilitychange',()=>{if(!document.hidden)verifyLocalAccess();});
$('offlineReconnect').onclick=()=>location.reload();

function entriesFromOfflineDrafts(drafts,uid){
	const profiles=new Map(activeTripProfiles().map(trip=>[trip.id,trip]));
	return drafts.map(d=>{
		if(d.owner!==uid||!/^off-[0-9a-f-]{36}$/.test(d.id)||!validName(d.name)||!validTravelDate(d.date))throw Error('草稿格式不正確，未同步；原草稿仍保留。');
		if(d.kind==='card'){
			if(!validMonth(d.month)||d.month<d.date.slice(0,7)||!validMoney(d.amount)||d.amount<1)throw Error('有一般刷卡草稿的金額或入帳月份不正確，未同步。');
			return {id:d.id,name:d.name,date:d.date,month:d.month,amount:d.amount,parts:1,card:'未指定'};
		}
		// The cloud transaction does the final duplicate and active-trip check against the newest ledger.
		const trip=profiles.get(d.trip);
		const entry={id:d.id,name:d.name,date:d.date,month:d.date.slice(0,7),amount:0,parts:1,card:'未指定',
			travel:{trip:d.trip,tripName:trip?.name||d.tripName,currency:d.currency,foreignMinor:d.foreignMinor,
			rate:d.currency==='TWD'?1:trip?.rate??null,category:'',posted:null,fee:0}};
		if(!validTravel(entry))throw Error('有草稿的幣別或金額不正確，未同步。');
		return entry;
	});
}
async function handleOfflineSync(){
	const cloud=window.financeCloud,owner=cloud.uid,offline=window.financeOffline;
	if(!owner||!offline||offlineBusy||isOffline())return;
	offlineBusy=true;offlineNotice='正在同步手機草稿…';void refreshOfflineUI();
	try{
		const drafts=await offline.list(owner);
		if(!drafts.length){offlineNotice='沒有待同步的草稿。';return;}
		const result=await cloud.syncOffline(owner,entriesFromOfflineDrafts(drafts,owner));
		db=result.data;confirmed=structuredClone(result.data);
		await offline.remove(owner,drafts);
		offlineNotice=`已確認同步 ${drafts.length} 筆${result.added===drafts.length?'':'（已存在的草稿未重複新增）'}。`;
		void refreshOfflineSnapshot();render();
	}catch(e){offlineNotice=e?.message||'未完成；本機草稿仍保留。';}
	finally{offlineBusy=false;void refreshOfflineUI();}
}
document.addEventListener('click',async e=>{
	const b=e.target.closest('button');if(!b||b.disabled)return;
	if(b.dataset.offlineSync)void handleOfflineSync();
	const id=b.dataset.localEdit||b.dataset.localDelete;
	if(!id||offlineBusy)return;
	try{
		const offline=window.financeOffline,owner=window.financeCloud.uid,draft=(await offline.list(owner)).find(d=>d.id===id);
		if(!draft)return;
		if(b.dataset.localEdit){if(draft.kind==='card')openForm('tx',null,draft);else openTravelForm(null,draft.trip,draft);}
		else if(confirm('刪除這筆離線草稿？')){await offline.remove(owner,[draft],isOffline());offlineNotice='';render();}
	}catch(e){alert(e?.message||'無法處理草稿，請重試。');}
});
document.addEventListener('click',e=>{
	if(isOffline()&&e.target.closest('[data-offline-disabled]')){e.preventDefault();e.stopImmediatePropagation();}
},true);

function render(generate=true){ if(generate)ensureBills(month);let sum=total(month),paid=rows(month).filter(b=>b.paid).reduce((s,b)=>s+b.amount,0),f=forecast(month),end=db.plans.filter(p=>shift(p.month,p.parts)>month).map(p=>shift(p.month,p.parts)).sort().at(-1)||month;let html='';
if(page==='home'){let list=cardRows(month),pending=rows(month).filter(b=>!b.paid).length;html=`${homeSummary(list.reduce((s,t)=>s+t.display,0),f,db.plans.filter(p=>installment(p,month)>0).length)}<div class="card"><div class="topline"><div><h2>生活繳費提醒</h2><span class="muted">${pending?`尚有 ${pending} 項未完成`:'本月無待繳項目'}</span></div><button data-page="bills">查看提醒 ›</button></div></div><div class="card"><h2>快速操作</h2><div class="grid"><button class="primary" data-new="tx">＋ 新增刷卡</button><button data-new="plans">＋ 新增分期</button></div>${homeTravelActions()}</div>${offlineBlock()}<div class="card"><div class="topline"><h2>本月近期刷卡紀錄</h2><button data-page="tx">查看全部 ›</button></div>${list.sort((a,b)=>(b.date||b.month).localeCompare(a.date||a.month)).slice(0,5).map(t=>`<div class="line"><div class="grow">${esc(t.name)}<br><span class="muted">${esc(t.date||t.month)}</span></div><span class="amount">${money(t.display)}</span></div>`).join('')||empty('本月無刷卡紀錄')}</div>`;}
if(page==='bills'){let all=rows(month),pending=all.filter(b=>!b.paid),done=all.filter(b=>b.paid);html=`${pageSummary('生活繳費提醒',pending.length+' 項待繳',`<button class="tx-add" data-manage="1">⚙ ${manageBills?'關閉管理':'項目管理'}</button>`,`<div class="summary-progress"><div class="summary-progress-label"><span>已完成 ${done.length} / ${all.length} 項</span><span>${all.length?Math.round(done.length/all.length*100):0}%</span></div>${bar(all.length?done.length/all.length*100:0)}</div>`)}<div class="card"><h3>待繳費 · ${pending.length} 項</h3>${listBills(pending)}<h3 class="group-label">已完成 · ${done.length} 項</h3>${listBills(done)}</div>${manageBills?`<div class="card"><div class="topline"><h2>週期繳費設定</h2><button class="primary" data-new="rules">＋ 新增項目</button></div><p class="muted">拖曳左側把手調整順序。</p><div id="ruleOrder">${db.rules.map(ruleRow).join('')||empty('尚未設定週期項目')}</div></div>`:''}`;}
if(page==='tx'&&travelMode.tx)html=travelPage('tx');
else if(page==='tx'){let list=cardRows(month);html=`${pageSummary('本月已刷卡金額',money(list.reduce((s,t)=>s+t.display,0)),'<button class="tx-add" data-new="tx">＋ 新增刷卡</button>',`<span>${list.length} 筆消費紀錄</span><span>含本月分期，非完整信用卡帳單</span>`)}${travelSwitcher('tx')}<section class="card tx-list"><div class="topline"><h2>刷卡明細</h2><span class="muted">共 ${list.length} 筆</span></div>${list.map(t=>`<div class="line tx-entry"><div class="grow"><strong>${esc(t.name)}</strong><div class="muted tx-date">${esc(t.date||t.month)}</div>${t.travel?travelLabel(t):''}</div><span class="amount">${money(t.display)}</span><div class="tx-actions">${action(t.source,t.id)}</div></div>`).join('')||empty('本月沒有刷卡紀錄')}${monthlyTravelPending(month)}</section>`;}
if(page==='plans'){let active=db.plans.filter(p=>p.month<=month&&shift(p.month,p.parts)>month),future=db.plans.filter(p=>p.month>month),closed=db.plans.filter(p=>shift(p.month,p.parts)<=month);let horizon=Array.from({length:121},(_,i)=>shift(month,i+1));let lower=horizon.find(m=>forecast(m)<f);html=`${pageSummary('本月分期付款',money(f),'<button class="tx-add" data-new="plans">＋ 新增分期</button>',`<div class="summary-detail"><span>下次負擔低於本月</span><strong>${lower||'—'}</strong></div><div class="summary-detail"><span>全部分期結束後</span><strong>${active.length||future.length?end:'無分期'}</strong></div>`)}<div class="card"><div class="topline"><h2>進行中的分期（${active.length}）</h2></div>${active.map(planCard).join('')||empty('本月無進行中的分期')}${future.length?`<h3 class="group-label">尚未開始（${future.length}）</h3>${future.map(planCard).join('')}`:''}<p class="muted">分期進度依首期帳單月份推算，包含畫面所選月份這一期，不代表已繳費。</p></div><div class="card"><h2>未來十二個月分期負擔</h2>${charts(Array.from({length:12},(_,i)=>[shift(month,i),forecast(shift(month,i))]))}</div><div class="card"><h2>消費模擬</h2><div class="form-grid"><div><label for="simPrice">預計金額</label><input id="simPrice" type="number" min="1" max="100000000" step="1" value="36000"></div><div><label for="simParts">分期期數</label><input id="simParts" type="number" min="2" max="120" step="1" value="12"></div><div><label for="simStart">首期月份</label><input id="simStart" type="month" value="${month}"></div></div><div id="simResult" class="sim-result"></div><p class="muted">零利率模擬，尾期補足差額，不會儲存正式紀錄。</p></div><div class="card"><details><summary>已結束的分期紀錄（${closed.length}）</summary>${closed.map(planCard).join('')||empty('沒有已結束紀錄')}</details></div>`;}
if(page==='stats')html=travelMode.stats?travelPage('stats'):renderStats(month);
if(page==='settings')html=`<section class="card hero page-summary settings-summary"><div class="page-summary-top"><h2>設定</h2><button type="button" class="tx-add settings-refresh" data-settings-refresh="1" aria-label="重新整理網頁"><svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 11a8 8 0 1 0-2.3 6M20 4v7h-7"/></svg>重新整理</button></div><div class="page-summary-main"><div class="page-summary-value">家庭記帳</div></div><div class="page-summary-footer"><span>版本 ${esc(window.financeVersion)}</span></div></section>${offlineBlock(true)}<section class="card settings-card"><h2>資料管理</h2><div class="line"><div class="grow"><strong>匯出與匯入</strong><div class="muted">備份帳本、合併匯入或完整還原</div></div><button class="primary" data-settings-backup="1">資料管理</button></div></section><section class="card settings-card"><h2>帳號與雲端</h2><div class="line"><div class="grow"><strong>Google 帳號</strong><div class="muted">${esc(window.financeCloud.account||'已登入')}</div></div><button class="danger" data-settings-logout="1">登出</button></div><div class="line"><div class="grow"><strong>雲端同步</strong><div class="muted" id="settingsSync">${esc($('syncStatus').textContent)}</div></div></div></section><section class="card settings-card"><h2>關於</h2><div class="line"><div class="grow"><strong>家庭記帳</strong><div class="muted">掌握每月支出，安心規劃生活</div></div><span class="muted">${esc(window.financeVersion)}</span></div></section>`;
if(page==='tx')html+=offlineBlock();const view=$('view');view.innerHTML=html;mountStickySummary(view);if(page==='home'||page==='settings'){const t=document.createElement('template');t.innerHTML=window.financeSms.layout(page);const summary=view.querySelector('.summary-sticky-shell,.page-summary');(page==='home'&&summary)?summary.after(t.content):view.append(t.content);window.financeSms.paint();}applyOfflineControls();void refreshOfflineUI();if(page==='plans'){for(const id of ['simPrice','simParts','simStart'])$(id).addEventListener('input',updateSimulation);updateSimulation();}const navIcons={home:"<svg viewBox='0 0 24 24' fill='currentColor' shape-rendering='crispEdges' aria-hidden='true'><rect x='11' y='2' width='2' height='2'/><rect x='8' y='4' width='8' height='2'/><rect x='5' y='6' width='14' height='2'/><rect x='3' y='8' width='18' height='2'/><rect x='5' y='10' width='3' height='10'/><rect x='16' y='10' width='3' height='10'/><rect x='8' y='18' width='8' height='2'/><rect x='10' y='13' width='4' height='5'/></svg>",bills:"<svg viewBox='0 0 24 24' fill='currentColor' shape-rendering='crispEdges' aria-hidden='true'><rect x='6' y='2' width='12' height='2'/><rect x='6' y='4' width='2' height='16'/><rect x='16' y='4' width='2' height='16'/><rect x='8' y='20' width='3' height='2'/><rect x='13' y='20' width='3' height='2'/><rect x='9' y='7' width='6' height='2'/><rect x='9' y='11' width='6' height='2'/><rect x='9' y='15' width='4' height='2'/></svg>",tx:"<svg viewBox='0 0 24 24' fill='currentColor' shape-rendering='crispEdges' aria-hidden='true'><rect x='2' y='5' width='20' height='2'/><rect x='2' y='7' width='2' height='10'/><rect x='20' y='7' width='2' height='10'/><rect x='2' y='17' width='20' height='2'/><rect x='2' y='9' width='20' height='3'/><rect x='5' y='14' width='5' height='2'/></svg>",plans:"<svg viewBox='0 0 24 24' fill='currentColor' shape-rendering='crispEdges' aria-hidden='true'><rect x='3' y='4' width='18' height='2'/><rect x='3' y='6' width='2' height='14'/><rect x='19' y='6' width='2' height='14'/><rect x='3' y='20' width='18' height='2'/><rect x='7' y='2' width='2' height='4'/><rect x='15' y='2' width='2' height='4'/><rect x='7' y='10' width='3' height='3'/><rect x='11' y='10' width='3' height='3'/><rect x='15' y='10' width='3' height='3'/><rect x='7' y='15' width='3' height='3'/><rect x='11' y='15' width='3' height='3'/></svg>",stats:"<svg viewBox='0 0 24 24' fill='currentColor' shape-rendering='crispEdges' aria-hidden='true'><rect x='3' y='20' width='18' height='2'/><rect x='4' y='14' width='3' height='6'/><rect x='9' y='10' width='3' height='10'/><rect x='14' y='6' width='3' height='14'/><rect x='19' y='3' width='3' height='17'/></svg>",settings:"<svg viewBox='0 0 24 24' fill='currentColor' shape-rendering='crispEdges' aria-hidden='true'><rect x='3' y='5' width='18' height='2'/><rect x='7' y='3' width='4' height='6'/><rect x='3' y='11' width='18' height='2'/><rect x='14' y='9' width='4' height='6'/><rect x='3' y='17' width='18' height='2'/><rect x='9' y='15' width='4' height='6'/></svg>"};$('nav').innerHTML=[['home','首頁'],['bills','繳費'],['tx','刷卡'],['plans','分期'],['stats','統計'],['settings','設定']].map(([k,t])=>`<button data-page="${k}" class="${page===k?'active':''}" aria-label="${t}"><span class="nav-icon">${navIcons[k]}</span>${t}</button>`).join('');}
function openForm(k,id,draft=null){if(isOffline()&&(k!=='tx'||id))return;localEdit=draft;if(k==='tx'&&id){const record=db.tx.find(t=>t.id===id);if(record?.travel){openTravelForm(record);return;}}kind=k;edit=id||null;$('modal').classList.toggle('tx-modal',k==='tx');let b=draft||(id?db[k].find(x=>x.id===id):{});let input=(label,name,type,value,extra='')=>`<label for="f-${name}">${label}</label><input id="f-${name}" name="${name}" type="${type}" value="${esc(value)}" required ${extra}>`;if(k==='rules'){let selected=b.months||Array.from({length:12},(_,i)=>i+1);$('formTitle').textContent=(id?'編輯':'新增')+'繳費項目';$('fields').innerHTML=input('項目名稱','name','text',b.name||'','maxlength="100"')+input('預設金額（0 為僅提醒）','amount','number',b.amount??0,'min="0" max="100000000" step="1"')+`<label for="f-color">項目背景色</label><div class="bill-color-picker"><input id="f-color" name="color" type="color" value="${billColor(b)}"><div class="bill-swatches">${['#f5f8f6','#e1f1e7','#e2edf9','#fff0d8','#f8e5e9','#ece5f8','#dff2f3','#f3e9de'].map(c=>`<button type="button" data-bill-color="${c}" style="background:${c}" aria-label="背景色 ${c}"></button>`).join('')}</div></div>`+`<label>每年提醒月份</label><div class="monthtools"><button type="button" data-months="all">每月</button><button type="button" data-months="even">雙數月</button><button type="button" data-months="odd">單數月</button><button type="button" data-months="none">清除</button></div><div class="monthchoices">${Array.from({length:12},(_,i)=>`<label><input type="checkbox" name="months" value="${i+1}" ${selected.includes(i+1)?'checked':''}>${i+1} 月</label>`).join('')}</div><div class="muted">金額不固定可填 0，收到帳單後再修改。設定變更不會覆蓋已繳或手動修改的帳單。</div>`;$('modal').showModal();return;}let fields=input('項目名稱','name','text',b.name||'','maxlength="100"')+input('金額（新台幣）','amount','number',b.amount??'',`min="${k==='bills'?0:1}" max="100000000" step="1"`)+(k==='plans'?`<label for="f-date">消費日期（選填）</label><input id="f-date" name="date" type="date" value="${esc(b.date||'')}" min="1900-01-01" max="9999-12-31">`:'')+input(k==='plans'?'首期帳單月份':'入帳月份','month','month',b.month||month)+(k==='plans'?'<p class="muted plan-form-hint">填第一期出現在信用卡帳單上的月份，不一定是消費當月。</p>':'');if(k!=='bills'){if(k==='plans')fields+=input('信用卡','card','text',b.card||'信用卡 A','maxlength="100"');if(k==='tx')fields+=input('消費日期','date','date',b.date||month+'-01');fields+=input('分期期數','parts','number',b.parts||(k==='plans'?3:1),`min="${k==='plans'?2:1}" max="120" step="1"`)}$('formTitle').textContent=(id?'編輯':'新增')+({bills:'帳單',tx:'刷卡消費',plans:'分期'}[k]);if(k==='tx'){let today=new Date();let date=b.date||(month===localMonth()?month+'-'+String(today.getDate()).padStart(2,'0'):month+'-01');let field=(label,name,type,value,extra='')=>`<div class="field">${input(label,name,type,value,extra)}</div>`;fields=field('消費名稱','name','text',b.name||'','maxlength="100" placeholder="例如：家庭用品"')+field('消費金額（NT$）','amount','number',b.amount??'','min="1" max="100000000" step="1" inputmode="numeric" placeholder="0"')+'<div class="form-grid">'+field('消費日期','date','date',date)+field('入帳月份','month','month',b.month||month)+'</div>'+((isOffline()||draft)?'<p class="muted">一次付清 · 先存草稿，連網後再同步。</p>':field('分期期數（1 為一次付清）','parts','number',b.parts||1,'min="1" max="120" step="1" inputmode="numeric"'));} $('fields').innerHTML=fields;$('modal').showModal()}
$('form').addEventListener('submit',async e=>{e.preventDefault();let d=Object.fromEntries(new FormData(e.target));d.name=d.name.trim();if(!d.name)return alert('請輸入名稱');d.amount=Number(d.amount);if(localEdit||isOffline()){if(kind!=='tx'||edit)return;if(!validName(d.name)||!validMoney(d.amount)||d.amount<1||!validTravelDate(d.date)||!validMonth(d.month)||d.month<d.date.slice(0,7))return alert('請確認名稱、金額與日期；入帳月份不能早於消費月份。');await storeDraft(e.target,$('modal'),{id:localEdit?.id,kind:'card',name:d.name,amount:d.amount,date:d.date,month:d.month});return;}if(kind==='rules'){d.months=new FormData(e.target).getAll('months').map(Number);if(!d.months.length)return alert('請至少選擇一個提醒月份');d.id=edit||uid();d.start=edit?(db.rules.find(r=>r.id===edit)?.start||localMonth()):localMonth();if(edit){let old=db.rules.find(r=>r.id===edit);db.bills=db.bills.filter(b=>b.ruleId!==edit||b.paid||b.manual||b.month<month||due(d,b.month));for(const b of db.bills){if(b.ruleId===edit&&!b.paid&&!b.manual&&b.month>=month){b.name=d.name;b.amount=d.amount;}}db.rules=db.rules.map(r=>r.id===edit?{...r,...d}:r);}else db.rules.push(d);save();$('modal').close();render();return;}if(d.parts)d.parts=Number(d.parts);let target=kind==='tx'&&d.parts>1?'plans':kind;if(target==='plans'&&d.date&&d.date.slice(0,7)>d.month){alert('首期帳單月份不能早於消費月份。');return;}let old=edit?db[kind].find(x=>x.id===edit):null;if(kind==='tx')d.card=old?.card||'未指定';d.id=edit||uid();if(old&&target===kind){for(const k of ['sourceDate','sourceSubtotal','sourceSchedule','sourcePaymentUnknown','historyThrough'])if(Object.hasOwn(old,k))d[k]=old[k];if(target==='plans'&&d.amount===old.amount&&d.parts===old.parts&&old.firstAmount!=null)d.firstAmount=old.firstAmount;}if(target==='bills'){d.paid=old?.paid||false;d.manual=true;if(old?.ruleId){d.ruleId=old.ruleId;if(old.month!==d.month)db.skipped.push(old.ruleId+':'+old.month);}}if(edit)db[kind]=db[kind].filter(x=>x.id!==edit);db[target].push(d);month=d.month;save();$('modal').close();render()});$('cancel').onclick=()=>$('modal').close();document.addEventListener('click',e=>{let b=e.target.closest('button');if(!b)return;if(b.dataset.settingsRefresh){location.reload();return;}if(b.dataset.settingsBackup){$('backup').click();return;}if(b.dataset.settingsLogout){if(confirm('確定登出？'))$('logout').click();return;}if(b.dataset.monthStep){month=shift(month,Number(b.dataset.monthStep));render();return;}if(b.dataset.monthOpen){openMonthPicker();return;}if(b.dataset.pickMonth){const year=Number($('pickYear').value);if(!Number.isInteger(year)||year<1900||year>9999){$('pickYear').reportValidity();return;}month=String(year).padStart(4,'0')+'-'+String(b.dataset.pickMonth).padStart(2,'0');$('monthPicker').close();render();return;}if(b.dataset.pickYear){const field=$('pickYear');field.value=Math.max(1900,Math.min(9999,Number(field.value||month.slice(0,4))+Number(b.dataset.pickYear)));drawMonthOptions(Number(field.value)===Number(month.slice(0,4))?Number(month.slice(5)):0);return;}if(b.id==='closeMonthPicker'){$('monthPicker').close();return;}if(b.dataset.billColor){$('f-color').value=b.dataset.billColor;return;}if(b.dataset.moveRule){const i=db.rules.findIndex(r=>r.id===b.dataset.moveRule),j=i+Number(b.dataset.direction);if(i>=0&&j>=0&&j<db.rules.length)reorderRule(db.rules[i].id,db.rules[j].id,j>i);return;}if(b.dataset.months){for(const c of $('fields').querySelectorAll('[name=months]'))c.checked=b.dataset.months==='all'||(b.dataset.months==='even'&&+c.value%2===0)||(b.dataset.months==='odd'&&+c.value%2===1);return;}if(b.dataset.manage){manageBills=!manageBills;render();}if(b.dataset.page){if(compactViewport.matches&&page!==b.dataset.page)window.scrollTo(0,0);page=b.dataset.page;manageBills=false;render()}if(b.dataset.new&&b.dataset.new!=='bills')openForm(b.dataset.new);if(b.dataset.edit){let [k,id]=b.dataset.edit.split(':');if(k!=='bills')openForm(k,id)}if(b.dataset.del){let [k,id]=b.dataset.del.split(':');if(confirm('確定刪除這筆紀錄？')){if(k==='bills'){let old=db.bills.find(x=>x.id===id);if(old?.ruleId)db.skipped.push(old.ruleId+':'+old.month);}if(k==='rules')db.bills=db.bills.filter(x=>x.ruleId!==id||x.paid||x.manual||x.month<month);db[k]=db[k].filter(x=>x.id!==id);save();render()}}if(b.id==='copyBills'){let prev=rows(shift(month,-1));if(!prev.length)return alert('上個月沒有帳單');prev.forEach(p=>{if(!rows(month).some(x=>x.name===p.name))db.bills.push({id:uid(),name:p.name,amount:0,month,paid:false})});save();render()}});document.addEventListener('change',e=>{if(isOffline())return;if(e.target.dataset.billAmount){let b=db.bills.find(x=>x.id===e.target.dataset.billAmount);let n=Number(e.target.value);if(!b||b.paid)return;if(!Number.isSafeInteger(n)||n<0||n>100000000){e.target.value=b.amount||'';alert('請輸入有效金額');return;}if(b.amount!==n){b.amount=n;b.manual=true;save();}return;}if(e.target.dataset.paid){let b=db.bills.find(x=>x.id===e.target.dataset.paid);if(b){const field=e.target.closest('.bill-entry')?.querySelector('[data-bill-amount]');if(e.target.checked&&field){const n=Number(field.value);if(!Number.isSafeInteger(n)||n<0||n>100000000){e.target.checked=false;alert('請輸入有效金額');return;}if(b.amount!==n){b.amount=n;b.manual=true;}}b.paid=e.target.checked;delete b.sourcePaymentUnknown;save();render()}}});
let draggedRule=null;
document.addEventListener('dragstart',e=>{const handle=e.target.closest('[data-drag-rule]');if(!handle||isOffline())return;draggedRule=handle.dataset.dragRule;e.dataTransfer.effectAllowed='move';e.dataTransfer.setData('text/plain',draggedRule);handle.closest('[data-rule-row]').classList.add('dragging');});
document.addEventListener('dragover',e=>{const row=e.target.closest('[data-rule-row]');if(!draggedRule||!row)return;e.preventDefault();e.dataTransfer.dropEffect='move';document.querySelectorAll('.drop-before,.drop-after').forEach(x=>x.classList.remove('drop-before','drop-after'));if(row.dataset.ruleRow!==draggedRule){const rect=row.getBoundingClientRect();row.classList.add(e.clientY>rect.top+rect.height/2?'drop-after':'drop-before');}});
document.addEventListener('drop',e=>{const row=e.target.closest('[data-rule-row]');if(!draggedRule||!row)return;e.preventDefault();const rect=row.getBoundingClientRect(),from=draggedRule;draggedRule=null;document.querySelectorAll('.dragging,.drop-before,.drop-after').forEach(x=>x.classList.remove('dragging','drop-before','drop-after'));reorderRule(from,row.dataset.ruleRow,e.clientY>rect.top+rect.height/2);});
document.addEventListener('dragend',()=>{draggedRule=null;document.querySelectorAll('.dragging,.drop-before,.drop-after').forEach(x=>x.classList.remove('dragging','drop-before','drop-after'));});
function exportLedger(value=db,prefix='finance-backup'){
	const blob=new Blob([JSON.stringify(value,null,2)],{type:'application/json'});
	const url=URL.createObjectURL(blob),a=document.createElement('a');
	a.href=url;a.download=prefix+'-'+new Date().toISOString().slice(0,10)+'.json';
	document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),3000);
}
const ledgerKeys=['bills','tx','plans','rules','skipped'];
const validId=x=>typeof x==='string'&&/^[A-Za-z0-9_-]{1,150}$/.test(x);
const validMonth=x=>typeof x==='string'&&/^\d{4}-(0[1-9]|1[0-2])$/.test(x);
const validName=x=>typeof x==='string'&&x.trim().length>0&&x.length<=500;
const validMoney=x=>Number.isSafeInteger(x)&&x>=0&&x<=100000000;
const validText=x=>typeof x==='string'&&x.length<=500;
function validateLedger(data){
	if(!data||typeof data!=='object'||Array.isArray(data)||Object.keys(data).length!==ledgerKeys.length||!ledgerKeys.every(k=>Array.isArray(data[k])))throw Error('不是有效的家庭記帳 JSON 檔案');
	if(new TextEncoder().encode(JSON.stringify(data)).length>600000)throw Error('匯入資料超過安全容量，請勿直接寫入單一帳本');
	const seen=new Set();
	for(const k of ledgerKeys.slice(0,4)){
		const ids=new Set();
		for(const x of data[k]){
			if(!x||typeof x!=='object'||Array.isArray(x)||!validId(x.id)||ids.has(x.id)||!validName(x.name)||!validMoney(x.amount))throw Error(k+' 內含無效或重複的紀錄');
			ids.add(x.id);
			if(k==='tx'&&isTripProfile(x)){if(!validTripProfile(x))throw Error('旅程設定格式不正確');continue;}
			if(k==='rules'){
				if(!validMonth(x.start)||!Array.isArray(x.months)||!x.months.length||x.months.length>12||!x.months.every(n=>Number.isInteger(n)&&n>=1&&n<=12))throw Error('週期設定格式不正確');
			}else{
				if(!validMonth(x.month))throw Error('入帳月份格式不正確');
				if(k==='bills'&&(typeof x.paid!=='boolean'||(x.ruleId!=null&&!validId(x.ruleId))))throw Error('繳費狀態格式不正確');
				if(k==='tx'||k==='plans'){
					if(!validText(x.card)||!Number.isInteger(x.parts)||x.parts>(k==='plans'?120:1)||x.parts<(k==='plans'?2:1))throw Error('刷卡或分期格式不正確');
					if(x.date!=null&&x.date!==''&&(typeof x.date!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(x.date)))throw Error('消費日期格式不正確');
					if(x.travel!=null&&(k!=='tx'||!validTravel(x)))throw Error('旅程刷卡格式不正確');
					if(x.historyThrough!=null&&!validMonth(x.historyThrough))throw Error('歷史分期月份格式不正確');
					if(x.firstAmount!=null&&(!validMoney(x.firstAmount)||x.firstAmount*(x.parts-1)>x.amount))throw Error('分期金額格式不正確');
				}
			}
		}
	}
	for(const x of data.skipped)if(typeof x!=='string'||!/^[-A-Za-z0-9_]+:\d{4}-(0[1-9]|1[0-2])$/.test(x))throw Error('略過月份設定不正確');
	return data;
}
function mergeLedger(incoming){
	const result=structuredClone(db);
	for(const k of ledgerKeys.slice(0,4)){
		const ids=new Set(result[k].map(x=>x.id));
		for(const x of incoming[k])if(!ids.has(x.id)){result[k].push(x);ids.add(x.id);}
	}
	result.skipped=[...new Set([...result.skipped,...incoming.skipped])];
	return result;
}
const dataDialog=document.createElement('dialog');
dataDialog.id='dataDialog';
dataDialog.innerHTML='<div style="padding:22px"><h2>資料管理</h2><p class="muted">備份與匯入皆使用 JSON 格式，資料僅在此裝置與你登入的私人帳本間處理。</p><div class="grid"><button type="button" class="primary" id="exportLedger">匯出備份</button><button type="button" id="importLedger">合併匯入</button></div><p class="muted">合併匯入保留既有資料，並略過相同紀錄 ID。</p><button type="button" class="danger" id="restoreLedger">完整還原（取代帳本）</button><input type="file" id="ledgerFile" accept=".json,application/json" hidden><div class="actions"><button type="button" id="closeDataDialog">關閉</button></div></div>';
document.body.append(dataDialog);
$('backup').textContent='資料管理';
$('backup').onclick=()=>dataDialog.showModal();
$('closeDataDialog').onclick=()=>dataDialog.close();
$('exportLedger').onclick=()=>exportLedger();
let importMode='merge';
function chooseLedger(mode){importMode=mode;$('ledgerFile').value='';$('ledgerFile').click();}
$('importLedger').onclick=()=>chooseLedger('merge');
$('restoreLedger').onclick=()=>chooseLedger('replace');
$('ledgerFile').onchange=async e=>{
	const file=e.target.files?.[0];if(!file||isOffline())return;
	try{
		if(file.size>2000000)throw Error('檔案太大');
		const incoming=validateLedger(JSON.parse(await file.text()));
		if(isOffline())return;
		const merged=validateLedger(importMode==='replace'?incoming:mergeLedger(incoming));
		const counts=['bills','tx','plans','rules'].map((k,i)=>['繳費','刷卡','分期','週期設定'][i]+'：'+incoming[k].length+' 筆'+(importMode==='merge'?'（新增 '+(merged[k].length-db[k].length)+' 筆）':'')).join('\n');
		const mode=importMode==='replace'?'完整還原將取代現有帳本（包含測試紀錄），並先下載舊帳本備份。':'合併匯入將保留現有帳本，並先下載舊帳本備份。';
		if(!confirm(mode+'\n\n'+counts+'\n\n確定執行？'))return;
		exportLedger(db,'finance-before-import');
		dataDialog.close();
		db=merged;save();render();
	}catch(error){alert('匯入失敗：'+error.message);}
};
const cloud=window.financeCloud;
window.financeSms.start({cloud,page:()=>page,offline:isOffline,adopt(data){confirmed=structuredClone(data);db=structuredClone(data);render(false);void refreshOfflineSnapshot();}});
updateOfflineBanner();render();void refreshOfflineSnapshot();
cloud.connectRemote?.((latest,accept)=>{
	const active=document.activeElement;
	if(document.querySelector('dialog[open],.rule-row.dragging')||
		(active?.matches('input[data-bill-amount]')&&active.value!==active.defaultValue))return false;
	accept();
	confirmed=structuredClone(latest);db=structuredClone(latest);
	render(false);void refreshOfflineSnapshot();
	return true;
});
const resumeRemote=()=>setTimeout(()=>cloud.applyRemote?.(),0);
document.addEventListener('close',resumeRemote,true);
document.addEventListener('focusout',resumeRemote);
document.addEventListener('dragend',resumeRemote);
