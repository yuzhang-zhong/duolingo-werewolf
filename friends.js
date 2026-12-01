(() => {
  'use strict';
  const STORE='houhui.wolf.friends.v1';
  const byId=id=>document.getElementById(id);
  const H=()=>window.Hall;
  const esc=v=>H().esc(String(v??''));
  let memory={},active=null,network=null,formRequest=null,pendingRequest=null;
  function read() {
    try {return JSON.parse(localStorage.getItem(STORE)||'null')||memory;} catch {return memory;}
  }
  function save(data) {
    memory=data;
    try {localStorage.setItem(STORE,JSON.stringify(data));} catch { /* Available in this tab. */ }
  }
  function remember(identity) {
    const data=read();data.seats=data.seats||{};
    data.seats[identity.code]=identity;data.last=identity.code;save(data);
  }
  function forget(identity,keepForRecap=false) {
    const data=read(),code=identity.code;
    if(data.seats?.[code]?.token!==identity.token)return;
    if(!keepForRecap)delete data.seats[code];
    if(data.last===code)data.last=null;
    save(data);
  }
  function identityFor(code) {
    const data=read(),key=code||data.last,id=data.seats?.[key];
    return id && id.code===key && /^\d{6}$/.test(key) && /^[0-9a-f]{48}$/i.test(id.token)?id:null;
  }
  async function api(url,token,body) {
    const ctrl=new AbortController(),timeout=setTimeout(()=>ctrl.abort(),10000);
    try {
      const response=await fetch(url,{method:body===undefined?'GET':'POST',cache:'no-store',signal:ctrl.signal,
        headers:{...(token?{Authorization:'Bearer '+token}:{}),...(body===undefined?{}:{'Content-Type':'application/json'})},
        body:body===undefined?undefined:JSON.stringify(body)});
      let result;
      try {result=await response.json();} catch {throw new Error('此地址没有运行好友房服务。');}
      if(!response.ok) throw Object.assign(new Error(result?.error||'请求失败，请重试。'),{status:response.status,roomError:typeof result?.error==='string'});
      return result;
    } catch(e) {
      if(e instanceof TypeError || e.name==='AbortError') throw new Error('连接中断，恢复网络后可以回到原座位。');
      throw e;
    } finally {clearTimeout(timeout);}
  }
  function stop() {
    if(active) {clearTimeout(active.timer);active.listeners.clear();}
    active=null;
  }
  const invalidSeat=err=>err.roomError && [401,404,410].includes(err.status);
  function watchEntry() {
    const panel=byId('panel'),sheet=byId('panelBody'),home=byId('homeContent');
    const wasOpen=panel.open,sheetContent=sheet.firstElementChild,pageContent=home.firstElementChild;
    return ()=>!byId('homeView').hidden && panel.open===wasOpen && sheet.firstElementChild===sheetContent
      && (wasOpen || home.firstElementChild===pageContent);
  }
  function dismiss() {stop();H().home();}
  function supported() {
    if(/^https?:$/.test(location.protocol)) return true;
    H().sheet('开启好友房','<p class="sheet-copy">在项目目录运行下方命令，然后用浏览器打开终端显示的地址。同一 Wi-Fi 的朋友可以扫码入座。</p><pre style="white-space:pre-wrap;overflow-wrap:anywhere">node server.cjs --lan</pre><a href="http://127.0.0.1:18776/">打开本机好友房</a>');
    return false;
  }
  function message(text) {
    const node=byId('friendError');if(node) node.textContent=text;
    else H().notifyError(text);
  }
  function updateStatus(s,text) {
    if(active!==s || s.error===text) return;
    s.error=text;
    if(s.mode==='wait') {
      const node=byId('friendStatus');if(node) node.textContent=text;
    } else if(s.mode==='table') {
      let node=byId('friendConnection');
      if(!text) {node?.remove();return;}
      if(!node){node=document.createElement('p');node.id='friendConnection';node.className='sheet-error';node.setAttribute('role','status');byId('roomView').prepend(node);}
      node.textContent=text;
    }
  }
  async function copyValue(value,button) {
    let ok=false;
    try {await navigator.clipboard.writeText(value);ok=true;} catch {
      const input=document.createElement('textarea');input.readOnly=true;input.value=value;
      input.style.cssText='position:fixed;left:0;bottom:0;opacity:0';
      byId('panelBody').append(input);input.select();input.setSelectionRange(0,input.value.length);
      try{ok=document.execCommand('copy');}catch{}input.remove();button.focus();
    }
    if(!button.isConnected)return;
    if(ok && button.id==='copyRoom') byId('friendStatus').textContent='房号已复制';
    else if(ok) {const old=button.textContent;button.textContent='已复制';setTimeout(()=>{if(button.isConnected) button.textContent=old;},1500);}
    else {byId('friendStatus').textContent=value;}
  }
  function seatSettings(s) {
    const {capacity,view}=s.current;
    const detail=byId('seatManager');
    const formatOption=(value,text,selected)=>`<option value="${esc(value)}"${value===selected?' selected':''}>${esc(text)}</option>`;
    detail.innerHTML=`<summary>调整座位</summary><form id="seatSettings">
      <fieldset hidden style="min-width:0;border:0;margin:12px 0;padding:0"><legend class="block-label">移出已离席的玩家</legend></fieldset>
      <div class="choice-pair"><label class="block-label">本局人数<select id="manageCount" class="shell-select">${[4,5,6,7,8].map(n=>formatOption(n,n+' 人',capacity)).join('')}</select></label>
      <label class="block-label">板子<select id="manageBoard" class="shell-select"></select></label></div>
      <button type="button" class="text-button" id="matchCount">按在座人数调整</button>
      <label class="setting-check" id="manageKnife"><input type="checkbox" id="manageRevenge"> 开启复仇之刀</label>
      <div class="form-actions"><button class="outline" type="submit" id="saveSeats">保存调整</button></div></form>`;
    const form=byId('seatSettings'),count=byId('manageCount'),board=byId('manageBoard'),knife=byId('manageRevenge');
    const removed=()=>Array.from(form.querySelectorAll('[name=remove]:checked'),el=>Number(el.value));
    const kept=()=>s.current.roster.length-removed().length;
    function refreshKnife(first) {
      const pack=WolfEngine.boards(Number(count.value)).find(b=>b.id===board.value);
      byId('manageKnife').hidden=!pack.singleWolf;
      knife.checked=pack.singleWolf && (first?view.revenge:pack.revengeDefault);
    }
    function refreshBoards(first=false) {
      const packs=WolfEngine.boards(Number(count.value));
      const selected=first?view.board.id:board.value;
      board.innerHTML=packs.map(b=>formatOption(b.id,b.name,selected)).join('');
      refreshKnife(first);
    }
    function updateFit() {
      const n=kept();const fit=byId('matchCount');
      fit.disabled=n<4;fit.textContent=n<4?'至少需要 4 人':'按在座 '+n+' 人调整';
      byId('saveSeats').textContent=removed().length?'移出所选玩家并保存':'保存调整';
    }
    function appendSeats(previousLength) {
      const list=form.querySelector('fieldset'),newSeats=s.current.roster.slice(previousLength);
      list.insertAdjacentHTML('beforeend',newSeats.map(p=>`<label class="setting-check"><input type="checkbox" name="remove" value="${p.id}"> ${p.id} 号 · ${esc(p.name)}</label>`).join(''));
      list.hidden=s.current.roster.length<2;
      updateFit();
    }
    refreshBoards(true);appendSeats(1);
    count.onchange=()=>refreshBoards();board.onchange=()=>refreshKnife(false);
    form.onchange=updateFit;
    byId('matchCount').onclick=()=>{count.value=String(kept());refreshBoards();};
    form.onsubmit=async e=>{
      e.preventDefault();if(s.busy)return;
      if(kept()>Number(count.value)){message('在座人数超过所选人数，请勾选已离席的玩家。');return;}
      const button=byId('saveSeats');s.busy=true;button.disabled=true;
      try {
        const updated=await api('/api/rooms/'+s.identity.code+'/settings',s.identity.token,{
          count:Number(count.value),boardId:board.value,remove:removed(),revenge:knife.checked,revision:s.current.view.revision});
        if(active!==s)return;
        await handleSnapshot(s,updated);
        message('');
        if(byId('seatManager'))byId('seatManager').open=false;
        if(byId('friendStatus'))byId('friendStatus').textContent='座位已更新。';
      } catch(err){if(active===s){message(err.message);if(err.status===409)poll(s);}}
      finally{s.busy=false;if(button.isConnected)button.disabled=false;}
    };
    return appendSeats;
  }
  function onlyNewSeats(previous,current) {
    // Every host reconfiguration adds a public event. Even a same-name replacement
    // invalidates old checkboxes, while an ordinary admission only extends the roster.
    return previous && current.roster.length>previous.roster.length
      && previous.view.publicLog.length===current.view.publicLog.length
      && previous.capacity===current.capacity && previous.view.board.id===current.view.board.id
      && previous.roster.every((p,i)=>p.id===current.roster[i].id && p.name===current.roster[i].name);
  }
  function waitRoom(s,first=false,previous=null) {
    const r=s.current,v=r.view,available=r.roster,ready=available.length===r.capacity,code=s.identity.code;
    if(first) {
      H().sheet('好友房',`<div id="friendWaiting" data-code="${esc(code)}">
        <div class="friend-table"><div id="friendSeats" aria-label="房间座位"></div>
        <div class="friend-center"><h3 id="friendCount" aria-live="polite"></h3>
        <button type="button" id="copyRoom" aria-label="复制房号 ${esc(code)}"><span id="friendCode">${esc(code)}</span>${window.wolfIcon("copy",17)}</button>
        <div id="qrArea" hidden></div>
        <button type="button" id="toggleQr" class="solid" aria-controls="qrArea" aria-expanded="false">邀请朋友</button>
        <button type="submit" form="beginFriends" class="solid" id="friendStart" hidden>开始游戏</button>
        <p class="sheet-hint" id="friendGuest" hidden>等待房主开始</p>
        </div></div>
        <p class="sheet-error" id="friendError" role="alert"></p><p class="sheet-hint" id="friendStatus" role="status"></p><div id="friendControls"></div></div>`);
      byId('copyRoom').onclick=e=>copyValue(code,e.currentTarget);
      byId('toggleQr').onclick=async e=>{
        const btn=e.currentTarget,area=byId('qrArea');area.hidden=!area.hidden;btn.setAttribute('aria-expanded',String(!area.hidden));btn.textContent=area.hidden?'邀请朋友':'收起邀请';if(area.hidden)return;
        try {
          const net=network || (network=await api('/api/network'));
          if(active!==s || !area.isConnected) return;
          const link=net.base+'/?room='+code;
          if(!net.lan){area.innerHTML='<p class="sheet-hint">要让手机扫码，请在电脑上用 <code>node server.cjs --lan</code> 启动，再连接同一 Wi-Fi。</p>';return;}
          area.innerHTML=`<img class="qr-box" alt="同一 Wi-Fi 的朋友扫码加入" src="/invite/${esc(code)}.svg"><p class="sheet-hint">连同一 Wi-Fi，扫码加入。</p><button type="button" class="quiet" id="copyInvite">复制邀请链接</button>`;
          byId('copyInvite').onclick=ev=>copyValue(link,ev.currentTarget);
        } catch(err){area.textContent=err.message;}
      };
    }
    const wrap=byId('friendWaiting');if(!wrap || !byId('panel').open) return;
    const rosterKey=String(v.revision);
    if(!first && s.rosterKey===rosterKey) return;
    s.rosterKey=rosterKey;
    byId('friendCount').textContent='已入座 '+available.length+' / '+r.capacity+' 人';
    byId('friendStart').hidden=!r.isHost||!ready;
    byId('friendStart').disabled=!ready;
    byId('friendGuest').hidden=r.isHost||!ready;
    byId('friendSeats').innerHTML=Array.from({length:r.capacity},(_,i)=>{
      const p=available[i],angle=i*2*Math.PI/r.capacity;
      const position=`--seat-x:${(50+50*Math.sin(angle)).toFixed(3)}%;--seat-y:${(50-50*Math.cos(angle)).toFixed(3)}%`;
      const group=p?.id===v.A?'A':p?.id===v.B?'B':'';
      return p?`<div class="friend-seat" style="${position}"><span class="friend-avatar"><img src="assets/avatar-${p.id}.svg" alt=""><span class="friend-seat-index">${p.id}</span>${group?`<span class="friend-team" aria-label="${group} 组代表">${group}</span>`:''}</span><span class="friend-seat-name">${esc(p.name)}${p.id===r.mySeat?' · 我':''}</span></div>`:`<div class="friend-seat" style="${position}"><span class="empty-seat" aria-label="${i+1} 号空座">${i+1}</span></div>`;
    }).join('');
    const holder=byId('friendControls');
    if(!r.isHost)return;
    const opts=selected=>available.map(p=>`<option value="${p.id}"${p.id===selected?' selected':''}>${p.id} 号 · ${esc(p.name)}</option>`).join('');
    if(!first && onlyNewSeats(previous,r)) {
      s.appendSeats(previous.roster.length);
    } else {
      const expanded=byId('seatManager')?.open;
      holder.innerHTML=`<details class="rule" name="friend-settings" id="seatManager"${expanded?' open':''}></details><form id="beginFriends"></form>`;
      s.appendSeats=seatSettings(s);
      if(expanded && !s.busy)byId('friendStatus').textContent='座位已变动，请重新核对调整。';
    }
    byId('beginFriends').innerHTML=ready?`<details class="rule" name="friend-settings" id="groupLeaders"><summary>更换组代表</summary><div class="choice-pair"><label class="block-label">A 组代表<select class="shell-select" id="hostSideA">${opts(v.A)}</select></label><label class="block-label">B 组代表<select class="shell-select" id="hostSideB">${opts(v.B)}</select></label></div></details>`:'';
    byId('beginFriends').onsubmit=async event=>{
      event.preventDefault();if(!ready || s.busy)return;
      const A=Number(byId('hostSideA').value),B=Number(byId('hostSideB').value);
      if(A===B){message('请选择两位不同的组代表。');return;}
      const button=byId('friendStart');s.busy=true;button.disabled=true;
      try {await send(s,{A,B},s.current.view.revision);}
      catch(err){if(active===s) message(err.message);}
      finally{s.busy=false;if(button.isConnected)button.disabled=false;}
    };
  }
  // Rooms in a running v1 service retain their original seat tokens and timers.
  // Only the host (or the designated speaker) can advance its retired opening.
  async function handleSnapshot(s,data) {
    if(!stillCurrent(s) || (s.current && (data.view.revision<s.current.view.revision || data.serverTime<s.current.serverTime))) return;
    for(let step=0;step<2;step++) {
      const v=data.view;
      if(!["storyA","storyB"].includes(v.phase) || v.waiting || (!data.isHost && data.mySeat!==v[v.phase.slice(-1)])) break;
      data=await api('/api/rooms/'+s.identity.code+'/action',s.identity.token,{value:null,revision:v.revision});
      if(!stillCurrent(s)) return;
    }
    if(s.current && (data.view.revision<s.current.view.revision || data.serverTime<s.current.serverTime)) return;
    if(Object.hasOwn(data.view,'topic') || Object.hasOwn(data.view,'versions')) {
      const v=data.view;
      delete v.topic;delete v.versions;
      if(v.phase==='storyA' || v.phase==='storyB') {
        Object.assign(v,{phase:'stance',title:'选择组别',prompt:'等待开始分组。',deadline:null,choices:[],canSkip:false,action:'等待中',waiting:true});
      } else if(v.phase==='stance' || v.phase==='switch') {
        v.title='选择组别';
        if(v.waiting) v.prompt=v.prompt.startsWith('已提交')?'已确认，等待其他玩家。':'等待其他玩家选组。';
        else {
          v.prompt=v.phase==='switch'?'前两夜可以换一次组。':'只有你能看见自己的选择。';
          v.action=v.phase==='switch'?'确认':'确认入组';
          for(const choice of v.choices)choice.label=choice.value+' 组';
        }
      } else if(v.phase==='reveal' && !v.waiting) v.prompt='查看自己的身份与组别。';
      else if(v.phase==='result' && v.result.winner!=='draw') v.title=v.result.winner+' 组获胜';
    }
    if(s.identity.seat!==data.mySeat) {s.identity={...s.identity,seat:data.mySeat};remember(s.identity);}
    // Use one offset for the whole session so polling does not restart the card animation.
    if(s.offset==null) s.offset=Date.now()-data.serverTime;
    if(data.view.deadline!==null) data.view.deadline+=s.offset;
    const previous=s.current;s.current=data;updateStatus(s,'');
    if(data.started) {
      if(s.mode!=='table') {
        s.mode='table';H().close();
        window.WolfRoom.openRemote({get view(){return s.current.view;},
          subscribe(cb){s.listeners.add(cb);return ()=>s.listeners.delete(cb);},
          submit:(value,revision)=>send(s,value,revision),
          leave:()=>{if(s.current.view.phase==='result')forget(s.identity);dismiss();}});
      } else for(const fn of s.listeners)fn(data.view);
      return;
    }
    if(s.mode!=='wait') {
      if(s.mode==='table') window.WolfRoom.leaveView();
      s.mode='wait';byId('homeView').hidden=false;waitRoom(s,true);
      if(/^(暗投|选组)未齐/.test(data.view.publicLog?.at(-1)||'')) byId('friendStatus').textContent='选组超时，已回到等候房。';
    } else waitRoom(s,false,previous);
  }
  async function send(s,value,revision) {
    const response=await api('/api/rooms/'+s.identity.code+'/action',s.identity.token,{value,revision});
    if(active!==s) return null;
    await handleSnapshot(s,response);return active===s?s.current?.view:null;
  }
  function ownWait(s) {return byId('panel').open && byId('friendWaiting')?.dataset.code===s.identity.code;}
  function stillCurrent(s) {
    if(active!==s)return false;
    if((s.mode==='opening' && !s.atEntry()) || (s.mode==='wait' && !ownWait(s))
      || (s.mode==='retry' && (!byId('panel').open || !byId('friendStatus')))) {
      stop();return false;
    }
    return true;
  }
  function schedule(s) {
    clearTimeout(s.timer);
    if(active===s && s.current?.view.phase!=='result') s.timer=setTimeout(()=>poll(s),s.error?2300:950);
  }
  async function poll(s) {
    if(!stillCurrent(s) || s.polling)return;
    s.polling=true;
    try {
      const snapshot=await api('/api/rooms/'+s.identity.code,s.identity.token);
      await handleSnapshot(s,snapshot);
    }
    catch(err){
      if(!stillCurrent(s))return;
      if(invalidSeat(err)){
        forget(s.identity);
        if(s.mode==='opening' && s.joinName!==null){
          joinForm(s.identity.code,s.joinName,false);message(err.message);return;
        }
        if(s.mode==='table')window.WolfRoom.leaveView();
        dismiss();H().sheet('好友房','<p class="sheet-copy">'+esc(err.message)+'</p>');return;
      }
      if(s.mode==='opening'){H().sheet('重新连接','<p class="sheet-hint" id="friendStatus" role="status"></p>');s.mode='retry';}
      if(s.mode==='retry') byId('friendStatus')?.replaceChildren(err.message);
      updateStatus(s,'连接中断，正在重连…');
    } finally{s.polling=false;schedule(s);}
  }
  function connect(identity,joinName=null) {
    stop();remember(identity);
    H().render();
    const s=active={identity,joinName,current:null,mode:'opening',listeners:new Set(),timer:null,rosterKey:'',error:'',busy:false,
      atEntry:watchEntry()};
    poll(s);
  }
  async function enter(url,payload) {
    if(formRequest)return;
    const atEntry=watchEntry(),key={},signature=url+JSON.stringify(payload);formRequest=key;
    try {pendingRequest=JSON.parse(sessionStorage.getItem(STORE+'.pending')||'null')||pendingRequest;} catch {}
    if(pendingRequest?.signature!==signature) {
      const bytes=crypto.getRandomValues(new Uint8Array(24));
      pendingRequest={signature,id:[...bytes].map(n=>n.toString(16).padStart(2,'0')).join('')};
      try {sessionStorage.setItem(STORE+'.pending',JSON.stringify(pendingRequest));} catch {}
    }
    try {
      const id=await api(url,null,{...payload,requestId:pendingRequest.id});
      pendingRequest=null;try {sessionStorage.removeItem(STORE+'.pending');} catch {}
      if(atEntry()) connect(id);
      else {
        remember(id);
        if(!active && !byId('homeView').hidden && byId('homeContent').dataset.page==='lobby')H().render();
      }
      return id;
    }
    catch(err){
      if(err.status===410){pendingRequest=null;try{sessionStorage.removeItem(STORE+'.pending');}catch{}}
      if(atEntry()){message(err.message);throw err;}
      return null;
    }
    finally{if(formRequest===key)formRequest=null;}
  }
  function create(options) {
    stop();if(!supported()) return Promise.resolve(null);
    const {name='房主',count=options.size,boardId=options.board,revenge,A,B}=options;
    return enter('/api/rooms',{name,count,boardId,revenge,A,B});
  }
  function resume(code,nickname='') {
    const identity=identityFor(code);
    if(!identity || !supported())return false;
    connect(identity,nickname);return true;
  }
  async function offerSavedSeat(form) {
    const id=identityFor();
    if(!id)return;
    const stillHere=()=>{
      const last=identityFor();
      return !active && byId('panel').open && byId('friendJoin')===form && last?.code===id.code && last.token===id.token;
    };
    let state;
    try {state=await api('/api/rooms/'+id.code+'?preview=1',id.token);}
    catch(err){if(stillHere() && invalidSeat(err))forget(id);return;}
    if(!stillHere())return;
    // Older running rooms return the authenticated seat view at the same URL.
    const available=typeof state?.resumable==='boolean'?state.resumable:
      typeof state?.view?.phase==='string'?state.view.phase!=='result':null;
    if(available===false)forget(id,true);
    if(!available)return;
    const code=form.elements.joinCode,button=document.createElement('button');
    button.type='button';button.className='quiet';button.dataset.action='resume-friends';
    button.dataset.code=id.code;button.textContent='回到 '+id.code+' 号房';
    button.hidden=!!code.value;
    code.addEventListener('input',()=>{button.hidden=!!code.value;});
    button.onclick=()=>{
      if(identityFor(id.code)?.token===id.token)connect(id,form.elements.joinName.value.trim());
      else button.remove();
    };
    form.append(button);
  }
  function joinForm(raw='',nickname='',resumeKnown=true) {
    stop();if(!supported())return;
    const code=String(raw).replace(/\D/g,'').slice(0,6);
    if(resumeKnown && code && identityFor(code)){resume(code,nickname);return;}
    H().sheet('加入好友房',`<form id="friendJoin"><label for="joinCode" class="block-label">房间号</label><input id="joinCode" class="shell-input" inputmode="numeric" pattern="[0-9]{6}" minlength="6" maxlength="6" value="${esc(code)}" placeholder="6 位房间号" required>
      <label for="joinName" class="block-label">你的昵称</label><input class="shell-input" id="joinName" maxlength="14" autocomplete="nickname" value="${esc(nickname)}" placeholder="朋友怎么称呼你？" required>
      <p class="sheet-error" id="friendError" role="alert"></p><div class="form-actions"><button class="solid" type="submit">入座</button></div></form>`);
    const form=byId('friendJoin'),codeInput=form.elements.joinCode,nameInput=form.elements.joinName;
    codeInput.addEventListener('input',()=>{nameInput.required=!codeInput.value || !identityFor(codeInput.value);});
    form.onsubmit=async e=>{
      e.preventDefault();const c=codeInput.value.trim(),name=nameInput.value.trim(),button=form.querySelector('button[type=submit]');
      if(identityFor(c)){resume(c,name);return;}
      if(!name){message('请填写昵称。');return;}
      button.disabled=true;
      try {await enter('/api/rooms/'+c+'/join',{name});} catch {} finally {button.disabled=false;}
    };
    if(!code)offerSavedSeat(form);
  }
  const panel=byId('panel');
  panel.addEventListener('close',()=>{
    if(!panel.open && (active?.mode==='wait'||active?.mode==='retry')) {stop();H().render();}
  });
  new MutationObserver(()=>{
    if((active?.mode==='wait' && !byId('friendWaiting')) || (active?.mode==='retry'&&!byId('friendStatus'))) {stop();H().render();}
  }).observe(byId('panelBody'),{childList:true});
  document.addEventListener('visibilitychange',()=>{if(!document.hidden && active) {clearTimeout(active.timer);poll(active);}});
  window.WolfFriends={create,joinForm,resume,hasSaved:()=>!!identityFor()};
  const autoJoin=()=>{const c=new URLSearchParams(location.search).get('room');if(/^\d{6}$/.test(c||''))joinForm(c);};
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',autoJoin,{once:true});else autoJoin();
})();
