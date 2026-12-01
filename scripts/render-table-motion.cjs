// Capture each authored timeline at 20 fps and verify its static / reduced-motion pose.
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const assets = path.resolve(__dirname,"../assets");
const motions = path.join(assets,"table-motion");
const names = ["choose","deal","night","dawn","vote","result"];

function dependency(name) {
  try { return require(name); }
  catch (error) { if (error.code !== "MODULE_NOT_FOUND") throw error; }
  return require(path.join(os.homedir(),".cache","codex-runtimes","codex-primary-runtime","dependencies","node","node_modules",name));
}

function syncBack() {
  const current = fs.readFileSync(path.join(assets,"role-cards","牌背.svg"),"utf8");
  let art = current.match(/<svg\b[^>]*>\s*<title\b[^>]*>[\s\S]*?<\/title>([\s\S]*)<\/svg>/)[1].trim();
  for (const [,id] of [...art.matchAll(/id="([^"]+)"/g)]) {
    art = art.replaceAll('id="'+id+'"','id="stage-'+id+'"')
      .replaceAll('href="#'+id+'"','href="#stage-'+id+'"').replaceAll('url(#'+id+')','url(#stage-'+id+')');
  }
  const file = path.join(motions,"deal.svg");
  const original = fs.readFileSync(file,"utf8");
  const tag = /<!-- card-back:start -->[\s\S]*?<!-- card-back:end -->/;
  if (!tag.test(original)) throw Error("Missing card-back markers in deal.svg");
  const replacement = '<!-- card-back:start -->\n    <g id="shared-card" transform="translate(131 11) scale(.18125)">'+art+'</g>\n    <!-- card-back:end -->';
  const updated = original.replace(tag, () => replacement);
  if (updated !== original) fs.writeFileSync(file,updated);
  const result = path.join(motions,"result.svg");
  const before = fs.readFileSync(result,"utf8");
  const badge = fs.readFileSync(path.join(assets,"card-art","对话徽记.png")).toString("base64");
  const crest = /<!-- crest:start -->[\s\S]*?<!-- crest:end -->/;
  if (!crest.test(before)) throw Error("Missing crest markers in result.svg");
  const after = before.replace(crest, () => '<!-- crest:start --><image x="142" y="28" width="36" height="30" href="data:image/png;base64,'+badge+'"/><!-- crest:end -->');
  if(after !== before) fs.writeFileSync(result,after);
}

function delta(a,b) {
  let visible=0,maximumMean=0;
  for(let i=0;i<a.length;i+=3) {
    const d=Math.max(Math.abs(a[i]-b[i]),Math.abs(a[i+1]-b[i+1]),Math.abs(a[i+2]-b[i+2]));
    if(d>8) visible++;
    maximumMean+=d;
  }
  return {visible,mean:maximumMean/(a.length/3)};
}

async function settle(page) {
  await page.evaluate(async () => {
    await Promise.all([...document.querySelectorAll("svg image")].map(async e=>{
      const image=new Image(); image.src=e.href.baseVal; await image.decode();
    }));
    await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
  });
}

async function verifyMobile(browser,sharp) {
  // Use real image elements at the narrow room banner size. SVG timelines inside
  // images belong to the browser, separately from the parent document's clock.
  const open=async reducedMotion=>{
    const ctx=await browser.newContext({viewport:{width:320,height:568},deviceScaleFactor:1,isMobile:true,reducedMotion});
    const page=await ctx.newPage();
    await page.route("https://table.local/**",route=>{
      const name=new URL(route.request().url()).pathname.slice(1);
      if(!name) return route.fulfill({contentType:"text/html",body:
        '<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1"><style>*{margin:0}body{display:grid;grid-template-columns:118px 118px;grid-auto-rows:44px;align-content:start}img{display:block;width:118px;height:44px}</style>'+
        names.map(n=>'<img alt="" src="/'+n+'.svg">').join("")});
      return route.fulfill({contentType:"image/svg+xml",body:fs.readFileSync(path.join(motions,name))});
    });
    await page.goto("https://table.local/");
    await page.locator("img").evaluateAll(images=>Promise.all(images.map(image=>image.decode())));
    return {ctx,page};
  };
  const [r,q]=await Promise.all([open("no-preference"),open("reduce")]);
  try {
    const shots=[await r.page.screenshot()];
    for(const wait of [550,650,650,1100]) {await r.page.waitForTimeout(wait);shots.push(await r.page.screenshot());}
    const still=await q.page.screenshot();
    const results={};
    const boxes=await r.page.locator("img").evaluateAll(images=>images.map(im=>{
      const b=im.getBoundingClientRect();return {left:Math.round(b.x),top:Math.round(b.y),width:Math.round(b.width),height:Math.round(b.height)};
    }));
    for(const [i,name] of names.entries()) {
      const region=boxes[i];
      if(region.width!==118 || region.height!==44) throw Error("Wrong mobile viewport scale");
      const pixels=buf=>sharp(buf).extract(region).removeAlpha().raw().toBuffer();
      const frames=await Promise.all([...shots,still].map(pixels));
      const visible=frames.slice(1,5).map((frame,k)=>delta(frame,frames[k]).visible);
      const end=delta(frames[4],frames[5]);
      if(Math.max(...visible)<350 || visible.filter(n=>n>70).length<2 || end.mean>.5)
        throw Error("Small-screen phase did not change or settle: "+JSON.stringify({name,visible,end}));
      results[name]={width:118,height:44,changedPixels:visible,reducedDelta:end.mean};
    }
    return results;
  } finally {await Promise.all([r.ctx.close(),q.ctx.close()]);}
}

async function main() {
  syncBack();
  if(process.argv[2]==="--sync-back") return;
  const scratch=process.argv[2];
  if(!scratch) throw Error("Pass a temporary frame directory or --sync-back.");
  const {chromium}=dependency("playwright-core"), sharp=dependency("sharp");
  const browser=await chromium.launch({channel:"msedge",headless:true});
  const report={};
  try {
    const options={viewport:{width:640,height:240},deviceScaleFactor:1};
    const regular=await browser.newContext({...options,reducedMotion:"no-preference"});
    const reduced=await browser.newContext({...options,reducedMotion:"reduce"});
    await Promise.all(names.map(async name=>{
      const dst=path.join(scratch,name);fs.mkdirSync(dst,{recursive:true});
      const source=fs.readFileSync(path.join(motions,name+".svg"),"utf8");
      const page=await regular.newPage(), still=await reduced.newPage();
      const html="<style>*{margin:0}body>svg{display:block;width:640px;height:240px}</style>"+source;
      await Promise.all([page.setContent(html),still.setContent(html)]);
      await Promise.all([settle(page),settle(still)]);
      const duration=await page.evaluate(async()=>{
        // Reinstall the stylesheet to start a fresh timeline even on a slow machine.
        const style=document.querySelector("svg style"), css=style.textContent;
        style.textContent=""; document.documentElement.getBoundingClientRect(); style.textContent=css;
        window.timeline=document.getAnimations();
        if(!timeline.length || timeline.some(a=>a.effect.getTiming().iterations!==1)) throw Error("Invalid timeline");
        for(const a of timeline) a.pause();
        await Promise.all(timeline.map(a=>a.ready));
        return Math.max(...timeline.map(a=>a.effect.getTiming().duration));
      });
      if(duration%50!==0 || await still.evaluate(()=>document.getAnimations().length)) throw Error("Invalid timing: "+name);
      const raw=buffer=>sharp(buffer).removeAlpha().raw().toBuffer();
      let first,middle,final;
      for(let t=0;t<=duration;t+=50) {
        await page.evaluate(async time=>{for(const a of timeline)a.currentTime=time; await new Promise(requestAnimationFrame);},t);
        const png=await page.screenshot();
        fs.writeFileSync(path.join(dst,String(t).padStart(4,"0")+".png"),png);
        if(t===0)first=await raw(png);
        if(t===Math.round(duration/100)*50)middle=await raw(png);
        if(t===duration)final=await raw(png);
      }
      const png=await still.screenshot();
      const reducedDiff=delta(final,await raw(png));
      const a=delta(first,middle), b=delta(middle,final);
      if(a.visible<35||b.visible<35||reducedDiff.mean>.4) throw Error("Unexpected frame change: "+JSON.stringify({name,a,b,reducedDiff}));
      fs.writeFileSync(path.join(dst,String(duration).padStart(4,"0")+".png"),png);
      report[name]={duration,firstToMid:a.visible,midToFinal:b.visible,reducedDelta:reducedDiff.mean};
      await Promise.all([page.close(),still.close()]);
    }));
    const mobile=await verifyMobile(browser,sharp);
    for(const name of names) report[name].mobile=mobile[name];
    fs.writeFileSync(path.join(scratch,"frames.json"),JSON.stringify(report));
  } finally { await browser.close(); }
}
main().catch(error=>{console.error(error);process.exitCode=1;});
