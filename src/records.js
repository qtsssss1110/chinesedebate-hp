(function(root){
  'use strict';
  const D=typeof module!=='undefined'?require('./engine.js'):root.Debate;
  const sides={pro:'正方',con:'反方'}, modes={statement:'申论',question:'质询'}, states={waiting:'未轮到',choosing:'待选择',ready:'待开始',running:'计时中',paused:'已暂停',done:'已完成'};
  const key=(map,value)=>Object.keys(map).find(k=>map[k]===value);
  function validateMatch(input, {preserveRunning = false} = {}){
    if(!input || typeof input !== 'object' || Array.isArray(input))throw Error('比赛记录格式不完整。');
    const m=D.clone(input);D.validate(m.config);
    if(m.version!==1||!Array.isArray(m.rounds)||!m.rounds.length)throw Error('比赛记录格式不完整。');
    m.config.name=String(m.config.name||D.DEFAULT_NAME);
    m.rounds.forEach((r,i)=>{
      if(!r||r.number!==i+1||r.first!==(i%2?'con':'pro')||typeof r.settled!=='boolean'||!Array.isArray(r.votes)||r.votes.length!==m.config.judges.length||r.votes.some(v=>v!==null&&!['pro','con'].includes(v)))throw Error('回合顺序或评委投票无效。');
      for(const side of ['pro','con']){
        const s=r.speeches?.[side];if(!s||s.side!==side||!Object.hasOwn(states,s.status))throw Error('发言状态无效。');
        if(!Number.isFinite(s.remaining)||s.remaining<0||!Number.isSafeInteger(s.limit)||s.limit<0||s.limit>D.MAX_VALUE||s.remaining>s.limit*1000)throw Error('剩余时间超出范围。');
        if(['waiting','choosing'].includes(s.status)){if(s.mode!==null||s.limit!==0||s.remaining!==0)throw Error('未选择的发言含有计时数据。');}
        else if(!Object.hasOwn(modes,s.mode)||s.limit===0)throw Error('发言方式或时间上限无效。');
        // Exported time is a frozen snapshot, never subtract time spent in a file.
        if(s.status==='running' && preserveRunning){
          if(!Number.isFinite(s.deadline) || s.deadline < 0)throw Error('计时截止时间无效。');
        }else{if(s.status==='running')s.status='paused';s.deadline=null;}
      }
      const a=r.speeches[r.first],b=r.speeches[D.other(r.first)];
      if(a.status==='waiting'||(a.status!=='done'&&b.status!=='waiting')||(a.status==='done'&&b.status==='waiting'))throw Error('发言顺序与状态不一致。');
      if(r.votes.some(Boolean)&&(a.status!=='done'||b.status!=='done'))throw Error('未完成发言的回合不能含有投票。');
      if(r.settled&&(a.status!=='done'||b.status!=='done'||r.votes.includes(null)))throw Error('已结算回合缺少发言或投票。');
      if(i<m.rounds.length-1&&!r.settled)throw Error('历史回合尚未结算。');
    });return m;
  }
  function documentFor(match,now=Date.now()){
    const m=D.snapshot(match,now),c=m.config,d=D.derive(m);
    const speech=s=>({'方式':modes[s.mode]||'未选择','状态':states[s.status],'上限秒':s.limit,'已用秒':(s.limit*1000-s.remaining)/1000,'剩余秒':s.remaining/1000});
    return {'格式':'HP辩论比赛记录','版本':2,'导出时间':new Date(now).toISOString(),'比赛':{'名称':c.name||D.DEFAULT_NAME,'辩题':c.topic,'正方':c.pro,'反方':c.con,'评委':c.judges,'初始HP':c.hp,'申论秒':c.statement,'质询秒':c.question},'回合':d.records.map(r=>({'回合':r.number,'先手':sides[r.first],'正方发言':speech(r.speeches.pro),'反方发言':speech(r.speeches.con),'评委投票':r.votes.map((v,i)=>({'评委':c.judges[i],'投票':sides[v]||'未投票'})),'已结算':r.settled,'计入结果':r.counted,'正方票数':r.result?.pro??null,'反方票数':r.result?.con??null,'获胜方':r.settled?sides[r.result.winner]:null,'伤害HP':r.settled?r.result.damage:null,'正方HP':r.hp.pro,'反方HP':r.hp.con}))};
  }
  function fromDocument(doc){
    if(!doc || typeof doc !== 'object' || Array.isArray(doc))throw Error('比赛记录格式无效。');
    if(doc.match)return validateMatch(doc.match); // Previous JSON exports duplicated derived results; ignore them.
    if(doc.格式!=='HP辩论比赛记录'||doc.版本!==2||!Array.isArray(doc.回合))throw Error('不支持的记录格式。请使用本应用导出的 JSON 或新版 CSV。');
    const c=doc.比赛;if(!c||!Array.isArray(c.评委))throw Error('缺少比赛信息。');
    const speech=(s,side)=>{if(!s||typeof s.上限秒!=='number'||typeof s.剩余秒!=='number')throw Error('缺少发言记录或时间格式无效。');return {side,mode:s.方式==='未选择'?null:key(modes,s.方式),status:key(states,s.状态),limit:s.上限秒,remaining:s.剩余秒*1000,deadline:null};};
    return validateMatch({version:1,config:{name:c.名称,topic:c.辩题,pro:c.正方,con:c.反方,judges:c.评委,hp:c.初始HP,statement:c.申论秒,question:c.质询秒},rounds:doc.回合.map(r=>{
      if(!r||!Array.isArray(r.评委投票)||r.评委投票.length!==c.评委.length||r.评委投票.some((v,i)=>!v||v.评委!==c.评委[i]))throw Error('评委名单与投票不匹配。');
      return {number:r.回合,first:key(sides,r.先手),speeches:{pro:speech(r.正方发言,'pro'),con:speech(r.反方发言,'con')},votes:r.评委投票.map(v=>v.投票==='未投票'?null:key(sides,v.投票)),settled:r.已结算};
    })});
  }
  function csvCell(value){let s=String(value??'');if(/^[=+\-@\t\r']/.test(s))s="'"+s;return '"'+s.replace(/"/g,'""')+'"';}
  const csvHeader=judges=>['回合','先手','正方方式','正方状态','正方上限秒','正方已用秒','正方剩余秒','反方方式','反方状态','反方上限秒','反方已用秒','反方剩余秒',...judges.map((n,i)=>`评委${i+1}：${n}`),'已结算','计入结果','正方票数','反方票数','获胜方','伤害HP','正方HP','反方HP'];
  function toCSV(doc){const c=doc.比赛,rows=[['HP辩论比赛记录','2'],['导出时间',doc.导出时间],...['名称','辩题','正方','反方','初始HP','申论秒','质询秒'].map(k=>[k,c[k]]),['评委',...c.评委],[]];
    rows.push(csvHeader(c.评委));
    for(const r of doc.回合){const a=r.正方发言,b=r.反方发言;rows.push([r.回合,r.先手,a.方式,a.状态,a.上限秒,a.已用秒,a.剩余秒,b.方式,b.状态,b.上限秒,b.已用秒,b.剩余秒,...r.评委投票.map(v=>v.投票),r.已结算?'是':'否',r.计入结果?'是':'否',r.正方票数,r.反方票数,r.获胜方,r.伤害HP,r.正方HP,r.反方HP]);}
    return '\ufeff'+rows.map(r=>r.map(csvCell).join(',')).join('\r\n');
  }
  function parseCSV(text){
    const rows=[];let row=[],cell='',quoted=false,closed=false;
    text=text.replace(/^\uFEFF/,'');
    const pushCell=()=>{row.push(cell);cell='';closed=false;};
    for(let i=0;i<text.length;i++){
      const ch=text[i];
      if(quoted){
        if(ch==='"' && text[i+1]==='"'){cell+='"';i++;}
        else if(ch==='"'){quoted=false;closed=true;}
        else cell+=ch;
      }else if(ch===',' || ch==='\n' || ch==='\r'){
        pushCell();
        if(ch!==','){rows.push(row);row=[];if(ch==='\r' && text[i+1]==='\n')i++;}
      }else if(ch==='"' && !cell && !closed){quoted=true;}
      else{if(closed || ch==='"')throw Error('CSV 引号位置无效。');cell+=ch;}
    }
    if(quoted)throw Error('CSV 引号不完整。');
    if(cell || row.length || closed){pushCell();rows.push(row);}
    return rows.map(r=>r.map(c=>/^'[=+\-@\t\r']/.test(c)?c.slice(1):c));
  }
  function fromCSV(text){
    const rows=parseCSV(text);
    if(rows[0]?.[0]!=='HP辩论比赛记录'||rows[0][1]!=='2') {
      throw Error('旧版 CSV 缺少恢复所需的发言状态。请改用之前导出的 JSON，或新版 CSV。');
    }
    const at=rows.findIndex(r=>r[0]==='回合');
    if(at<0)throw Error('CSV 缺少回合表。');
    const metadata=rows.slice(1,at).filter(r=>r.length>1);
    if(new Set(metadata.map(r=>r[0])).size!==metadata.length)throw Error('CSV 比赛设置存在重复字段。');
    const meta=Object.fromEntries(metadata.map(r=>[r[0],r.slice(1)]));
    const get=k=>meta[k]?.[0],judges=meta.评委;
    if(!judges)throw Error('CSV 缺少评委名单。');
    // The importer uses positional values, so a changed header must never be accepted silently.
    const expected=csvHeader(judges);
    if(rows[at].length!==expected.length || rows[at].some((value,i)=>value!==expected[i])) {
      throw Error('CSV 列标题或顺序已更改，请使用原始导出文件。');
    }
    const num=value=>{
      if(value==null||value.trim()===''||!Number.isFinite(Number(value)))throw Error('CSV 数字无效。');
      return Number(value);
    };
    const doc={
      '格式':'HP辩论比赛记录','版本':2,
      '比赛':{名称:get('名称'),辩题:get('辩题'),正方:get('正方'),反方:get('反方'),评委:judges,
        初始HP:num(get('初始HP')),申论秒:num(get('申论秒')),质询秒:num(get('质询秒'))},
      '回合':[]
    };
    for(const row of rows.slice(at+1).filter(r=>r.some(Boolean))){
      if(row.length!==expected.length)throw Error('CSV 回合列数不完整。');
      const speech=i=>({'方式':row[i],'状态':row[i+1],'上限秒':num(row[i+2]),'剩余秒':num(row[i+4])});
      const flag=row[12+judges.length];
      if(!['是','否'].includes(flag))throw Error('CSV 结算状态无效。');
      doc.回合.push({
        '回合':num(row[0]),'先手':row[1],'正方发言':speech(2),'反方发言':speech(7),
        '评委投票':judges.map((name,i)=>({评委:name,投票:row[12+i]})),'已结算':flag==='是'
      });
    }
    return fromDocument(doc);
  }
  function parse(text,filename){try{return /\.csv$/i.test(filename)?fromCSV(text):fromDocument(JSON.parse(text.replace(/^\uFEFF/,'')));}catch(e){throw Error('无法导入：'+e.message);}}
  const api={documentFor,toCSV,parse,validateMatch};if(typeof module!=='undefined')module.exports=api;else root.DebateRecords=api;
})(typeof globalThis!=='undefined'?globalThis:this);
