const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),D=require('../src/engine.js'),R=require('../src/records.js');
(async()=>{
 const tabs=await(await fetch(`http://127.0.0.1:${process.env.CDP_PORT||9223}/json/list`)).json(),ws=new WebSocket(tabs.find(t=>t.type==='page').webSocketDebuggerUrl);await new Promise(r=>ws.onopen=r);let id=0;const pending=new Map(),errors=[];
 ws.onmessage=e=>{const m=JSON.parse(e.data);if(m.id){pending.get(m.id)(m.result);pending.delete(m.id);}if(m.method==='Runtime.exceptionThrown')errors.push(m.params.exceptionDetails.text);};
 const send=(method,params={})=>new Promise(resolve=>{const n=++id;pending.set(n,resolve);ws.send(JSON.stringify({id:n,method,params}));});
 const run=async expression=>{const r=await send('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});if(r.exceptionDetails)throw Error(JSON.stringify(r.exceptionDetails));return r.result.value;},wait=ms=>new Promise(r=>setTimeout(r,ms)),click=selector=>run(`document.querySelector(${JSON.stringify(selector)}).click()`);
 await send('Runtime.enable');await send('Page.enable');await send('Emulation.setDeviceMetricsOverride',{width:1366,height:768,deviceScaleFactor:1,mobile:false});await send('Page.navigate',{url:'file:///'+path.resolve('dist/HP辩论-离线版.html').replaceAll('\\','/')});await wait(400);await run('localStorage.clear();location.reload()');await wait(400);
 assert.ok(await run("!!document.querySelector('.import-entry')"));
 await run(`for(const [k,v] of Object.entries({name:'冬季邀请赛',topic:'科技是否让生活更美好',pro:'甲',con:'乙'}))document.querySelector('[name='+k+']').value=v;document.querySelectorAll('.judge-name').forEach((e,i)=>e.value='评委'+i);document.querySelector('#setup-form').requestSubmit()`);
 assert.equal(await run("document.querySelector('header strong').textContent"),'冬季邀请赛');
 await click('[data-mode=statement]');await click('[data-action=start]');await wait(1100);await click('[data-action=finish]');await click('[data-mode=question]');await click('[data-action=start]');await click('[data-action=finish]');
 for(let i=0;i<3;i++)await click(`[data-vote=pro][data-index="${i}"]`);await click('[data-settle]');await wait(1800);
 const health=await run("({color:getComputedStyle(document.querySelector('#bar-con')).backgroundColor,width:document.querySelector('.bar').getBoundingClientRect().width,height:document.querySelector('.bar').getBoundingClientRect().height})");assert.notEqual(health.color,'rgb(36, 151, 91)');assert.ok(health.width>400);assert.equal(health.height,16);
 await click('[data-action=next]');await click('[data-mode=question]');await click('[data-action=start]');await wait(200);
 await run('window.blobs=[];URL.createObjectURL=b=>{window.blobs.push(b);return "blob:unused"}');
 await click('#more');await click('[data-item=export]');await click('[data-export=json]');await click('[data-export=csv]');await click('[data-close]');
 const json=await run('blobs[0].text()'),csv=await run('blobs[1].text()'),expected=R.parse(json,'a.json');assert.equal(JSON.parse(json).回合.length,2);
 async function upload(text,name,fromHome=false){
   await run(`HTMLInputElement.prototype.click=function(){if(this.type==='file')window.fileInput=this;};window.importText=${JSON.stringify(text)};window.importName=${JSON.stringify(name)};`);
   if(fromHome)await click('.import-entry');else{await click('#more');await click('[data-item=new]');await click('#import-choice');}
   await run(`var dt=new DataTransfer();dt.items.add(new File([window.importText],window.importName,{type:'text/plain'}));window.fileInput.files=dt.files;window.fileInput.dispatchEvent(new Event('change'));`);await wait(200);
 }
 for(const [text,name] of [[csv,'恢复.csv'],[json,'恢复.json']]){
   await upload(text,name);assert.ok(await run("!!document.querySelector('#confirm-import')"));await click('#confirm-import');
   assert.deepEqual(await run("JSON.parse(localStorage.getItem('hp-debate-v1')).match"),expected);
   assert.equal(await run("document.querySelector('[data-action=start]').textContent"),'继续');await click('[data-action=start]');await click('[data-action=pause]');
 }
 const old=process.env.LEGACY_JSON?fs.readFileSync(process.env.LEGACY_JSON,'utf8'):JSON.stringify({match:expected,results:D.derive(expected)});await upload(old,'旧版.json');await click('#confirm-import');assert.deepEqual(await run("JSON.parse(localStorage.getItem('hp-debate-v1')).match"),R.parse(old,'old.json'));
 const prior=await run("localStorage.getItem('hp-debate-v1')");await upload('{broken','坏文件.json');assert.equal(await run("localStorage.getItem('hp-debate-v1')"),prior);
 await send('Page.reload');await wait(400);assert.ok(await run("!!document.querySelector('#resume') && !!document.querySelector('#fresh') && !!document.querySelector('.import-entry')"));
 await upload(json,'首页恢复.json',true);await click('#confirm-import');assert.equal(await run('document.title'),'冬季邀请赛');
 const shot=await send('Page.captureScreenshot',{format:'png'});fs.writeFileSync('test-results/roundtrip.png',Buffer.from(shot.data,'base64'));
 assert.deepEqual(errors,[]);console.log('PASS: 设置比赛名、低血量变色、宽血条、CSV/JSON真实文件导入确认、恢复后继续、旧JSON兼容、错误文件不覆盖、首页三种入口。');ws.close();
})().catch(e=>{console.error(e);process.exit(1);});
