const {test}=require('node:test'),assert=require('node:assert/strict');
const D=require('../src/engine.js'),S=require('../src/storage.js');
function match(ended=false){
  let m=D.create({name:'测试',topic:'辩题',pro:'甲',con:'乙',judges:['一'],hp:100,statement:360,question:300});
  if(ended){
    for(let i=0;i<2;i++){
      m=D.apply(m,{type:'choose',mode:'statement'},0);
      m=D.apply(m,{type:'start'},0);
      m=D.apply(m,{type:'finish'},1000);
    }
    m=D.apply(m,{type:'vote',index:0,side:'pro'});
    m=D.apply(m,{type:'settle'});
  }
  return m;
}
const encode=m=>JSON.stringify({match:m,history:[]});
function store(raw){
  const values=new Map([[S.KEY,raw],['unrelated','keep']]);
  return {getItem:key=>values.get(key)??null,removeItem:key=>values.delete(key)};
}
test('finished cleanup deletes only the match key; unfinished matches remain',()=>{
  for(const ended of [false,true]){
    const raw=encode(match(ended)),storage=store(raw);
    const result=S.clearFinished(storage,raw);
    assert.equal(result.ok,true);assert.equal(result.removed,ended);
    assert.equal(storage.getItem(S.KEY),ended?null:raw);
    assert.equal(storage.getItem('unrelated'),'keep');
  }
});
test('cleanup preserves newer records, damaged data, and records on deletion failure',()=>{
  const old=encode(match(true)),newer=encode(match()),storage=store(newer);
  assert.equal(S.clearFinished(storage,old).changed,true);
  assert.equal(storage.getItem(S.KEY),newer);
  const broken=store('{broken');
  assert.equal(S.clearFinished(broken,'{broken').ok,false);
  assert.equal(broken.getItem(S.KEY),'{broken');
  const blocked=store(old);blocked.removeItem=()=>{throw Error('blocked');};
  assert.equal(S.clearFinished(blocked,old).ok,false);
  assert.equal(blocked.getItem(S.KEY),old);
});
test('a correction that reopens the match prevents cleanup',()=>{
  const corrected=D.apply(match(true),{type:'info',config:{...match(true).config,hp:600}});
  const raw=encode(corrected),storage=store(raw);
  assert.equal(D.derive(corrected).winner,null);
  assert.equal(S.clearFinished(storage,raw).removed,false);
  assert.equal(storage.getItem(S.KEY),raw);
});
