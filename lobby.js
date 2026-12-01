(function(){
  "use strict";
  const by=id=>document.getElementById(id);
  const icon=window.wolfIcon;
  const esc=value=>String(value??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  const content=by("homeContent"),panel=by("panel"),body=by("panelBody");
  const roles = [
    ["狼人","夜里选择一名其他存活玩家落刀。两名狼人各自选人，刀权跟着身份走。"],
    ["预言家","每晚查验一名其他存活玩家，私下得知身份与当前组别。先换组再查验，结果反映的是当晚的组别。"],
    ["女巫","全局一瓶解药、一瓶毒药，每晚至多用一瓶。解药可以自救。两狼刀中同一人也只需一瓶解药。四人局从第二夜起可用毒。"],
    ["猎人","你被刀或被放逐时，可以开枪带走一名仍存活的玩家，也可以放弃。中毒或殉情出局时无法开枪。"],
    ["守卫","每晚守护一名活人，可以自守，不能连续两夜守同一人。若女巫同时对你守的刀口使用解药，那名玩家仍会出局。"],
    ["狼美人","每晚可落刀，也可魅惑另一人，不能连续两夜魅惑同一人。你被刀或被放逐时，仍被你魅惑的活人随你出局。你被毒死时，对方不会殉情。"],
    ["禁言长老","夜里可以让另一名玩家在次日禁言。对方仍可投票和发动技能。不能连续两晚禁同一人。"],
    ["白痴","首次被公投选中时翻牌留场，当天放逐结束。之后仍可发言并计入本组存活人数，但不能投票，也不能再被放逐。"]
  ];
  const extraRoles = [
    ["骑士","整局一次，白天辩论时可向另一名活人发起决斗。对方和你同组，你出局。对方和你不同组，对方出局。"],
    ["乌鸦","每晚可以给一人增加一张放逐票，天亮时公布被选中的人。"],
    ["白狼王","夜间参与出刀。白天发言时可以自爆，带一名玩家一起出局，随后直接入夜。"],
    ["守墓人","每晚可得知前一天被公投放逐的玩家出局时属于哪一组。"],
    ["魔术师","每晚可以互换两名玩家的夜间技能目标，由小程序统一结算。"],
    ["平民","出现在 12 人新手备选板。可以站队、辩论和投票，没有专属技能。"]
  ];
  let currentRoleGroup = roles;
  const viewedRoles=new Set();
  const editions={light:"轻松版",serious:"严肃版"};
  const pageTitles={lobby:"后会狼人杀",setup:"房间设置",topics:"题库",roles:"角色图鉴"};
  const help=[
    ["入座与选组","4 到 8 人入座。A 组和 B 组各有一名代表，其他玩家私下选组，选齐后发身份牌。"],
    ["组别与身份","组别决定你和谁一起赢，身份决定你能用的技能。两组代表的组别公开，其他人私下看自己的牌。"],
    ["夜间行动","前两晚，存活的非代表玩家有一次换组机会。之后按自己的身份选择行动和目标。"],
    ["白天投票","天亮后围桌发言，再匿名投票。最高票并列时，只在并列者中复投一次。"],
    ["结算","一方已无人存活时，另一方获胜。双方同时出局或符合僵局条件时和局。结束后可看各组轨迹、逐轮记录并保存复盘图。"]
  ];
  let page="lobby",size=6,boardId="standard",revenge,detail="",roleIndex=0;
  let nickname="",creating=false;
  let edition="light",category="全部",topicLoad=null,topicError=false;
  let lastTopicId=null;
  let swipeStart=null;
  let leavingCard=false;
  const draftKey="houhui.wolf.setup.v1";
  const selectedBoard=()=>window.WolfEngine.boards(size).find(b=>b.id===boardId)||window.WolfEngine.boards(size)[0];
  const rolePath=(directory,name)=>`assets/${directory}/${encodeURIComponent(name)}.svg`;
  const getTopics=()=>Array.isArray(window.WolfTopics)?window.WolfTopics:[];
  const editionOf=t=>t.edition||"light";

  function saveDraft(){
    try {sessionStorage.setItem(draftKey,JSON.stringify({size,boardId,revenge,nickname}));} catch {}
  }
  function restoreDraft(){
    try {
      const draft=JSON.parse(sessionStorage.getItem(draftKey));
      if(!draft||!Number.isInteger(draft.size))return;
      const board=window.WolfEngine.boards(draft.size).find(b=>b.id===draft.boardId);
      if(!board)return;
      size=draft.size;boardId=board.id;
      if(board.singleWolf&&typeof draft.revenge==="boolean")revenge=draft.revenge;
      if(typeof draft.nickname==="string")nickname=draft.nickname.slice(0,12);
    } catch {}
  }
  function trackCard(card){
    const current=history.state?.wolfCard;
    if(current?.kind===card.kind&&current.id===card.id&&current.pack===card.pack)return;
    const state={...history.state,wolfCard:card};
    if(current)history.replaceState(state,"");else history.pushState(state,"");
  }
  function dismissPanel(){
    if(history.state?.wolfCard && (detail==="role"||detail==="topic")){
      if(!leavingCard){leavingCard=true;history.back();}
    }else close();
  }
  function sheet(title,html) {
    detail="";
    by("panelTitle").textContent=title;
    body.innerHTML=html;
    if(!panel.open)panel.showModal();
    panel.scrollTop=0;
  }
  function close(){if(panel.open)panel.close();}
  function notifyError(message){
    if(!panel.open && by("startError")){by("startError").textContent=message;return;}
    let node=body.querySelector('[role="alert"]');
    if(!node){node=document.createElement("p");node.className="sheet-error";node.setAttribute("role","alert");body.append(node);}
    node.textContent=message;
  }
  function home(){
    close();by("roomView").hidden=true;by("homeView").hidden=false;
    document.body.classList.remove("room-active");
    if(history.state?.wolfLibrary==="setup")history.back();
    displayPage("lobby");
  }
  window.showLobby=home;
  function portrait(name){
    return `<span class="role-portrait" data-portrait="${esc(name)}" data-viewed="${viewedRoles.has(name)}"><img src="${rolePath("role-icons",name)}" alt=""></span>`;
  }
  function roleGrid(group){
    return `<div class="role-grid">${group.map(([name],i)=>`<button data-role="${i}" data-pack="${group===extraRoles?"extra":"core"}">${portrait(name)}<span>${esc(name)}</span></button>`).join("")}</div>`;
  }
  function showRole(i,group=roles){
    const direction=panel.open&&detail==="role"?Math.sign(i-roleIndex):0;
    currentRoleGroup=group;roleIndex=(i+group.length)%group.length;
    const [name,description]=group[roleIndex];
    trackCard({kind:"role",id:name,pack:group===roles?"core":group===extraRoles?"extra":"board"});
    viewedRoles.add(name);
    content.querySelector(`[data-portrait="${name}"]`)?.setAttribute("data-viewed","true");
    sheet(name,`<div class="story-progress" role="group" aria-label="第 ${roleIndex+1} 张，共 ${group.length} 张">${group.map((_,n)=>`<i aria-hidden="true" class="${n<=roleIndex?"on":""}"></i>`).join("")}</div><div class="role-detail"><div class="role-stage">${window.WolfMotion.role(name,"role-motion")}</div><p>${esc(description)}</p></div><div class="button-pair"><button class="outline" data-action="prev-role">上一张</button><button class="solid" data-action="next-role">下一张</button></div>`);
    body.querySelector(".role-detail").dataset.direction=String(direction);
    detail="role";
  }
  const onlineRooms=()=>/^https?:$/.test(location.protocol);
  const createButton=()=>`<button class="start-primary" id="heroPlay"${creating?" disabled":""}>${creating?"正在建房…":"创建房间"}</button>`;
  function renderLobby(){
    const online=onlineRooms(),boardName=esc(selectedBoard().name);
    return `<div class="entry-screen">
      <div class="entry-art" aria-hidden="true"><div class="entry-card"><img src="assets/card-art/png/狼人.png" alt="" width="576" height="576"></div></div>
      <div class="entry-actions">
        <button class="entry-setting" data-page="setup" data-action="setup" aria-label="房间设置，${size} 人，${boardName}">${size} 人 · ${boardName}${icon("right",14)}</button>
        <p class="sheet-error" id="startError" role="alert"></p>
        ${online?createButton():'<button class="start-primary" id="practicePlay">本机试玩</button>'}
        ${online?'<button class="entry-join" data-action="join">加入房间</button>':""}
      </div>
    </div>`;
  }
  function renderSetup(){
    const board=selectedBoard();
    const localPhase=window.WolfRoom.savedPhase();
    const lineup=board.roles.map(name=>`<li data-lineup-role="${esc(name)}"><button type="button" data-preview-role="${esc(name)}" aria-label="查看${esc(name)}身份牌">${portrait(name)}<span>${esc(name)}</span></button></li>`).join("");
    return `<div class="start-screen">
      <div class="config-body">
        <fieldset class="size-control"><legend>玩家人数</legend><div class="size-options">${[4,5,6,7,8].map(n=>`<button data-size="${n}" aria-pressed="${n===size}" aria-label="${n} 人">${n}<span>人</span></button>`).join("")}</div></fieldset>
        <section class="deal-settings" aria-labelledby="dealLabel"><div class="lineup-header"><h3 id="dealLabel">本局角色</h3><button class="board-picker" data-action="board" aria-label="更换板子，当前${esc(board.name)}">${esc(board.name)}${icon("right",14)}</button></div>
          <ul class="lineup" data-columns="${size===5||size===6?3:4}" aria-label="本局角色">${lineup}</ul>
        </section>
        <label class="native-nickname" for="nickname"><span>我的昵称</span><input id="nickname" maxlength="12" autocomplete="nickname" enterkeyhint="done" placeholder="房主" value="${esc(nickname)}"></label>
      </div>
      <div class="start-actions">
        <p class="sheet-error" id="startError" role="alert"></p>
        ${onlineRooms()?createButton():'<button class="start-primary" id="practicePlay">本机试玩</button>'}
        <div class="other-actions">${onlineRooms()?'<button id="practicePlay">本机试玩</button>':""}${localPhase?`<button id="resumeGame">${localPhase==="result"?"查看上局复盘":"继续试玩"}</button>`:""}</div>
      </div></div>`;
  }
  function boardSheet(){
    const available=window.WolfEngine.boards(size),board=selectedBoard();
    sheet("选择板子",`<div class="setting-list">${available.map(b=>`<button class="setting-item" data-board="${b.id}" aria-pressed="${b.id===board.id}"><span>${esc(b.name)}</span>${b.id===board.id?icon("check",19):""}</button>`).join("")}</div><p class="sheet-lineup">${board.roles.map(esc).join("、")}</p>${board.singleWolf?`<label class="setting-check"><input type="checkbox" id="revenge" ${(revenge??board.revengeDefault)?"checked":""}>启用复仇之刀</label>`:""}<button class="text-button" id="help">${icon("book",17)}玩法说明</button><div class="form-actions"><button class="solid" data-action="done">完成</button></div>`);
  }
  function roomOptions(){return {size,count:size,boardId,board:boardId,revenge:revenge??selectedBoard().revengeDefault};}
  function startPractice(){return window.WolfRoom.open({...roomOptions(),names:[nickname.trim()]});}
  async function openCreate(){
    if(creating)return;
    creating=true;
    const btn=by("heroPlay");btn.disabled=true;btn.textContent="正在建房…";
    by("startError").textContent="";
    try {await window.WolfFriends.create({...roomOptions(), name:nickname.trim()||"房主"});}
    catch(err){if(btn.isConnected&&!panel.open&&!by("homeView").hidden)notifyError(err.message);}
    finally {creating=false;const current=by("heroPlay");if(current){current.disabled=false;current.textContent="创建房间";}}
  }
  function openPractice(){
    const phase=window.WolfRoom.savedPhase();
    if(!phase)return startPractice();
    sheet("本机试玩",`<p class="sheet-copy">开始新局会替换上局记录。</p><div class="button-pair"><button class="outline" id="startLocal">开始新局</button><button class="solid" data-action="resume-local">${phase==="result"?"查看上局复盘":"继续试玩"}</button></div>`);
  }

  function loadTopics(){
    if(topicLoad||window.WolfTopics||topicError)return;
    const script=document.createElement("script");topicLoad=script;script.src="assets/topics.js";
    script.onload=()=>{topicLoad=null;topicError=!Array.isArray(window.WolfTopics);if(page==="topics"){render();restoreCard();}};
    script.onerror=()=>{topicLoad=null;topicError=true;script.remove();if(page==="topics")render();};
    document.head.append(script);
  }
  function renderTopics(){
    const all=getTopics();
    if(!all.length){loadTopics();return topicError?'<p class="sheet-copy">题库暂时打不开。</p><button class="outline" data-action="retry-topics">重新加载</button>':'<p class="sheet-copy" role="status">正在打开题库…</p>';}
    const available=Object.keys(editions).filter(key=>all.some(t=>editionOf(t)===key));
    if(!available.includes(edition))edition=available[0];
    const bank=all.filter(t=>editionOf(t)===edition);
    const categories=["全部",...new Set(bank.map(t=>t.category))];
    if(!categories.includes(category))category="全部";
    const visible=bank.filter(t=>category==="全部"||t.category===category);
    return `<div class="library-page">${available.length>1?`<div class="edition-switch" role="group" aria-label="题库版本">${available.map(key=>`<button data-edition="${key}" aria-pressed="${key===edition}">${esc(editions[key])}</button>`).join("")}</div>`:""}
      <div class="library-toolbar"><select id="topicCategory" class="lib-select" aria-label="题目分类">${categories.map(c=>`<option${c===category?" selected":""}>${esc(c)}</option>`).join("")}</select><button class="shuffle-button" data-action="draw-topic">${icon("shuffle",17)}随机看一题</button></div>
      <div class="topic-list">${visible.map(t=>`<button class="list-row" data-topic="${esc(t.id)}"><span>${esc(t.question)}</span>${icon("right",15)}</button>`).join("")}</div></div>`;
  }
  function topicInfo(t){
    if(page!=="topics"||!t)return;
    trackCard({kind:"topic",id:t.id});
    lastTopicId=t.id;
    const source=t.source;
    const sourceDetails=source && /^https?:\/\//i.test(source.url)
      ? `<details class="rule topic-source"><summary>题目出处</summary><p><a href="${esc(source.url)}" target="_blank" rel="noopener noreferrer">${esc(source.label)}</a></p><p>${esc(source.kind)}。${esc(source.note)}</p></details>`
      : "";
    sheet("题卡",`<h3 class="topic-question">${esc(t.question)}</h3><ul class="topic-options">${t.options.map((a,i)=>`<li><b>${i===0?"A":"B"}</b><span>${esc(a)}</span></li>`).join("")}</ul>${t.followUp?`<details class="rule"><summary>再聊一句</summary><p>${esc(t.followUp)}</p></details>`:""}${sourceDetails}<div class="form-actions"><button class="outline" data-action="draw-topic">换一题</button></div>`);
    detail="topic";
  }
  const boardRoles=()=>selectedBoard().roles.map(name=>roles.find(role=>role[0]===name));
  function restoreCard(){
    const card=history.state?.wolfCard;
    if(card?.kind==="role" && (page==="setup"||page==="roles")){
      const group=page==="setup"?boardRoles():card.pack==="extra"?extraRoles:roles;
      const index=group.findIndex(([name])=>name===card.id);
      if(index>=0){
        if(group===extraRoles)content.querySelector(".role-extras").open=true;
        showRole(index,group);
      }
    }else if(card?.kind==="topic"&&page==="topics")topicInfo(getTopics().find(t=>t.id===card.id));
  }
  function render(){
    by("screenTitle").textContent=pageTitles[page];
    by("appMast").dataset.page=page;
    content.dataset.page=page;
    by("libraryBack").hidden=page==="lobby";
    by("libraryNav").hidden=page!=="lobby";
    if(page==="lobby")content.innerHTML=renderLobby();
    else if(page==="setup")content.innerHTML=renderSetup();
    else if(page==="topics")content.innerHTML=renderTopics();
    else content.innerHTML=`<div class="catalog-page">${roleGrid(roles)}<details class="role-extras"><summary>扩展与备选角色</summary>${roleGrid(extraRoles)}</details></div>`;
  }
  function displayPage(next){
    const previous=page;
    close();page=next;render();window.scrollTo(0,0);
    if(next==="lobby")by("homeView").querySelector(`button[data-page="${previous}"]:not([hidden])`)?.focus({preventScroll:true});
    else by("screenTitle").focus({preventScroll:true});
  }
  function navigate(next){
    if(!Object.hasOwn(pageTitles,next)||next===page)return;
    if(next==="lobby"&&history.state?.wolfLibrary){history.back();return;}
    if(next!=="lobby")history.pushState(next==="topics"?{wolfLibrary:next,edition,category}:{wolfLibrary:next},"");
    displayPage(next);
  }
  function restoreFilters(){
    const state=history.state;
    const savedEdition=Object.hasOwn(editions,state?.edition)?state.edition:"light";
    const savedCategory=typeof state?.category==="string"?state.category:"全部";
    const changed=edition!==savedEdition||category!==savedCategory;
    edition=savedEdition;category=savedCategory;return changed;
  }
  function restorePage(){
    leavingCard=false;
    if(by("homeView").hidden)return;
    const next=pageFromHistory();
    const filtersChanged=next==="topics"&&restoreFilters();
    if(next!==page)displayPage(next);
    else if(filtersChanged)render();
    if(history.state?.wolfCard)restoreCard();
    else if(panel.open)close();
  }
  window.addEventListener("popstate",restorePage);
  document.addEventListener("click",e=>{
    const b=e.target.closest("button");if(!b||by("roomView").contains(b))return;
    if(b.id==="heroPlay")return openCreate();
    if(b.id==="practicePlay")return openPractice();
    if(b.id==="startLocal"){close();return startPractice();}
    if(b.id==="resumeGame"||b.dataset.action==="resume-local"){close();return window.WolfRoom.resume();}
    if(b.id==="help")return sheet("玩法说明",help.map(([q,a],i)=>`<details class="rule"${i===0?" open":""}><summary>${q}</summary><p>${a}</p></details>`).join("")+'<div class="form-actions"><button class="solid" data-action="board">返回板子配置</button></div>');
    if(b.id==="panelClose"||b.dataset.action==="done")return dismissPanel();
    if(b.dataset.page)return navigate(b.dataset.page);
    if(b.dataset.size){if(size===Number(b.dataset.size))return;size=Number(b.dataset.size);boardId="standard";revenge=undefined;saveDraft();render();content.querySelector(`[data-size="${size}"]`).focus({preventScroll:true});return;}
    if(b.dataset.board){if(boardId===b.dataset.board)return;boardId=b.dataset.board;revenge=undefined;saveDraft();render();boardSheet();body.querySelector(`[data-board="${boardId}"]`)?.focus({preventScroll:true});return;}
    if(b.dataset.role!==undefined)return showRole(Number(b.dataset.role),b.dataset.pack==="extra"?extraRoles:roles);
    if(b.dataset.previewRole){
      const deck=boardRoles();
      return showRole(deck.findIndex(([name])=>name===b.dataset.previewRole),deck);
    }
    if(b.dataset.edition&&page==="topics"){edition=b.dataset.edition;category="全部";saveFilters();render();content.querySelector(`[data-edition="${edition}"]`)?.focus({preventScroll:true});return;}
    if(b.dataset.topic)return topicInfo(getTopics().find(t=>t.id===b.dataset.topic));
    switch(b.dataset.action){
      case "board":return boardSheet();
      case "join":return window.WolfFriends.joinForm("",nickname.trim());
      case "prev-role":return showRole(roleIndex-1,currentRoleGroup);
      case "next-role":return showRole(roleIndex+1,currentRoleGroup);
      case "retry-topics":topicError=false;return render();
      case "draw-topic":{
        if(page!=="topics")return;
        const list=getTopics().filter(t=>editionOf(t)===edition&&(category==="全部"||t.category===category));
        const choices=list.length>1?list.filter(t=>t.id!==lastTopicId):list;
        return topicInfo(choices[Math.floor(Math.random()*choices.length)]);
      }
    }
  });
  function saveFilters(){history.replaceState({...history.state,edition,category},"");}
  content.addEventListener("change",e=>{if(e.target.id==="topicCategory"){category=e.target.value;saveFilters();render();by("topicCategory").focus({preventScroll:true});}});
  body.addEventListener("change",e=>{if(e.target.id==="revenge"){revenge=e.target.checked;saveDraft();}});
  content.addEventListener("input",e=>{if(e.target.id==="nickname"){nickname=e.target.value;saveDraft();}});
  content.addEventListener("keydown",e=>{if(e.target.id==="nickname"&&e.key==="Enter"&&!e.isComposing){e.preventDefault();e.target.blur();}});
  panel.addEventListener("cancel",e=>{if(history.state?.wolfCard){e.preventDefault();dismissPanel();}});
  panel.addEventListener("click",e=>{if(e.target===panel){const r=panel.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)dismissPanel();}});
  panel.addEventListener("touchstart",e=>{
    swipeStart=detail==="role"&&e.touches.length===1?e.touches[0]:null;
  },{passive:true});
  panel.addEventListener("touchcancel",()=>{swipeStart=null;});
  panel.addEventListener("touchend",e=>{
    const start=swipeStart;swipeStart=null;
    if(!start||detail!=="role"||e.touches.length)return;
    const dx=e.changedTouches[0].clientX-start.clientX,dy=e.changedTouches[0].clientY-start.clientY;
    if(Math.abs(dx)<=45||Math.abs(dx)<=Math.abs(dy)*1.4)return;
    if(e.cancelable)e.preventDefault();
    showRole(roleIndex+(dx<0?1:-1),currentRoleGroup);
  },{passive:false});
  panel.addEventListener("keydown",e=>{if(detail==="role"&&["ArrowLeft","ArrowRight"].includes(e.key)){e.preventDefault();showRole(roleIndex+(e.key==="ArrowLeft"?-1:1),currentRoleGroup);}});
  window.Hall={sheet,close,esc,notifyError,render,home};
  restoreDraft();
  function pageFromHistory(){
    const state=history.state;
    if(Object.hasOwn(pageTitles,state?.wolfLibrary))return state.wolfLibrary;
    return state?.wolfCard?.pack==="board"?"setup":"lobby";
  }
  page=pageFromHistory();
  if(page==="topics")restoreFilters();
  function showInitialPage(){render();restoreCard();}
  if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",showInitialPage,{once:true});
  else showInitialPage();
})();
