const {test} = require('node:test');
const assert = require('node:assert/strict');
const D = require('../src/engine.js');
const R = require('../src/records.js');
const S = require('../src/storage.js');
const config = {name:'测试', topic:'辩题', pro:'甲', con:'乙', judges:['一'], hp:600, statement:360, question:300};
const make = () => D.create(config);

test('invalid configuration types fail with actionable errors', () => {
  for (const value of [null, [], {}, {...config, judges:'一'}, {...config, judges:[1]}, {...config, topic:42}]) {
    assert.throws(() => D.create(value), error => !(error instanceof TypeError));
  }
});

test('partial edits preserve milliseconds and reject shorter modes without a valid time', () => {
  let m = D.apply(make(), {type:'choose', mode:'statement'}, 0);
  m = D.apply(m, {type:'start'}, 0);
  m = D.apply(m, {type:'pause'}, 500);
  assert.equal(D.active(D.apply(m, {type:'edit', index:0, speeches:{}})).remaining, 359500);
  assert.equal(D.active(D.apply(m, {type:'edit', index:0, speeches:{pro:{mode:'statement'}}})).remaining, 359500);
  assert.throws(() => D.apply(m, {type:'edit', index:0, speeches:{pro:{mode:'question'}}}));
  assert.equal(D.active(D.apply(m, {type:'edit', index:0, speeches:{pro:{mode:'question', seconds:123}}})).remaining, 123000);
  assert.equal(D.active(m).remaining, 359500);
});

test('backward wall-clock adjustment cannot create time beyond the saved remainder', () => {
  let m = D.apply(make(), {type:'choose', mode:'statement'}, 0);
  m = D.apply(m, {type:'start'}, 10000);
  const snapshot = D.snapshot(m, 0);
  assert.equal(D.active(snapshot).remaining, 360000);
  assert.doesNotThrow(() => R.parse(JSON.stringify(R.documentFor(snapshot, 0)), 'record.json'));
});

test('local recovery preserves elapsed deadlines; importing a file freezes its time', () => {
  let m = D.apply(make(), {type:'choose', mode:'statement'}, 0);
  m = D.apply(m, {type:'start'}, 10000);
  const local = S.decode(JSON.stringify({match:m, history:[]}));
  assert.equal(D.active(local.match).status, 'running');
  assert.equal(D.active(D.snapshot(local.match, 11500)).remaining, 358500);
  const imported = R.parse(JSON.stringify({match:m}), 'legacy.json');
  assert.equal(D.active(imported).status, 'paused');
  assert.equal(D.active(imported).remaining, 360000);
  m.rounds[0].speeches.pro.deadline = null;
  assert.throws(() => S.decode(JSON.stringify({match:m, history:[]})), /截止时间/);
});

test('corrupt current records and undo snapshots are rejected', () => {
  for (const change of [m => m.version=999, m => m.rounds=[], m => m.rounds[0].speeches.pro.status='broken']) {
    const m=make();change(m);
    assert.throws(() => S.decode(JSON.stringify({match:m, history:[]})));
    assert.throws(() => S.decode(JSON.stringify({match:make(), history:[m]})));
  }
  const old = S.decode(JSON.stringify({match:make(), history:[make()]}));
  assert.deepEqual(old.historyLabels, ['上一步操作']);
});

test('undo retention is bounded and labels remain aligned', () => {
  let raw;
  const history = Array.from({length:80}, make), labels = history.map((_,i)=>String(i));
  const result = S.save({setItem:(_,value)=>raw=value}, make(), history, labels);
  assert.equal(result.ok, true);
  assert.equal(result.history.length, 50);
  assert.equal(result.historyLabels[0], '30');
  assert.equal(result.historyLabels.at(-1), '79');
  assert.equal(S.decode(raw).history.length, 50);
});

test('quota fallback saves current progress and never changes it to an earlier snapshot', () => {
  const m=D.apply(make(), {type:'choose', mode:'statement'});
  let raw='old', attempts=0;
  const result=S.save({setItem:(_,value)=>{
    attempts++;
    if(JSON.parse(value).history.length)throw Object.assign(Error('full'),{name:'QuotaExceededError'});
    raw=value;
  }},m,[make(),make()],['a','b']);
  assert.equal(result.ok,true);assert.ok(attempts>1);
  assert.deepEqual(JSON.parse(raw).match,m);
  assert.deepEqual(JSON.parse(raw).historyLabels,[]);
  const failed=S.save({setItem:()=>{throw Object.assign(Error('blocked'),{name:'SecurityError'});}},m,[],[]);
  assert.equal(failed.ok,false);
});

test('long matches retain their full records within the serialized undo budget', () => {
  let m=make(), history=[], labels=[], raw='';
  const step=action=>{history.push(D.snapshot(m,0));labels.push(action.type);m=D.apply(m,action,0);};
  for(let round=0;round<100;round++){
    for(let side=0;side<2;side++){
      step({type:'choose',mode:'statement'});step({type:'start'});
      m=D.apply(m,{type:'finish'},360000);
    }
    step({type:'vote',index:0,side:'pro'});step({type:'settle'});step({type:'next'});
    const result=S.save({setItem:(_,value)=>raw=value},m,history,labels);
    history=result.history;labels=result.historyLabels;
  }
  assert.ok(raw.length<=S.MAX_SAVED_CHARS);
  assert.equal(JSON.parse(raw).match.rounds.length,101);
  assert.ok(history.length<=50);
});

test('CSV reordered columns and malformed quoting are rejected, rather than changing scores', () => {
  const csv=R.toCSV(R.documentFor(make(),0));
  const swapped=csv.replace('"正方剩余秒"','"TEMP"').replace('"反方剩余秒"','"正方剩余秒"').replace('"TEMP"','"反方剩余秒"');
  assert.throws(() => R.parse(swapped,'x.csv'),/列标题或顺序/);
  assert.throws(() => R.parse(csv.replace('"测试"','"测"试"'),'x.csv'),/引号/);
  assert.deepEqual(R.parse(csv,'x.csv'),make());
  assert.throws(() => R.parse(csv.replace('"初始HP","600"','"初始HP","600"\r\n"初始HP","500"'),'x.csv'), /重复字段/);
});

test('vote edits enforce the state machine and do not alias caller-owned arrays', () => {
  assert.throws(() => D.apply(make(), {type:'edit',index:0,votes:['pro']}));
  let m=make();
  for(let i=0;i<2;i++) {
    m=D.apply(m,{type:'choose',mode:'statement'},0);
    m=D.apply(m,{type:'start'},0);
    m=D.apply(m,{type:'finish'},1000);
  }
  const votes=['pro'];
  const next=D.apply(m,{type:'edit',index:0,votes});
  votes[0]='con';
  assert.equal(next.rounds[0].votes[0],'pro');
  assert.equal(m.rounds[0].votes[0],null);
  assert.doesNotThrow(() => R.validateMatch(next));
});
