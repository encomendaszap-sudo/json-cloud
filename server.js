import express from 'express';
import {startFileMaintenance} from './src/files/maintenance.js';
import {createFileRouter} from './src/files/router.js';
import {AppAuth} from './src/authentication/service.js';
import {createAuthRouter} from './src/authentication/router.js';
import {acquireWriter} from './src/storage/writer-lock.js';
import {cors,parseOrigins} from './src/http/cors.js';
import {Monitor} from './src/audit/monitor.js';
import {AdminAuth} from './src/administration/auth.js';
import {createAdminRouter} from './src/administration/router.js';
import {createServer,request as httpRequest} from 'node:http';
import {createConnection} from 'node:net';
import {unlink,lstat} from 'node:fs/promises';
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
  // Binary uploads must bypass the JSON parser; mount after registry initialization.
  app.use((req,res,next)=>(req.path.toLowerCase().startsWith('/files/')||req.path.toLowerCase().startsWith('/admin/api/binary/'))?next():express.json({limit:'1mb',strict:false})(req,res,next));
  
  app.get('/health', (_req,res)=>res.json({status:'ok',service:'json-cloud'}));
  app.get('/', (_req,res)=>res.json({name:'JSON Cloud',version:'0.1.0'}));
  const storage=new JsonStorage(dir);
  const registry=new ApplicationRegistry(storage);
  registry.appAuth=new AppAuth(storage,registry);
  const monitor=new Monitor(storage);
  const service=new OperationService(storage,registry,monitor);
  const adminAuth=new AdminAuth(storage);
  app.locals.services={storage,registry,service,adminAuth,monitor};
  app.use('/admin/api',createAdminRouter(adminAuth,registry,service,monitor));
  const ui=path.join(root,'src','administration','ui');
  const security=(_req,res,next)=>{res.set({'Content-Security-Policy':"default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' blob:; media-src 'self' blob:; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",'X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','Cache-Control':'no-store'});next();};
  app.get('/admin',security,(_req,res)=>res.sendFile(path.join(ui,'index.html')));
  app.use('/admin/assets',security,express.static(ui,{index:false,cacheControl:false}));
  app.get('/sdk/client.js',cors(parseOrigins(process.env.CORS_ORIGINS)),(_req,res)=>res.type('application/javascript').sendFile(path.join(root,'src','sdk','client.js')));
  app.get(['/sdk/files.js','/files/sdk.js'],cors(parseOrigins(process.env.CORS_ORIGINS)),(_req,res)=>res.type('application/javascript').sendFile(path.join(root,'src','files','sdk.js')));
  app.use('/files',cors(parseOrigins(process.env.CORS_ORIGINS)),createFileRouter(storage,registry));
  app.use('/api/auth',cors(parseOrigins(process.env.CORS_ORIGINS)),createAuthRouter(registry.appAuth));
  app.use('/api',cors(parseOrigins(process.env.CORS_ORIGINS)),createDataRouter(service));
  app.use((err,_req,res,_next)=>res.status(err.status===413?413:err.status===400?400:500).json({error:err.status===413?'BODY_TOO_LARGE':err.status===400?'INVALID_JSON':'INTERNAL_ERROR'}));
  app.use((_req,res)=>res.status(404).json({error:'NOT_FOUND'}));
  return app;
}
export async function createCloudServer(options){const app=await createApp(options);const server=createServer(app);const sockets=attachWebSocket(server,app.locals.services.service,{origins:parseOrigins(process.env.WS_ORIGINS??process.env.CORS_ORIGINS)});app.locals.services.monitor.connections=sockets.metrics;return {app,server,sockets};}
export async function startServer() {
  let endpoint,leader,sockets,release,stopMaintenance,stopping=false;
  const unavailable=res=>{if(!res.headersSent){res.writeHead(503,{'Content-Type':'application/json','Retry-After':'2','Cache-Control':'no-store'});res.end(JSON.stringify({error:'WRITER_PENDING'}));}else res.destroy();};
  const server=createServer((req,res)=>{
    if(stopping||!endpoint)return unavailable(res);
    const upstream=httpRequest({socketPath:endpoint,path:req.url,method:req.method,headers:req.headers,agent:false},reply=>{
      res.writeHead(reply.statusCode,reply.headers);reply.pipe(res);
      reply.on('error',()=>res.destroy());
    });
    upstream.on('error',()=>unavailable(res));
    upstream.setTimeout(60000,()=>upstream.destroy());
    req.on('aborted',()=>upstream.destroy());
    res.on('close',()=>{if(!res.writableEnded)upstream.destroy();});
    req.pipe(upstream);
  });
  server.on('upgrade',(req,client,head)=>{
    if(stopping||!endpoint)return client.end('HTTP/1.1 503 Service Unavailable\r\nConnection: close\r\n\r\n');
    const upstream=createConnection(endpoint);
    client.on('error',()=>upstream.destroy());
    client.on('close',()=>upstream.destroy());
    upstream.on('error',()=>client.destroy());
    upstream.on('close',()=>client.destroy());
    upstream.once('connect',()=>{
      const headers=[];
      for(let i=0;i<req.rawHeaders.length;i+=2)headers.push(req.rawHeaders[i]+': '+req.rawHeaders[i+1]);
      upstream.write(req.method+' '+req.url+' HTTP/'+req.httpVersion+'\r\n'+headers.join('\r\n')+'\r\n\r\n');
      if(head.length)upstream.write(head);
      client.pipe(upstream).pipe(client);
    });
  });
  server.once('error',e=>{console.error('JSON Cloud listener failed:',e);process.exit(1);});
  const stop=()=>{
    if(stopping)return;stopping=true;
    server.close();
    setTimeout(()=>process.exit(1),15000).unref();
    if(!leader)return process.exit(0);
    const maintenance=stopMaintenance?.();const drained=sockets?.drain();sockets?.close();
    leader.close(async()=>{try{await drained;await maintenance;await unlink(endpoint).catch(()=>{});await release?.();process.exit(0);}catch{process.exit(1);}});
  };
  process.once('SIGTERM',stop);process.once('SIGINT',stop);
  server.once('listening',()=>console.info('JSON Cloud HTTP server listening',JSON.stringify(server.address())));
  if(path.basename(process.argv[1]??'')==='lsnode.js')server.listen();
  else server.listen(Number(process.env.PORT||3000),'0.0.0.0');
  const app=await createApp();
  endpoint=path.join(app.locals.services.storage.root,'.cloud.sock');
  let warned=false;
  while(!stopping){
    try{release=await acquireWriter(app.locals.services.storage.root);break;}
    catch(e){
      if(e.message!=='WRITER_LOCKED')throw e;
      if(!warned){console.info('JSON Cloud: worker forwarding to elected writer');warned=true;}
      await new Promise(resolve=>setTimeout(resolve,1000));
    }
  }
  if(stopping){await release?.();return;}
  try{
    try{const stat=await lstat(endpoint);if(!stat.isSocket())throw Error('UNSAFE_SOCKET');await unlink(endpoint);}catch(e){if(e.code!=='ENOENT')throw e;}
    await app.locals.services.adminAuth.enableSetup();
    leader=createServer(app);
    sockets=attachWebSocket(leader,app.locals.services.service,{origins:parseOrigins(process.env.WS_ORIGINS??process.env.CORS_ORIGINS)});
    app.locals.services.monitor.connections=sockets.metrics;
    // Bypass the hosting listener shim for the private IPC server.
    const {Server:NetServer}=await import('node:net');
    await new Promise((resolve,reject)=>{leader.once('error',reject);NetServer.prototype.listen.call(leader,{path:endpoint},resolve);});
    if(process.env.FILE_AUTO_CLEANUP!=='false')stopMaintenance=startFileMaintenance(app.locals.services.storage,app.locals.services.registry);
    console.info('JSON Cloud: elected writer ready; HTTP and WebSocket forwarding active');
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
