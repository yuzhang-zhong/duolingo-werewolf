const {test}=require('node:test');
const assert=require('node:assert/strict');
const http=require('node:http');
const {handleRoomApi}=require('../multiplayer-server.cjs');
const E=globalThis.WolfEngine;
function action(s,id,v=null,t=0) {
  return E.playRoom(s,id,v,E.roomView(s,id).revision,s.count,t);
}
function atStance(opts) {
  return action(E.createRoom(opts,0),1);
}
test('private inputs remain independent and retries never cast a second ballot',()=>{
  let s=atStance({count:4,seed:80});
  const r3=E.roomView(s,3).revision,r4=E.roomView(s,4).revision;
  s=E.playRoom(s,3,'A',r3,4,0);
  assert.equal(s.phase,'stance');assert.equal(E.roomView(s,3).waiting,true);
  assert.equal(E.roomView(s,4).revision,r4);assert.equal(E.roomView(s,4).me.side,null);
  assert.equal(E.playRoom(s,3,'B',r3,4,0),s);
  const expired=E.tickRoom(s,30000);assert.equal(expired.phase,'room');assert.equal(expired.players[2].side,null);
  s=E.playRoom(s,4,'B',r4,4,0);assert.equal(s.phase,'reveal');
  assert.equal(E.roomView(s,3).me.side,'A');assert.equal(E.roomView(s,4).me.side,'B');
  assert.ok(E.roomView(s,4).players.every(p=>!('side' in p)&&!('role' in p)));
  const caughtUp=E.tickRoom(s,60*60*1000);assert.equal(caughtUp.result.reason,'连续两轮无人出局');
  assert.ok(caughtUp.players.every(p=>p.alive)); // No robot knives, votes, exits or side switches.
});
test('all 200 human stance combinations on ten boards admit legal deals',()=>{
  let count=0;
  for(let n=4;n<=8;n++) for(const board of E.boards(n)) {
    for(let mask=0;mask<(1<<(n-2));mask++) {
      let s=atStance({count:n,boardId:board.id,seed:mask});
      for(let id=3;id<=n;id++) s=action(s,id,mask & (1<<(id-3))?'A':'B');
      assert.equal(s.phase,'reveal');assert.deepEqual(s.players.map(p=>p.role).sort(),board.roles.sort());
      const sides=s.players.filter(p=>p.side==='A').length;
      const pack=s.players.filter(p=>['狼人','狼美人'].includes(p.role));
      if(pack.length===2) assert.equal(pack[0].side===pack[1].side,n===8 && Math.min(sides,n-sides)===2);
      count++;
    }
  }
  assert.equal(count,200);
});
async function testServer(t) {
  const server=http.createServer(async(req,res)=>{if(!await handleRoomApi(req,res))res.writeHead(404).end();});
  await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});
  t.after(()=>new Promise(resolve=>{server.close(resolve);server.closeAllConnections();}));
  const base='http://127.0.0.1:'+server.address().port+'/api/rooms';
  return async(path,token,data)=>{
    const res=await fetch(base+path,{method:data?'POST':'GET',headers:{'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})},body:data?JSON.stringify(data):undefined});
    return {status:res.status,...await res.json()};
  };
}
test('checking a saved seat requires its token and does not extend the room lifetime',async t=>{
  const request=await testServer(t);
  t.mock.timers.enable({apis:['Date'],now:Date.now()});
  const owner=await request('',null,{count:4});
  const preview='/'+owner.code+'?preview=1';
  assert.equal((await request(preview)).status,401);
  t.mock.timers.tick(23*60*60*1000);
  assert.deepEqual(await request(preview,owner.token),{status:200,resumable:true});
  t.mock.timers.tick(60*60*1000+1);
  assert.equal((await request(preview,owner.token)).status,404);
});
test('room API supports four separate bearer sessions, privacy, reconnection and round-to-result play', async(t)=>{
  const request=await testServer(t);
  const owner=await request('',null,{name:'房主',count:4,boardId:'debate',topic:'试局',versions:{A:'第一种说法',B:'第二种说法'}});
  assert.equal(owner.status,201);const path='/'+owner.code,who=[owner];
  assert.equal((await request(path)).status,401);
  assert.equal((await request(path,owner.token)).view.waiting,true);
  for(let id=2;id<=4;id++) who.push(await request(path+'/join',null,{name:'玩家'+id}));
  assert.deepEqual(who.map(i=>i.seat),[1,2,3,4]);
  assert.equal((await request(path+'/join',null,{name:'旁人'})).status,409);
  let next=await request(path,owner.token);
  assert.equal(next.roster.length,4);assert.equal(next.view.waiting,false);
  next=await request(path+'/action',owner.token,{value:{A:2,B:3},revision:next.view.revision});
  assert.equal(next.view.A,2);assert.equal(next.view.B,3);assert.equal(next.started,true);
  assert.equal(next.view.phase,'stance');
  assert.ok(!('topic' in next.view) && !('versions' in next.view));
  let actions=0;
  while(next.view.phase!=='result' && actions<450) {
    const views=await Promise.all(who.map(i=>request(path,i.token)));
    for(let i=0;i<who.length;i++) {
      const v=views[i].view;assert.equal(v.me.id,who[i].seat);
      assert.equal(v.recap,null);assert.ok(!('answers' in v) && !('night' in v));
      assert.ok(v.players.every(p=>!('role' in p)&&!('side' in p)&&!('notes' in p)));
      if(v.waiting) continue;
      const value=v.choices.length ? v.choices[(i+actions)%v.choices.length].value : null;
      next=await request(path+'/action',who[i].token,{value,revision:v.revision});
      assert.equal(next.status,200);actions++;
      if(next.view.phase==='result') break;
    }
  }
  assert.equal(next.view.phase,'result');assert.equal(next.started,true);assert.equal(next.view.recap.players.length,4);
  assert.deepEqual(await request(path+'?preview=1',owner.token),{status:200,resumable:false});
  const rejoin=await request(path,who[2].token);assert.equal(rejoin.mySeat,3);assert.deepEqual(rejoin.view.result,next.view.result);
});
test('host can resize, remove one seat, admit a replacement and reconfigure after a missed opening vote',async t=>{
  const request=await testServer(t);
  t.mock.timers.enable({apis:['Date'],now:Date.now()});
  const owner=await request('',null,{name:'主人',count:6,boardId:'double'}),path='/'+owner.code;
  const get=id=>request(path,id.token);
  const join=(name,requestId)=>request(path+'/join',null,{name,requestId});
  const change=(id,revision,props)=>request(path+'/settings',id.token,{count:6,boardId:'double',remove:[],revision,...props});
  const act=async(id,value)=>request(path+'/action',id.token,{value,revision:(await get(id)).view.revision});
  const stale=(await get(owner)).view.revision;
  const requestId='3a'.repeat(24);
  const removed=await join('同名',requestId),same=await join('同名'),four=await join('玩家四'),five=await join('玩家五');
  const revision=(await get(owner)).view.revision;
  assert.equal((await change(owner,stale,{remove:[2]})).status,409);
  assert.equal((await change(four,revision,{remove:[2]})).status,403);
  assert.equal((await change(owner,revision,{remove:[1]})).status,400);
  assert.equal((await change(owner,revision,{count:4,boardId:'double',remove:[2]})).status,400);
  assert.equal((await change(owner,revision,{count:4,boardId:'standard'})).status,400);
  const adjusted=await change(owner,revision,{remove:[2]});assert.equal(adjusted.roster.length,4);
  assert.equal((await get(removed)).status,410);
  assert.equal((await request(path+'?preview=1',removed.token)).status,410);
  assert.equal((await request(path+'/action',removed.token,{value:null,revision})).status,410);
  assert.equal((await join('同名',requestId)).status,410);
  assert.equal((await get(same)).mySeat,2);assert.equal((await get(four)).mySeat,3);assert.equal((await get(five)).mySeat,4);
  const replacement=await join('新朋友');assert.equal(replacement.seat,5);
  assert.equal((await get(removed)).status,410);
  const resized=await change(owner,(await get(owner)).view.revision,{count:5,boardId:'chaos'});
  assert.equal(resized.capacity,5);assert.equal(resized.view.board.name,'疯癫全技板');
  await act(owner,null);
  await act(five,'B');t.mock.timers.tick(31000);
  const waiting=await get(owner);assert.equal(waiting.started,false);assert.equal(waiting.view.phase,'room');
  const again=await change(owner,waiting.view.revision,{count:4,boardId:'debate',remove:[3]});
  assert.equal(again.capacity,4);assert.equal(again.view.board.name,'纯嘴炮板');assert.equal(again.view.waiting,false);
  assert.equal((await get(four)).status,410);
  assert.equal((await get(same)).mySeat,2);assert.equal((await get(five)).mySeat,3);assert.equal((await get(replacement)).mySeat,4);
  await act(owner,null);
  await act(five,'A');const dealt=await act(replacement,'B');assert.equal(dealt.view.phase,'reveal');
  assert.equal((await change(owner,(await get(owner)).view.revision,{count:4,boardId:'debate',remove:[2]})).status,409);
  assert.equal((await join('过路人')).status,409);
  assert.equal((await get(same)).view.me.name,'同名');assert.equal((await get(five)).view.me.side,'A');
});
