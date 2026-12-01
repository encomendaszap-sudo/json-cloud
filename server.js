import express from 'express';
import {acquireWriter} from './src/storage/writer-lock.js';
import {cors,parseOrigins} from './src/http/cors.js';
import {Monitor} from './src/audit/monitor.js';
import {AdminAuth} from './src/administration/auth.js';
import {createAdminRouter} from './src/administration/router.js';
import {createServer} from 'node:http';
import {attachWebSocket} from './src/websocket/server.js';
import {JsonStorage} from './src/storage/json-storage.js';
import {ApplicationRegistry} from './src/applications/registry.js';
import {OperationService} from './src/operations/service.js';
import {createDataRouter} from './src/http/router.js';
import { mkdir, access, realpath } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const root = path.dirname(fileURLToPath(import.meta.url));
export async function createApp({ dataDir = process.env.DATA_DIR } = {}) {
  if (!dataDir || !path.isAbsolute(dataDir)) throw new Error('DATA_DIR must be an absolute path');
  const dir = path.resolve(dataDir);
  const relative = path.relative(root, dir);
  if (!relative || (!relative.startsWith('..'+path.sep) && relative !== '..' && !path.isAbsolute(relative))) throw new Error('DATA_DIR must be outside application directory');
  await mkdir(dir, { recursive: true, mode: 0o700 });
  if(await realpath(dir)!==dir)throw new Error('DATA_DIR must not traverse symlinks');
  await access(dir, 6);
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({limit:'1mb',strict:false}));
  app.get('/health', (_req,res)=>res.json({status:'ok',service:'json-cloud'}));
  app.get('/', (_req,res)=>res.json({name:'JSON Cloud',version:'0.1.0'}));
  const storage=new JsonStorage(dir);
  const registry=new ApplicationRegistry(storage);
  const monitor=new Monitor(storage);
  const service=new OperationService(storage,registry,monitor);
  const adminAuth=new AdminAuth(storage);
  app.locals.services={storage,registry,service,adminAuth,monitor};
  app.use('/admin/api',createAdminRouter(adminAuth,registry,service,monitor));
  const ui=path.join(root,'src','administration','ui');
  const security=(_req,res,next)=>{res.set({'Content-Security-Policy':"default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",'X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','Cache-Control':'no-store'});next();};
  app.get('/admin',security,(_req,res)=>res.sendFile(path.join(ui,'index.html')));
  app.use('/admin/assets',security,express.static(ui,{index:false,cacheControl:false}));
  app.use('/api',cors(parseOrigins(process.env.CORS_ORIGINS)),createDataRouter(service));
  app.use((err,_req,res,_next)=>res.status(err.status===413?413:err.status===400?400:500).json({error:err.status===413?'BODY_TOO_LARGE':err.status===400?'INVALID_JSON':'INTERNAL_ERROR'}));
  app.use((_req,res)=>res.status(404).json({error:'NOT_FOUND'}));
  return app;
}
export async function createCloudServer(options){const app=await createApp(options);const server=createServer(app);const sockets=attachWebSocket(server,app.locals.services.service,{origins:parseOrigins(process.env.WS_ORIGINS??process.env.CORS_ORIGINS)});app.locals.services.monitor.connections=sockets.metrics;return {app,server,sockets};}
export async function startServer() {
  // Bind immediately; only the elected writer serves application traffic.
  let app=null,sockets=null,release=null,stopping=false,ready=false;
  const server=createServer((req,res)=>{
    if(ready)return app(req,res);
    res.writeHead(503,{'Content-Type':'application/json','Cache-Control':'no-store','Retry-After':'2'});
    res.end(JSON.stringify({status:'starting',error:'WRITER_PENDING'}));
  });
  const rejectUpgrade=(req,socket)=>{if(!ready)socket.end('HTTP/1.1 503 Service Unavailable\r\nConnection: close\r\n\r\n');};
  server.on('upgrade',rejectUpgrade);
  server.once('error',e=>{console.error('JSON Cloud listener failed:',e);process.exit(1);});
  const stop=()=>{
    if(stopping)return;stopping=true;ready=false;
    const drained=sockets?.drain();sockets?.close();
    server.close(async()=>{try{await drained;await release?.();process.exit(0);}catch{process.exit(1);}});
    setTimeout(()=>process.exit(1),15000).unref();
  };
  process.once('SIGTERM',stop);process.once('SIGINT',stop);
  server.once('listening',()=>console.info('JSON Cloud HTTP server listening',JSON.stringify(server.address())));
  if(path.basename(process.argv[1]??'')==='lsnode.js'){
    console.info('JSON Cloud: using LiteSpeed managed listener');
    server.listen();
  }else server.listen(Number(process.env.PORT||3000),'0.0.0.0');
  app=await createApp();
  let warned=false;
  while(!stopping){
    try{release=await acquireWriter(app.locals.services.storage.root);break;}
    catch(e){
      if(e.message!=='WRITER_LOCKED')throw e;
      if(!warned){console.info('JSON Cloud: listener ready; waiting for exclusive writer');warned=true;}
      await new Promise(resolve=>setTimeout(resolve,1000));
    }
  }
  if(stopping){await release?.();return;}
  try{
    await app.locals.services.adminAuth.enableSetup();
    if(stopping)return;
    sockets=attachWebSocket(server,app.locals.services.service,{origins:parseOrigins(process.env.WS_ORIGINS??process.env.CORS_ORIGINS)});
    app.locals.services.monitor.connections=sockets.metrics;
    server.removeListener('upgrade',rejectUpgrade);
    ready=true;
    console.info('JSON Cloud: writer acquired; HTTP and WebSocket ready');
  }catch(e){await release();throw e;}
}

// LiteSpeed loads the entry point with require() rather than executing it directly.
const entry = process.argv[1] ? path.resolve(process.argv[1]) : '';
if (entry === fileURLToPath(import.meta.url) || path.basename(entry) === 'lsnode.js') {
  startServer().catch(error => {
    console.error('JSON Cloud startup failed:', error);
    process.exit(1);
  });
}
