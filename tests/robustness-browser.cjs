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

 const seed=async(code='')=>{await run(`(()=>{let m=Debate.create({name:'可靠性测试',topic:'测试',pro:'甲',con:'乙',judges:['一'],hp:600,statement:360,question:300});${code};localStorage.setItem('hp-debate-v1',JSON.stringify({match:m,history:[]}));location.reload()})()`);await wait(300);};
 const saved=()=>run("JSON.parse(localStorage.getItem('hp-debate-v1'))");
 const key=async(key,code,windowsVirtualKeyCode)=>{await send('Input.dispatchKeyEvent',{type:'keyDown',key,code,windowsVirtualKeyCode,text:key==='Enter'?'\r':key});await send('Input.dispatchKeyEvent',{type:'keyUp',key,code,windowsVirtualKeyCode});};
 for(const code of ['m.version=999','m.rounds=[]',"m.rounds[0].speeches.pro.status='broken'"]){
   await seed(code);assert.ok(await run("!!document.querySelector('#raw-backup')"));assert.equal(await run("!!document.querySelector('#resume')"),false);
   const raw=await run("localStorage.getItem('hp-debate-v1')");await click('#recovery-new');assert.equal(await run("localStorage.getItem('hp-debate-v1')"),raw);
 }
 await seed();await run("localStorage.setItem('hp-debate-v1','{broken');location.reload()");await wait(300);
 await run("window.backupBlob=null;URL.createObjectURL=b=>{backupBlob=b;return 'blob:review'}");await click('#raw-backup');assert.equal(await run('backupBlob.text()'),'{broken');
 // Configuring a replacement never runs the old timer or loses the draft to shortcuts.
 await seed("m=Debate.apply(m,{type:'choose',mode:'statement'},0)");assert.equal(await run("document.querySelector('header strong').textContent"),'hp辩论赛制');await click('#fresh');await click('#confirm-new');assert.equal(await run("document.querySelector('header strong').textContent"),'hp辩论赛制');assert.equal(await run("document.querySelector('[name=name]').value"),'hp辩论赛制');assert.equal(await run('document.title'),'hp辩论赛制');
 await run("document.querySelector('[name=topic]').value='保留草稿';document.activeElement.blur()");await key(' ','Space',32);await key('Enter','Enter',13);
 assert.equal(await run("document.querySelector('[name=topic]').value"),'保留草稿');assert.equal((await saved()).match.rounds[0].speeches.pro.status,'ready');
 // No-op saves preserve fractions and don't create undo noise.
 await seed("m=Debate.apply(m,{type:'choose',mode:'statement'},0);m=Debate.apply(m,{type:'start'},0);m=Debate.apply(m,{type:'pause'},500)");await click('#resume');
 await click('#more');await click('[data-item=current]');await run("document.querySelector('#edit-form').requestSubmit()");assert.equal((await saved()).match.rounds[0].speeches.pro.remaining,359500);assert.equal((await saved()).history.length,0);
 await click('#more');await click('[data-item=current]');await run("document.querySelector('[name=pro-sec]').value=58;document.querySelector('#edit-form').requestSubmit()");assert.equal((await saved()).match.rounds[0].speeches.pro.remaining,358000);
 // A valid minimum-duration record can still have its information edited.
 await seed('m.config.statement=1;m.config.question=1000000');await click('#resume');await click('#more');await click('[data-item=info]');assert.equal(await run("document.querySelector('#info-form').checkValidity()"),true);await click('[data-close]');
 // Actual keyboard activation retains a useful focused control after each transition.
 await seed();await click('#resume');await run("document.querySelector('[data-mode=statement]').focus()");await key('Enter','Enter',13);
 assert.equal(await run("document.activeElement.dataset.action"),'start');await key(' ','Space',32);assert.equal(await run("document.activeElement.dataset.action"),'pause');await key(' ','Space',32);assert.equal(await run("document.activeElement.dataset.action"),'start');
 await run("document.querySelector('[data-action=finish]').focus()");await key('Enter','Enter',13);assert.equal(await run("document.activeElement.dataset.mode"),'statement');
 await key('Enter','Enter',13);await key(' ','Space',32);await click('[data-action=finish]');await run("document.querySelector('[data-vote=pro]').focus()");await key('Enter','Enter',13);assert.equal(await run("document.activeElement.dataset.vote"),'pro');
 await run("document.querySelector('[data-settle]').focus()");await key('Enter','Enter',13);await wait(2100);assert.equal(await run("document.activeElement.dataset.action"),'next');
 // Restricted storage produces persistent feedback; successful retries clear it.
 await run("window.normalSet=Storage.prototype.setItem;Storage.prototype.setItem=()=>{throw new DOMException('blocked','SecurityError')}");await click('[data-action=next]');assert.ok(await run("!!document.querySelector('.save-warning')"));await click('[data-backup]');assert.match(await run("document.querySelector('#dialog .backup-status').textContent"),/尚未成功保存/);await click('[data-close]');await run('Storage.prototype.setItem=normalSet');await click('[data-mode=statement]');assert.equal(await run("!!document.querySelector('.save-warning')"),false);
 // Maximum supported values fit narrow screens, including the timer.
 await seed("m.config.hp=1000000;m.config.statement=1000000;m=Debate.apply(m,{type:'choose',mode:'statement'},0)");await click('#resume');await send('Emulation.setDeviceMetricsOverride',{width:320,height:844,deviceScaleFactor:1,mobile:true});assert.equal(await run('document.documentElement.scrollWidth<=innerWidth'),true);await screenshot('robust-max-values');
 // Reduced-motion users get immediate settlement, not a JS animation lock.
 await send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});
 await seed("for(let i=0;i<2;i++){m=Debate.apply(m,{type:'choose',mode:'statement'},0);m=Debate.apply(m,{type:'start'},0);m=Debate.apply(m,{type:'finish'},1000);}m=Debate.apply(m,{type:'vote',index:0,side:'pro'})");await click('#resume');await click('[data-settle]');assert.equal(await run("!!document.querySelector('.damage-piece')"),false);assert.ok(await run("!!document.querySelector('[data-action=next]')"));
 await send('Emulation.setEmulatedMedia',{features:[]});
 assert.deepEqual(errors,[]);console.log('PASS: 损坏记录恢复、原始备份、设置快捷键隔离、毫秒保留、键盘焦点、存储失败、边界布局、减少动画');ws.close();
})().catch(e=>{console.error(e);process.exit(1);});
