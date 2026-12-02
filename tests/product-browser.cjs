const fs=require('node:fs'),assert=require('node:assert/strict');
(async()=>{
 const port=process.env.CDP_PORT||9223;
 const tabs=await(await fetch(`http://127.0.0.1:${port}/json/list`)).json(),tab=tabs.find(t=>t.type==='page');
 const ws=new WebSocket(tab.webSocketDebuggerUrl);await new Promise(r=>ws.onopen=r);let id=0;const pending=new Map(),errors=[];
 ws.onmessage=e=>{const m=JSON.parse(e.data);if(m.id){const p=pending.get(m.id);pending.delete(m.id);m.error?p.reject(Error(m.error.message)):p.resolve(m.result);}if(m.method==='Runtime.exceptionThrown')errors.push(m.params.exceptionDetails.text);};
 const send=(method,params={})=>new Promise((resolve,reject)=>{const n=++id;pending.set(n,{resolve,reject});ws.send(JSON.stringify({id:n,method,params}));});
 const run=async expression=>{const r=await send('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});if(r.exceptionDetails)throw Error(JSON.stringify(r.exceptionDetails));return r.result.value;};
 const wait=ms=>new Promise(r=>setTimeout(r,ms));
 const click=selector=>run(`document.querySelector(${JSON.stringify(selector)}).click()`);
 const screenshot=async name=>{const r=await send('Page.captureScreenshot',{format:'png'});fs.mkdirSync('test-results',{recursive:true});fs.writeFileSync(`test-results/${name}.png`,Buffer.from(r.data,'base64'));};
 await send('Runtime.enable');await send('Page.enable');await send('Emulation.setDeviceMetricsOverride',{width:1366,height:768,deviceScaleFactor:1,mobile:false});
 await send('Page.navigate',{url:process.env.PRODUCT_URL||'http://127.0.0.1:4173/'});await wait(700);await run('localStorage.clear();location.reload()');await wait(500);

 await run(`for(const [n,v] of Object.entries({topic:'产品流程测试',pro:'甲',con:'乙'}))document.querySelector('[name='+n+']').value=v;document.querySelectorAll('.judge-name').forEach((e,i)=>e.value='评委'+i);document.querySelector('#setup-form').requestSubmit()`);
 const status=()=>run("document.querySelector('.match-status').textContent");
 assert.match(await status(),/正方.*等待选择/);
 await click('[data-mode=statement]');assert.match(await status(),/等待开始/);
 await click('[data-action=start]');assert.match(await status(),/计时中/);
 await click('[data-action=pause]');assert.match(await status(),/计时已暂停/);
 await click('#more');assert.match(await run("document.querySelector('[data-item=undo]').textContent"),/撤回：暂停正方计时/);await click('[data-item=undo]');
 await click('[data-action=start]');await click('[data-action=finish]');assert.match(await status(),/反方.*等待选择/);
 await click('[data-mode=question]');await click('[data-action=start]');await click('[data-action=finish]');assert.match(await status(),/等待评委投票/);
 for(let i=0;i<3;i++)await click(`[data-vote=pro][data-index="${i}"]`);
 assert.match(await status(),/投票已齐/);
 await click('[data-settle]');assert.match(await status(),/正在结算/);await wait(2100);assert.match(await status(),/等待下一回合/);
 await click('#more');assert.match(await run("document.querySelector('[data-item=undo]').textContent"),/确认投票/);await click('#more');
 // Preview is read-only, including history; closing it discards the draft.
 const original=await run("localStorage.getItem('hp-debate-v1')");
 await click('#more');await click('[data-item=current]');
 await run("document.querySelector('[name=pro-min]').value=2;document.querySelector('[name=pro-sec]').value=0;document.querySelector('[name=pro-sec]').dispatchEvent(new Event('input',{bubbles:true}))");
 assert.match(await run("document.querySelector('.correction-preview').textContent"),/反方 HP：.* → 680/);
 assert.equal(await run("localStorage.getItem('hp-debate-v1')"),original);
 await run("document.querySelector('.correction-preview').scrollIntoView({block:'center'})");await screenshot('product-correction');await click('[data-close]');assert.equal(await run("localStorage.getItem('hp-debate-v1')"),original);
 await click('#more');await click('[data-item=info]');await run("document.querySelector('[name=hp]').value=100;document.querySelector('[name=hp]').dispatchEvent(new Event('input',{bubbles:true}))");
 assert.match(await run("document.querySelector('.correction-preview').textContent"),/正方获胜/);
 await run("document.querySelector('#info-form').requestSubmit()");assert.match(await status(),/已结束/);assert.ok(await run("!!document.querySelector('.finish-summary [data-download-records]')"));
 assert.match(await run("document.querySelector('.backup-status').textContent"),/刷新或关闭后清除/);
 assert.equal(await run("document.querySelector('.finish-summary [data-download-records]').getBoundingClientRect().bottom<innerHeight"),true);await screenshot('product-finished');
 await run("window.productDownloads=[];const originalURL=URL.createObjectURL;URL.createObjectURL=b=>{productDownloads.push(b);return originalURL(b)}");
 await click('[data-download-records]');await click('[data-export=json]');await click('[data-export=csv]');
 assert.match(await run("document.querySelector('dialog [data-download-feedback]').textContent"),/已发起下载/);
 assert.equal(await run("(async()=>Debate.derive(DebateRecords.parse(await productDownloads[0].text(),'record.json')).winner)()"),'pro');
 assert.equal(await run("(async()=>Debate.derive(DebateRecords.parse(await productDownloads[1].text(),'record.csv')).winner)()"),'pro');
 await click('[data-close]');
 // Correcting the winning round reopens the match and removes the final download CTA.
 await click('#more');await click('[data-item=current]');await run("document.querySelector('[name=pro-min]').value=0;document.querySelector('[name=pro-sec]').value=0;document.querySelector('[name=pro-sec]').dispatchEvent(new Event('input',{bubbles:true}))");
 assert.match(await run("document.querySelector('.correction-preview').textContent"),/比赛将继续/);
 await run("document.querySelector('#edit-form').requestSubmit()");assert.match(await status(),/等待下一回合/);assert.equal(await run("!!document.querySelector('.finish-summary [data-download-records]')"),false);
 await send('Page.reload');await wait(350);await click('#resume');await click('#more');assert.match(await run("document.querySelector('[data-item=undo]').textContent"),/修改第 1 回合/);await click('[data-item=undo]');assert.match(await status(),/已结束/);
 await send('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});assert.equal(await run('document.documentElement.scrollWidth<=innerWidth'),true);await screenshot('product-finished-mobile');
 // Return to an unfinished match before checking legacy undo metadata.
 await click('#more');await click('[data-item=undo]');
 // Legacy snapshot arrays need no migration and retain working undo.
 await run("const savedProduct=JSON.parse(localStorage.getItem('hp-debate-v1'));delete savedProduct.historyLabels;localStorage.setItem('hp-debate-v1',JSON.stringify(savedProduct));location.reload()");await wait(350);await click('#resume');await click('#more');assert.match(await run("document.querySelector('[data-item=undo]').textContent"),/上一步操作/);await click('[data-item=undo]');
 // Preview explains excluded history without writing; storage failure never claims success.
 await run(`(()=>{let m=Debate.create({name:'历史纠错',topic:'测试',pro:'甲',con:'乙',judges:['评委'],hp:600,statement:360,question:300});for(let r=0;r<3;r++){for(let i=0;i<2;i++){m=Debate.apply(m,{type:'choose',mode:'statement'},0);m=Debate.apply(m,{type:'start'},0);m=Debate.apply(m,{type:'finish'},260000);}m=Debate.apply(m,{type:'vote',index:0,side:'pro'});m=Debate.apply(m,{type:'settle'});if(r<2)m=Debate.apply(m,{type:'next'});}localStorage.setItem('hp-debate-v1',JSON.stringify({match:m,history:[]}));location.reload()})()`);await wait(350);await click('#resume');
 await click('#more');await click('[data-item=info]');const beforePreview=await run("localStorage.getItem('hp-debate-v1')");
 await run("document.querySelector('[name=hp]').value=150;document.querySelector('[name=hp]').dispatchEvent(new Event('input',{bubbles:true}))");assert.match(await run("document.querySelector('.correction-preview').textContent"),/不计入结果的回合：0 → 1/);assert.equal(await run("localStorage.getItem('hp-debate-v1')"),beforePreview);
 await run("document.querySelector('[name=hp]').value='';document.querySelector('[name=hp]').dispatchEvent(new Event('input',{bubbles:true}))");assert.match(await run("document.querySelector('.correction-preview').textContent"),/修改尚不能保存/);
 await run("document.querySelector('[name=hp]').value=150;Storage.prototype.setItem=()=>{throw new DOMException('test','QuotaExceededError')};document.querySelector('#info-form').requestSubmit()");assert.ok(await run("!!document.querySelector('.save-warning')"));await click('[data-backup]');assert.match(await run("document.querySelector('#dialog .backup-status').textContent"),/尚未成功保存/);
 assert.deepEqual(errors,[]);console.log('PASS: 状态、撤回说明及旧记录兼容、只读纠错预览、结束后导出与恢复比赛、桌面及手机布局');ws.close();
})().catch(e=>{console.error(e);process.exit(1);});
