(function () {
  "use strict";
  const STORAGE = "houhui.wolf.room.v1";
  const NAMES = ["阿岚","小满","阿禾","小野","林森","阿澈","南星","图图"];
  const SETUP_STEPS = ["入座","选组","发牌"];
  const ROUND_STEPS = ["夜间","天亮","发言","投票"];
  const DARK = new Set(["switch","night","potion","hunter"]);
  const NIGHT_VERBS = {"选择刀口":"落刀","魅惑一人":"魅惑","守护一人":"守护","查验一人":"查验","禁言一人":"禁言","使用复仇之刀":"复仇"};
  const TABLE_MOTION = {stance:"choose",reveal:"deal",switch:"night",night:"night",potion:"night",dawn:"dawn",debate:"dawn",vote:"vote",tie:"vote",revote:"vote",dusk:"vote",result:"result"};
  const MOTION_LABELS = {choose:"选组",deal:"发牌",night:"入夜",dawn:"天亮",vote:"投票",result:"结算"};
  const BACK = "assets/role-cards/牌背.svg";
  let lastMotion = "";
  try { lastMotion = sessionStorage.getItem("houhui.wolf.table-motion") || ""; } catch { /* Optional across page reloads. */ }
  const CORE_SKILLS = {
    狼人:"夜间可以选一名其他存活玩家落刀。",
    狼美人:"每晚可落刀，也可魅惑另一人。不能连续两夜魅惑同一人。你被刀或被放逐时，本次魅惑仍有效的活人随你出局。",
    预言家:"夜间查验一人，私下得知其身份与当前组别。",
    女巫:"全局一瓶解药、一瓶毒药，每晚至多用一瓶。解药可救一个刀口，包括自己。四人局第二夜起可用毒。",
    守卫:"夜间可守一人，也可自守。不能连续两夜守同一人，同守同救仍出局。",
    猎人:"你被刀或被放逐时，可开枪带走一名仍存活的玩家，也可放弃。中毒或殉情出局时无法开枪。",
    禁言长老:"每晚可让一名其他玩家次日禁言，不能连续两夜禁同一人。对方仍可投票和使用技能。",
    白痴:"首次被公投放逐时翻牌存活，此后不能投票，也不能再被放逐。"
  };
  const ICON_PATHS = {
    back:'<path d="m14.5 5.5-6.5 6.5 6.5 6.5"/>',
    close:'<path d="m6 6 12 12M18 6 6 18"/>',
    settings:'<path d="M4 6h6m5 0h5M4 12h10m5 0h1M4 18h2m5 0h9"/><circle cx="12" cy="6" r="2"/><circle cx="16" cy="12" r="2"/><circle cx="8" cy="18" r="2"/>',
    clock:'<circle cx="12" cy="12" r="8.5"/><path d="M12 7v5l3 2"/>',
    lock:'<rect x="5" y="10" width="14" height="10" rx="3"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/>',
    more:'<g fill="currentColor" stroke="none"><circle cx="5" cy="12" r="1.9"/><circle cx="12" cy="12" r="1.9"/><circle cx="19" cy="12" r="1.9"/></g>',
    book:'<path d="M4 5.5c3-1 5.5-.6 8 1 2.5-1.6 5-2 8-1v13c-3-1-5.5-.6-8 1-2.5-1.6-5-2-8-1zM12 7v12"/>',
    eye:'<path d="M2.5 12s3.4-6 9.5-6 9.5 6 9.5 6-3.4 6-9.5 6-9.5-6-9.5-6Z"/><circle cx="12" cy="12" r="2.5"/>',
    check:'<path d="m5 12 4.5 4.5L19 7"/>',
    list:'<path d="M8 6h12M8 12h12M8 18h12"/><circle cx="4" cy="6" r=".7"/><circle cx="4" cy="12" r=".7"/><circle cx="4" cy="18" r=".7"/>'
  };
  let state = null;
  let options = null;
  let selected = null;
  let active = false;
  let sheet = "";
  let openPrivateState = "";
  let timer = null;
  let focusReturn = null;
  let currentPromptKey = "";
  let memorySave = null;
  let lastRoomNotice = "";
  let remote = null;
  let remoteView = null;
  let unsubscribe = null;
  let submitting = false;
  let confirmedWaitKey = "";
  let networkNote = "";
  const E = () => window.WolfEngine;
  const room = () => document.getElementById("roomView");
  const esc = value => String(value ?? "").replace(/[&<>"']/g, ch => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"})[ch]);
  const icon = key => `<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${ICON_PATHS[key] || ""}</svg>`;
  const avatar = id => `assets/avatar-${Math.max(1,Math.min(8,Number(id)||1))}.svg`;
  const illustratedRoles = new Set([...Object.keys(CORE_SKILLS), "骑士", "乌鸦", "白狼王", "守墓人", "魔术师", "平民"]);
  const roleIcon = role => illustratedRoles.has(role)
    ? `<img class="wr-role-icon" src="assets/role-icons/${encodeURIComponent(role)}.svg" alt="">` : "";
  const current = () => remote ? remoteView : E().view(state);
  function load() {
    try {
      const parsed = JSON.parse(localStorage.getItem(STORAGE) || "null") || memorySave;
      if (!parsed?.state || !parsed?.options) return null;
      E().view(parsed.state);
      return parsed;
    } catch { return memorySave; }
  }
  function save() {
    if(remote) return;
    memorySave = {version:1, options, state};
    try { localStorage.setItem(STORAGE,JSON.stringify(memorySave)); } catch { /* Keep the active room usable if the browser blocks local storage. */ }
  }
  function normalize(input={}) {
    const count = Math.min(8,Math.max(4,Number.parseInt(input.size ?? input.count,10) || 6));
    const boards = E().boards(count);
    const board = boards.find(b => b.id === (input.boardId || input.board) || b.name === input.board) || boards[0];
    const names = Array.from({length:count},(_,i) => String(input.names?.[i] || NAMES[i]).trim().slice(0,14) || NAMES[i]);
    const seat = (n,fallback) => Number.isInteger(Number(n)) && Number(n)>=1 && Number(n)<=count ? Number(n) : fallback;
    const A = seat(input.A,2);
    const draftB = seat(input.B,3);
    const B = draftB===A ? (A%count)+1 : draftB;
    return {count,boardId:board.id,names,me:seat(input.me,1),A,B,
      revenge:!!board.singleWolf && (input.revenge ?? board.revengeDefault)};
  }
  function ensureMounted() {
    const el = room();
    if (el.dataset.mounted) return;
    el.dataset.mounted = "true";
    el.addEventListener("click",handleClick);
    el.addEventListener("change",handleChange);
    el.addEventListener("submit",handleSubmit);
    el.addEventListener("cancel",event => { if(event.target.matches(".wr-sheet")) {event.preventDefault();closeSheet();} },true);
  }
  function activate() {
    ensureMounted();
    active = true;
    document.getElementById("homeView").hidden = true;
    room().hidden = false;
    document.body.classList.add("room-active");
    sheet = ""; openPrivateState = ""; selected = null; currentPromptKey = ""; confirmedWaitKey = "";
    clearInterval(timer);
    render(true);
    window.scrollTo(0,0);
    timer = setInterval(tick,350);
  }
  function start(input) {
    disconnect();
    options = normalize(input);
    state = E().create(options);
    lastRoomNotice = "";
    save();
    activate();
  }
  function resume() {
    const data = load();
    if (!data) return false;
    disconnect();
    options = normalize(data.options);
    state = data.state;
    lastRoomNotice = "";
    state = E().tick(state,Date.now());
    save(); activate(); return true;
  }
  function leave() {
    const adapter=remote;
    save(); leaveView();
    if(adapter) adapter.leave(); else window.showLobby();
  }
  function leaveView() {
    active = false; closeSheet(false); clearInterval(timer); timer = null;
    disconnect();
    room().replaceChildren();
    room().hidden = true;
    document.body.classList.remove("room-active");
  }
  function disconnect() {
    if(typeof unsubscribe==="function") unsubscribe();
    unsubscribe=null; remote=null; remoteView=null; submitting=false; networkNote="";
  }
  function openRemote(adapter) {
    disconnect(); remote=adapter; state=null; lastRoomNotice="";
    const view=remoteView=adapter.view;
    options={count:view.players.length,boardId:view.board.id,names:view.players.map(p=>p.name),
      A:view.A,B:view.B,me:view.me.id,revenge:view.revenge};
    activate();
    unsubscribe=adapter.subscribe(next=>{
      if(!active || remote!==adapter) return;
      remoteView=next?.phase ? next : adapter.view;
      if(submitting) return;
      const now=current();
      const key=promptKey(now);
      if(currentPromptKey!==key) {
        const keepPrivate=!!openPrivateState && openPrivateState===privateState(now);
        if(!keepPrivate) closeSheet(false);
        networkNote=""; render(true,keepPrivate);
      }
    });
  }
  function timerText(deadline) {
    const secs = Math.max(0,Math.ceil((deadline-Date.now())/1000));
    return `${Math.floor(secs/60)}:${String(secs%60).padStart(2,"0")}`;
  }
  function tick() {
    if (!active || document.hidden) return;
    const previous = state;
    const before = current();
    if(remote) {
      const clock=room().querySelector("[data-timer]");
      if(clock && before.deadline) clock.textContent=timerText(before.deadline);
      return;
    }
    const next = E().tick(state,Date.now());
    if (next!==previous) {
      state=next;
      if(before.phase==="stance" && current().phase==="room") lastRoomNotice="选组超时，重新开始即可。";
      save(); closeSheet(false); render(true); return;
    }
    const clock = room().querySelector("[data-timer]");
    if (clock && before.deadline) clock.textContent=timerText(before.deadline);
  }
  async function submitMove(value) {
    const view=current();
    if(remote) {
      if(submitting || view.waiting) return;
      const adapter=remote;
      submitting=true; networkNote="";
      const retryCommand=document.activeElement?.dataset.cmd==="skip"?"skip":"move";
      const dock=room().querySelector(".wr-dock");
      if(dock) dock.setAttribute("aria-busy","true");
      for(const btn of room().querySelectorAll('.wr-seat.is-target,[data-cmd="choice"],[data-cmd="pick-seat"],[data-cmd="flip"],[data-cmd="move"],[data-cmd="skip"]')) btn.disabled=true;
      const confirm=room().querySelector('[data-cmd="move"]');
      if(confirm) confirm.textContent="正在提交…";
      try {
        const next=await adapter.submit(value,view.revision);
        if(remote!==adapter || !active) return;
        if(next?.phase && next.revision>=current().revision) remoteView=next;
        else if(adapter.view?.revision>=current().revision) remoteView=adapter.view;
        const after=current();
        if(after.waiting && after.round===view.round && after.phase===view.phase) confirmedWaitKey=promptKey(after);
      } catch {
        if(remote===adapter && currentPromptKey===promptKey(current())) networkNote="操作尚未确认，请重试。";
      } finally {
        if(remote===adapter && active) {
          const advanced=currentPromptKey!==promptKey(current());
          submitting=false; closeSheet(false); render(advanced);
          if(!advanced) (room().querySelector(`[data-cmd="${retryCommand}"]`) || room().querySelector('[data-cmd="flip"]'))?.focus({preventScroll:true});
        }
      }
      return;
    }
    const previous=state;
    state=E().play(state,value,Date.now(),view.revision);
    if(state===previous) { tick(); return; }
    lastRoomNotice = view.phase==="stance" && current().phase==="room" ? "选组超时，重新开始即可。" : "";
    save();
    closeSheet(false);
    render(true);
  }
  function isNight(view) {
    return DARK.has(view.phase) && !(view.phase==="hunter" && view.tally?.length);
  }
  function roomHeading(view) {
    if(view.phase==="result") return view.result?.winner==="draw"?"本局和局":`${view.result?.winner} 组获胜`;
    if(!view.round)return remote?"好友对局":"本机试玩";
    return `第 ${view.round} ${isNight(view)?"夜":"天"}`;
  }
  function phaseTrack(view) {
    const phase=view.phase;
    const setup=["room","stance","reveal"];
    const opening=setup.includes(phase);
    const steps=opening?SETUP_STEPS:ROUND_STEPS;
    let currentStep;
    if(opening)currentStep=setup.indexOf(phase);
    else if(isNight(view))currentStep=0;
    else if(phase==="dawn")currentStep=1;
    else if(phase==="debate"||phase==="tie")currentStep=2;
    else currentStep=3;
    return `<footer class="wr-phase-track" aria-label="对局环节"><ol>${steps.map((name,i)=>`<li${i===currentStep?' aria-current="step"':""}>${name}</li>`).join("")}</ol></footer>`;
  }
  function chooseOnTable(view) {
    return ["night","potion","hunter","vote","revote"].includes(view.phase) &&
      view.choices?.length>0 && view.choices.every(c=>Number.isInteger(c.seat));
  }
  function table(view) {
    const choosing=chooseOnTable(view), count=view.players.length;
    const grouping=(view.phase==="stance"||view.phase==="switch")&&view.choices.length>0;
    const seats=view.players.map((p,i)=>{
      const angle=i*2*Math.PI/count;
      const x=(50+50*Math.sin(angle)).toFixed(3), y=(50-50*Math.cos(angle)).toFixed(3);
      const mine=p.id===view.me.id, name=p.name||`${p.id} 号`;
      const badge=!p.alive?"出局":p.muted?"禁言":p.publicRole||"";
      const indices=(choosing||grouping)?view.choices.map((c,i)=>c.seat===p.id?i:-1).filter(i=>i>=0):[];
      const target=indices.length>0, picked=indices.some(i=>view.choices[i].value===selected);
      const command=choosing && indices.length===1?`data-cmd="choice" data-index="${indices[0]}"`:'data-cmd="seat"';
      const label=[`${target?"选择":"查看"} ${p.id} 号 ${name}`,mine&&"本人",p.publicSide&&p.publicSide+" 组代表",badge].filter(Boolean).join("，");
      return `<button type="button" ${command} data-seat="${p.id}" ${target?`aria-pressed="${picked}"`:""} class="wr-seat${mine?" is-self":""}${p.alive?"":" is-out"}${badge?" has-badge":""}${target?" is-target":""}${picked?" is-picked":""}" aria-label="${esc(label)}" style="--seat-x:${x}%;--seat-y:${y}%">
        <span class="wr-avatar-wrap"><img class="wr-avatar" alt="" src="${avatar(p.id)}"><span class="wr-seat-no">${p.id}</span>${p.publicSide?`<span class="wr-affiliation" aria-hidden="true">${esc(p.publicSide)}</span>`:""}${badge?`<span class="wr-badge">${esc(badge)}</span>`:""}</span>
        <span class="wr-seat-name">${esc(name)}${mine?" · 我":""}</span></button>`;
    }).join("");
    return `<div class="wr-table" data-count="${count}" data-targets="${choosing}"><div class="wr-seat-ring" role="group" aria-label="${choosing?"选择目标座位":"所有玩家的公开座位"}">${seats}</div>
      <div class="wr-table-center">${tableArt(view)}<section class="wr-action" aria-label="当前行动">${actionCard(view)}</section>${view.waiting?"":`<div class="wr-dock">${actions(view)}</div>`}</div></div>`;
  }
  function tableArt(view) {
    const motion=view.phase==="hunter"?(isNight(view)?"night":"vote"):TABLE_MOTION[view.phase];
    if(!motion) return `<span class="wr-deck" aria-hidden="true"><img src="${BACK}" alt=""><img src="${BACK}" alt=""></span>`;
    const key=[view.roomCode,view.round,view.phase==="revote"?"revote":motion].join("|");
    const autoplay=lastMotion!==key && !["debate","tie","dusk","hunter"].includes(view.phase);
    if(autoplay) {
      lastMotion=key;
      try { sessionStorage.setItem("houhui.wolf.table-motion",key); } catch { /* Keep the current visit in memory. */ }
    }
    return window.WolfMotion.player(`assets/table-motion/${motion}.svg`, `assets/table-motion/still/${motion}.png`, MOTION_LABELS[motion]+"动画", "wr-table-art", 320, 120, autoplay, key);
  }
  function privateFaces(me) {
    const face=(name,label)=>`<span class="wr-card-face"><span class="wr-face-art"><img src="assets/role-cards/${encodeURIComponent(name)}.svg" width="320" height="448" alt=""></span>${label}</span>`;
    const role=illustratedRoles.has(me.role) ? `<span class="wr-card-face">${window.WolfMotion.role(me.role,"wr-role-motion")}<strong>${esc(me.role)}</strong></span>` : "";
    const side=me.side==="A" || me.side==="B" ? face("挺"+me.side,`<b>${me.side} 组</b>`) : "";
    return `<span class="wr-card-pair">${role}${side}</span>${me.wolfMate?`<span>同伴 ${esc(me.wolfMate)} 号</span>`:""}`;
  }
  function privateRules(view) {
    const me=view.me, skill=CORE_SKILLS[me.role];
    const representative=me.id===view.A || me.id===view.B;
    const group=representative ? "你是本组代表，整局留在本组。"
      : !me.alive ? "你已出局，组别固定。"
      : me.switched ? "你已经用过本局的换组机会。"
      : view.round>2 || (view.round===2 && (view.phase!=="switch" || view.waiting)) ? "本局换组时间已结束。"
      : "你可以在前两夜换组一次。";
    return `<div class="wr-private-note">${skill?`<p>${esc(skill)}</p>`:""}<p>${group}</p></div>`;
  }
  function choiceList(view) {
    if(!view.choices?.length || chooseOnTable(view))return "";
    return `<div class="wr-options wr-group-options" role="group" aria-label="选择组别">${view.choices.map((c,i)=>`<button type="button" class="wr-choice" data-cmd="choice" data-index="${i}" aria-pressed="${c.value===selected}">${esc(c.value)} 组</button>`).join("")}</div>`;
  }
  function confirmLabel(view) {
    if(submitting) return "正在提交…";
    const choice=view.choices?.find(c=>c.value===selected);
    if(!choice) return chooseOnTable(view)?"点选座位":view.action || "继续";
    if(view.phase==="stance") return `加入 ${choice.value} 组`;
    if(view.phase==="switch") return `${view.me.side===choice.value?"留在":"换到"} ${choice.value} 组`;
    const seat=`${choice.seat} 号`;
    if(view.phase==="vote" || view.phase==="revote") return "投给 "+seat;
    if(view.phase==="hunter") return `向 ${seat}开枪`;
    if(view.phase==="potion") return choice.value.startsWith("save:") ? "用解药救 "+seat : `对 ${seat}用毒`;
    return `${NIGHT_VERBS[view.title] || view.action} ${seat}`;
  }
  function actions(view) {
    if(view.phase==="reveal")return '<div class="wr-actions"><button type="button" class="wr-primary" data-cmd="flip">翻开我的牌</button></div>';
    const choices=view.choices?.length || 0;
    const disabled=submitting || (choices && selected===null);
    const skip=view.phase==="vote" || view.phase==="revote" ? "弃票" : view.phase==="switch" ? "留在原组" : view.phase==="potion" ? "不用药" : view.phase==="hunter" ? "不开枪" : "跳过";
    return `<div class="wr-actions"><button type="button" class="wr-primary" data-cmd="move"${disabled?" disabled":""}>${esc(confirmLabel(view))}</button>${view.canSkip && choices ? `<button type="button" class="wr-secondary" data-cmd="skip">${skip}</button>`:""}</div>`;
  }
  function buildRecapImage(view) {
    if(view.phase!=="result" || !view.result || !view.recap?.players?.length) return null;
    const canvas=document.createElement("canvas");
    const width=780, outer=44, inner=width-outer*2;
    canvas.width=width;
    const ctx=canvas.getContext("2d");
    if(!ctx) return null;
    const family='"PingFang SC","Microsoft YaHei","Noto Sans CJK SC",system-ui,sans-serif';
    const font=(px,weight=400)=>`${weight} ${px}px ${family}`;
    function lines(text,maxWidth,face) {
      ctx.font=face;
      const result=[];
      for(const paragraph of String(text || "").split(/\r?\n/)) {
        let line="";
        for(const glyph of Array.from(paragraph)) {
          if(line && ctx.measureText(line+glyph).width>maxWidth) {result.push(line);line="";}
          line+=glyph;
        }
        result.push(line);
      }
      return result;
    }
    const reason=lines(view.result.reason,inner,font(28));
    const headerHeight=206+reason.length*40;
    const rosterTitleY=headerHeight+40;
    const firstRowY=rosterTitleY+66;
    const rowData=view.recap.players.map(p=>{
      const changes=(p.history || []).filter((h,i,a)=>!i||a[i-1].side!==h.side);
      const journey=changes.length<2 ? `全程在 ${p.side} 组` : changes.map((h,i)=>i?`第 ${h.round} 夜转入 ${h.side} 组`:`开局 ${h.side} 组`).join(" → ");
      const names=lines(p.name,inner-228,font(30,640));
      const trace=lines(journey,inner-78,font(26));
      return {p,names,trace,height:24+names.length*42+trace.length*34+22};
    });
    canvas.height=firstRowY+rowData.reduce((sum,r)=>sum+r.height,0)+36;
    ctx.textBaseline="top";
    function words(text,x,y,face,color){ctx.font=face;ctx.fillStyle=color;ctx.fillText(text,x,y);}
    ctx.fillStyle="#faf8f5";ctx.fillRect(0,0,width,canvas.height);
    ctx.fillStyle="#204c40";ctx.fillRect(0,0,width,headerHeight);
    words("后会狼人杀 · 本局复盘",outer,35,font(28,600),"#d0e3da");
    const winner=view.result.winner==="draw"?"本局和局":`${view.result.winner} 组获胜`;
    words(winner,outer,94,font(58,700),"#fffaf6");
    reason.forEach((line,i)=>words(line,outer,180+i*40,font(28),"#e7f1eb"));
    words("身份与分组",outer,rosterTitleY,font(36,700),"#1c2923");
    ctx.textAlign="right";
    words(view.board.name+" · "+view.recap.players.length+" 人",width-outer,rosterTitleY+7,font(24,550),"#516459");
    ctx.textAlign="left";
    let y=firstRowY;
    for(const {p,names,trace,height} of rowData) {
      const seatX=outer+24,seatY=y+36;
      ctx.beginPath();ctx.fillStyle="#deebe3";ctx.arc(seatX,seatY,24,0,Math.PI*2);ctx.fill();
      ctx.textBaseline="middle";ctx.textAlign="center";
      words(String(p.id),seatX,seatY,font(27,700),"#2b5b46");
      ctx.textAlign="left";ctx.textBaseline="top";
      const nameX=outer+72;
      names.forEach((line,i)=>words(line,nameX,y+12+i*42,font(30,640),"#27232d"));
      ctx.textAlign="right";words(p.role,width-outer,y+14,font(28,640),"#2a5845");ctx.textAlign="left";
      trace.forEach((line,i)=>words(line,nameX,y+18+names.length*42+i*34,font(26),"#58665e"));
      y+=height;ctx.fillStyle="#d7e0da";ctx.fillRect(outer,y-1,inner,1.5);
    }
    return canvas.toDataURL("image/png");
  }
  function recap(view) {
    const roster=view.recap?.players || [];
    const history=entry=>`第 ${entry.round} 夜 · ${entry.side} 组`;
    return `<div class="wr-action-main wr-room-step"><h2>本局复盘</h2><p class="wr-prompt">${esc(view.result?.reason)}</p>
      <ul class="wr-list wr-roster">${roster.map(p=>`<li><img src="${avatar(p.id)}" alt=""><span>${esc(p.id)} 号 ${esc(p.name)} · <span class="wr-recap-role">${roleIcon(p.role)}${esc(p.role)}</span><small>${esc((p.history || []).map((h,i)=>i===0?`开局 ${h.side} 组`:history(h)).join(" → ") || `${p.side} 组`)}${p.award?" · "+esc(p.award):""}</small></span></li>`).join("")}</ul>
      <details class="wr-detail"><summary>逐轮记录</summary><ul class="wr-list">${(view.recap?.events || []).map(e=>`<li>${esc(e)}</li>`).join("")}</ul></details>
      <button type="button" class="wr-pill-btn wr-summary-button" data-cmd="poster">保存复盘图</button>
      <div class="wr-actions"><button type="button" class="${remote?"wr-primary":"wr-secondary"}" data-cmd="leave">回大厅</button>${remote?"":'<button type="button" class="wr-primary" data-cmd="replay">再来一局</button>'}</div></div>`;
  }
  function actionCard(view) {
    const phase=view.phase;
    let title=view.title, note="";
    if(phase==="room"){title=`${view.players.length} 人已入座`;note=lastRoomNotice;}
    if(phase==="stance" && !view.choices.length && !view.waiting) title=`你是 ${view.me.side} 组代表`;
    if(phase==="switch")title=view.choices.length?"选择今晚的组别":`留在 ${view.me.side} 组`;
    if(phase==="reveal")title="身份已发放";
    if(phase==="night" && !view.choices.length&&!view.me.alive)title="旁观本夜";
    if(phase==="potion" && (view.title==="女巫用药"||view.me.notes?.includes(view.prompt)))note=view.prompt;
    if(phase==="dawn" || phase==="dusk" || phase==="tie")note=view.prompt;
    if(phase==="debate" && (!view.me.alive||view.players.find(p=>p.id===view.me.id)?.muted))note=view.prompt;
    if(view.waiting) {
      const sent=confirmedWaitKey===promptKey(view)||view.prompt?.startsWith("已提交");
      if(view.title==="查验结果")note=view.prompt;
      else if(phase==="stance"||phase==="switch")title=sent?"已确认组别":"等候其他人选组";
      else if(phase==="reveal")title="身份已确认";
      else if(phase==="night"||phase==="potion")title=sent?"行动已提交":"等待夜间结算";
      else if(phase==="vote"||phase==="revote")title=sent?"投票已提交":view.title==="结算中"?"等待结算":"等待投票";
    }
    // Public outcomes and private findings can use seat numbers here; full names remain on the ring and in the log.
    for(const p of view.players)note=note.split(`${p.id} 号 ${p.name}`).join(`${p.id} 号`);
    return `<div class="wr-action-main${view.waiting?" wr-wait":""}"${view.waiting?' role="status"':""}>
      <h2 id="wr-action-title" tabindex="-1"${note?' aria-describedby="wr-stage-note"':""}>${esc(title)}</h2>${note?`<p class="wr-stage-note" id="wr-stage-note">${esc(note)}</p>`:""}
      ${choiceList(view)}${networkNote?`<p class="wr-status" role="alert">${esc(networkNote)}</p>`:""}</div>`;
  }
  function promptKey(view) {
    return [view.revision,view.phase,view.round,view.waiting,view.title,view.prompt,view.publicLog?.length,view.deadline].join("|");
  }
  function privateState(view) {
    return JSON.stringify([view.roomCode,view.phase,view.round,view.waiting,view.me,view.A,view.B]);
  }
  function render(changed=false,keepPrivate=false) {
    if(!active)return;
    const view=current(), key=promptKey(view), initial=!currentPromptKey;
    if(currentPromptKey!==key){selected=null;currentPromptKey=key;}
    room().classList.toggle("room-dark",isNight(view));
    room().dataset.phase=view.phase;
    const result=view.phase==="result";
    const previousArt=room().querySelector(".wr-table-art");
    const timer=view.deadline&&!result?`<span class="wr-timer" aria-label="剩余时间">${icon("clock")}<span data-timer>${timerText(view.deadline)}</span></span>`:"";
    const identity=view.me.role&&view.phase!=="reveal"&&!result?`<button type="button" class="wr-icon-btn" data-cmd="identity" aria-label="我的牌">${icon("lock")}</button>`:"";
    const shell=`<div class="wr-shell ${result?"wr-result":"wr-arena"}">
      <header class="wr-header"><button type="button" class="wr-icon-btn" data-cmd="leave" aria-label="回到大厅，保留进度">${icon("back")}</button>
      <h1 tabindex="-1">${esc(roomHeading(view))}</h1><div class="wr-header-tools">${timer}${identity}<button type="button" class="wr-icon-btn" data-cmd="menu" aria-label="房间菜单" aria-haspopup="dialog">${icon("more")}</button></div></header>
      ${result?`<section class="wr-action"><div class="wr-result-art">${tableArt(view)}</div>${recap(view)}</section>`:table(view)+phaseTrack(view)}</div>`;
    if(keepPrivate) {
      room().querySelector(".wr-shell").outerHTML=shell;
      focusReturn=room().querySelector(sheet==="deal"?'[data-cmd="flip"]':'[data-cmd="identity"]');
    } else room().innerHTML=shell+'<dialog class="wr-sheet" aria-labelledby="wr-sheet-heading"></dialog>';
    // Other players can acknowledge a turn while this one-shot scene is still playing.
    const nextArt=room().querySelector(".wr-table-art");
    if(previousArt && nextArt && previousArt.dataset.motionEvent===nextArt.dataset.motionEvent) nextArt.replaceWith(previousArt);
    if(changed && document.activeElement===document.body) {
      const heading=(!initial && room().querySelector(".wr-action h2[tabindex]"))||room().querySelector("h1");
      heading.focus({preventScroll:true});
      if(!initial && heading.getBoundingClientRect().top<0)window.scrollTo(0,0);
    }
  }
  function settingsBody() {
    const currentBoard=E().boards(options.count).find(b=>b.id===options.boardId);
    const nameOptions=s=>options.names.map((n,i)=>`<option value="${i+1}"${i+1===s?" selected":""}>${i+1} 号 · ${esc(n)}</option>`).join("");
    return `<form data-form="settings" class="wr-fields"><div class="wr-pair">
      <label class="wr-field">人数<select name="count">${[4,5,6,7,8].map(n=>`<option value="${n}"${options.count===n?" selected":""}>${n} 人</option>`).join("")}</select></label>
      <label class="wr-field">板子<select name="board">${E().boards(options.count).map(b=>`<option value="${esc(b.id)}"${b.id===options.boardId?" selected":""}>${esc(b.name)}</option>`).join("")}</select></label></div>
      <div class="wr-pair"><label class="wr-field">A 组代表<select name="A">${nameOptions(options.A)}</select></label><label class="wr-field">B 组代表<select name="B">${nameOptions(options.B)}</select></label></div>
      <label class="wr-toggle"${currentBoard?.singleWolf?"":" hidden"}><input type="checkbox" name="revenge"${options.revenge?" checked":""}> 开启复仇之刀</label>
      <p role="alert" class="wr-status" data-settings-error hidden></p>
      <button class="wr-primary" type="submit">保存设置</button></form>`;
  }
  function openSheet(key,trigger) {
    const view=current();
    const dialog=room().querySelector(".wr-sheet");
    const board=view.board?.roles ? view.board : E().boards(options.count).find(b=>b.id===options.boardId);
    let title="",body="";
    if(key==="menu"){
      title="房间菜单";
      const entry=(cmd,label)=>`<button type="button" class="wr-menu-item" data-cmd="${cmd}">${label}</button>`;
      body=`<p class="wr-menu-info">${remote?"好友房":"本机试玩"} <span class="wr-header-code">#${esc(view.roomCode)}</span> · ${esc(board?.name)}</p><div class="wr-menu-list">${view.phase==="room"&&!remote?entry("settings","房间设置"):""}${entry("rules","本局规则")}${entry("log","本局记录")}${["tie","dusk"].includes(view.phase)&&view.tally?.length?entry("tally","查看票数"):""}</div>`;
    } else if(key==="tally"&&["tie","dusk"].includes(view.phase)) {
      title="本轮票数";body=`<ul class="wr-list">${(view.tally||[]).map(v=>`<li>${esc(v.id)} 号 · ${esc(v.votes)} 票</li>`).join("")}</ul>`;
    } else if(key==="settings" && view.phase==="room" && !remote) { title="房间设置"; body=settingsBody(); }
    else if(key==="rules") {
      title="本局规则";
      body=`<h3>${esc(board?.name)} · ${options.count} 人</h3><p class="wr-prompt">${esc(board?.roles?.join("、"))}</p>
      <ul class="wr-list"><li>两位代表分别属于 A 组和 B 组，其余玩家私下选组。身份决定可以使用的技能。</li><li>前两夜，非代表玩家全局有一次换组机会。两位代表始终留在原组。</li><li>夜间私下行动，白天讨论并匿名放逐一人。最高票并列时只复投一次。</li><li>一方清场便获胜。双方同归、无法淘汰，或从第三轮起连续两轮无人出局时和局。</li>${board?.singleWolf?`<li>本局复仇之刀${options.revenge?"开启":"关闭"}。</li>`:""}</ul>
      <details class="wr-detail"><summary>身份与技能</summary><ul class="wr-list">${(board?.roles || []).map(r=>`<li><strong>${esc(r)}</strong>　${esc(CORE_SKILLS[r] || "")}</li>`).join("")}</ul></details>`;
    } else if(key==="seat") {
      const id=Number(trigger?.dataset.seat), p=view.players.find(p=>p.id===id);
      if(!p) return;
      title=p.id+" 号 · "+p.name;
      const status=[p.alive?"在场":"已出局",p.id===view.me.id?"本人":"",p.publicSide?p.publicSide+" 组代表":"",p.muted?"本日禁言":"",p.publicRole?"已翻牌 · "+p.publicRole:""].filter(Boolean);
      body=`<div class="wr-player-info"><img src="${avatar(p.id)}" alt=""><p>${esc(status.join(" · "))}</p></div>`;
      const matching=view.choices.map((c,index)=>({c,index})).filter(({c})=>c.seat===id);
      if(!submitting && !view.waiting && matching.length) body+='<div class="wr-options">'+matching.map(({c,index})=>`<button class="wr-choice" data-cmd="pick-seat" data-index="${index}" type="button">${esc(c.label)}</button>`).join("")+'</div>';
    } else if((key==="identity" || key==="deal"&&view.phase==="reveal"&&!view.waiting) && view.me.role) {
      title="我的牌"; body=`<div class="wr-private is-flipped">${privateFaces(view.me)}</div>
      <details class="wr-detail"><summary>技能与组别</summary>${privateRules(view)}</details>${view.me.notes?.length?`<ul class="wr-list">${view.me.notes.map(n=>`<li>${esc(n)}</li>`).join("")}</ul>`:""}${key==="deal"?'<button type="button" class="wr-primary wr-block" data-cmd="move">收好身份牌</button>':""}`;
    } else if(key==="poster" && view.phase==="result" && view.recap) {
      title="保存复盘图";
      const data=buildRecapImage(view);
      body=data ? `<img class="wr-poster" src="${data}" alt="本局复盘图，含胜负、全体玩家身份和分组记录"><div class="wr-poster-save"><a class="wr-primary" download="后会狼人杀-${esc(view.roomCode)}-复盘.png" href="${data}">下载图片</a><p>手机也可长按图片保存</p></div>` : '<p class="wr-prompt">当前浏览器无法生成图片，可返回查看逐轮记录。</p>';
    } else if(key==="log") {
      title="本局记录";body=`<ul class="wr-list">${view.publicLog?.length?view.publicLog.map(m=>`<li>${esc(m)}</li>`).join(""):"<li>等候玩家行动。</li>"}</ul>`;
    } else return;
    if(!dialog.open)focusReturn=trigger || null;
    sheet=key;
    openPrivateState=key==="deal" || key==="identity" ? privateState(view) : "";
    dialog.innerHTML=`<header><h2 id="wr-sheet-heading">${esc(title)}</h2><button type="button" class="wr-icon-btn" data-cmd="close" aria-label="关闭">${icon("close")}</button></header>${body}`;
    if(!dialog.open) dialog.showModal();else dialog.querySelector('[data-cmd="close"]').focus({preventScroll:true});
    dialog.scrollTop=0;
  }
  function closeSheet(restore=true) {
    const el=room()?.querySelector(".wr-sheet");
    if(el?.open) el.close();
    if(sheet==="identity" || sheet==="deal") el?.replaceChildren();
    if(restore && focusReturn?.isConnected) focusReturn.focus({preventScroll:true});
    sheet=""; openPrivateState=""; focusReturn=null;
  }
  function handleChange(event) {
    const form=event.target.closest("[data-form=settings]");
    if(!form) return;
    const count=Number(form.elements.count.value);
    if(event.target.name==="count") {
      const boards=E().boards(count);
      form.elements.board.innerHTML=boards.map(b=>`<option value="${esc(b.id)}">${esc(b.name)}</option>`).join("");
      const names=Array.from({length:count},(_,i)=>options.names[i] || NAMES[i]);
      for(const [key,other] of [["A","B"],["B","A"]]) {
        const field=form.elements[key];
        const old=Number(field.value);
        const fallback=key==="A"?2:3;
        const target=old<=count?old:fallback===Number(form.elements[other].value)?1:fallback;
        field.innerHTML=names.map((n,i)=>`<option value="${i+1}"${i+1===target?" selected":""}>${i+1} 号 · ${esc(n)}</option>`).join("");
      }
    }
    if(event.target.name==="board"||event.target.name==="count") {
      const b=E().boards(count).find(b=>b.id===form.elements.board.value);
      form.elements.revenge.closest("label").hidden=!b?.singleWolf;
      form.elements.revenge.checked=!!b?.revengeDefault;
    }
  }
  function handleSubmit(event) {
    if(!event.target.matches("[data-form=settings]")) return;
    event.preventDefault();
    const form=event.target, fields=form.elements;
    const error=form.querySelector("[data-settings-error]");
    if(fields.A.value===fields.B.value) {
      error.hidden=false;
      error.textContent="请为 A 组和 B 组选择不同的代表。";
      return;
    }
    const next=normalize({...options,size:Number(fields.count.value),boardId:fields.board.value,A:Number(fields.A.value),B:Number(fields.B.value),
      revenge:fields.revenge.checked});
    closeSheet(false);
    const {roomCode,createdAt}=state;
    options=next; state={...E().create(options),roomCode,createdAt}; save(); render(true);
  }
  function selectChoice(index) {
    const view=current(), choice=view.choices[index];
    if(!choice||submitting||view.waiting)return;
    selected=choice.value;
    for(const button of room().querySelectorAll('.wr-seat.is-target,.wr-group-options [data-cmd="choice"]')){
      const picked=button.dataset.seat?Number(button.dataset.seat)===choice.seat:Number(button.dataset.index)===index;
      button.setAttribute("aria-pressed",String(picked));
      if(button.dataset.seat)button.classList.toggle("is-picked",picked);
    }
    const confirm=room().querySelector('.wr-dock [data-cmd="move"]');
    if(confirm){confirm.disabled=false;confirm.textContent=confirmLabel(view);}
  }
  function handleClick(event) {
    const button=event.target.closest("button[data-cmd]");
    if(!button) {
      if(event.target.matches(".wr-sheet")) {
        const r=event.target.getBoundingClientRect();
        if(event.clientX<r.left || event.clientX>r.right || event.clientY<r.top || event.clientY>r.bottom) closeSheet();
      }
      return;
    }
    if(button.disabled || (submitting && ["choice","pick-seat","flip","move","skip"].includes(button.dataset.cmd))) return;
    switch(button.dataset.cmd) {
      case "leave": leave(); return;
      case "replay": start({...options, size:options.count}); return;
      case "seat": {
        const view=current();
        if(view.phase==="stance"||view.phase==="switch"){
          const index=view.choices.findIndex(c=>c.seat===Number(button.dataset.seat));
          if(index>=0){selectChoice(index);return;}
        }
        openSheet("seat",button);return;
      }
      case "pick-seat": {
        const index=Number(button.dataset.index);
        closeSheet();
        selectChoice(index);return;
      }
      case "choice": selectChoice(Number(button.dataset.index));return;
      case "flip": openSheet("deal",button);return;
      case "skip": submitMove(null); return;
      case "move": submitMove(selected); return;
      case "close": closeSheet(); return;
      default: openSheet(button.dataset.cmd,button);
    }
  }
  document.addEventListener("visibilitychange",()=>{
    if(!active) return;
    if(document.hidden) {
      if(sheet==="identity" || sheet==="deal") closeSheet(false);
    } else tick();
  });
  window.WolfRoom={open:start,openRemote,leaveView,resume,hasSaved:()=>!!load(),savedPhase:()=>load()?.state.phase};
})();
