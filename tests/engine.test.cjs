const {test}=require('node:test'),assert=require('node:assert/strict'),D=require('../src/engine.js');
const config={topic:'测试辩题',pro:'甲',con:'乙',judges:['一','二','三'],hp:600,statement:360,question:300};
test('重新计时恢复完整时长，等待手动开始',()=>{let m=D.create(config);assert.throws(()=>D.apply(m,{type:'restart'},0));m=D.apply(m,{type:'choose',mode:'statement'},0);m=D.apply(m,{type:'start'},0);m=D.apply(m,{type:'restart'},60000);assert.equal(D.active(m).status,'ready');assert.equal(D.active(m).deadline,null);assert.equal(D.remaining(D.active(m),999999),360000);m=D.apply(m,{type:'start'},1000000);assert.equal(D.remaining(D.active(m),1005000),355000);});
function speech(m,mode,seconds){m=D.apply(m,{type:'choose',mode},0);m=D.apply(m,{type:'start'},0);return D.apply(m,{type:'finish'},(m.config[mode]-seconds)*1000);}
function settle(m,side){for(let index=0;index<3;index++)m=D.apply(m,{type:'vote',side,index});return D.apply(m,{type:'settle'});}
test('设置必填、奇数评委及数值约束',()=>{assert.throws(()=>D.create({...config,judges:['一','二']}));assert.throws(()=>D.create({...config,topic:''}));assert.throws(()=>D.create({...config,hp:NaN}));});
test('发言顺序、独立选择、暂停及真实时间差',()=>{let m=D.create(config);assert.equal(D.active(m).side,'pro');assert.throws(()=>D.apply(m,{type:'start'}));m=D.apply(m,{type:'choose',mode:'statement'},0);assert.equal(D.active(m).status,'ready');m=D.apply(m,{type:'start'},1000);assert.throws(()=>D.apply(m,{type:'start'},1001));m=D.apply(m,{type:'pause'},61500);assert.equal(D.active(m).remaining,299500);m=D.apply(m,{type:'start'},100000);m=D.apply(m,{type:'finish'},101000);assert.equal(m.rounds[0].speeches.pro.remaining,298500);assert.equal(D.active(m).side,'con');assert.equal(D.active(m).mode,null);});
test('超时自动推进，不自动开始后手',()=>{let m=D.create(config);m=D.apply(m,{type:'choose',mode:'question'},0);m=D.apply(m,{type:'start'},0);m=D.apply(m,{type:'tick'},999999);assert.equal(m.rounds[0].speeches.pro.remaining,0);assert.equal(D.active(m).status,'choosing');});
test('多数方剩余秒数扣血、重复结算保护及交替先手',()=>{let m=speech(speech(D.create(config),'statement',120),'question',180);assert.throws(()=>D.apply(m,{type:'settle'}));m=settle(m,'pro');assert.deepEqual(D.derive(m).hp,{pro:600,con:480});assert.throws(()=>D.apply(m,{type:'settle'}));m=D.apply(m,{type:'next'});assert.equal(D.active(m).side,'con');assert.equal(D.active(m).mode,null);assert.deepEqual(D.current(m).votes,[null,null,null]);});
test('0伤害、伤害超过HP与结束限制',()=>{let m=settle(speech(speech(D.create(config),'statement',0),'question',0),'pro');assert.equal(D.derive(m).hp.con,600);m=settle(speech(speech(D.create({...config,hp:100}),'statement',120),'question',180),'con');assert.deepEqual(D.derive(m).hp,{pro:0,con:100});assert.equal(D.derive(m).winner,'con');assert.throws(()=>D.apply(m,{type:'next'}));});
test('历史重算保留失效回合，进一步纠错恢复',()=>{let m=D.create({...config,hp:400});for(let i=0;i<3;i++){m=settle(speech(speech(m,'statement',100),'statement',100),'pro');if(i<2)m=D.apply(m,{type:'next'});}assert.equal(D.derive(m).hp.con,100);m=D.apply(m,{type:'info',config:{...m.config,hp:150}});assert.equal(D.derive(m).endRound,2);assert.equal(D.derive(m).records[2].counted,false);assert.equal(m.rounds.length,3);m=D.apply(m,{type:'edit',index:0,speeches:{pro:{mode:'question',seconds:0}},votes:['con','con','con']});assert.equal(D.derive(m).winner,'pro');m=D.apply(m,{type:'info',config:{...m.config,hp:600}});assert.equal(D.derive(m).winner,null);assert.equal(D.derive(m).records[2].counted,true);assert.deepEqual(D.derive(m).hp,{pro:500,con:400});});
test('纠错时间范围、快照恢复及重新计时',()=>{let m=D.create(config);m=D.apply(m,{type:'choose',mode:'statement'},0);m=D.apply(m,{type:'start'},0);const snap=D.snapshot(m,5000);assert.equal(D.active(snap).status,'paused');assert.equal(D.active(snap).remaining,355000);assert.throws(()=>D.apply(m,{type:'edit',index:0,speeches:{pro:{mode:'question',seconds:301}}},5000));m=D.apply(m,{type:'edit',index:0,speeches:{pro:{mode:'question',seconds:50}}},5000);assert.equal(D.active(m).status,'paused');m=D.apply(m,{type:'restart'});assert.equal(D.active(m).remaining,300000);assert.equal(D.active(m).status,'ready');});
test('还剩半秒时不自动结束，提前结束不计不足一秒的伤害',()=>{
  let m=D.create({...config,statement:1});
  m=D.apply(m,{type:'choose',mode:'statement'},0);
  m=D.apply(m,{type:'start'},0);
  m=D.apply(m,{type:'tick'},500);
  assert.equal(D.active(m).status,'running');
  assert.equal(D.remaining(D.active(m),500),500);
  m=D.apply(m,{type:'finish'},500);
  assert.equal(D.seconds(m.rounds[0].speeches.pro),0);
  assert.equal(D.active(m).side,'con');
});
