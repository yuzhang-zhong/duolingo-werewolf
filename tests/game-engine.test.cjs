const { test } = require('node:test');
const assert = require('node:assert/strict');
require('../game-engine.js');
const E = globalThis.WolfEngine;
const at = 0;
const submit = (s,v=null) => E.play(s,v,at,s.revision);
function enterStance(opts={}) {
  let s = submit(E.create(opts,at));
  assert.equal(s.phase,'stance');
  return s;
}
function fixture(roles,sides,opts={}) {
  const s=submit(enterStance({count:roles.length,seed:33,...opts}),opts.me===2||opts.me===3?null:'A');
  assert.equal(s.phase,'reveal');
  s.round=1;s.phase='potion';s.roundLoss=0;
  s.night={actions:{},wounds:[],save:null,poison:null,charmed:null};
  s.players.forEach((p,i)=>{p.role=roles[i];p.side=sides[i];p.history=[{round:0,side:p.side}];s.night.actions[p.id]={};});
  return s;
}
test('ten boards run from entrance to settlement with privacy, legal allocation and a finite length',()=>{
  let runs=0;
  for(let n=4;n<=8;n++) for(const board of E.boards(n)) for(let seed=1;seed<=48;seed++) {
    let s=E.create({count:n,boardId:board.id,seed},at);
    let steps=0;
    while(s.phase!=='result' && steps++<450) {
      const v=E.view(s);
      assert.ok(!('topic' in v) && !('versions' in v));
      assert.ok(!['storyA','storyB'].includes(v.phase));
      assert.equal(v.recap,null);
      for(const p of v.players) {
        if(p.id!==s.A && p.id!==s.B) assert.equal(p.publicSide,null);
        assert.ok(!('role' in p) && !('side' in p));
      }
      if(s.phase==='reveal') {
        assert.deepEqual(s.players.map(p=>p.role).sort(),[...board.roles].sort());
        const initial=s.players.filter(p=>p.side==='A').length;
        const wolfSeats=s.players.filter(p=>['狼人','狼美人'].includes(p.role));
        const small=initial<=n/2?'A':'B';
        if(wolfSeats.length===1 && initial!==n/2) assert.equal(wolfSeats[0].side,small);
        if(wolfSeats.length===1 && initial===n/2) assert.notEqual(wolfSeats[0].side,s.players.find(p=>p.role==='预言家').side);
        if(wolfSeats.length===2) assert.equal(wolfSeats[0].side===wolfSeats[1].side,n===8 && Math.min(initial,n-initial)===2);
      }
      const choice=v.choices.length? v.choices[(seed+steps)%v.choices.length].value:null;
      const before=s;s=submit(s,choice);
      assert.notEqual(before,s);
      assert.equal(s.round<=2*n,true);
      assert.equal(E.play(s,choice,at,before.revision),s);
    }
    assert.equal(s.phase,'result');assert.equal(E.view(JSON.parse(JSON.stringify(s))).recap.players.length,n);runs++;
  }
  assert.equal(runs,480);
});
test('old openings resume at group selection and games already in progress keep their roles',()=>{
  for(const phase of ['storyA','storyB']) {
    const old={...E.create({count:4,seed:32},0),phase,topic:'旧题面',versions:{A:'旧观点',B:'另一观点'}};
    const now=100000,s=E.tick(old,now);
    assert.equal(s.phase,'stance');assert.equal(s.deadline,now+30000);
    assert.ok(!('topic' in s) && !('versions' in s));
    assert.equal(s.roomCode,old.roomCode);
    assert.deepEqual(E.view(s).choices.map(c=>c.label),['A 组','B 组']);
    assert.equal(E.play(s,'B',now).players[0].side,'B');
  }
  const live=submit(enterStance({count:4,seed:32}),'A');
  const upgraded=E.tick({...live,topic:'旧题面',versions:{}},at);
  assert.deepEqual(upgraded,live);
});
test('initial stance expires to room; after deal deadlines advance the game even while absent',()=>{
  const s=enterStance({seed:97});
  assert.equal(E.play(s,'B',s.deadline).phase,'room');
  const r=submit(s,'B');
  const final=E.tick(r,365*86400000);
  assert.equal(final.phase,'result');
  assert.deepEqual(E.view(final),E.view(E.tick(JSON.parse(JSON.stringify(r)),365*86400000)));
});
test('one wolf may kill a protected and healed player; first-night poison stays locked',()=>{
  const s=fixture(['女巫','狼人','预言家','守卫'],['A','B','A','A']);
  s.night.actions[4].guard=4;s.night.wounds=[4];
  assert.deepEqual(E.view(s).choices.map(o=>o.value),['save:4']);
  const r=submit(s,'save:4');
  assert.equal(r.players[3].death.reason,'刀死');assert.equal(r.players[0].potions.save,false);
  assert.equal(r.publicLog.some(l=>l.includes('刀死')),false);
});
test('a duplicate wound takes only one antidote; poison overrides wounds and hunter',()=>{
  let s=fixture(['女巫','狼人','狼美人','守卫','预言家','白痴'],['A','A','B','A','B','B'],{boardId:'double'});
  s.phase='night';s.night.actions[2].knife=4;s.night.actions[3].knife=4;
  s=submit(s);
  assert.deepEqual(s.night.wounds,[4]);s=submit(s,'save:4');assert.equal(s.players[3].alive,true);
  s=fixture(['女巫','狼美人','猎人','预言家','守卫','禁言长老'],['A','B','A','B','A','B']);
  s.night.wounds=[3];s.night.charmed=4;
  s=submit(s,'poison:3');assert.equal(s.players[2].death.reason,'毒死');assert.equal(s.phase,'dawn');
});
test('two-body hunter batch may wipe both sides; withholding gun changes winner',()=>{
  const s=fixture(['猎人','狼人','预言家','守卫','女巫'],['A','B','A','A','B']);
  s.players.slice(2).forEach(p=>p.alive=false);s.night.wounds=[1];
  const gun=submit(s);assert.equal(gun.phase,'hunter');assert.deepEqual(E.view(gun).choices.map(o=>o.value),['2']);
  assert.deepEqual(submit(gun,'2').result,{winner:'draw',reason:'双方同归'});
  assert.equal(submit(gun).result.winner,'B');
});
test('revenge is granted after charm and before the following night',()=>{
  const s=fixture(['预言家','狼美人','守卫','猎人','女巫','禁言长老','白痴'],['B','A','A','A','B','B','B'],{revenge:true});
  s.night.wounds=[2];s.night.charmed=3;
  s.players[4].alive=false;
  const r=submit(s);assert.equal(r.phase,'dawn');
  assert.equal(r.players[2].death.reason,'殉情');assert.deepEqual(r.revengeGift,{id:4,round:2,spent:false});
});
test('night actions lock individually and timeout keeps a confirmed knife',()=>{
  let s=fixture(['狼美人','预言家','女巫','守卫','猎人','禁言长老'],['A','A','B','A','B','B']);
  s.phase='night';s.deadline=20000;s.night.actions[1]={};s.players[0].last.charm={round:0,id:4};
  s=submit(s,'2');assert.equal(s.phase,'night');
  assert.equal(s.deadline,20000);assert.deepEqual(E.view(s).choices.map(q=>q.seat),[3,5,6]);
  s=E.tick(s,20000);assert.deepEqual(s.night.wounds,[2]);assert.equal(s.night.charmed,null);
});
test('settlement recognizes an unwinnable revealed-fool endgame after the second switch window',()=>{
  let s=fixture(['白痴','狼人','预言家','禁言长老'],['A','B','B','A'],{boardId:'debate'});
  s.round=2;s.players[0].revealed=true;s.players[1].alive=false;s.players[3].alive=false;
  s=submit(s);assert.deepEqual(s.result,{winner:'draw',reason:'无合法淘汰手段'});
});
test('stagnation counts two full empty rounds starting at round three',()=>{
  let s=fixture(['狼人','预言家','白痴','禁言长老'],['A','B','B','A'],{boardId:'debate'});
  s.players[1].alive=false;s.players[2].revealed=true;s.players[3].alive=false;
  s.phase='vote';s.round=3;s.emptyRounds=0;s.roundLoss=0;
  s=submit(s);assert.equal(s.emptyRounds,1);assert.equal(s.phase,'dusk');
  s.phase='vote';s.round=4;s=submit(s);assert.equal(s.result.reason,'连续两轮无人出局');
});
test('only one switch, and changed side remains private until settlement',()=>{
  let s=fixture(['守卫','狼人','预言家','女巫'],['A','A','B','B']);
  s.phase='switch';s.round=1;
  s=submit(s,'B');assert.equal(E.view(s).me.switched,true);assert.equal(E.view(s).me.side,'B');
  assert.ok(!E.view(s).players[0].publicSide);
  s.phase='switch';s.round=2;assert.equal(E.view(s).choices.length,0);
  assert.equal(submit(s,'A'),s);
});
test('charm resolves before gun; gun does not cause another charm',()=>{
  let s=fixture(['猎人','狼人','狼美人','守卫','禁言长老','女巫','预言家','白痴'],['A','B','B','A','A','A','A','A']);
  s.players[4].alive=false;s.players[6].alive=false;s.players[7].alive=false;
  s.night.wounds=[1,3,4];s.night.charmed=2;
  // Witch has no remaining potion. Wolves, charm target and hunter die in this one batch.
  s.players[5].potions={save:false,poison:false};
  s=submit(s);assert.equal(s.phase,'hunter');assert.deepEqual(E.view(s).choices.map(q=>q.seat),[6]);
  s=submit(s,'6');assert.equal(s.result.reason,'双方同归');
  let r=fixture(['猎人','狼美人','预言家','女巫','守卫','白痴'],['A','B','A','B','A','B'],{boardId:'hold'});
  r.players[3].potions={save:false,poison:false};r.night.wounds=[1];r.night.charmed=3;
  r=submit(submit(r),'2');assert.equal(r.players[2].alive,true);assert.equal(r.players[1].death.reason,'枪杀');
});
test('tied candidates get one statement and one restricted revote; revealed fool stays exempt',()=>{
  let s=fixture(['预言家','狼人','白痴','禁言长老'],['A','A','B','B'],{boardId:'debate'});
  s.phase='vote';s.players[3].muted=1;
  let tied;
  for(let seed=5;seed<300 && !tied;seed++) {
    const trial=submit({...s,seed},'2');
    if(trial.phase==='tie') tied=trial;
  }
  assert.ok(tied);let runoff=submit(tied);
  assert.equal(runoff.phase,'revote');
  assert.deepEqual(E.view(runoff).choices.map(q=>q.seat),runoff.tied.filter(id=>id!==1));
  let next=submit(runoff,E.view(runoff).choices[0]?.value ?? null);
  assert.notEqual(next.phase,'tie');assert.notEqual(next.phase,'revote');
  // Only voter picks the fool. The opponent lives but can no longer vote or be nominated.
  s.players[1].alive=false;s.players[3].alive=false;s.players[0].role='狼人';s.players[1].role='预言家';s.round=2;
  let after;
  for(let seed=1;seed<100 && !after;seed++) {
    const trial=submit({...s,seed:seed*104729},'3');
    if(trial.players[2].revealed) after=trial;
  }
  assert.ok(after);assert.equal(after.players[2].alive,true);
  after.phase='vote';assert.deepEqual(E.view(after).choices,[]);
  after.me=3;assert.deepEqual(E.view(after).choices,[]);
});
