/* Local table with one interactive seat. Keep private game state out of the shared table. */
(() => {
  "use strict";
  const W = "狼人", B = "狼美人", S = "预言家", P = "女巫", G = "守卫", H = "猎人", M = "禁言长老", F = "白痴";
  const decks = {
    4: [["standard", "标准板", [W,S,P,G]], ["debate", "纯嘴炮板", [W,S,M,F]]],
    5: [["standard", "标准板", [W,S,P,G,H]], ["chaos", "疯癫全技板", [B,S,P,M,F]]],
    6: [["standard", "标准板", [B,S,P,G,H,M]], ["double", "双刀快局", [W,B,S,P,G,F]], ["hold", "钉子户板", [B,S,P,G,H,F]]],
    7: [["standard", "标准板", [B,S,P,G,H,M,F]], ["double", "双边互刀版", [W,B,S,P,G,H,M]]],
    8: [["standard", "标准板", [W,B,S,P,G,H,M,F]]]
  };
  const wolves = role => role === W || role === B;
  const other = side => side === "A" ? "B" : "A";
  const living = state => state.players.filter(p => p.alive);
  const player = (state,id) => state.players.find(p => p.id === id);
  const me = state => player(state,state.me);
  const byRole = (state,role) => living(state).find(p => p.role === role);
  const person = p => p.id + " 号 " + p.name;
  const copy = value => JSON.parse(JSON.stringify(value));
  const seconds = {stance:30,reveal:15,switch:10,night:20,potion:10,hunter:10,dawn:10,debate:180,vote:20,tie:30,revote:20,dusk:10};
  const skillTitle = {knife:"选择刀口",charm:"魅惑一人",guard:"守护一人",inspect:"查验一人",mute:"禁言一人",revenge:"使用复仇之刀"};
  const roleSkills = {[W]:["knife"], [B]:["knife","charm"],[S]:["inspect"],[M]:["mute"],[G]:["guard"]};
  const skillWords = {knife:"刀向",revenge:"用复仇之刀选了",charm:"魅惑",guard:"守护",inspect:"查验",mute:"禁言"};
  const defaultNames = ["你","阿禾","小满","小鹿","阿青","林林","岛岛","七七"];
  function boards(count) {
    return (decks[count] || []).map(([id,name,roles]) => ({id,name,roles:[...roles],singleWolf:roles.filter(wolves).length === 1,revengeDefault:Number(count) === 7 && id === "standard"}));
  }
  function create(options = {}, now = Date.now()) {
    const count = Number(options.count ?? 6), board = boards(count).find(b => b.id === (options.boardId || "standard"));
    if (!board) throw new RangeError("请选择 4～8 人对应的板子");
    const mine = Number(options.me ?? 1), a = Number(options.A ?? 2), b = Number(options.B ?? 3);
    if (a === b || [mine,a,b].some(n=>!Number.isInteger(n) || n<1 || n>count)) throw new RangeError("请选择不同的两位组代表及有效座号");
    const seed = options.seed == null ? Math.floor(Math.random()*4294967296) : Number(options.seed) >>> 0;
    return {version:1,revision:0,seed,createdAt:now,roomCode:String(100000+(seed%900000)),count,me:mine,A:a,B:b,board,
      revenge:board.singleWolf && Boolean(options.revenge ?? board.revengeDefault),phase:"room",round:0,deadline:null,
      players:Array.from({length:count},(_,i)=>({id:i+1,name:String(options.names?.[i] || defaultNames[i]),alive:true,side:i+1===a?"A":i+1===b?"B":null,role:null,switched:false,history:[],notes:[],revealed:false,publicRole:null,last:{},potions:{save:true,poison:true},muted:0})),
      publicLog:[],events:[],roundLoss:0,emptyRounds:0,revengeGift:null,result:null};
  }
  function random(s) {
    s.seed = (Math.imul(1664525,s.seed)+1013904223)>>>0;
    return s.seed / 4294967296;
  }
  function pick(s,arr) { return arr.length ? arr[Math.floor(random(s)*arr.length)] : null; }
  function shuffled(s,arr) {
    arr = arr.slice();
    for(let i=arr.length-1;i>0;i--) {const j=Math.floor(random(s)*(i+1)); [arr[i],arr[j]]=[arr[j],arr[i]];}
    return arr;
  }
  function enter(s,phase,t) {
    s.phase=phase; s.deadline=seconds[phase] ? t+seconds[phase]*1000 : null;
    if(s.multiplayer) {s.epoch++;s.answers={};s.turnVersion={};}
  }
  const log = (s,msg) => { s.publicLog.push(msg); s.events.push(msg); };
  const note = (s,p,msg) => p.notes.push("第 "+s.round+" 轮 · "+msg);
  const fixed = (s,p) => p.id===s.A || p.id===s.B;
  const canSwitch = (s,p) => p.alive && !fixed(s,p) && !p.switched && s.round<=2;
  function deal(s,choice,t) {
    for(const p of s.players) {
      if(!fixed(s,p)) p.side=s.multiplayer?s.answers[p.id]:p.id===s.me?choice:pick(s,["A","B"]);
      p.history=[{round:0,side:p.side}];
    }
    const seats={A:s.players.filter(p=>p.side==="A"), B:s.players.filter(p=>p.side==="B")};
    const tied=seats.A.length===seats.B.length;
    const small=tied?pick(s,["A","B"]):seats.A.length<seats.B.length?"A":"B";
    const unassigned=side=>seats[side].filter(p=>!p.role);
    const deck=s.board.roles.slice();
    function assign(side,role) {pick(s,unassigned(side)).role=role;deck.splice(deck.indexOf(role),1);}
    if(s.board.singleWolf) {
      assign(small,deck.find(wolves));
      if(tied) assign(other(small),S);
    } else {
      assign(small,B);
      assign(s.count===8 && seats[small].length===2 ? small : other(small),W);
    }
    const left=shuffled(s,s.players.filter(p=>!p.role)); left.forEach((p,i)=>p.role=deck[i]);
    const pack=s.players.filter(p=>wolves(p.role));
    if(pack.length===2 && pack[0].side===pack[1].side) {pack[0].wolfMate=pack[1].id;pack[1].wolfMate=pack[0].id;}
    log(s,"身份牌已发放");enter(s,"reveal",t);
  }
  function finish(s,winner,reason,t) {
    s.result={winner,reason};log(s,(winner==="draw"?"和局":winner+" 组获胜")+" · "+reason);enter(s,"result",t);
  }
  function clearance(s,t) {
    const sides=new Set(living(s).map(p=>p.side));
    if(sides.size===2) return false;
    finish(s,sides.size?[...sides][0]:"draw",sides.size?"另一方已全员出局":"双方同归",t);return true;
  }
  function deadlock(s,t,switchClosed) {
    const alive=living(s);
    if(alive.length!==2 || !alive.some(p=>p.revealed)) return false;
    const futureSwitch= (s.round<2 || (s.round===2 && !switchClosed)) && alive.some(p=>canSwitch(s,p));
    const gift=s.revengeGift;
    const activeKnife=gift && !gift.spent && gift.round>=s.round && player(s,gift.id).alive;
    if(futureSwitch || activeKnife || alive.some(p=>wolves(p.role) || (p.role===P&&p.potions.poison))) return false;
    finish(s,"draw","无合法淘汰手段",t);return true;
  }
  function startRound(s,t) {
    s.round++;s.roundLoss=0;s.lastNightDeaths=[];s.lastDayDeaths=[];s.tied=[];s.tally=[];s.dayMessage="";
    s.night={actions:{},wounds:[],save:null,poison:null,charmed:null};
    if(s.round===3) log(s,"第 3 轮起，连续两个完整昼夜无人出局即为和局");
    if(s.round<=2) enter(s,"switch",t);else applySwitch(s,null,t);
  }
  function applySwitch(s,value,t) {
    for(const p of living(s)) {
      if(canSwitch(s,p)) {
        const change = s.multiplayer ? s.answers[p.id]===other(p.side) : p.id===s.me ? value===other(p.side) : random(s)<0.075;
        if(change){p.side=other(p.side);p.switched=true;}
      }
      p.history.push({round:s.round,side:p.side});
    }
    if(clearance(s,t)||deadlock(s,t,true)) return;
    enter(s,"night",t);
    for(const p of living(s)) {
      s.night.actions[p.id]={};
      if(s.multiplayer || p.id===s.me) continue;
      for(const skill of skills(s,p)) {
        const targets=legalNight(s,p,skill);
        const target=pick(s,targets);
        s.night.actions[p.id][skill]=target && random(s)>.12 ? target.id:null;
      }
    }
  }
  function skills(s,p) {
    if(!p.alive) return [];
    const actions=[...(roleSkills[p.role] || [])], gift=s.revengeGift;
    if(gift && gift.id===p.id && gift.round===s.round && !gift.spent) actions.push("revenge");
    return actions;
  }
  function legalNight(s,p,skill) {
    const rec=s.night.actions[p.id] || {}, previous=p.last[skill];
    return living(s).filter(target=>{
      if(target.id===p.id && skill!=="guard") return false;
      if(["guard","charm","mute"].includes(skill) && previous?.round===s.round-1 && previous.id===target.id) return false;
      if(skill==="charm" && rec.knife===target.id) return false;
      return skill!=="knife" || rec.charm!==target.id;
    });
  }
  function nextSkill(s,p=me(s)) {
    const record=s.night.actions[p.id] || {};
    return skills(s,p).find(k=>!Object.hasOwn(record,k) && legalNight(s,p,k).length);
  }
  function lockNight(s,t) {
    const wounds=new Set();
    for(const p of living(s)) {
      const rec=s.night.actions[p.id] || {};
      for(const k of skills(s,p)) {
        const id=rec[k];if(!id) continue;
        const target=player(s,id);
        s.events.push("第 "+s.round+" 夜 · "+person(p)+skillWords[k]+person(target));
        if(k==="knife"||k==="revenge") wounds.add(id);
        if(["guard","charm","mute"].includes(k)) p.last[k]={round:s.round,id};
        if(k==="charm") s.night.charmed=id;
        if(k==="mute") target.muted=s.round;
        if(k==="inspect") note(s,p,person(target)+"是"+target.role+"，属于 "+target.side+" 组");
      }
    }
    if(s.revengeGift?.round===s.round) s.revengeGift.spent=true;
    s.night.wounds=[...wounds];enter(s,"potion",t);
  }
  function medicines(s,p) {
    const out=[];
    if(!p?.alive || p.role!==P) return out;
    if(p.potions.save) for(const id of s.night.wounds) out.push({value:"save:"+id,label:"救 "+person(player(s,id)),seat:id});
    if(p.potions.poison && (s.count!==4||s.round>=2)) for(const q of living(s).filter(q=>q.id!==p.id)) out.push({value:"poison:"+q.id,label:"毒 "+person(q),seat:q.id});
    return out;
  }
  function potions(s,value,t) {
    const witch=byRole(s,P);
    if(witch) {
      if(!s.multiplayer && witch.id!==s.me) {
        const opts=medicines(s,witch);const useSave = opts.filter(o=>o.value.startsWith("save:"));
        value=random(s)<.47 ? pick(s,useSave.length?useSave:opts)?.value : null;
      }
      if(value) {
        const [kind,seat]=value.split(":"); s.night[kind]=Number(seat);witch.potions[kind]=false;
        s.events.push("第 "+s.round+" 夜 · "+person(witch)+(kind==="save"?"救了":"毒了")+person(player(s,Number(seat))));
      }
    }
    const guard=byRole(s,G),protectedId=guard?s.night.actions[guard.id]?.guard:null;
    const deaths={};
    for (const id of s.night.wounds) if((protectedId===id)===(s.night.save===id)) deaths[id]="刀死";
    if(s.night.poison) deaths[s.night.poison]="毒死";
    deathBatch(s,deaths,"night",t);
  }
  function remove(s,p,reason) {
    if(!p?.alive) return;
    p.alive=false;p.death={round:s.round,reason};s.batch.ids.push(p.id);s.roundLoss++;
    s.events.push("第 "+s.round+" 轮 · "+person(p)+"出局（"+reason+"）");
  }
  function deathBatch(s,reasons,origin,t) {
    s.batch={origin,ids:[]};
    for(const [id,reason] of Object.entries(reasons)) remove(s,player(s,Number(id)),reason);
    const eligible=Object.entries(reasons).filter(([,r])=>r==="刀死"||r==="放逐").map(([id])=>player(s,Number(id)));
    if(eligible.some(p=>p.role===B) && s.night.charmed) remove(s,player(s,s.night.charmed),"殉情");
    const hunter=eligible.find(p=>p.role===H);
    if(hunter&&living(s).length) {
      if(s.multiplayer || hunter.id===s.me) {s.batch.hunter=hunter.id;enter(s,"hunter",t);return;}
      const target=random(s)<.8?pick(s,living(s)):null;if(target) shoot(s,hunter,target);
    }
    endBatch(s,t);
  }
  function shoot(s,hunter,target) {
    hunter.publicRole=H;log(s,person(hunter)+"发动猎枪，选中"+person(target));remove(s,target,"枪杀");
  }
  function endBatch(s,t) {
    const {origin,ids}=s.batch;
    const names=ids.map(id=>person(player(s,id))).join("、");
    if(origin==="night") {
      s.lastNightDeaths=[...ids];s.dawnMessage=ids.length?names+"出局":"昨夜平安";log(s,"第 "+s.round+" 夜 · "+s.dawnMessage);
      const muted=living(s).filter(p=>p.muted===s.round);
      if(muted.length) log(s,muted.map(person).join("、")+"今天禁言");
    } else {
      s.lastDayDeaths=[...ids];if(names) {s.dayMessage=names+"出局";log(s,"第 "+s.round+" 天 · "+s.dayMessage);}
    }
    if(clearance(s,t)) return;
    if(s.revenge&&!s.revengeGift&&s.round<=2) {
      const wolf=ids.map(id=>player(s,id)).find(p=>wolves(p.role));
      if(wolf) {
        const eligible=living(s).filter(p=>p.side===wolf.side);
        const heir=eligible.find(p=>fixed(s,p)) || pick(s,eligible);
        if(heir){s.revengeGift={id:heir.id,round:s.round+1,spent:false};note(s,heir,"你在下一个夜晚可使用一次复仇之刀");s.events.push("第 "+s.round+" 轮 · "+person(heir)+"继承复仇之刀");}
      }
    }
    if(deadlock(s,t,true)) return;
    if(origin==="night") enter(s,"dawn",t);else endDay(s,t);
  }
  function voteOptions(s,p) {
    if(!p.alive||p.revealed) return [];
    return living(s).filter(q=>q.id!==p.id && !q.revealed && (s.phase!=="revote" || s.tied.includes(q.id)));
  }
  function countVotes(s,value,t) {
    const again=s.phase==="revote";
    const slate=living(s).filter(q=>!q.revealed && (!again || s.tied.includes(q.id)));
    const counts=Object.fromEntries(slate.map(p=>[p.id,0]));
    for(const p of living(s)) {
      const options=voteOptions(s,p);
      const id=s.multiplayer?Number(s.answers[p.id]):p.id===s.me?Number(value):random(s)<.12?0:pick(s,options)?.id;
      if(options.some(q=>q.id===id)) counts[id]++;
    }
    s.tally=slate.map(p=>({id:p.id,votes:counts[p.id]}));
    log(s,"第 "+s.round+" 天"+(again?"复投":"公投")+" · "+(s.tally.map(v=>v.id+" 号 "+v.votes+" 票").join("，")||"全桌弃权"));
    const top=Math.max(0,...Object.values(counts)),leaders=slate.filter(p=>top>0&&counts[p.id]===top);
    if(leaders.length===1) {
      const p=leaders[0];
      if(p.role===F){p.revealed=true;p.publicRole=F;s.dayMessage=person(p)+"翻开白痴牌，继续留座";log(s,s.dayMessage);}
      else {deathBatch(s,{[p.id]:"放逐"},"day",t);return;}
    } else if(leaders.length>1 && !again) {
      s.tied=leaders.map(p=>p.id);log(s,"同票席位："+s.tied.join("、")+" 号");enter(s,"tie",t);return;
    } else {
      s.dayMessage=top?"复投仍然同票，今天无人放逐":"全桌弃权，今天无人放逐";log(s,s.dayMessage);
    }
    if(!clearance(s,t)&&!deadlock(s,t,true)) endDay(s,t);
  }
  function endDay(s,t) {
    s.emptyRounds=s.round>=3 && !s.roundLoss ? s.emptyRounds+1:0;
    if(s.emptyRounds>=2) {finish(s,"draw","连续两轮无人出局",t);return;}
    if(s.emptyRounds===1) log(s,"本轮无人出局，再连续一轮将和局");
    enter(s,"dusk",t);
  }
  function advance(s,value,t,timedOut) {
    const p=me(s);
    switch(s.phase) {
      case "room": enter(s,"stance",t);break;
      case "stance":
        if(timedOut && !fixed(s,p)) {log(s,"选组未齐，已回到房间");enter(s,"room",t);}
        else deal(s,value,t);
        break;
      case "reveal": startRound(s,t);break;
      case "switch": applySwitch(s,value,t);break;
      case "night": {
        const skill=nextSkill(s);
        if(!timedOut && skill) s.night.actions[p.id][skill]=value?Number(value):null;
        if(timedOut || !nextSkill(s)) lockNight(s,t);
        break;
      }
      case "potion": potions(s,value,t);break;
      case "hunter": if(value) shoot(s,p,player(s,Number(value)));endBatch(s,t);break;
      case "dawn": enter(s,"debate",t);break;
      case "debate": enter(s,"vote",t);break;
      case "vote": case "revote": countVotes(s,value,t);break;
      case "tie": enter(s,"revote",t);break;
      case "dusk": startRound(s,t);break;
    }
    s.revision++;
  }
  const seatChoices=players=>players.map(p=>({value:String(p.id),seat:p.id,label:person(p)}));
  const sides=s=>["A","B"].map(side=>({value:side,label:side+" 组",seat:s[side]}));
  function controls(s) {
    const p=me(s),alive=p.alive;
    const config=(title,prompt,action,choices=[],canSkip=false)=>({title,prompt,action,choices,canSkip});
    switch(s.phase) {
      case "room": return config("准备室",s.count+" 人已入座 · "+s.board.name,"开始游戏");
      case "storyA": case "storyB": return config("准备分组","","开始选组"); // Read an earlier save before its first tick.
      case "stance": return config("选择组别",fixed(s,p)?"你已加入 "+p.side+" 组。":"只有你能看见自己的选择。",fixed(s,p)?"查看身份牌":"确认入组",fixed(s,p)?[]:sides(s));
      case "reveal": return config("你的身份牌","查看自己的身份与组别。","收好身份牌");
      case "switch": return canSwitch(s,p)
        ?config("选择组别","前两夜可以换一次组。","确认",sides(s),true)
        :config("选择组别",!alive?"你已出局，保留原组。":fixed(s,p)?"你是 "+p.side+" 组代表。":"你已确定组别。","继续");
      case "night": {
        const skill=nextSkill(s);
        if(!skill) return config("夜间行动",alive?"等待桌上的夜间行动。":"你正在旁观这一轮。","继续");
        return config(skillTitle[skill],skill==="inspect"?"确认后可查看此人的身份和组别。":skill==="revenge"?"这把刀只在今夜有效。":skill==="charm"?"选择刀口以外的一人。":"选择本次行动的目标。","确认",seatChoices(legalNight(s,p,skill)),true);
      }
      case "potion": {
        if(alive && p.role===P) {
          const opts=medicines(s,p);let msg=p.potions.save ? "今晚刀口："+(s.night.wounds.map(id=>id+" 号").join("、")||"无人")+"。" : "解药已用尽。";
          if(!opts.length) msg+="本夜没有可用的药。";
          return config("女巫用药",msg,opts.length?"确认用药":"继续",opts,!!opts.length);
        }
        return config("夜间结算",alive && p.role===S && s.night.actions[p.id]?.inspect ? p.notes.at(-1) : "夜间行动已锁定。","查看天亮结果");
      }
      case "hunter": return config("猎人最后一枪","你可以带走一位存活玩家。","开枪",seatChoices(living(s)),true);
      case "dawn": return config("天亮了",s.dawnMessage,"开始辩论");
      case "debate": return config("自由辩论",!alive?"你已出局，可以旁观。":p.muted===s.round?"你今天被禁言，仍可以投票。":"聊聊你相信谁，也可以争取其他人的支持。","开始公投");
      case "tie": return config("平票发言",s.tied.map(id=>person(player(s,id))).join("、")+"各补充一句。","开始复投");
      case "vote": case "revote": {
        const opts=seatChoices(voteOptions(s,p));return config(s.phase==="vote"?"白天公投":"平票复投",opts.length?"选择放逐对象，投向保密。":!alive?"你正在旁观公投。":"你当前没有可投的票。",opts.length?"确认投票":"查看票数",opts,!!opts.length);
      }
      case "dusk": return config("本轮结束",s.dayMessage,"进入下一夜");
      case "result": return config(s.result.winner==="draw"?"本局和局":s.result.winner+" 组获胜",s.result.reason,"查看复盘");
      default: throw new Error("未知阶段");
    }
  }
  function view(s) {
    const p=me(s),done=s.phase==="result";
    const publicPlayers=s.players.map(q=>({id:q.id,name:q.name,alive:q.alive,publicSide:q.id===s.A?"A":q.id===s.B?"B":null,publicRole:q.publicRole,muted:q.alive && q.muted===s.round && s.round>0 && ["dawn","debate","vote","tie","revote","dusk"].includes(s.phase)}));
    return {phase:s.phase,round:s.round,...controls(s),deadline:s.deadline,revision:s.revision,players:publicPlayers,
      me:{id:p.id,name:p.name,alive:p.alive,side:p.side,role:p.role,notes:[...p.notes],switched:p.switched,wolfMate:p.wolfMate || null},
      publicLog:[...s.publicLog],board:copy(s.board),roomCode:s.roomCode,revenge:s.revenge,A:s.A,B:s.B,
      tally:(s.tally||[]).map(v=>({...v})),result:s.result?{...s.result}:null,
      recap:done?{players:s.players.map(q=>({id:q.id,name:q.name,role:q.role,side:q.side,alive:q.alive,history:q.history.map(h=>({...h})),award:q.switched?"临场倒戈":q.revealed?"翻牌留桌":q.publicRole===H?"最后一枪":q.alive?"留到最后":""})),events:[...s.events]}:null};
  }
  function resumeGroups(s,now) {
    const oldOpening=s.phase==="storyA" || s.phase==="storyB";
    if(!oldOpening && !Object.hasOwn(s,"topic") && !Object.hasOwn(s,"versions")) return s;
    const {topic,versions,...next}=s;
    if(oldOpening) {enter(next,"stance",now);next.revision++;}
    return next;
  }
  function tick(s,now=Date.now()) {
    s=resumeGroups(s,now);
    if(s.deadline===null || now<s.deadline || !Number.isFinite(now)) return s;
    const out=copy(s);
    while(out.deadline!==null && now>=out.deadline) advance(out,null,out.deadline,true);
    return out;
  }
  function play(s,value=null,now=Date.now(),expectedRevision=s.revision) {
    const current=tick(s,now);if(current!==s) return current;
    if(s.revision!==expectedRevision || s.phase==="result") return s;
    const c=controls(s),v=value==null?null:String(value);
    if(v===null ? c.choices.length && !c.canSkip : !c.choices.some(o=>o.value===v)) return s;
    const out=copy(s);advance(out,v,now,false);return out;
  }
  // A live room collects each seat's input before resolving the shared stage.
  // Its only random action is the deal. An unattended seat always uses the
  // stage's timeout rule and never stands in for a simulated player.
  const collective = new Set(["stance","reveal","switch","night","potion","hunter","vote","revote"]);
  function createRoom(options,now=Date.now()) {
    return Object.assign(create({...options,me:1,A:options.A??1,B:options.B??2},now),{
      multiplayer:true,epoch:0,answers:{},turnVersion:{},host:1
    });
  }
  function participates(s,p) {
    switch (s.phase) {
      case "stance": return !fixed(s,p);
      case "reveal": return true;
      case "switch": return canSwitch(s,p);
      case "night": return !!nextSkill(s,p);
      case "potion": return medicines(s,p).length>0;
      case "hunter": return p.id===s.batch.hunter;
      case "vote": case "revote": return voteOptions(s,p).length>0;
      default: return false;
    }
  }
  const pending = (s,p) => !Object.hasOwn(s.answers,p.id) && participates(s,p);
  const multiRevision = (s,id) => s.epoch*100+(s.turnVersion[id]||0);
  function canAdvance(s,id,joined) {
    if(s.phase==="room") return id===s.host && joined===s.count;
    if(s.phase==="result") return false;
    if(collective.has(s.phase)) return pending(s,player(s,id));
    return id===s.host;
  }
  function roomView(s,id,joined=s.count) {
    const v=view({...s,me:id}),p=player(s,id);
    v.players=v.players.filter(q=>q.id<=joined);
    v.revision=multiRevision(s,id);v.waiting=!canAdvance(s,id,joined) && s.phase!=="result";
    if(s.phase==="room") v.prompt=joined+" / "+s.count+" 人已入座";
    if(!v.waiting) return v;
    v.choices=[];v.canSkip=false;v.action="等待中";
    if(s.phase==="room") v.prompt=joined<s.count?"等待其他玩家入座":"等待房主开局";
    else if(s.phase==="hunter") {
      // The public table only learns the hunter's identity if a shot is fired.
      v.phase=s.batch.origin==="night"?"potion":"vote";v.title="结算中";v.prompt="等待本轮结算。";
      for(const q of v.players) if(s.batch.ids.includes(q.id)) q.alive=true;
      if(s.batch.ids.includes(id)) v.me.alive=true;
    } else if(s.phase==="reveal") {v.title="身份已确认";v.prompt="等待其他玩家收好身份牌。";}
    else if(s.phase==="debate") { /* All players can read their speaking eligibility. */ }
    else if(s.phase==="potion" && p.role===S && s.night.actions[id]?.inspect) {v.title="查验结果";v.prompt=p.notes.at(-1);}
    else if(s.phase==="potion" || s.phase==="night") {v.title="夜间行动";v.prompt="等待夜间行动完成。";}
    else if(collective.has(s.phase)) v.prompt=Object.hasOwn(s.answers,id)?"已提交，等待其他玩家。":"等待其他玩家完成选择。";
    return v;
  }
  function advanceRoom(s,t,expired=false) {
    switch(s.phase) {
      case "room": enter(s,"stance",t);break;
      case "stance":
        if(expired && s.players.some(p=>pending(s,p))) {log(s,"选组未齐，已回到房间");enter(s,"room",t);}
        else deal(s,null,t);
        break;
      case "reveal": startRound(s,t);break;
      case "switch": applySwitch(s,null,t);break;
      case "night": lockNight(s,t);break;
      case "potion": potions(s,s.answers[byRole(s,P)?.id] || null,t);break;
      case "hunter": {
        const hunter=player(s,s.batch.hunter),id=s.answers[hunter.id];
        if(id) shoot(s,hunter,player(s,Number(id)));
        endBatch(s,t);break;
      }
      case "dawn": enter(s,"debate",t);break;
      case "debate": enter(s,"vote",t);break;
      case "vote": case "revote": countVotes(s,null,t);break;
      case "tie": enter(s,"revote",t);break;
      case "dusk": startRound(s,t);break;
    }
    s.revision++;
  }
  function skipEmpty(s,t) {
    while(collective.has(s.phase) && !s.players.some(p=>pending(s,p))) advanceRoom(s,t);
  }
  function tickRoom(s,now=Date.now()) {
    s=resumeGroups(s,now);
    if(s.deadline===null || now<s.deadline || !Number.isFinite(now)) return s;
    const out=copy(s);
    while(out.deadline!==null && now>=out.deadline) {
      const t=out.deadline;advanceRoom(out,t,true);skipEmpty(out,t);
    }
    return out;
  }
  function playRoom(s,id,value,revision,joined=s.count,now=Date.now()) {
    const current=tickRoom(s,now);
    if(current!==s || revision!==multiRevision(s,id) || !canAdvance(s,id,joined)) return current;
    const out=copy(s);
    if(s.phase==="room" && value && typeof value==="object") {
      const a=value.A,b=value.B;
      if(!Number.isInteger(a)||!Number.isInteger(b)||a===b||a<1||b<1||a>s.count||b>s.count) throw new RangeError("请选择两位不同的在座玩家");
      out.A=a;out.B=b;out.players.forEach(p=>{p.side=p.id===a?"A":p.id===b?"B":null;});value=null;
    }
    const c=controls({...out,me:id}),v=value==null?null:String(value);
    if(v===null ? c.choices.length && !c.canSkip : !c.choices.some(o=>o.value===v)) throw new RangeError("请选择本阶段的有效行动");
    if(!collective.has(out.phase)) {advanceRoom(out,now);skipEmpty(out,now);return out;}
    const p=player(out,id);
    if(out.phase==="night") {
      const skill=nextSkill(out,p);
      out.night.actions[id][skill]=v===null?null:Number(v);
      if(!nextSkill(out,p)) out.answers[id]=true;
    } else out.answers[id]=v;
    out.turnVersion[id]=(out.turnVersion[id]||0)+1;out.revision++;
    skipEmpty(out,now);return out;
  }
  globalThis.WolfEngine=Object.freeze({boards,create,view,play,tick,createRoom,roomView,playRoom,tickRoom});
})();
