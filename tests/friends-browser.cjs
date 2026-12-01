const assert=require('node:assert/strict');
const path=require('node:path');
const {homedir}=require('node:os');
const {createAppServer}=require('../server.cjs');
const QRCode=require('../vendor/qrcode');
const playwright=process.env.MEET_PW || ['playwright-core','playwright'].find(p=>{try{return !!require.resolve(p);}catch{return false;}})
  || path.join(homedir(),'.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright-core');

async function checkHome(page) {
  const home=page.locator('#homeContent[data-page=lobby]');
  await home.getByRole('button',{name:'创建房间',exact:true}).waitFor();
  assert.ok(await home.getByRole('button',{name:'加入房间',exact:true}).isVisible());
  assert.ok(await home.locator('[data-action=setup]').isVisible());
  assert.equal(await home.getByRole('button').count(),3);
  assert.doesNotMatch(await home.innerText(),/返回|继续试玩/);
}

function isSeatLookup(request,code) {
  return request.method()==='GET' && new URL(request.url()).pathname==='/api/rooms/'+code;
}

async function checkUnavailableSeat(browser,base,identity,status) {
  const {code}=identity;
  const saved={last:code,seats:{[code]:identity}};
  const context=await browser.newContext({storageState:{cookies:[],origins:[{origin:base,
    localStorage:[{name:'houhui.wolf.friends.v1',value:JSON.stringify(saved)}]}]}});
  try {
    const page=await context.newPage();
    page.setDefaultTimeout(6500);
    const requests=[];
    page.on('request',request=>{if(isSeatLookup(request,code))requests.push(request);});
    await page.goto(base,{waitUntil:'networkidle'});
    await checkHome(page);
    assert.equal(requests.length,0,'Opening the home page must not reconnect or poll an old room.');
    const [lookup]=await Promise.all([
      page.waitForResponse(response=>isSeatLookup(response.request(),code)),
      page.locator('[data-action=join]').click()
    ]);
    assert.equal(new URL(lookup.url()).searchParams.get('preview'),'1','Opening Join must use the read-only seat check.');
    assert.equal(lookup.status(),status);
    if(status===200) {
      const data=await lookup.json();
      assert.equal(data.resumable??(data.view.phase!=='result'),false);
    }
    await page.waitForLoadState('networkidle');
    assert.equal(await page.locator('#panel[open] [data-action=resume-friends]').isVisible(),false);
    await page.locator('#joinCode').fill('123456');
    assert.equal(await page.locator('#joinCode').inputValue(),'123456','An old seat must not interrupt entering a room number.');
    if(status===200) {
      await page.goto(base+'/?room='+code);
      await page.locator('#roomView[data-phase=result]:visible').waitFor();
    } else if(status===404) {
      // A device that opens the old invite directly has not checked its stored seat yet.
      await page.evaluate(data=>localStorage.setItem('houhui.wolf.friends.v1',JSON.stringify(data)),saved);
      await page.goto(base+'/?room='+code);
      await page.locator('#panel[open] #friendJoin').waitFor();
      assert.equal(await page.locator('#joinCode').inputValue(),code);
      assert.ok((await page.locator('#friendError').innerText()).trim());
      await page.locator('#joinCode').fill('654321');
    }
  } finally {await context.close();}
}

async function checkReassignedSeat(browser,base) {
  const host=await browser.newPage({viewport:{width:390,height:844},hasTouch:true});
  let resumePoll;
  try {
    await host.goto(base);
    const [created]=await Promise.all([
      host.waitForResponse(r=>r.url()===base+'/api/rooms' && r.request().method()==='POST'),
      host.locator('#heroPlay').click()
    ]);
    const {code,token}=await created.json();
    const endpoint=base+'/api/rooms/'+code,headers={Authorization:'Bearer '+token};
    const join=async name=>{
      const response=await host.request.post(endpoint+'/join',{data:{name}});
      assert.equal(response.status(),201);
      return response.json();
    };
    const old=await join('同名');
    await host.getByText('已入座 2 / 6 人',{exact:true}).waitFor();
    await host.locator('#seatManager summary').click();
    const remove=host.locator('#seatManager [name=remove][value="2"]');
    await remove.check();
    const held=new Promise(done=>{resumePoll=done;});
    let polling;
    const nextPoll=new Promise(done=>{polling=done;});
    await host.route(endpoint,async route=>{polling();await held;await route.continue();},{times:1});
    await nextPoll;
    const snapshot=await (await host.request.get(endpoint,{headers})).json();
    const change=await host.request.post(endpoint+'/settings',{headers,data:{
      count:6,boardId:'standard',revenge:false,remove:[2],revision:snapshot.view.revision
    }});
    assert.equal(change.status(),200);
    const replacement=await join('同名');
    await join('新到朋友');
    resumePoll();
    await host.getByText('已入座 3 / 6 人',{exact:true}).waitFor();
    assert.equal(await remove.isChecked(),false,'The new same-name occupant must not inherit a stale removal.');
    assert.match(await host.locator('#friendStatus').textContent(),/重新核对/);
    await host.locator('#saveSeats').click();
    await host.getByText('座位已更新。',{exact:true}).waitFor();
    assert.equal((await host.request.get(endpoint,{headers:{Authorization:'Bearer '+old.token}})).status(),410);
    assert.equal((await host.request.get(endpoint,{headers:{Authorization:'Bearer '+replacement.token}})).status(),200);
    await checkUnavailableSeat(browser,base,old,410);
    await checkUnavailableSeat(browser,base,{...old,token:'0'.repeat(48)},401);
  } finally {resumePoll?.();await host.close();}
}

async function main() {
  // Use the existing loopback preview to exercise an old process with current static files.
  const preview=process.env.WOLF_TEST_PREVIEW;
  if(preview && (new URL(preview).hostname!=='127.0.0.1' || new URL(preview).protocol!=='http:')) throw Error('Expected a local preview URL');
  const server=preview?null:createAppServer({lan:true});
  if(server) await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});
  const base=preview?new URL(preview).origin:'http://127.0.0.1:'+server.address().port;
  let browser;const errors=[];
  try {
    browser=await require(playwright).chromium.launch({channel:process.env.UI_BROWSER||'msedge',headless:true});
    const contexts=await Promise.all([320,390,720,1440].map(width=>browser.newContext({viewport:{width,height:780}})));
    const pages=await Promise.all(contexts.map(c=>c.newPage()));
    const deckRequests=[];
    for(const p of pages){
      p.setDefaultTimeout(6500);p.on('pageerror',e=>errors.push(e.message));
      p.on('request',r=>{if(new URL(r.url()).pathname==='/assets/topics.js')deckRequests.push(r.url());});
    }
    const first=pages[0];let roomRequest;
    first.on('request',r=>{if(r.url()===base+'/api/rooms' && r.method()==='POST')roomRequest=r.postDataJSON();});
    await first.goto(base);
    const home=first.locator('#homeContent');
    await checkHome(first);
    await home.locator('[data-action=join]').click();
    assert.ok(await first.locator('#joinCode').isVisible());
    assert.equal(await first.locator('#panel[open] [data-action=resume-friends]').isVisible(),false);
    await first.locator('#panelClose').click();
    await home.locator('[data-action=setup]').click();
    await home.locator('#nickname').fill('房主');
    await home.locator('#practicePlay').click();
    await first.locator('#roomView[data-phase=room] [data-cmd=leave]').click();
    await checkHome(first);
    await home.locator('[data-action=setup]').click();
    assert.ok(await home.locator('#resumeGame').isVisible());
    const [created]=await Promise.all([
      first.waitForResponse(r=>r.url()===base+'/api/rooms' && r.request().method()==='POST'),
      home.locator('#heroPlay').click()
    ]);
    const savedHost=await created.json();
    await first.locator('#friendWaiting').waitFor();
    assert.ok(roomRequest && !('topic' in roomRequest) && !('versions' in roomRequest));
    const code=await first.locator('#friendCode').textContent();assert.match(code,/^\d{6}$/);
    await first.locator('#panelClose').click();
    if(await home.getAttribute('data-page')==='setup') await first.locator('#libraryBack').click();
    await first.reload();
    await checkHome(first);
    await home.locator('[data-action=setup]').click();
    assert.ok(await home.locator('#heroPlay').isVisible());
    assert.ok(await home.locator('#practicePlay').isVisible());
    assert.ok(await home.locator('#resumeGame').isVisible());
    await first.locator('#libraryBack').click();
    const join=home.locator('[data-action=join]'),resume=first.locator('#panel[open] [data-action=resume-friends]');
    await contexts[0].setOffline(true);
    await Promise.all([
      first.waitForEvent('requestfailed',request=>isSeatLookup(request,code)),
      join.click()
    ]);
    assert.equal(await resume.isVisible(),false,'A disconnected browser cannot verify a seat.');
    await first.locator('#panelClose').click();
    await contexts[0].setOffline(false);
    let release;
    const held=new Promise(resolve=>{release=resolve;});
    await first.route(url=>url.pathname==='/api/rooms/'+code,async route=>{
      await held;await route.continue();
    },{times:1});
    try {
      await Promise.all([first.waitForRequest(request=>isSeatLookup(request,code)),join.click()]);
      assert.equal(await resume.isVisible(),false,'An unresolved room lookup must not offer a saved seat.');
      await first.locator('#joinCode').fill('123');
    } finally {release();}
    await first.waitForLoadState('networkidle');
    assert.equal(await first.locator('#joinCode').inputValue(),'123','Completing a lookup must preserve what the player is typing.');
    assert.equal(await resume.isVisible(),false,'While joining by code, the sheet should stay focused on that entry.');
    await first.locator('#joinCode').fill('');
    await resume.waitFor();
    assert.ok((await resume.innerText()).includes(code),'The verified room number must be visible before resuming.');
    await resume.click();
    await first.locator('#friendWaiting').waitFor();
    assert.equal(await first.locator('#friendCode').textContent(),code,'Resuming must reopen the saved friend room.');
    await first.locator('#toggleQr').click();
    const network=await (await fetch(base+'/api/network')).json();
    if(network.lan) {
      const qr=new QRCode(0,0);qr.addData(network.base+'/?room='+code);qr.make();
      const count=qr.getModuleCount();
      const actual=await first.locator('.qr-box').evaluate(async(img,count)=>{
        await img.decode();
        const canvas=document.createElement('canvas');
        canvas.width=canvas.height=(count+8)*4;
        const ctx=canvas.getContext('2d');
        ctx.drawImage(img,0,0,canvas.width,canvas.height);
        const {data}=ctx.getImageData(0,0,canvas.width,canvas.height);
        return Array.from({length:count},(_,y)=>Array.from({length:count},(_,x)=>{
          const pixel=((4*y+18)*canvas.width+4*x+18)*4;
          return data[pixel]<128;
        }));
      },count);
      const expected=Array.from({length:count},(_,y)=>Array.from({length:count},(_,x)=>qr.isDark(y,x)));
      assert.deepEqual(actual,expected,'The displayed QR code must encode this room on the advertised LAN address.');
    } else await first.getByText('要让手机扫码',{exact:false}).waitFor();
    await first.locator('#toggleQr').click();
    const drop=await browser.newPage();
    await drop.goto(base+'/?room='+code);await drop.locator('#joinName').fill('先离席的人');
    await drop.locator('#friendJoin button').click();await drop.locator('#friendWaiting').waitFor();
    await first.getByText('已入座 2 / 6 人',{exact:true}).waitFor();
    await first.locator('#seatManager summary').click();
    await first.locator('#seatManager [name=remove][value="2"]').check();
    await first.locator('#manageCount').selectOption('7');
    await first.locator('#manageBoard').selectOption('double');
    await first.locator('#manageBoard').focus();
    for(let i=1;i<4;i++) {
      const p=pages[i];await p.goto(base+'/?room='+code);
      assert.equal(await p.locator('#joinCode').inputValue(),code);
      await p.locator('#joinName').fill('朋友'+i);await p.locator('#friendJoin button').click();
      await p.locator('#friendWaiting').waitFor();
    }
    await first.getByText('已入座 5 / 6 人',{exact:true}).waitFor();
    assert.equal(await first.locator('#manageCount').inputValue(),'7','New arrivals must preserve the host’s unsaved player count.');
    assert.equal(await first.locator('#manageBoard').inputValue(),'double','New arrivals must preserve the chosen board.');
    assert.ok(await first.locator('#seatManager [name=remove][value="2"]').isChecked(),'The selected departure should survive new arrivals.');
    assert.ok(await first.locator('#manageBoard').evaluate(el=>el===document.activeElement),'New arrivals should retain the focused field.');
    assert.equal(await first.locator('#seatManager [name=remove]').count(),4,'All newly joined seats should become available to manage.');
    await first.locator('#matchCount').click();assert.equal(await first.locator('#manageCount').inputValue(),'4');
    await first.locator('#manageBoard').selectOption('debate');await first.locator('#saveSeats').click();
    await drop.getByText('房主已移出你的座位',{exact:false}).waitFor();
    await first.getByText('已入座 4 / 4 人',{exact:true}).waitFor();
    await first.locator('#groupLeaders summary').click();
    await first.locator('#hostSideA').selectOption('3');await first.locator('#hostSideB').selectOption('4');
    await first.locator('#hostSideB').focus();await first.waitForTimeout(1150);
    assert.ok(await first.locator('#hostSideB').evaluate(el=>el===document.activeElement));
    await first.locator('#friendStart').click();
    for(const p of pages) {
      await p.locator('#roomView:not([hidden])').waitFor();
      assert.doesNotMatch(await p.locator('#roomView').innerText(),/本局话题|题面|当事人发言|开始讲述/);
    }
    await first.locator('#roomView [data-cmd=leave]').click();
    await checkHome(first);
    await join.click();
    await resume.click();await first.locator('#roomView:not([hidden])').waitFor();
    await pages[3].reload();await pages[3].locator('#roomView:not([hidden])').waitFor();
    await contexts[3].setOffline(true);
    await pages[3].locator('#friendConnection').waitFor();
    await contexts[3].setOffline(false);
    await pages[3].locator('#friendConnection').waitFor({state:'detached'});
    for(const i of [0,1]) {
      const p=pages[i];await p.locator('#roomView [data-cmd=choice]').first().click();
      await p.locator('#roomView [data-cmd=move]').click();
    }
    for(const p of pages){await p.locator('#roomView [data-cmd=flip]').waitFor();await p.locator('#roomView [data-cmd=flip]').click();await p.locator('#roomView [data-cmd=move]').click();}
    await first.locator('#roomView [data-cmd=identity]').waitFor();
    // Four players explicitly skip night actions and abstain from votes. This
    // exercises the real controls, all host announcements and a known outcome.
    const end=Date.now()+100000;
    let complete=false;
    while(Date.now()<end) {
      const done=await Promise.all(pages.map(p=>p.locator('.wr-action .wr-roster').isVisible()));
      if(done.every(Boolean)){complete=true;break;}
      await Promise.all(pages.map(async(p,i)=>{
        if(done[i])return;
        const key=await p.locator('#roomView').evaluate(el=>{
          const button=el.querySelector('[data-cmd=skip]:not(:disabled)') || el.querySelector('[data-cmd=move]:not(:disabled)');
          return button?.dataset.cmd;
        });
        if(key){
          const next=p.locator('#roomView [data-cmd='+key+']');
          try {await next.click({timeout:600});}
          catch(e){if(e.name!=='TimeoutError')throw e;} // Another seat can advance a shared announcement.
        }
      }));
      await first.waitForTimeout(170);
    }
    assert.ok(complete,'all four screens reached the recap via friends.js');
    const summaries=await Promise.all(pages.map(async p=>{
      const detail=p.locator('.wr-action details');
      await detail.locator('summary').click();
      assert.equal(await detail.getAttribute('open'),'');
      assert.equal(await p.locator('.wr-action .wr-roster li').count(),4);
      const reason=await p.locator('.wr-action .wr-prompt').textContent();assert.equal(reason,'连续两轮无人出局');
      return [reason,await p.locator('.wr-action .wr-roster').innerText(),await detail.locator('ul').innerText()];
    }));
    for(const summary of summaries.slice(1))assert.deepEqual(summary,summaries[0]);
    await checkUnavailableSeat(browser,base,savedHost,200);
    await checkUnavailableSeat(browser,base,{...savedHost,code:'000000'},404);
    for(const p of pages){await p.locator('.wr-action [data-cmd=leave]').click();await checkHome(p);}
    await home.locator('[data-action=setup]').click();
    await home.locator('#resumeGame').click();
    await first.locator('#roomView[data-phase=room]').waitFor();
    for(const p of pages) assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
    assert.deepEqual(deckRequests,[], 'Playing a game should never load the topic bank.');
    assert.deepEqual(errors,[]);
    await checkReassignedSeat(browser,base);
    console.log('4 independent Edge seats reached the same recap after reconnection. Clean, practice, active, expired, removed, invalid-token and completed saves kept the create/join home. Only a verified active seat could resume from Join.');
  } finally {await browser?.close();if(server) await new Promise(resolve=>{server.close(resolve);server.closeAllConnections();});}
}
main().catch(e=>{console.error(e);process.exitCode=1;});
