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

 const url=process.env.PRODUCT_URL||'http://127.0.0.1:4173/';
 const seed=async(extra='')=>{await run(`(()=>{let m=Debate.create({name:'周末友谊赛',topic:'科技是否让生活更美好',pro:'林知远',con:'陈亦宁',judges:['一'],hp:100,statement:360,question:300});${extra};localStorage.setItem('hp-debate-v1',JSON.stringify({match:m,history:[]}));location.reload()})()`);await wait(300);};
 const prepare="for(let i=0;i<2;i++){m=Debate.apply(m,{type:'choose',mode:'statement'},0);m=Debate.apply(m,{type:'start'},0);m=Debate.apply(m,{type:'finish'},1000);}m=Debate.apply(m,{type:'vote',index:0,side:'pro'});";
 const capture=()=>run("window.downloads=[];window.createURL=URL.createObjectURL;URL.createObjectURL=b=>{downloads.push(b);return createURL(b)}");
 const finish=async()=>{await seed(prepare);await click('#resume');await click('[data-settle]');};
 await send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});
 await seed("m=Debate.apply(m,{type:'choose',mode:'statement'},0);m=Debate.apply(m,{type:'start'},0);m=Debate.apply(m,{type:'pause'},500);");
 assert.match(await run("document.querySelector('.resume-card').textContent"),/第 1 回合 · 未结束/);
 assert.equal(await run("document.querySelector('.resume-card h1').textContent"),'周末友谊赛');
 const raw=await run("localStorage.getItem('hp-debate-v1')");await screenshot('lifecycle-resume');await capture();await click('#resume-download');await click('[data-export=csv]');await click('[data-export=json]');
 assert.equal(await run("localStorage.getItem('hp-debate-v1')"),raw);
 assert.equal(await run("(async()=>DebateRecords.parse(await downloads[1].text(),'x.json').rounds[0].speeches.pro.remaining)()"),359500);
 assert.equal(await run("document.querySelector('[data-download-feedback]').textContent"),'已发起下载');await click('[data-close]');
 await click('#fresh');await click('#backup');await click('[data-export=json]');await click('#cancel-new');assert.ok(await run("!!document.querySelector('#resume')"));assert.equal(await run("localStorage.getItem('hp-debate-v1')"),raw);
 await click('#fresh');await click('#confirm-new');assert.equal(await run("localStorage.getItem('hp-debate-v1')"),raw);await send('Page.reload');await wait(300);assert.ok(await run("!!document.querySelector('#resume')"));
 await send('Page.navigate',{url:'about:blank'});await send('Page.navigate',{url});await wait(300);assert.ok(await run("!!document.querySelector('#resume')"));await click('#resume');assert.equal(await run("document.querySelector('[data-action=start]').textContent"),'继续');
 // Submitting replacement settings is the only step that replaces unfinished data.
 await click('#more');await click('[data-item=new]');await click('#new-choice');await click('#confirm-new');await run("document.querySelector('[name=topic]').value='新比赛';document.querySelector('[name=pro]').value='甲';document.querySelector('[name=con]').value='乙';document.querySelectorAll('.judge-name').forEach((e,i)=>e.value='评委'+i);document.querySelector('#setup-form').requestSubmit()");assert.equal(await run("JSON.parse(localStorage.getItem('hp-debate-v1')).match.config.topic"),'新比赛');
 // A finished match offers direct downloads; downloads neither delete nor reopen it.
 await finish();await capture();await click('[data-download-records]');await click('[data-export=csv]');await click('[data-export=json]');await click('[data-close]');
 for(const [i,extension] of [[0,'csv'],[1,'json']])assert.equal(await run(`(async()=>Debate.derive(DebateRecords.parse(await downloads[${i}].text(),'x.${extension}')).winner)()`),'pro');
 assert.ok(await run("!!localStorage.getItem('hp-debate-v1')"));assert.equal(await run("document.querySelector('.backup-status').textContent"),'刷新或关闭后清除，请先下载。');await screenshot('lifecycle-finished');
 await send('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});assert.equal(await run('document.documentElement.scrollWidth<=innerWidth'),true);await screenshot('lifecycle-finished-mobile');
 await send('Page.reload');await wait(300);assert.ok(await run("!!document.querySelector('#setup-form')"));assert.equal(await run("localStorage.getItem('hp-debate-v1')"),null);
 // Closing/navigating away works even without downloading.
 await finish();await send('Page.navigate',{url:'about:blank'});await send('Page.navigate',{url});await wait(300);assert.ok(await run("!!document.querySelector('#setup-form')"));
 // Orphaned completed data simulates a browser crash where pagehide never ran.
 await seed(prepare+"m=Debate.apply(m,{type:'settle'});");assert.ok(await run("!!document.querySelector('#setup-form')"));assert.equal(await run("localStorage.getItem('hp-debate-v1')"),null);
 // Corrected matches remain recoverable.
 await finish();await click('#more');await click('[data-item=info]');await run("document.querySelector('[name=hp]').value=600;document.querySelector('#info-form').requestSubmit()");await send('Page.reload');await wait(300);assert.ok(await run("!!document.querySelector('#resume')"));
 // A blocked delete is visible, can be retried, and never claims success.
 const hook=await send('Page.addScriptToEvaluateOnNewDocument',{source:"window.originalRemove=Storage.prototype.removeItem;Storage.prototype.removeItem=()=>{throw new DOMException('blocked','SecurityError')}"});
 await seed(prepare+"m=Debate.apply(m,{type:'settle'});");assert.equal(await run("document.querySelector('[role=alert]').textContent"),'清除失败');assert.ok(await run("!!localStorage.getItem('hp-debate-v1')"));
 await click('#cleanup-download');assert.ok(await run("!!document.querySelector('[data-export=json]')"));await click('[data-close]');await run('Storage.prototype.removeItem=originalRemove');await click('#retry-clear');assert.ok(await run("!!document.querySelector('#setup-form')"));assert.equal(await run("localStorage.getItem('hp-debate-v1')"),null);await send('Page.removeScriptToEvaluateOnNewDocument',{identifier:hook.identifier});
 // Returning from bfcache must not resurrect a discarded finished screen.
 await finish();await run("window.dispatchEvent(new PageTransitionEvent('pagehide',{persisted:true}));window.dispatchEvent(new PageTransitionEvent('pageshow',{persisted:true}))");assert.ok(await run("!!document.querySelector('#setup-form')"));
 await seed();await screenshot('lifecycle-resume-mobile');await send('Emulation.setEmulatedMedia',{features:[]});
 assert.deepEqual(errors,[]);console.log('PASS: 未完成恢复与下载、替换确认、结束后下载/刷新/关闭清除、补偿清理、纠错恢复、清理失败重试、bfcache');ws.close();
})().catch(e=>{console.error(e);process.exit(1);});
