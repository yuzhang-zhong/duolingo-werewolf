'use strict';
const { randomBytes, randomInt, createHash } = require('node:crypto');
require('./game-engine.js');
const E=globalThis.WolfEngine;
const rooms=new Map();
const receipts=new Map();
const IDLE_LIMIT=24*60*60*1000;
const MAX_ROOMS=300;
const tokenHash=value=>createHash('sha256').update(value).digest('hex');
function fault(status,message){return Object.assign(new Error(message),{status});}
function send(res,status,data) {
  res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});
  res.end(JSON.stringify(data));
}
async function json(req) {
  let length=0;const parts=[];
  for await(const part of req) {
    length+=part.length;
    if(length>8192) throw fault(413,'提交内容过长');
    parts.push(part);
  }
  try {
    const parsed=JSON.parse(Buffer.concat(parts).toString('utf8')||'{}');
    if(!parsed || typeof parsed!=='object'||Array.isArray(parsed)) throw new Error();
    return parsed;
  } catch {throw fault(400,'提交内容格式有误');}
}
function field(value,fallback,max) {
  if(value==null || value==='') return fallback;
  if(typeof value!=='string') throw fault(400,'文字格式有误');
  return Array.from(value.trim()).slice(0,max).join('') || fallback;
}
function admit(room,name) {
  const seat=room.roster.length+1,token=randomBytes(24).toString('hex');
  room.roster.push({id:seat,name});room.tokens.set(tokenHash(token),seat);
  room.state.players[seat-1].name=name;
  room.state.epoch++;room.state.revision++;
  room.touched=Date.now();return {code:room.code,token,seat};
}
function seatOf(room,req) {
  const auth=String(req.headers.authorization || '');
  const match=/^Bearer ([0-9a-f]{48})$/i.exec(auth);
  const hash=match?tokenHash(match[1]):null;
  const id=room.tokens.get(hash);
  if(!id && room.removed.has(hash)) throw fault(410,'房主已移出你的座位，可用房间号重新入座。');
  if(!id) throw fault(401,'请从原设备重新进入房间');
  return id;
}
function snapshot(room,id,t) {
  return {view:E.roomView(room.state,id,room.roster.length),roster:room.roster,capacity:room.state.count,
    isHost:id===room.state.host,mySeat:id,started:room.state.phase!=='room',serverTime:t};
}
function clean(t) {
  for(const [code,room] of rooms) if(t-room.touched>IDLE_LIMIT) rooms.delete(code);
  for(const [key,r] of receipts) if(t-r.time>15*60*1000 || !rooms.has(r.identity.code)) receipts.delete(key);
}
function configure(room,id,body,t) {
  const current=room.state;
  if(id!==current.host) throw fault(403,'只有房主可以调整座位');
  if(current.phase!=='room') throw fault(409,'请在等候房调整座位');
  if(body.revision!==E.roomView(current,id,room.roster.length).revision) throw fault(409,'座位刚刚有变化，请核对后再保存');
  const count=body.count,remove=body.remove??[];
  if(!Number.isInteger(count)||count<4||count>8) throw fault(400,'请选择 4～8 人');
  if(!Array.isArray(remove)||remove.some(n=>!Number.isInteger(n)||n<=1||n>room.roster.length)) throw fault(400,'请选择仍在等候的非房主座位');
  const board=E.boards(count).find(b=>b.id===body.boardId);
  if(!board) throw fault(400,'请选择与当前人数匹配的板子');
  const kept=room.roster.filter(p=>!remove.includes(p.id));
  if(kept.length>count) throw fault(400,'已就座人数超过所选人数，请先选择要移出的玩家');
  const newIds=new Map(kept.map((p,i)=>[p.id,i+1]));
  const a=newIds.get(current.A) || (newIds.get(current.B)===1?2:1);
  const b=newIds.get(current.B) || (a===2?1:2);
  const next=E.createRoom({count,boardId:board.id,revenge:body.revenge,A:a,B:b,
    names:kept.map(p=>p.name),seed:current.seed},current.createdAt);
  next.roomCode=room.code;next.epoch=current.epoch+1;next.revision=current.revision+1;
  next.publicLog=[...current.publicLog,'房间已调整为 '+count+' 人'+board.name];next.events=[...next.publicLog];
  const newTokens=new Map();
  for(const [hash,oldId] of room.tokens) {
    if(newIds.has(oldId)) newTokens.set(hash,newIds.get(oldId));
    else room.removed.add(hash);
  }
  room.roster=kept.map((p,i)=>({name:p.name,id:i+1}));room.tokens=newTokens;room.state=next;room.touched=t;
}
async function handleRoomApi(req,res) {
  const path=(req.url||'/').split('?')[0];
  if(!/^\/api\/rooms(?:\/|$)/.test(path)) return false;
  try {
    const match=/^\/api\/rooms(?:\/(\d{6})(?:\/(join|action|settings))?)?\/?$/.exec(path);
    if(!match) throw fault(404,'没有这个房间入口');
    const [,code,operation]=match;
    if((code && !operation ? 'GET':'POST')!==req.method) throw fault(405,'请求方法有误');
    const body=req.method==='POST'?await json(req):{};
    const t=Date.now();clean(t);
    const requestKey=(!code||operation==='join') && /^[0-9a-f]{48}$/i.test(body.requestId||'') ? tokenHash(path+':'+body.requestId) : null;
    if(requestKey && receipts.has(requestKey)){
      const previous=receipts.get(requestKey).identity;
      const seat=rooms.get(previous.code)?.tokens.get(tokenHash(previous.token));
      if(!seat) throw fault(410,'该座位已被移出，请重新入座');
      send(res,200,{...previous,seat});return true;
    }
    const respondAdmission=identity=>{
      if(requestKey) receipts.set(requestKey,{time:t,identity});
      send(res,201,identity);
    };
    if(!code) {
      const count=Number(body.count ?? body.size ?? 6);
      if(!Number.isInteger(count)||count<4||count>8) throw fault(400,'请选择 4～8 人');
      const name=field(body.name,'房主',14);
      if(rooms.size>=MAX_ROOMS) throw fault(503,'当前房间已满，请稍后再试');
      let newCode; do {newCode=String(randomInt(100000,1000000));} while(rooms.has(newCode));
      const state=E.createRoom({count,boardId:body.boardId||'standard',revenge:body.revenge,A:body.A??1,B:body.B??2},t);
      state.roomCode=newCode;const room={code:newCode,state,roster:[],tokens:new Map(),removed:new Set(),touched:t};
      const identity=admit(room,name);rooms.set(newCode,room);respondAdmission(identity);return true;
    }
    const room=rooms.get(code);if(!room) throw fault(404,'房间不存在或已结束');
    if(req.method==='GET' && new URL(req.url,'http://localhost').searchParams.get('preview')==='1') {
      seatOf(room,req);
      send(res,200,{resumable:E.tickRoom(room.state,t).phase!=='result'});return true;
    }
    room.state=E.tickRoom(room.state,t);
    if(operation==='join') {
      if(room.state.phase!=='room') throw fault(409,'本局已开始，请从原设备返回');
      if(room.roster.length>=room.state.count) throw fault(409,'座位已满');
      const name=field(body.name,'玩家 '+(room.roster.length+1),14);
      respondAdmission(admit(room,name));return true;
    }
    const id=seatOf(room,req);room.touched=t;
    if(operation==='settings') configure(room,id,body,t);
    if(operation==='action') {
      if(!Number.isSafeInteger(body.revision)) throw fault(400,'请先刷新当前回合');
      room.state=E.playRoom(room.state,id,body.value,body.revision,room.roster.length,t);
    }
    send(res,200,snapshot(room,id,t));return true;
  } catch(e) {send(res,e.status || (e instanceof RangeError?400:500),{error:e.status||e instanceof RangeError?e.message:'服务暂时无法处理本次请求'});return true;}
}
module.exports={handleRoomApi};
