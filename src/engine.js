(function (root) {
  'use strict';
  const clone = value => JSON.parse(JSON.stringify(value));
  const other = side => side === 'pro' ? 'con' : 'pro';
  const MAX_VALUE = 1000000;
  const DEFAULT_NAME = 'hp辩论赛制';
  function validate(c) {
    if (!c || typeof c !== 'object' || Array.isArray(c)) throw Error('比赛设置无效。');
    if (c.name !== undefined && (typeof c.name !== 'string' || !c.name.trim() || c.name.length > 80)) throw Error('比赛名称须为 1 至 80 个字。');
    if (['topic','pro','con'].some(key => typeof c[key] !== 'string' || !c[key].trim())) throw Error('请填写辩题和双方姓名。');
    if (!Array.isArray(c.judges) || !c.judges.length || c.judges.length % 2 === 0 || c.judges.some(n => typeof n !== 'string' || !n.trim())) throw Error('请填写每位评委姓名，评委人数必须为奇数。');
    for (const key of ['hp', 'statement', 'question']) if (!Number.isSafeInteger(c[key]) || c[key] <= 0 || c[key] > MAX_VALUE) throw Error('HP 和时间须为 1 至 1000000 的整数。');
  }
  function round(number, c) {
    const first = number % 2 ? 'pro' : 'con';
    const speech = side => ({side, status: side === first ? 'choosing' : 'waiting', mode: null, limit: 0, remaining: 0, deadline: null});
    return {number, first, speeches: {pro: speech('pro'), con: speech('con')}, votes: c.judges.map(() => null), settled: false};
  }
  function create(config) { validate(config); return {version: 1, config: clone(config), rounds: [round(1, config)]}; }
  const current = m => m.rounds.at(-1);
  const remaining = (s, now) => s.status === 'running' ? Math.min(s.remaining, Math.max(0, s.deadline - now)) : s.remaining;
  const seconds = s => Math.floor(s.remaining / 1000);
  function tally(r) {
    if (!r.votes.length || r.votes.some(v => !['pro', 'con'].includes(v))) return null;
    const pro = r.votes.filter(v => v === 'pro').length;
    const winner = pro > r.votes.length / 2 ? 'pro' : 'con';
    return {pro, con: r.votes.length - pro, winner, loser: other(winner), damage: seconds(r.speeches[winner])};
  }
  function derive(m) {
    const hp = {pro: m.config.hp, con: m.config.hp}; let winner = null, endRound = null;
    const records = m.rounds.map(r => {
      const result = tally(r), counted = !winner;
      if (counted && r.settled && result) { hp[result.loser] = Math.max(0, hp[result.loser] - result.damage); if (!hp[result.loser]) { winner = result.winner; endRound = r.number; } }
      return {...clone(r), result, counted, hp: {...hp}};
    });
    return {hp, winner, endRound, records};
  }
  function active(m) { return Object.values(current(m).speeches).find(s => ['choosing','ready','running','paused'].includes(s.status)); }
  function finish(r, s, now) { s.remaining = remaining(s, now); s.deadline = null; s.status = 'done'; if (s.side === r.first) r.speeches[other(s.side)].status = 'choosing'; }
  function pauseAll(m, now) { for (const r of m.rounds) for (const s of Object.values(r.speeches)) if(s.status === 'running') { s.remaining = remaining(s, now); s.deadline = null; s.status = 'paused'; } }
  function apply(m, action, now = Date.now()) {
    const n = clone(m), r = current(n), s = active(n), ended = derive(n).winner;
    if (ended && !['edit','info'].includes(action.type)) throw Error('比赛已结束，可通过记录纠错或撤回。');
    switch(action.type) {
      case 'choose': if (!s || !['choosing','ready'].includes(s.status)) throw Error('当前不能选择方式。'); if(!['statement','question'].includes(action.mode)) throw Error('发言方式无效。'); s.mode = action.mode; s.limit = n.config[action.mode]; s.remaining = s.limit * 1000; s.status = 'ready'; break;
      case 'start': if (!s || !['ready','paused'].includes(s.status)) throw Error('当前不能开始。'); if(s.remaining <= 0) { finish(r,s,now); break; } s.deadline = now + s.remaining; s.status = 'running'; break;
      case 'pause': if (!s || s.status !== 'running') throw Error('当前没有运行的计时。'); pauseAll(n,now); break;
      case 'finish': if (!s || !['running','paused'].includes(s.status)) throw Error('请先开始计时。'); finish(r,s,now); break;
      case 'tick': if (s?.status === 'running' && remaining(s,now) <= 0) finish(r,s,now); break;
      case 'restart':
        if (!s?.mode || !['running','paused'].includes(s.status)) throw Error('开始发言后才能重新计时。');
        s.remaining=s.limit*1000; s.deadline=null; s.status='ready'; break;
      case 'vote': if(r.settled || Object.values(r.speeches).some(s=>s.status!=='done')) throw Error('当前不能投票。'); if(!['pro','con'].includes(action.side) || !Number.isInteger(action.index) || action.index < 0 || action.index >= r.votes.length) throw Error('投票无效。'); r.votes[action.index]=action.side; break;
      case 'settle': if(r.settled || Object.values(r.speeches).some(s=>s.status!=='done') || !tally(r)) throw Error('请完成全部发言和投票。'); r.settled=true; break;
      case 'next': if(!r.settled) throw Error('请先确认投票。'); n.rounds.push(round(r.number+1,n.config)); break;
      case 'edit': {
        pauseAll(n,now); const target=Number.isInteger(action.index)&&n.rounds[action.index]; if(!target) throw Error('回合不存在。');
        for(const side of ['pro','con']) if(action.speeches?.[side]) {
          const patch=action.speeches[side], speech=target.speeches[side];
          if(!speech.mode) continue;
          const mode = patch.mode === undefined ? speech.mode : patch.mode;
          if(!['statement','question'].includes(mode)) throw Error('发言方式无效。');
          const limit = mode === speech.mode ? speech.limit : n.config[mode];
          const value = patch.seconds === undefined ? speech.remaining : patch.seconds * 1000;
          if ((patch.seconds !== undefined && !Number.isInteger(patch.seconds)) || !Number.isFinite(value) || value < 0 || value > limit * 1000) throw Error('剩余时间必须在所选方式的时间上限以内。');
          speech.mode = mode; speech.limit = limit; speech.remaining = value;
        }
        if(action.votes !== undefined) {
          const votes=action.votes;
          if(!Array.isArray(votes) || votes.length!==target.votes.length ||
             votes.some(v=>!['pro','con',null].includes(v)) ||
             (target.settled&&votes.includes(null)) ||
             (votes.some(Boolean)&&Object.values(target.speeches).some(s=>s.status!=='done'))) {
            throw Error('请完成发言并填写有效的评委投票。');
          }
          target.votes=votes.slice();
        }
        break;
      }
      case 'info': validate(action.config); if(action.config.judges.length!==n.config.judges.length) throw Error('比赛开始后不能改变评委人数。'); n.config=clone(action.config); break;
      default: throw Error('未知操作。');
    }
    return n;
  }
  function snapshot(m,now) { const n=clone(m); pauseAll(n,now); return n; }
  const api={DEFAULT_NAME,MAX_VALUE,clone,other,validate,create,current,remaining,seconds,tally,derive,active,apply,snapshot};
  if(typeof module!=='undefined') module.exports=api; else root.Debate=api;
})(typeof globalThis!=='undefined'?globalThis:this);
