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
 await send('Page.navigate',{url:'http://127.0.0.1:4173/'});await wait(700);await run('localStorage.clear();location.reload()');await wait(500);

 await click('[data-rules]');assert.equal(await run("!!document.querySelector('.dialog-status')"),false);await click('[data-close]');
 await run(`for(const [n,v] of Object.entries({topic:'弹窗交互检查',pro:'正方',con:'反方'}))document.querySelector('[name='+n+']').value=v;document.querySelectorAll('.judge-name').forEach((e,i)=>e.value='评委'+i);document.querySelector('#setup-form').requestSubmit()`);
 await click('[data-mode=statement]');
 for(const item of ['rules','current','records','info','export','new']){
   await click('[data-action=start]');await click('#more');await click('[data-item="'+item+'"]');
   assert.equal(await run("document.querySelector('.dialog-status').textContent"),'弹窗打开期间，计时保持暂停');
   const clock=await run("document.querySelector('.clock').textContent");await wait(250);assert.equal(await run("document.querySelector('.clock').textContent"),clock);
   await click('[data-close]');assert.equal(await run("document.querySelector('[data-action=start]').textContent"),'继续');
 }
 await click('#more');assert.equal(await run("document.querySelector('#menu a').getAttribute('href')"),'https://github.com/qtsssss1110/chinesedebate-hp');await click('[data-item=rules]');await screenshot('dialog-rules-desktop');
 await send('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:false});
 const top=await run("document.querySelector('.dialog-header').getBoundingClientRect().top");await run("document.querySelector('.dialog-body').scrollTop=1000");assert.equal(await run("document.querySelector('.dialog-header').getBoundingClientRect().top"),top);assert.equal(await run("document.querySelector('.dialog-body').scrollWidth<=document.querySelector('.dialog-body').clientWidth"),true);await screenshot('dialog-rules-mobile');
 assert.deepEqual(errors,[]);console.log('PASS: 所有菜单弹窗自动暂停、统一提示、关闭后手动继续、赛前隐藏提示、GitHub 链接及手机滚动布局');ws.close();
})().catch(e=>{console.error(e);process.exit(1)});
