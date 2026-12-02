(() => {
  'use strict';
  const D=Debate, $=s=>document.querySelector(s), app=$('#app'), dialog=$('#dialog'), menu=$('#menu');
  const KEY=DebateStorage.KEY, labels={pro:'正方',con:'反方'}, modes={statement:'申论',question:'质询'};
  const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  let match=null, history=[], historyLabels=[], saved=null, anim=null, noticeTimer, storageFailed=false, locallySaved=false, screen='setup', rawSaved=null, recoveryError=null;
  function setTitle(name=D.DEFAULT_NAME){
    document.querySelector('header strong').textContent=name;
    document.title=name;
  }
  function rememberFocus(){
    const element=document.activeElement;
    if(!app.contains(element)||element===app)return null;
    return {vote:element.dataset.vote,index:element.dataset.index,action:element.dataset.action,mode:element.dataset.mode};
  }
  function restoreFocus(previous){
    if(!previous||dialog.open)return;
    let target;
    if(previous.vote)target=app.querySelector(`[data-vote="${previous.vote}"][data-index="${previous.index}"]`);
    else if(previous.action)target=app.querySelector(`[data-action="${previous.action}"]`);
    else if(previous.mode)target=app.querySelector(`[data-mode="${previous.mode}"]`);
    if(!target||target.disabled)target=app.querySelector('[data-export], [data-action], [data-mode], [data-vote]:not(:disabled), [data-settle]:not(:disabled)');
    if(target)target.focus({preventScroll:true});
  }
  function recoveryScreen(){
    screen='recovery';setTitle();$('#more').hidden=true;
    app.innerHTML=`<section class="resume"><h1>无法恢复本地记录</h1><p>原始记录未被覆盖。请先下载原始备份，再导入有效记录或创建新比赛。</p><div class="controls"><button id="raw-backup" ${rawSaved===null?'disabled':''}>下载原始备份</button><button id="recovery-import">导入比赛</button><button id="recovery-new">设置新比赛</button></div><p class="subtle">设置新比赛不会立即覆盖记录；提交设置后才会替换。</p></section>`;
    $('#raw-backup').onclick=()=>{
      const url=URL.createObjectURL(new Blob([rawSaved],{type:'application/json'})),link=document.createElement('a');
      link.href=url;link.download='HP辩论-原始存储备份.json';link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
    };
    $('#recovery-import').onclick=importFile;$('#recovery-new').onclick=setup;
  }
  function healthColor(ratio){const t=Math.max(0,Math.min(1,ratio));const stops=[[218,54,54],[207,151,30],[36,151,91]],a=t<.5?stops[0]:stops[1],b=t<.5?stops[1]:stops[2],p=t<.5?t*2:(t-.5)*2;return `rgb(${a.map((n,i)=>Math.round(n+(b[i]-n)*p)).join(', ')})`;}
  function importFile(){const input=document.createElement('input');input.type='file';input.accept='.csv,.json';input.onchange=async()=>{const file=input.files[0];if(!file)return;try{if(file.size>10*1024*1024)throw Error('文件超过 10 MB，请选择比赛记录文件。');const incoming=DebateRecords.parse(await file.text(),file.name);if(dialog.open)dialog.close();openDialog('继续导入的比赛',`<p><strong>${esc(incoming.config.name)}</strong></p><p>${esc(incoming.config.topic)}</p><p class="subtle">${esc(incoming.config.pro)} / ${esc(incoming.config.con)} · ${incoming.rounds.length} 个回合<br>计时将停在导出时刻，需手动开始。${match||saved?'<br>确认后替换浏览器中的比赛；可先导出原比赛。':''}</p><div class="controls">${match||saved?'<button id="backup-before-import">导出原比赛</button>':''}<button class="primary" id="confirm-import">确认导入</button></div>`);if($('#backup-before-import'))$('#backup-before-import').onclick=()=>{exportData('json',match||D.snapshot(saved.match,Date.now()));};$('#confirm-import').onclick=()=>{match=incoming;history=[];historyLabels=[];saved=null;persist();dialog.close();render();notice('已导入比赛，计时保持停止。');};}catch(e){notice(e.message);}};input.click();}
  const time=ms=>{const sec=Math.floor(Math.max(0,ms)/1000);return `${String(Math.floor(sec/60)).padStart(2,'0')}:${String(sec%60).padStart(2,'0')}`;};
  function notice(text){$('#notice').textContent=text;$('#notice').style.display='block';clearTimeout(noticeTimer);noticeTimer=setTimeout(()=>$('#notice').style.display='none',6000);}
  function initialize(){
    match=null;history=[];historyLabels=[];saved=null;anim=null;
    rawSaved=null;recoveryError=null;storageFailed=false;locallySaved=false;
    if(dialog.open)dialog.close();
    closeMenu();clearTimeout(noticeTimer);$('#notice').style.display='none';
    try{
      rawSaved=localStorage.getItem(KEY);
      if(rawSaved)saved=DebateStorage.decode(rawSaved);
    }catch(error){recoveryError=error;}
    if(recoveryError){recoveryScreen();return;}
    if(saved&&D.derive(saved.match).winner){
      let result;
      try{result=DebateStorage.clearFinished(localStorage,rawSaved);}catch(error){result={ok:false,error};}
      if(!result.ok){cleanupScreen(result.changed);return;}
      saved=null;rawSaved=null;
    }
    locallySaved=!!saved;
    if(saved)resume();else setup();
  }
  function cleanupScreen(changed=false){
    screen='cleanup';setTitle();$('#more').hidden=true;
    app.innerHTML=`<section class="resume resume-card"><p class="error" role="alert">${changed?'记录已更新':'清除失败'}</p><div class="controls"><button class="primary" id="retry-clear">重试</button><button id="cleanup-download">下载记录</button></div></section>`;
    $('#retry-clear').onclick=initialize;
    $('#cleanup-download').onclick=()=>exportDialog(()=>saved.match);
  }
  function persist(){
    if(!match)return false;
    let result;
    try{result=DebateStorage.save(localStorage,match,history,historyLabels);}
    catch(error){result={ok:false,error,history,historyLabels};}
    history=result.history;historyLabels=result.historyLabels;
    locallySaved=result.ok;
    if(result.ok)rawSaved=result.raw;
    if(!result.ok && !storageFailed)notice('本地保存失败，请立即导出比赛记录。');
    storageFailed=!result.ok;
    return result.ok;
  }
  function commit(action){
    if(anim)return false;
    try{
      const now=Date.now(),next=D.apply(match,action,now);
      if(JSON.stringify(next)===JSON.stringify(match))return true;
      historyLabels.push(actionLabel(action));history.push(D.snapshot(match,now));
      match=next;persist();render();return true;
    }catch(error){notice(error.message);return false;}
  }
  // Labels are optional metadata beside the existing snapshots; old saves still work.
  function actionLabel(action){
    const side=labels[D.active(match)?.side]||'';
    switch(action.type){
      case 'choose': return `${side}选择${modes[action.mode]}`;
      case 'start': return `${D.active(match)?.status==='paused'?'继续':'开始'}${side}发言`;
      case 'pause': return `暂停${side}计时`;
      case 'finish': return `结束${side}发言`;
      case 'tick': return `${side}发言到时`;
      case 'restart': return `重新计时（${side}）`;
      case 'vote': return `录入${match.config.judges[action.index]}的投票`;
      case 'settle': return '确认投票';
      case 'next': return `进入第 ${match.rounds.length+1} 回合`;
      case 'edit': return `修改第 ${action.index+1} 回合`;
      case 'info': return '修改比赛信息';
      default: return '上一步操作';
    }
  }
  function matchStatus(derived,r,s){
    if(anim)return '正在结算';
    if(derived.winner)return '已结束';
    if(r.settled)return '本回合已结算 · 等待下一回合';
    if(s)return `${labels[s.side]}发言 · ${{choosing:'等待选择方式',ready:'等待开始',running:'计时中',paused:'计时已暂停'}[s.status]}`;
    return r.votes.every(Boolean)?'投票已齐 · 等待确认':'等待评委投票';
  }
  function backupMessage(){return locallySaved?'已保存在本浏览器':'尚未成功保存，请下载备份';}
  function correctionPreview(form,readAction,errorSelector){
    const box=document.createElement('div');box.className='correction-preview';box.setAttribute('role','status');
    form.querySelector('button[type="submit"],button.primary').before(box);
    const update=()=>{
      try{
        if(!form.checkValidity())throw Error('请检查必填项和数值范围。');
        const next=D.apply(match,readAction()),before=D.derive(match),after=D.derive(next);
        const changes=['pro','con'].map(side=>`${labels[side]} HP：${before.hp[side]} → ${after.hp[side]}`);
        if(before.winner&&!after.winner)changes.push('比赛将继续');
        else if(after.winner)changes.push(`比赛将于第 ${after.endRound} 回合结束，${labels[after.winner]}获胜`);
        else changes.push('比赛继续进行');
        const excluded=after.records.filter(r=>!r.counted).length,previous=before.records.filter(r=>!r.counted).length;
        if(excluded!==previous)changes.push(`不计入结果的回合：${previous} → ${excluded}（记录保留）`);
        box.textContent='保存后：'+changes.join('；');
        form.querySelector(errorSelector).textContent='';
      }catch(e){box.textContent='修改尚不能保存：'+e.message;}
    };
    form.addEventListener('input',update);form.addEventListener('change',update);update();
  }
  function closeMenu(){menu.hidden=true;$('#more').setAttribute('aria-expanded','false');}
  function openDialog(title,content){
    closeMenu();
    if(screen==='match'&&match&&D.active(match)?.status==='running')commit({type:'pause'});
    const paused=screen==='match'&&match&&!D.derive(match).winner&&D.active(match)?.status==='paused';
    dialog.innerHTML=`<div class="dialog-header"><div class="dialog-head"><h2 id="dialog-title">${title}</h2><button data-close aria-label="关闭">×</button></div>${paused?'<p class="dialog-status" id="dialog-status"><svg aria-hidden="true" viewBox="0 0 16 16"><path d="M5 3v10M11 3v10"/></svg>弹窗打开期间，计时保持暂停</p>':''}</div><div class="dialog-body">${content}</div>`;
    if(paused)dialog.setAttribute('aria-describedby','dialog-status');else dialog.removeAttribute('aria-describedby');
    dialog.showModal();dialog.querySelector('[data-close]').onclick=()=>dialog.close();
  }
  dialog.addEventListener('close',()=>{if(screen==='match'&&document.activeElement===document.body)$('#more').focus({preventScroll:true});});
  const githubURL='https://github.com/qtsssss1110/chinesedebate-hp';
  function rules(){openDialog('HP 辩论赛制',`<article class="rules">
<h3>一、基本规则</h3>
<p>正反双方各由一名辩手出战，开局各持有 <strong>800点HP（生命值）</strong>。</p>
<p>比赛以回合为单位进行。每个回合，双方各进行一次发言，随后由评委投票决定胜负。获胜方每剩余1秒发言时间，即对另一方造成1点HP伤害。</p>
<p><strong>用越短的时间赢得回合，就能造成越大的伤害。</strong> 但如果为了保留时间而过早结束发言，反而输掉回合，己方就可能受到伤害。</p>
<h3>二、比赛流程</h3><p>双方每个回合交换先后手，依次发言。</p>
<table><thead><tr><th>回合</th><th>比赛流程</th></tr></thead><tbody><tr><td>第一回合</td><td>正方 → 反方 → 投票及结算</td></tr><tr><td>第二回合</td><td>反方 → 正方 → 投票及结算</td></tr><tr><td>第三回合</td><td>正方 → 反方 → 投票及结算</td></tr><tr><td>第四回合</td><td>反方 → 正方 → 投票及结算</td></tr><tr><td>……</td><td>依此类推</td></tr></tbody></table>
<p>比赛不设回合数上限。</p>
<h3>三、发言方式</h3><p>每次获得发言权时，辩手可自由选择以下任一方式：</p>
<ul><li><strong>申论（至多6分钟）：</strong> 自由发言，不限制发言内容。</li><li><strong>质询（至多5分钟）：</strong> 由质询方主导，提问与回答共用计时。</li></ul>
<p>双方独立选择发言方式，无须提前确定，也无须与对方保持一致。辩手可随时提前结束己方申论或质询。</p>
<h3>四、投票与HP结算</h3><p>每个回合双方发言结束后，评委以以下问题为标准独立投票：</p>
<p><strong>「如果比赛至此结束，我会判哪一方获胜？」</strong></p>
<p>评委须根据截至当时的全部比赛内容判断胜负，而非仅评价当前回合的表现。每位评委必须选择一方，不得弃票或投平票。</p>
<p>获得多数票的一方赢得该回合，并对另一方造成伤害：</p>
<p><strong>伤害值 = 获胜方在本回合的剩余时间（秒）</strong></p><p>例如：</p>
<table><thead><tr><th></th><th>正方</th><th>反方</th></tr></thead><tbody><tr><th>发言方式</th><td>申论</td><td>质询</td></tr><tr><th>时间上限</th><td>6分钟</td><td>5分钟</td></tr><tr><th>实际用时</th><td>4分钟</td><td>2分钟</td></tr><tr><th>剩余时间</th><td>120秒</td><td>180秒</td></tr></tbody></table>
<ul><li>若正方获胜，反方扣除120点HP。</li><li>若反方获胜，正方扣除180点HP。</li></ul>
<p>获胜方若用尽全部时间，则不造成伤害。票数差距不影响伤害值，剩余时间不得累积至后续回合。</p>
<h3>五、主席职责与权限</h3>
<p>主席负责主持比赛、维持秩序、管理计时，并于每个回合结束后公布投票结果、伤害值及双方剩余HP。</p>
<p>主席可兼任评委，参与比赛评审及投票，其票权与其他评委相同。主席是否参与投票，应于赛前确定，并确保参与投票的评委总人数为奇数。</p>
<p>主席可视比赛进程及实际需要，适时介入、暂停比赛、邀请评委述票或点评，并在交流结束后恢复比赛。</p>
<p>主席介入及评委点评所占用的时间，不计入任何一方的发言时间。</p>
<h3>六、胜负判定</h3><p><strong>任意一方HP降至0或以下，比赛立即结束，另一方获胜。</strong></p>
<p>除主席在比赛过程中安排的点评外，评委于整场比赛结束后统一述票及点评。</p>
</article>`);}
  function helpLinks(){return `<div class="help-links"><button type="button" data-rules>赛制说明</button><span aria-hidden="true">·</span><a href="${githubURL}" target="_blank" rel="noopener noreferrer">GitHub 源代码 ↗</a></div>`;}

  function fields(c,editing=false){return `<label class="field">比赛名称<input name="name" required maxlength="80" value="${esc(c.name||D.DEFAULT_NAME)}" placeholder="输入比赛名称"></label><label class="field">辩题<input name="topic" required maxlength="300" value="${esc(c.topic)}" placeholder="输入本场辩题"></label><div class="pair"><label class="field">正方辩手<input name="pro" required maxlength="60" value="${esc(c.pro)}" placeholder="姓名"></label><label class="field">反方辩手<input name="con" required maxlength="60" value="${esc(c.con)}" placeholder="姓名"></label></div><div class="section-label">评委</div><div id="judge-inputs">${c.judges.map((name,i)=>judgeInput(name,i,editing)).join('')}</div>${editing?'':'<div class="judge-actions"><button type="button" class="judge-control" id="add-judge" aria-label="添加评委" title="添加评委">＋</button></div>'}<details><summary>更多设置</summary><div class="settings"><label class="field">初始 HP<input name="hp" type="number" min="1" max="${D.MAX_VALUE}" step="1" required value="${c.hp}"></label><label class="field">申论（分钟）<input name="statement" type="number" min="${1/60}" max="${D.MAX_VALUE/60}" step="any" required value="${c.statement/60}"></label><label class="field">质询（分钟）<input name="question" type="number" min="${1/60}" max="${D.MAX_VALUE/60}" step="any" required value="${c.question/60}"></label></div>${editing?'<p class="subtle">初始 HP 会重算全部回合；时长设置仅用于之后的方式选择，已有发言保留原上限。</p>':''}</details><p class="error" id="form-error" role="alert"></p>`;}
  function judgeInput(name,i,editing){return `<div class="judge-input"><input class="judge-name" required maxlength="60" aria-label="评委 ${i+1}" placeholder="评委 ${i+1}" value="${esc(name)}">${editing?'':'<button type="button" class="remove-judge judge-control" aria-label="删除这名评委" title="删除这名评委">−</button>'}</div>`;}
  function configFrom(form){const f=new FormData(form);return {name:f.get('name').trim(),topic:f.get('topic').trim(),pro:f.get('pro').trim(),con:f.get('con').trim(),judges:[...form.querySelectorAll('.judge-name')].map(e=>e.value.trim()),hp:Number(f.get('hp')),statement:Math.round(Number(f.get('statement'))*60),question:Math.round(Number(f.get('question'))*60)};}
  function setup(){screen='setup';setTitle();closeMenu();$('#more').hidden=true;app.innerHTML=`<section class="setup"><h1>设置比赛</h1><button class="quiet import-entry" type="button">导入 CSV / JSON 继续比赛</button><form id="setup-form">${fields({topic:'',pro:'',con:'',judges:['','',''],hp:600,statement:360,question:300})}<button class="primary wide" type="submit">开始比赛</button></form>${helpLinks()}</section>`;$('[data-rules]').onclick=rules;$('.import-entry').onclick=importFile;$('#add-judge').onclick=()=>$('#judge-inputs').insertAdjacentHTML('beforeend',judgeInput('',$('.judge-name')?document.querySelectorAll('.judge-name').length:0,false));$('#judge-inputs').onclick=e=>{if(e.target.closest('.remove-judge'))e.target.closest('.judge-input').remove();};$('#setup-form').onsubmit=e=>{e.preventDefault();try{const c=configFrom(e.target);D.validate(c);match=D.create(c);history=[];historyLabels=[];saved=null;persist();render();}catch(err){$('#form-error').textContent=err.message;}};}
  function resume(){
    screen='resume';setTitle();const previous=saved.match;
    app.innerHTML=`<section class="resume resume-card"><span class="state-badge">第 ${D.current(previous).number} 回合 · 未结束</span><h1>${esc(previous.config.name||D.DEFAULT_NAME)}</h1><p class="resume-topic">${esc(previous.config.topic)}</p><div class="resume-players"><span><small>正方</small>${esc(previous.config.pro)}</span><span aria-hidden="true">／</span><span><small>反方</small>${esc(previous.config.con)}</span></div><div class="resume-actions"><button class="primary" id="resume">继续比赛</button><button id="resume-download">下载记录</button><button id="fresh">新比赛</button></div><button class="quiet import-entry">导入比赛</button></section>`;
    $('.import-entry').onclick=importFile;
    $('#resume-download').onclick=()=>exportDialog(()=>saved.match);
    $('#resume').onclick=()=>{
      match=D.snapshot(saved.match,Date.now());history=saved.history;
      historyLabels=history.map((_,i)=>saved.historyLabels?.[i]||'上一步操作');
      persist();render();
    };
    $('#fresh').onclick=newMatch;
  }
  function speechHTML(s,r){if(s.status==='waiting')return '';if(s.status==='choosing')return `<div class="choices"><button data-mode="statement">申论 · ${match.config.statement/60}分钟</button><button data-mode="question">质询 · ${match.config.question/60}分钟</button></div>`;return `<div class="mode">${modes[s.mode]}</div><div class="clock ${s.status==='done'?'done':''}" id="clock-${s.side}">${time(D.remaining(s,Date.now()))}</div><div class="hint">${s.status==='done'?'剩余时间':s.side===r.first?'先手':'后手 · 结束后投票'}</div>${s.status==='ready'?'<button class="quiet" data-rechoose>重新选择</button>':''}`;}
  function previousVotesHTML(derived,current){
    const previous=derived.records.filter(record=>record.number<current.number&&record.settled&&record.counted&&record.result).pop();
    if(!previous)return '';
    return `<section class="previous-votes" aria-label="上轮评委投票"><p>上轮投票 · 第 ${previous.number} 回合</p><div class="previous-judges">${match.config.judges.map((name,index)=>{const side=previous.votes[index];return `<div class="previous-judge"><span class="previous-vote-marker ${side}" aria-label="${labels[side]}">${side==='pro'?'正':'反'}</span><span class="previous-judge-name">${esc(name)}</span></div>`;}).join('')}</div></section>`;
  }
  function render(){if(!match)return;screen='match';const focus=rememberFocus();setTitle(match.config.name||D.DEFAULT_NAME);$('#more').hidden=false;const derived=D.derive(match),r=D.current(match),s=D.active(match),v=D.tally(r),voting=Object.values(r.speeches).every(s=>s.status==='done');const hp=anim?anim.before:derived.hp;
    app.innerHTML=`${storageFailed?'<p class="save-warning" role="alert">本地保存失败，当前进度仅在此页面中。请立即<button type="button" data-backup>下载备份</button>。</p>':''}<h1 class="topic">${esc(match.config.topic)}</h1><section class="scoreboard" aria-label="双方生命值">${['pro','con'].map(side=>`<div><div class="player"><span class="side">${labels[side]}</span>${esc(match.config[side])}</div><div class="hp ${String(match.config.hp).length>3?'hp-long':''}"><span id="hp-${side}">${hp[side]}</span><small>HP</small></div><div class="bar"><div class="fill" id="bar-${side}" style="width:${hp[side]/match.config.hp*100}%;background:${healthColor(hp[side]/match.config.hp)}"></div></div></div>`).join('')}</section><section class="round"><div class="round-heading"><h2>第 ${r.number} 回合</h2><p class="match-status" role="status">${matchStatus(derived,r,s)}</p></div>${derived.winner&&!anim?`<section class="finish-summary"><h3 class="match-winner">${labels[derived.winner]} · ${esc(match.config[derived.winner])} 获胜</h3>${derived.endRound<r.number?`<p class="subtle">比赛于第 ${derived.endRound} 回合结束；后续记录保留，但不计入结果。</p>`:''}<div class="finish-actions"><button class="primary" data-export="csv">下载 CSV</button><button class="primary" data-export="json">下载 JSON</button><button data-new-match>新比赛</button></div><p class="backup-status">刷新或关闭后清除，请先下载。</p><p class="download-feedback" data-download-feedback role="status"></p></section>`:''}<div class="timers">${['pro','con'].map(side=>`<div class="speech" data-side="${side}">${derived.winner&&!r.speeches[side].mode?'':speechHTML(r.speeches[side],r)}</div>`).join('')}</div>${voting?`<section class="voting"><h3>评委投票</h3>${match.config.judges.map((name,i)=>`<div class="vote-row"><span>${esc(name)}</span>${['pro','con'].map(side=>`<button data-vote="${side}" data-index="${i}" aria-label="${esc(name)}投${labels[side]}" aria-pressed="${r.votes[i]===side}" class="${r.votes[i]===side?'selected':''}" ${r.settled||derived.winner?'disabled':''}>${labels[side]}</button>`).join('')}</div>`).join('')}${v?`<p class="result">${v.pro} : ${v.con} · <strong>${labels[v.winner]}${r.settled?'获胜':'领先'}</strong> · ${r.settled?'造成':'预计'} ${v.damage} HP 伤害${anim?`<br>${v.damage}秒 = ${v.damage} HP`:''}</p>`:''}</section>`:''}<div class="controls">${anim?'<span class="subtle">正在结算</span>':derived.winner?'':s?.status==='ready'?'<button class="primary" data-action="start">开始</button>':s&&['running','paused'].includes(s.status)?`<button class="primary" data-action="${s.status==='running'?'pause':'start'}">${s.status==='running'?'暂停':'继续'}</button><button data-action="finish">结束发言</button>`:voting&&!r.settled?`<button class="primary" data-settle ${v?'':'disabled'}>确认投票</button>`:r.settled?'<button class="primary" data-action="next">下一回合</button>':''}</div>${previousVotesHTML(derived,r)}</section>`;
    if(app.querySelector('[data-backup]'))app.querySelector('[data-backup]').onclick=()=>exportDialog();
    app.querySelectorAll('[data-export]').forEach(button=>button.onclick=()=>exportData(button.dataset.export));
    if(app.querySelector('[data-new-match]'))app.querySelector('[data-new-match]').onclick=newMatch;
    app.querySelectorAll('[data-mode]').forEach(b=>b.onclick=()=>commit({type:'choose',mode:b.dataset.mode}));app.querySelectorAll('[data-action]').forEach(b=>b.onclick=()=>commit({type:b.dataset.action}));app.querySelectorAll('[data-vote]').forEach(b=>b.onclick=()=>commit({type:'vote',side:b.dataset.vote,index:Number(b.dataset.index)}));const re=app.querySelector('[data-rechoose]');if(re)re.onclick=()=>{openDialog('选择发言方式',`<div class="choices">${['statement','question'].map(mode=>`<button data-change="${mode}">${modes[mode]} · ${match.config[mode]/60}分钟</button>`).join('')}</div>`);dialog.querySelectorAll('[data-change]').forEach(b=>b.onclick=()=>{commit({type:'choose',mode:b.dataset.change});dialog.close();});};if(app.querySelector('[data-settle]'))app.querySelector('[data-settle]').onclick=settle;
    restoreFocus(focus);
  }
  function settle(){if(anim||D.current(match).settled)return;const restoreAfterAnimation=app.contains(document.activeElement),before=D.derive(match).hp;if(!commit({type:'settle'}))return;if(!D.current(match).settled)return;const after=D.derive(match).hp,v=D.tally(D.current(match));if(!v.damage||matchMedia('(prefers-reduced-motion: reduce)').matches)return;anim={before,after,start:performance.now()};render();const bar=$(`#bar-${v.loser}`),parent=bar.parentElement;bar.style.width=`${after[v.loser]/match.config.hp*100}%`;parent.insertAdjacentHTML('beforeend',`<div class="damage-piece" style="left:${after[v.loser]/match.config.hp*100}%;width:${(before[v.loser]-after[v.loser])/match.config.hp*100}%"></div><span class="damage-number">−${v.damage}</span>`);const frame=now=>{if(!anim)return;const p=Math.min(1,(now-anim.start)/1600);const shown=Math.round(before[v.loser]+(after[v.loser]-before[v.loser])*(1-(1-p)**3));$(`#hp-${v.loser}`).textContent=shown;bar.style.background=healthColor(shown/match.config.hp);if(p<1)requestAnimationFrame(frame);else{anim=null;render();if(restoreAfterAnimation&&document.activeElement===document.body)restoreFocus({});}};requestAnimationFrame(frame);}
  function undo(){if(!history.length){notice('没有可以撤回的操作。');return;}const label=historyLabels.pop()||'上一步操作';match=D.snapshot(history.pop(),Date.now());persist();closeMenu();render();notice(`已撤回：${label}；计时保持暂停。`);}
  function editRound(index){if(D.active(match)?.status==='running'&&!commit({type:'pause'}))return;const r=match.rounds[index];openDialog(`修改第 ${r.number} 回合`,`<form id="edit-form">${['pro','con'].filter(side=>r.speeches[side].mode).map(side=>{const s=r.speeches[side],sec=Math.floor(D.remaining(s,Date.now())/1000);return `<div class="edit-side"><h3>${labels[side]} · ${esc(match.config[side])}</h3><select name="${side}-mode" aria-label="${labels[side]}发言方式">${Object.keys(modes).map(mode=>`<option value="${mode}" ${s.mode===mode?'selected':''}>${modes[mode]}</option>`).join('')}</select><div class="subtle">剩余时间</div><div class="time-input"><input type="number" min="0" step="1" name="${side}-min" aria-label="${labels[side]}剩余分钟" value="${Math.floor(sec/60)}" required>分<input type="number" min="0" max="59" step="1" name="${side}-sec" aria-label="${labels[side]}剩余秒数" value="${sec%60}" required>秒</div></div>`;}).join('')}${Object.values(r.speeches).every(s=>s.status==='done')?`<h3>评委投票</h3>${match.config.judges.map((name,i)=>`<label class="field">${esc(name)}<select name="vote-${i}" aria-label="${esc(name)}的投票"><option value="">尚未投票</option><option value="pro" ${r.votes[i]==='pro'?'selected':''}>正方</option><option value="con" ${r.votes[i]==='con'?'selected':''}>反方</option></select></label>`).join('')}`:''}<p class="subtle">保存后从初始 HP 重算全部回合。</p><p id="edit-error" class="error" role="alert"></p><button class="primary wide">保存修改</button></form>`);const form=$('#edit-form'),readAction=()=>{const f=new FormData(form),speeches={};for(const side of ['pro','con'])if(f.has(`${side}-mode`)){
      const original=r.speeches[side],mode=f.get(`${side}-mode`),seconds=Number(f.get(`${side}-min`))*60+Number(f.get(`${side}-sec`)),patch={};
      if(mode!==original.mode)patch.mode=mode;
      if(seconds!==Math.floor(original.remaining/1000))patch.seconds=seconds;
      if(Object.keys(patch).length)speeches[side]=patch;
    }const action={type:'edit',index,speeches};if(f.has('vote-0'))action.votes=r.votes.map((_,i)=>f.get(`vote-${i}`)||null);return action;};correctionPreview(form,readAction,'#edit-error');form.onsubmit=e=>{e.preventDefault();const action=readAction();try{D.apply(match,action);if(commit(action))dialog.close();}catch(err){$('#edit-error').textContent=err.message;}};}
  function records(){const d=D.derive(match);openDialog('比赛记录',d.records.map((r,i)=>`<article class="record ${r.counted?'':'excluded'}"><h3>第 ${r.number} 回合${r.counted?'':' · 不计入结果'}</h3><p>${labels[r.first]}先手</p>${['pro','con'].map(side=>{const s=r.speeches[side],rem=D.remaining(s,Date.now());return `<p>${labels[side]}：${s.mode?`${modes[s.mode]} · 上限 ${time(s.limit*1000)} · 用时 ${time(s.limit*1000-rem)} · 剩余 ${time(rem)}`:'尚未选择'}</p>`;}).join('')}<p>${match.config.judges.map((name,j)=>`${esc(name)}：${labels[r.votes[j]]||'未投票'}`).join('　')}</p><p>${r.settled&&r.result?`${r.result.pro} : ${r.result.con} · ${labels[r.result.winner]}获胜 · 伤害 ${r.result.damage} HP · 结算后 ${r.hp.pro} / ${r.hp.con} HP`:'尚未结算'}</p><button class="quiet" data-edit="${i}">修改本回合</button></article>`).join(''));dialog.querySelectorAll('[data-edit]').forEach(b=>b.onclick=()=>{dialog.close();editRound(Number(b.dataset.edit));});}
  function editInfo(){openDialog('修改比赛信息',`<form id="info-form">${fields(match.config,true)}<button class="primary wide">保存修改</button></form>`);const form=$('#info-form'),readAction=()=>({type:'info',config:configFrom(form)});correctionPreview(form,readAction,'#form-error');form.onsubmit=e=>{e.preventDefault();const action=readAction();try{D.apply(match,action);if(commit(action))dialog.close();}catch(err){$('#form-error').textContent=err.message;}};}
  function exportData(format,source=match){const doc=DebateRecords.documentFor(source);const content=format==='json'?JSON.stringify(doc,null,2):DebateRecords.toCSV(doc);const url=URL.createObjectURL(new Blob([content],{type:format==='json'?'application/json':'text/csv;charset=utf-8'}));const a=document.createElement('a');a.href=url;a.download=(source.config.name||'HP辩论').replace(/[\\/:*?"<>|]/g,'_')+'-'+new Date().toISOString().slice(0,10)+'.'+format;a.click();const feedback=(dialog.open?dialog:app).querySelector('[data-download-feedback]');if(feedback)feedback.textContent='已发起下载';setTimeout(()=>URL.revokeObjectURL(url),1000);closeMenu();}
  function downloadButtons(){return '<div class="download-options"><button data-export="csv">下载 CSV</button><button data-export="json">下载 JSON</button></div>';}
  function bindDownloads(container,getSource){
    container.querySelectorAll('[data-export]').forEach(button=>button.onclick=()=>exportData(button.dataset.export,getSource()));
  }
  function newMatch(){
    openDialog('新比赛',`<p>新比赛开始后将替换当前记录。</p><div class="controls new-match-actions"><button id="backup">下载记录</button><button id="cancel-new">取消</button><button class="primary" id="confirm-new">继续</button></div><div id="new-downloads" hidden>${downloadButtons()}</div><p class="download-feedback" data-download-feedback role="status"></p>`);
    $('#backup').onclick=()=>{$('#new-downloads').hidden=false;$('#new-downloads button').focus();};
    bindDownloads(dialog,()=>match||saved?.match);
    $('#cancel-new').onclick=()=>dialog.close();
    $('#confirm-new').onclick=()=>{dialog.close();setup();};
  }
  function exportDialog(getSource=()=>match||saved?.match){
    openDialog('下载记录',`${downloadButtons()}<p class="download-feedback" data-download-feedback role="status"></p>`);
    if(storageFailed)dialog.querySelector('.dialog-body').insertAdjacentHTML('afterbegin',`<p class="backup-status">${backupMessage()}</p>`);
    bindDownloads(dialog,getSource);
  }
  function restart(){const s=D.active(match);closeMenu();if(!s||!['running','paused'].includes(s.status)||D.derive(match).winner)return;commit({type:'restart'});notice(`${labels[s.side]}已恢复 ${time(s.limit*1000)}，请手动点击「开始」。`);}
  function menuItems(){const s=D.active(match), ended=D.derive(match).winner;return [
    {id:'undo',label:history.length?'撤回：'+esc(historyLabels.at(-1)||'上一步操作'):'撤回上一步',run:undo,disabled:!history.length},
    {id:'current',label:'修改当前回合',hint:'剩余时间、发言方式、评委投票',run:()=>editRound(match.rounds.length-1),disabled:!Object.values(D.current(match).speeches).some(s=>s.mode)},
    {id:'restart',label:'重新计时',hint:s&&['running','paused'].includes(s.status)&&!ended?`${labels[s.side]} · 恢复 ${time(s.limit*1000)}，等待开始`:'开始发言后可用',run:restart,disabled:!!ended||!s||!['running','paused'].includes(s.status)},
    {id:'records',label:'比赛记录与纠错',hint:'查看各回合，修改历史发言或投票',run:records},
    {id:'info',label:'修改比赛信息',run:editInfo},
    {id:'export',label:'导出比赛记录',run:()=>exportDialog()},
    {id:'new',label:'新比赛 / 导入比赛',run:()=>{openDialog('新比赛或导入','<div class="controls"><button id="new-choice">开始新比赛</button><button id="import-choice">导入 CSV / JSON</button></div>');$('#new-choice').onclick=()=>{dialog.close();newMatch();};$('#import-choice').onclick=()=>{dialog.close();importFile();};}}
    ,{id:'rules',label:'赛制说明',run:rules,separator:true}
  ];}
  $('#more').onclick=()=>{if(anim)return;menu.hidden=!menu.hidden;$('#more').setAttribute('aria-expanded',String(!menu.hidden));const items=menuItems();menu.innerHTML=items.map(item=>`${item.separator?'<hr>':''}<button data-item="${item.id}" ${item.disabled?'disabled':''}>${item.label}${item.hint?`<small>${item.hint}</small>`:''}</button>`).join('')+`<a href="${githubURL}" target="_blank" rel="noopener noreferrer">GitHub 源代码 ↗</a>`;menu.querySelector('a').onclick=closeMenu;menu.querySelectorAll('button').forEach(b=>b.onclick=()=>items.find(item=>item.id===b.dataset.item).run());};
  document.addEventListener('click',e=>{if(!e.target.closest('header'))closeMenu();});
  document.addEventListener('keydown',e=>{if(e.key==='Escape'){closeMenu();return;}if(screen!=='match'||!match||anim||dialog.open||!menu.hidden||e.repeat||e.ctrlKey||e.metaKey||e.altKey||e.target.closest('input,textarea,select,button,[contenteditable]'))return;const s=D.active(match);if(!s||D.derive(match).winner)return;if(e.code==='Space'&&['ready','paused','running'].includes(s.status)){e.preventDefault();commit({type:s.status==='running'?'pause':'start'});}if(e.key==='Enter'&&['running','paused'].includes(s.status)){e.preventDefault();commit({type:'finish'});}});
  setInterval(()=>{if(screen!=='match'||!match||anim)return;const s=D.active(match);if(s?.status==='running'&&!D.derive(match).winner){const value=D.remaining(s,Date.now()),el=$(`#clock-${s.side}`);if(el)el.textContent=time(value);if(value<=0)commit({type:'tick'});}},100);
  // pagehide is best-effort. initialize() also clears completed records after an abrupt close.
  window.addEventListener('pagehide',()=>{
    const previous=match||saved?.match;
    if(previous&&D.derive(previous).winner){
      try{DebateStorage.clearFinished(localStorage,rawSaved);}catch{/* Retry at next startup. */}
    }
  });
  window.addEventListener('pageshow',event=>{
    const previous=match||saved?.match;
    if(event.persisted&&previous&&D.derive(previous).winner)initialize();
  });
  initialize();
})();
