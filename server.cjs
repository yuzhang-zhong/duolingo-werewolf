'use strict';
const http=require('node:http');
const os=require('node:os');
const path=require('node:path');
const fs=require('node:fs/promises');
const QRCode=require('./vendor/qrcode');
const {handleRoomApi}=require('./multiplayer-server.cjs');
const root=__dirname;
const publicFiles=new Set(['index.html','lobby.js','friends.js','room.js','room.css','app.css','icons.js','game-engine.js']);
const mime={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.svg':'image/svg+xml','.webp':'image/webp','.gif':'image/gif','.png':'image/png','.jpg':'image/jpeg','.woff2':'font/woff2','.glb':'model/gltf-binary'};
function interfaces() {
  const rank=name=>/virtual|vethernet|vmware|wsl|docker|tailscale|vpn|tunnel|虚拟/i.test(name)?2:/wi-?fi|wlan|wireless|无线/i.test(name)?0:1;
  return Object.entries(os.networkInterfaces()).flatMap(([name,list])=>(list||[]).filter(i=>i.family==='IPv4'&&!i.internal)
    .map(i=>({name,address:i.address}))).sort((a,b)=>rank(a.name)-rank(b.name));
}
function invitation(req,lan) {
  const ips=lan?interfaces().map(i=>i.address):[];
  const local=req.socket.localAddress?.replace(/^::ffff:/,'');
  const address=ips.includes(local)?local:ips[0]||'127.0.0.1';
  return {lan:lan && ips.length>0,base:'http://'+address+':'+req.socket.localPort};
}
function qrSvg(url) {
  const qr=new QRCode(0,0);qr.addData(url);qr.make();
  const n=qr.getModuleCount(),size=n+8;let squares='';
  for(let y=0;y<n;y++) for(let x=0;x<n;x++) if(qr.isDark(y,x)) squares+='M'+(x+4)+' '+(y+4)+'h1v1h-1z';
  return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 '+size+' '+size+'" shape-rendering="crispEdges"><rect width="100%" height="100%" fill="#fff"/><path d="'+squares+'" fill="#211c28"/></svg>';
}
function createAppServer({lan=false}={}) {
  return http.createServer(async(req,res)=>{
    try {
      const url=new URL(req.url,'http://localhost');
      if(req.method==='POST' && req.headers.origin && new URL(req.headers.origin).host!==req.headers.host) {
        res.writeHead(403).end();return;
      }
      if(await handleRoomApi(req,res)) return;
      if(req.method!=='GET' && req.method!=='HEAD'){res.writeHead(405).end();return;}
      let data,type,cacheControl='no-store';const noBody=req.method==='HEAD';
      if(url.pathname==='/api/network') {
        data=JSON.stringify(invitation(req,lan));type='application/json; charset=utf-8';
      } else if(url.pathname==='/assets/topics.js') {
        const {cards}=JSON.parse(await fs.readFile(path.join(root,'初始题库.json'),'utf8'));
        if(!Array.isArray(cards)) throw new Error('题库不可用');
        data='window.WolfTopics = '+JSON.stringify(cards)+';';type=mime['.js'];
      } else {
        const qr=/^\/invite\/(\d{6})\.svg$/.exec(url.pathname);
        if(qr) {data=qrSvg(invitation(req,lan).base+'/?room='+qr[1]);type=mime['.svg'];}
        else {
          const name=decodeURIComponent(url.pathname).slice(1)||'index.html';
          const extension=path.extname(name).toLowerCase();
          if(!publicFiles.has(name) && !(name.startsWith('assets/') && mime[extension] && !name.split(/[\\/]/).some(part=>!part || part.startsWith('.')) && !name.includes('\\') && !name.includes(':'))) {res.writeHead(404).end();return;}
          const localFile=await fs.realpath(path.join(root,name));
          if(!localFile.startsWith(root+path.sep)){res.writeHead(404).end();return;}
          if(name.startsWith('assets/role-motion/') && extension==='.webp') {
            const info=await fs.stat(localFile);
            const etag='W/"'+info.size+'-'+Math.trunc(info.mtimeMs)+'"';
            cacheControl='private, no-cache';res.setHeader('ETag',etag);
            if(req.headers['if-none-match']===etag){res.writeHead(304,{'Cache-Control':cacheControl}).end();return;}
          }
          data=await fs.readFile(localFile);type=mime[extension];
        }
      }
      res.writeHead(200,{'Content-Type':type,'Cache-Control':cacheControl,'X-Content-Type-Options':'nosniff'});
      res.end(noBody?undefined:data);
    } catch(err) {if(!res.headersSent) res.writeHead(err.code==='ENOENT'?404:400);res.end();}
  });
}
if(require.main===module) {
  const args=process.argv.slice(2),lan=args.includes('--lan'),port=Number(args.find(a=>a.startsWith('--port='))?.slice(7)??18776);
  if(!Number.isInteger(port)||port<1||port>65535) throw new Error('端口须为 1～65535');
  const app=createAppServer({lan});
  app.on('error',e=>{console.error(e.code==='EADDRINUSE'?'端口已使用，可用 --port=18777 选择另一端口。':e.message);process.exitCode=1;});
  app.listen(port,lan?'0.0.0.0':'127.0.0.1',()=>{
    console.log('后会狼人杀 · http://127.0.0.1:'+port);
    if(lan) for(const i of interfaces()) console.log('同一 Wi-Fi 打开 http://'+i.address+':'+port+'（'+i.name+'）');
  });
}
module.exports={createAppServer};
