(() => {
	'use strict';
	const filter=String.raw`(?is)^(?!.*(?:驗證碼|驗證密碼|一次性密碼|動態密碼|授權碼|OTP|未成功|失敗|取消|退款|退刷|退貨|海外|外幣|美元|日圓|韓元|港幣|USD|JPY|KRW|HKD|EUR))(?=.*台新)(?=.*(?:網路刷卡|網路交易|消費通知|刷卡消費|刷卡通知|消費成功|刷卡成功)).+$`;
	const timePattern=String.raw`(?<![0-9])(?:[0-9]{3,4}[/.-])?[0-9]{1,2}[/.-][0-9]{1,2}[ \t]+(?:[01]?[0-9]|2[0-3]):[0-5][0-9](?::[0-5][0-9])?(?![0-9:])`;
	const moneyPattern=String.raw`(?i)(?:新[台臺]幣|NT[ \t]*\$|TWD)[ \t]*([0-9]{1,3}(?:,[0-9]{3})+|[0-9]{1,9})(?![0-9,.])`;
	const validAmount=x=>Number.isSafeInteger(x)&&x>0&&x<=100000000;
	function parseStamp(stamp,received){
		const m=String(stamp).match(/^([0-9]{3,4}[/.-])?([0-9]{1,2})[/.-]([0-9]{1,2}) ([0-9]{1,2}):([0-9]{2})(?::([0-9]{2}))?$/);
		if(!m||+m[4]>23||+m[5]>59||+(m[6]||0)>59)return null;
		const pad=x=>String(x).padStart(2,'0');
		const day=pad(+m[2])+'-'+pad(+m[3]);
		const ref=new Date(received||Date.now()), year=+new Intl.DateTimeFormat('en',{year:'numeric',timeZone:'Asia/Taipei'}).format(ref);
		const explicit=m[1]?+m[1].slice(0,-1):0;
		const years=explicit?[m[1].length===4?explicit+1911:explicit]:[year,year-1,year+1];
		const time=pad(+m[4])+':'+m[5]+(m[6]?':'+m[6]:'');
		const dates=years.map(y=>y+'-'+day).filter(d=>{
			const check=new Date(d+'T00:00:00Z');
			return /^20[0-9]{2}-/.test(d)&&Number.isFinite(+check)&&check.toISOString().slice(0,10)===d;
		}).map(date=>({date,time})).sort((a,b)=>Math.abs(Date.parse(a.date+'T12:00:00+08:00')-ref)-Math.abs(Date.parse(b.date+'T12:00:00+08:00')-ref));
		return dates[0]||null;
	}
	function parseExample(raw){
		const s=String(raw).trim().normalize('NFKC');
		const re=(pattern,global=false)=>new RegExp(pattern.replace(/^\(\?is\)|^\(\?i\)/,''),(pattern.startsWith('(?is)')?'is':pattern.startsWith('(?i)')?'i':'')+(global?'g':''));
		if(!re(filter).test(s))return null;
		const times=Array.from(s.matchAll(re(timePattern,true))), amounts=Array.from(s.matchAll(re(moneyPattern,true)));
		if(times.length!==1||amounts.length!==1)return null;
		const stamp=times[0][0].replace(/[ \t]+/g,' '), amount=Number(amounts[0][1].replaceAll(',',''));
		return parseStamp(stamp)&&validAmount(amount)?{stamp,amount}:null;
	}
	const validReview=(r,date)=>typeof r?.name==='string'&&r.name.trim().length>0&&r.name.trim().length<=100&&/^(20[0-9]{2})-(0[1-9]|1[0-2])$/.test(r.month)&&r.month>=date.slice(0,7);
	const demo='台新銀行信用卡通知：2026/12/09 10:48 網路刷卡成功，消費金額新臺幣 1,234 元。';
	const q=id=>document.getElementById(id);
	let key=null, items=[], unavailable=false, settingsNote='', notice='', running=false, ctx, dialog, reviewId;
	const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
	const amountText=x=>'NT$ '+x.toLocaleString('zh-TW');
	const layout=screen=>'<section id="smsPanel" class="card" '+(screen==='home'?'hidden':'')+'></section>';
	function template(data){
		return JSON.stringify({writes:[{update:{name:data.doc+'【簡訊雜湊】',fields:{
			key:{stringValue:data.key},amount:{integerValue:'【金額】'},stamp:{stringValue:'【刷卡時間】'},status:{stringValue:'pending'}
		}},updateTransforms:[{fieldPath:'received',setToServerValue:'REQUEST_TIME'}],currentDocument:{exists:false}}]},null,2);
	}
	function setupHtml(){
		const offline=ctx.offline();
		const info=key?ctx.cloud.smsRequest(ctx.cloud.uid,key):null;
		const button=key?'<button type="button" data-sms-action="disconnect">停止接收</button>':'<button class="primary" type="button" data-sms-action="connect">建立接收設定</button>';
		return '<div class="topline"><div class="grow"><h2>台新簡訊自動匯入</h2><p class="muted">'+(settingsNote?esc(settingsNote):offline?'請連網設定；已接收的通知不受影響。':key?'帳本已開啟接收。仍須在 iPhone 設定捷徑與個人自動化。':unavailable?'目前無法讀取接收設定，請確認雲端規則已發布，再重新整理。':'只收金額及刷卡時間，不接收簡訊原文、卡號或驗證碼。')+'</p></div>'+(offline?button.replace('<button ','<button disabled '):button)+'</div>'+
		(info&&!offline?'<details><summary>iPhone 捷徑設定（只做一次）</summary><ol>'+
		'<li>新增捷徑「台新刷卡匯入」。輸入用「捷徑輸入」（訊息文字）；如果測試時沒有傳入文字，就不要繼續。</li>'+
		'<li>用「比對文字」先套用下方「消費通知篩選」。沒有比對結果就停止，不要接收驗證碼。</li>'+
		'<li>在原始捷徑輸入上各做一次「比對文字」：使用「刷卡時間」與「金額」。每個各找到一筆才繼續。刷卡時間的連續空白改成一個空格；金額取得比對的第 1 群組後移除逗號。把這兩個結果分別設為「刷卡時間」「金額」。</li>'+
		'<li>用「產生雜湊」對捷徑輸入算 SHA-256，命名「簡訊雜湊」；雜湊值轉小寫。只送雜湊結果，不能把原文放進請求。</li>'+
		'<li>加一個「文字」動作，貼上下方 JSON，把三組【括號文字】（含括號）各換成對應捷徑變數，保留外側雙引號。接著「取得 URL 的內容」：方法 POST、標頭 Content-Type 為 application/json，要求本文選「檔案」，指定剛才的「文字」。</li>'+
		'<li>「捷徑 → 自動化 → 訊息」，指定台新消費通知的寄件人，內容條件可用通知中的固定文字，選「立即執行」，將收到的訊息文字傳給這個捷徑。第一次請先用假資料確認；在帳本按「略過」即可。</li></ol>'+
		[['接收網址',info.url],['消費通知篩選',filter],['刷卡時間',timePattern],['金額',moneyPattern],['JSON（含私人接收金鑰，請勿分享）',template(info)],['假簡訊樣本',demo]].map(([label,val],i)=>'<p><strong>'+esc(label)+'</strong> <button class="mini" type="button" data-sms-copy="smsCopy'+i+'">複製</button></p><textarea id="smsCopy'+i+'" rows="2" readonly autocapitalize="off" spellcheck="false">'+esc(val)+'</textarea>').join('')+
		'</details>':'');
	}
	function paint(){
		const panel=q('smsPanel');if(!panel)return;
		if(ctx.page()==='settings'){
			panel.hidden=false;
			panel.innerHTML=setupHtml();return;
		}
		panel.hidden=!items.length&&!notice;
		const disabled=ctx.offline()||running?' disabled':'';
		const parsed=items.map(x=>({...x,parsed:parseStamp(x.stamp,x.received)})).sort((a,b)=>b.received-a.received);
		panel.innerHTML='<div class="topline"><h2>待備註'+(parsed.length?'（'+parsed.length+'）':'')+'</h2><span class="muted">尚未計入帳本</span></div>'+
			(notice?'<p role="status">'+esc(notice)+'</p>':'')+parsed.map(x=>'<div class="line sms-row"><div class="grow"><strong>台新刷卡通知</strong><div class="muted">'+esc(x.parsed?x.parsed.date+' '+x.parsed.time:'日期格式有誤')+'</div></div>'+
			'<span class="amount">'+esc(amountText(x.amount))+'</span><button type="button" class="mini primary" data-sms-action="review" data-sms-id="'+esc(x.id)+'"'+(x.parsed?disabled:' disabled')+'>補備註</button><button type="button" class="mini" data-sms-action="discard" data-sms-id="'+esc(x.id)+'"'+disabled+'>略過</button></div>').join('');
	}
	function openReview(item){
		if(!item||ctx.offline())return;
		const stamp=parseStamp(item.stamp,item.received);
		if(!stamp)return;
		reviewId=item.id;
		dialog.innerHTML='<form id="smsReviewForm"><h2>補刷卡備註</h2><p>'+esc(amountText(item.amount)+' · '+stamp.date+' '+stamp.time)+'</p><label for="smsReviewName">買了什麼</label><input id="smsReviewName" name="name" required maxlength="100" placeholder="例如：家庭餐"><label for="smsReviewMonth">入帳月份</label><input id="smsReviewMonth" required name="month" type="month" min="'+stamp.date.slice(0,7)+'" value="'+stamp.date.slice(0,7)+'"><p class="muted">預設消費月份；可按信用卡帳單調整。</p><p role="alert" id="smsReviewError"></p><div class="actions"><button type="button" data-sms-action="cancel">取消</button><button type="submit" class="primary">確認記帳</button></div></form>';
		dialog.showModal();
	}
	async function finish(id,review){
		if(running||ctx.offline())return;
		running=true;
		const form=dialog.querySelector('form');
		if(form)form.querySelector('[type="submit"]').disabled=true;
		try{
			const result=await ctx.cloud.finishSms(ctx.cloud.uid,id,review);
			items=items.filter(x=>x.id!==id);
			if(dialog.open)dialog.close();
			if(result)ctx.adopt(result.data);
			notice=review?(result?'已記入刷卡明細。':'這筆已在其他裝置處理。'):'已略過這則通知。';
		}catch(e){
			const s=e?.message||'未完成，草稿仍保留。';
			if(dialog.open)q('smsReviewError').textContent=s;else notice=s;
		}finally{
			running=false;
			if(form)form.querySelector('[type="submit"]').disabled=false;
			paint();
		}
	}
	async function action(e){
		const b=e.target.closest('button');if(!b||b.disabled)return;
		if(b.dataset.smsCopy){const area=q(b.dataset.smsCopy);try{await navigator.clipboard.writeText(area.value);b.textContent='已複製';}catch{area.select();}return;}
		const op=b.dataset.smsAction;if(!op)return;
		if(op==='cancel'){dialog.close();return;}
		if(ctx.offline())return;
		if(op==='review')openReview(items.find(x=>x.id===b.dataset.smsId));
		if(op==='discard'&&confirm('略過這則刷卡通知？不會新增正式刷卡紀錄。'))void finish(b.dataset.smsId,null);
		if(op!=='connect'&&op!=='disconnect')return;
		if(op==='disconnect'&&!confirm('停止接收新的簡訊通知？已收到的待備註會保留。'))return;
		b.disabled=true;
		try{key=await ctx.cloud.configureSms(ctx.cloud.uid,op==='connect');settingsNote=key?'接收設定已建立。請展開下方步驟，在 iPhone 啟用。':'已停用新通知，仍可處理已收到的通知。';}
		catch(e){settingsNote='無法更新接收設定：'+(e.code==='permission-denied'?'雲端接收規則尚未開通。':e.message||'請稍後再試。');}
		paint();
	}
	function start(api){
		ctx=api;
		dialog=document.createElement('dialog');dialog.id='smsDialog';dialog.className='tx-modal';document.body.append(dialog);
		document.addEventListener('click',action);
		dialog.addEventListener('submit',e=>{
			e.preventDefault();if(e.target.id!=='smsReviewForm')return;
			const d=Object.fromEntries(new FormData(e.target));void finish(reviewId,d);
		});
		window.addEventListener('offline',()=>{if(dialog.open)dialog.close();paint();});
		window.addEventListener('finance-connection-lost',()=>{if(dialog.open)dialog.close();paint();});
		if(ctx.cloud.watchSms)ctx.cloud.watchSms(ctx.cloud.uid,x=>{key=x;paint();},x=>{items=x.filter(d=>validAmount(d.amount));paint();},()=>{unavailable=true;paint();});
		paint();
	}
	window.financeSms={parseStamp,parseExample,validAmount,validReview,layout,paint,start,filter,timePattern,moneyPattern,template,demo};
})();
