(async function() {
  const assert=require("node:assert/strict"), http=require("node:http"), fs=require("node:fs"), path=require("node:path"), os=require("node:os");
  const root=path.resolve(__dirname,"..");
  const {handleRoomApi}=require(path.join(root,"multiplayer-server.cjs"));
  const {checkSeats}=require("./check-arena.cjs");
  const {checkMotion}=require("./check-motion.cjs");
  const pw=process.env.MEET_PW || ["playwright-core","playwright"].find(pkg=>{try{return !!require.resolve(pkg);}catch{return false;}}) || path.join(os.homedir(),".cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright-core");
  const {chromium}=require(pw);
  const files=new Set(["/room.js","/room.css","/app.css","/game-engine.js","/assets/motion.js"]);
  const server=http.createServer(async(req,res)=>{
    if(await handleRoomApi(req,res)) return;
    const url=decodeURIComponent(req.url);
    if(url==="/room-test") {
      res.setHeader("content-type","text/html;charset=utf-8");
      return res.end('<!doctype html><html lang="zh-CN"><meta name="viewport" content="width=device-width, initial-scale=1"><link rel="stylesheet" href="/app.css"><link rel="stylesheet" href="/room.css"><main id="homeView"></main><main id="roomView" hidden></main><script src="/game-engine.js"></script><script src="/assets/motion.js"></script><script src="/room.js"></script></html>');
    }
    const asset=url.split("?")[0];
    if(!files.has(asset) && !/^\/assets\/(?:avatar-[1-8]\.svg|(?:role-icons|role-cards|card-art)\/[\p{Script=Han}AB]+\.svg|role-motion\/[\p{Script=Han}]+\.webp|role-models\/posters\/[\p{Script=Han}]+\.png|table-motion\/(?:still\/)?[a-z]+\.(?:svg|png))$/u.test(asset)) {res.writeHead(404);return res.end();}
    res.setHeader("content-type",asset.endsWith(".js")?"text/javascript;charset=utf-8":asset.endsWith(".css")?"text/css;charset=utf-8":asset.endsWith(".png")?"image/png":asset.endsWith(".webp")?"image/webp":"image/svg+xml");
    res.end(fs.readFileSync(path.join(root,asset)));
  });
  await new Promise(done=>server.listen(0,"127.0.0.1",done));
  const base="http://127.0.0.1:"+server.address().port;
  async function request(route,token,body) {
    const r=await fetch(base+route,{method:body?"POST":"GET",headers:{"content-type":"application/json",...(token?{Authorization:"Bearer "+token}:{})},...(body?{body:JSON.stringify(body)}:{})});
    const d=await r.json();assert.ok(r.ok,JSON.stringify(d));return d;
  }
  const sizes=[[320,568],[390,844],[844,390],[1440,900]],pages=[],errors=[],seen=new Set();
  let browser;
  try {
    const host=await request("/api/rooms",null,{count:4,name:"阿桃",boardId:"standard"});
    const route="/api/rooms/"+host.code, IDs=[host];
    for(const name of ["小雨","小橘","叶子"]) IDs.push(await request(route+"/join",null,{name}));
    const first=await request(route,host.token);
    await request(route+"/action",host.token,{value:{A:1,B:2},revision:first.view.revision});
    browser=await chromium.launch({channel:process.env.UI_BROWSER || "msedge",headless:true});
    for(let i=0;i<4;i++) {
      const [width,height]=sizes[i];
      const ctx=await browser.newContext({viewport:{width,height},reducedMotion:i%2?"no-preference":"reduce"});
      const p=await ctx.newPage();p.on("pageerror",e=>errors.push(e.message));
      await p.goto(base+"/room-test");pages.push(p);
      await p.evaluate(async({route,token})=>{
        async function requestRoom(route,body) {
          const r=await fetch(route,{method:body?"POST":"GET",headers:{Authorization:"Bearer "+token,"content-type":"application/json"},...(body?{body:JSON.stringify(body)}:{})});
          if(!r.ok) throw new Error(await r.text());return (await r.json()).view;
        }
        let own=await requestRoom(route), listener;
        const update=v=>{if(v.revision>=own.revision){own=v;listener?.(own);}};
        window.readGame=()=>own;
        window.refreshGame=async()=>update(await requestRoom(route));
        window.WolfRoom.openRemote({get view(){return own;},subscribe(cb){listener=cb;return()=>{listener=null;};},async submit(value,revision){update(await requestRoom(route+"/action",{value,revision}));},leave(){}});
      },{route,token:IDs[i].token});
    }
    let checkedPrivate=false,checkedBackground=false,checkedNightWait=false,checkedVoteWait=false,checkedConcurrentReveal=false,completed=false;
    for(let cycle=0;cycle<150;cycle++) {
      await Promise.all(pages.map(p=>p.evaluate(()=>window.refreshGame())));
      const views=await Promise.all(pages.map(p=>p.evaluate(()=>window.readGame())));
      if(views.every(v=>v.phase==="result")){completed=true;break;}
      if(!checkedConcurrentReveal && views.slice(0,2).every(v=>v.phase==="reveal" && !v.waiting)) {
        const [actor,observer]=pages;
        await observer.locator('[data-cmd="flip"]').click();
        const sheetArt=await observer.locator('dialog[open] .wr-role-motion img').elementHandle();
        const tableArt=await observer.locator('.wr-table-art img').elementHandle();
        await actor.locator('[data-cmd="flip"]').click();
        await actor.locator('dialog[open] [data-cmd="move"]').click();
        await actor.waitForFunction(rev=>window.readGame().revision!==rev,views[0].revision);
        await observer.evaluate(()=>window.refreshGame());
        assert.ok(await sheetArt.evaluate(el=>el.isConnected && !!el.closest('dialog[open]')),'A teammate confirming a card must not interrupt the private animation.');
        assert.ok(await tableArt.evaluate(el=>el.isConnected),'A room poll must keep the current table animation.');
        await observer.keyboard.press('Escape');
        assert.equal(await observer.locator('[data-cmd="flip"]').evaluate(el=>document.activeElement===el),true);
        checkedConcurrentReveal=true;
        continue;
      }
      for(let i=0;i<4;i++){
        const p=pages[i],v=views[i],cmd=key=>p.locator('#roomView [data-cmd="'+key+'"]');
        const canvas=await p.locator("#roomView").boundingBox();
        const [w,h]=sizes[i];
        assert.ok(canvas.width<=(w>h && h<=520?w:460));
        assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=document.documentElement.clientWidth+1));
        seen.add(v.phase);
        if(v.phase!=="result")await checkSeats(p,v.players.length);
        assert.doesNotMatch(await p.locator("#roomView").innerText(),/题面|本局题目|选题|当事人|讲述/);
        if(v.phase==="stance" && !v.waiting && v.choices?.length) {
          assert.deepEqual(await cmd("choice").allTextContents().then(labels=>labels.map(s=>s.trim()[0])),["A","B"]);
          for(const group of ["A","B"]) assert.ok((await cmd("choice").allTextContents()).some(t=>t.includes(group+" 组")));
        }
        if(v.waiting){assert.equal(await cmd("move").count(),0);if(v.phase==="night"||v.phase==="potion")checkedNightWait=true;continue;}
        if(v.phase==="reveal") {
          const table=p.locator(".wr-table"),card=p.locator('dialog[open] .wr-private.is-flipped');
          assert.ok(!(await table.innerText()).includes(v.me.role));
          await cmd("flip").focus();await p.keyboard.press("Enter");
          assert.ok((await card.innerText()).includes(v.me.role));
          const privateMotion=card.locator('.wr-role-motion');
          await checkMotion(privateMotion,'assets/role-motion/'+v.me.role+'.webp','assets/role-models/posters/'+v.me.role+'.png');
          assert.equal(await p.evaluate(()=>window.readGame().revision),v.revision);
          await p.keyboard.press('Escape');
          assert.equal(await card.count(),0);assert.ok(!(await table.innerText()).includes(v.me.role));
          assert.equal(await p.locator('#roomView [data-replay-image*="role-motion"]').count(),0);
          await cmd("flip").click();checkedPrivate=true;
        }
        if(v.me.role && v.phase==="switch" && !checkedBackground) {
          await cmd("identity").focus();await p.keyboard.press("Enter");
          assert.ok((await p.locator("dialog[open]").innerText()).includes(v.me.role));
          await checkMotion(p.locator('dialog[open] .wr-role-motion'),'assets/role-motion/'+v.me.role+'.webp','assets/role-models/posters/'+v.me.role+'.png');
          await p.evaluate(()=>{Object.defineProperty(document,"hidden",{value:true,configurable:true});document.dispatchEvent(new Event("visibilitychange"));delete document.hidden;document.dispatchEvent(new Event("visibilitychange"));});
          assert.equal(await p.locator("dialog[open]").count(),0);checkedBackground=true;
        }
        if(v.canSkip && (v.phase==="switch"||v.phase==="potion"||(v.phase==="night"&&v.round===1))) {await cmd("skip").click();continue;}
        if(v.choices?.length){const firstChoice=cmd("choice").first();await firstChoice.focus();await p.keyboard.press("Space");assert.equal(await firstChoice.getAttribute("aria-pressed"),"true");}
        await cmd("move").click();
        if(v.phase==="vote" && !checkedVoteWait){
          await p.waitForFunction(rev=>window.readGame().revision!==rev,v.revision,{timeout:3000});
          const after=await p.evaluate(()=>window.readGame());
          if(after.waiting && after.phase==="vote"){assert.equal(await cmd("move").count(),0);checkedVoteWait=true;}
        }
      }
    }
    assert.ok(completed);assert.ok(checkedPrivate&&checkedBackground&&checkedNightWait&&checkedVoteWait&&checkedConcurrentReveal);
    for(const p of pages){assert.equal(await p.locator(".wr-action h2").innerText(),"本局复盘");assert.equal(await p.locator('[data-cmd="replay"]').count(),0);assert.equal(await p.evaluate(()=>localStorage.getItem("houhui.wolf.room.v1")),null);}
    // In a seven-seat landscape table, the two lower seats flank the controls.
    const landscape=pages[2];
    await landscape.evaluate(()=>{
      const E=window.WolfEngine;
      let state=E.createRoom({count:7,boardId:"standard",seed:3});
      const act=(id,value)=>{state=E.playRoom(state,id,value,E.roomView(state,id).revision,7);};
      act(1,{A:1,B:2});
      const show=()=>window.WolfRoom.openRemote({view:E.roomView(state,3),subscribe(){return ()=>{};},leave(){}});
      show();
      window.showSevenSeatSwitch=()=>{
        for(let id=3;id<=7;id++)act(id,id%2?"A":"B");
        state=E.tickRoom(state,state.deadline);
        if(state.phase!=="switch")throw Error("Expected the opening switch window.");
        show();
      };
    });
    await checkSeats(landscape,7);
    await landscape.evaluate(()=>window.showSevenSeatSwitch());
    await checkSeats(landscape,7);
    // All eight seats must remain separately tappable with real-world long nicknames.
    const narrow=pages[0];
    await narrow.evaluate(()=>{window.WolfRoom.leaveView();window.WolfRoom.open({size:8,names:Array.from({length:8},(_,i)=>"这是一个很长的聚会昵称"+i)});});
    const seats=narrow.locator(".wr-seat");
    const tiles=await seats.evaluateAll(elements=>elements.map(el=>{const r=el.getBoundingClientRect();return {x:r.x,y:r.y,w:r.width,h:r.height};}));
    assert.equal(tiles.length,8);
    for(let i=0;i<tiles.length;i++){
      const a=tiles[i];assert.ok(a.w>=44 && a.h>=44);
      for(const b of tiles.slice(i+1)) assert.ok(a.x+a.w<=b.x || b.x+b.w<=a.x || a.y+a.h<=b.y || b.y+b.h<=a.y,"Long nicknames caused overlapping seat controls.");
    }
    await seats.last().focus();await narrow.keyboard.press("Enter");
    assert.ok((await narrow.locator("dialog[open] h2").innerText()).includes("8 号 · 这是一个很长的聚会昵称7"));
    await narrow.keyboard.press("Escape");assert.equal(await seats.last().evaluate(el=>el===document.activeElement),true);
    // Control the response boundary so interleaved polls, latency and a retry are reproducible.
    const target=await narrow.evaluate(()=>{
      const E=window.WolfEngine;
      let game=E.createRoom({count:8,boardId:"standard",seed:3});
      const act=(id,value)=>{game=E.playRoom(game,id,value,E.roomView(game,id).revision,8);};
      act(1,{A:1,B:2});
      for(let id=3;id<=8;id++)act(id,id%2?"A":"B");
      while(game.phase!=="night")game=E.tickRoom(game,game.deadline);
      const witch=game.players.find(p=>p.role==="女巫").id;
      let me=game.players.find(p=>p.role==="狼美人").id,listener;
      const adapter={
        get view(){return E.roomView(game,me);},
        subscribe(cb){listener=cb;return ()=>{};},leave(){},
        async submit(value){
          await new Promise((resolve,reject)=>{window.finishTurn=ok=>ok?resolve():reject(new Error("test disconnect"));});
          act(me,value);listener(this.view);return this.view;
        }
      };
      window.refreshNight=()=>listener(adapter.view);
      window.witchTurn=()=>{game=E.tickRoom(game,game.deadline);me=witch;window.WolfRoom.openRemote(adapter);};
      window.WolfRoom.openRemote(adapter);
      return adapter.view.choices.find(c=>c.seat!==witch).seat;
    });
    const move=narrow.locator('[data-cmd="move"]'),choices=narrow.locator('.wr-seat[data-cmd="choice"]');
    await checkSeats(narrow,8);
    await narrow.locator(`.wr-seat[data-seat="${target}"]`).click();
    assert.equal(await move.innerText(),"落刀 "+target+" 号");
    await move.click();
    assert.equal(await choices.last().isDisabled(),true);
    await choices.last().evaluate(el=>el.click());
    assert.equal(await narrow.locator('.wr-seat.is-picked').getAttribute('data-seat'),String(target));
    await narrow.evaluate(()=>window.finishTurn(false));
    await narrow.locator('[role="alert"]').waitFor();
    assert.equal(await move.evaluate(el=>el===document.activeElement),true);
    assert.equal(await move.innerText(),"落刀 "+target+" 号");
    await move.click();await narrow.evaluate(()=>window.finishTurn(true));
    await narrow.getByRole("heading",{name:"魅惑一人"}).waitFor();
    assert.equal(await narrow.evaluate(()=>document.activeElement.textContent),"魅惑一人");
    assert.equal(await move.isDisabled(),true);
    await choices.first().click();assert.match(await move.innerText(),/^魅惑 \d+ 号$/);
    await move.click();await narrow.evaluate(()=>window.finishTurn(true));
    assert.equal(await narrow.evaluate(()=>document.activeElement.textContent),"行动已提交");
    const menu=narrow.locator('[data-cmd="menu"]');
    await menu.click();await narrow.locator('dialog[open] [data-cmd="log"]').click();
    await narrow.evaluate(()=>window.refreshNight());
    assert.equal(await narrow.locator("dialog[open] h2").innerText(),"本局记录");
    await narrow.keyboard.press("Escape");assert.equal(await menu.evaluate(el=>el===document.activeElement),true);
    await narrow.evaluate(()=>window.witchTurn());
    await checkSeats(narrow,8);
    const potionSeat=narrow.locator(`.wr-seat[data-seat="${target}"]`);
    const medicines=narrow.locator('dialog[open] [data-cmd="pick-seat"]');
    await potionSeat.click();
    await medicines.filter({hasText:`救 ${target} 号`}).click();
    assert.equal(await move.innerText(),"用解药救 "+target+" 号");
    await potionSeat.click();
    await medicines.filter({hasText:`毒 ${target} 号`}).click();
    assert.equal(await move.innerText(),`对 ${target} 号用毒`);
    await narrow.evaluate(()=>{
      const E=window.WolfEngine, names=Array.from({length:8},(_,i)=>"很长的聚会昵称".repeat(2)+i);
      let game=E.createRoom({count:8,boardId:"standard",A:1,B:2,names,seed:4});
      const act=(id,value)=>{const v=E.roomView(game,id);game=E.playRoom(game,id,value,v.revision,8);};
      act(1,{A:1,B:2});
      if(game.phase!=="stance") throw Error("Opening a table should go straight to group selection.");
      for(let id=3;id<=8;id++) act(id,"A");
      game=E.tickRoom(game,game.deadline);
      if(game.phase==="switch")act(3,"B");
      for(let turns=0;game.phase!=="result" && turns<180;turns++)game=E.tickRoom(game,game.deadline);
      const view=E.roomView(game,1);
      if(view.result?.winner!=="draw") throw Error("Expected a settled draw.");
      window.WolfRoom.openRemote({view,subscribe(){return ()=>{};},leave(){},submit(){throw Error("Game already settled.");}});
    });
    await narrow.locator(".wr-detail summary").click();
    assert.ok(await narrow.locator(".wr-detail li").first().isVisible());
    await narrow.locator('[data-cmd="poster"]').click();
    const picture=narrow.locator("img.wr-poster");
    await picture.evaluate(async i=>i.decode());
    const pixels=await picture.evaluate(img=>{
      const c=document.createElement("canvas");c.width=img.naturalWidth;c.height=img.naturalHeight;
      const ctx=c.getContext("2d");ctx.drawImage(img,0,0);
      const band=ctx.getImageData(40,c.height-175,c.width-80,126).data;
      let dark=0;for(let i=0;i<band.length;i+=4) if(band[i]<105&&band[i+1]<105&&band[i+2]<125)dark++;
      return {width:c.width,height:c.height,dark,shown:img.getBoundingClientRect().width};
    });
    assert.equal(pixels.width,780);assert.ok(pixels.height>=1080 && pixels.height<4000);
    assert.ok(pixels.dark>150 && pixels.shown>=240 && pixels.shown<=320);
    const saved=narrow.waitForEvent("download");await narrow.locator(".wr-poster-save a").click();
    const download=await saved;assert.match(download.suggestedFilename(),/^后会狼人杀-\d{6}-复盘\.png$/);
    assert.deepEqual(errors,[]);
    console.log(`四席 Edge 已走到共同复盘。实测 ${[...seen].join(" / ")}。八席和局 PNG ${pixels.width}×${pixels.height}，结算明细展开与图片下载通过。`);
  } finally {
    if(browser) await browser.close();
    server.closeAllConnections();
    await new Promise(done=>server.close(done));
  }
})().catch(error=>{ console.error(error); process.exitCode=1; });
