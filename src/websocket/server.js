import {WebSocketServer,WebSocket} from 'ws';
import {errorResponse} from '../operations/errors.js';
export function attachWebSocket(server,service,{origins=new Set()}={}){
 let draining=false;
 const tasks=new Set();
 const wss=new WebSocketServer({server,path:'/ws',maxPayload:1024*1024,perMessageDeflate:false,verifyClient:({origin})=>!draining&&(!origin||origins.has(origin))});
 const sessions=new Map();
 wss.metrics=()=>({active:sessions.size,authenticated:[...sessions.values()].filter(s=>s.token).length,subscriptions:[...sessions.values()].reduce((n,s)=>n+s.subs.size,0)});
 const send=(ws,data)=>{if(ws.readyState!==WebSocket.OPEN)return;if(ws.bufferedAmount+Buffer.byteLength(JSON.stringify(data))>12*1024*1024){ws.close(1013,'Backpressure');return;}ws.send(JSON.stringify(data));};
 const refresh=async(ws,s,sub)=>{
  try{
   const result=await service.execute({appId:s.appId,token:s.token,action:'sync',path:sub.path,since:sub.revision});
   if(s.subs.get(sub.path)!==sub)return;
   sub.revision=result.revision;
   if(result.mode==='snapshot')send(ws,{type:'change',path:sub.path,...result});
  }catch(e){s.subs.delete(sub.path);send(ws,{type:'subscription_error',path:sub.path,error:errorResponse(e).error});}
 };
 const enqueue=(ws,s,fn)=>{if(draining)return;if(s.pending>=64){ws.close(1013,'Queue limit');return;}s.pending++;s.queue=s.queue.then(async()=>{if(ws.readyState===WebSocket.OPEN)await fn();}).catch(()=>ws.close(1011)).finally(()=>s.pending--);const task=s.queue;tasks.add(task);task.then(()=>tasks.delete(task),()=>tasks.delete(task));};
 const unsubscribe=service.onChange(event=>{
  for(const [ws,s] of sessions)if(s.appId===event.appId&&[...s.subs.values()].some(sub=>sub.path.split('/')[0]===event.file))enqueue(ws,s,async()=>{for(const sub of s.subs.values())if(sub.path.split('/')[0]===event.file)await refresh(ws,s,sub);});
 });
 wss.on('connection',ws=>{
  if(sessions.size>=500){ws.close(1013,'Capacity');return;}
  const s={appId:null,token:null,subs:new Map(),queue:Promise.resolve(),pending:0,alive:true,count:0};
  sessions.set(ws,s);
  const authTimer=setTimeout(()=>{if(!s.token)ws.close(1008,'Authentication required');},10000);
  ws.on('error',()=>ws.terminate());
  ws.on('pong',()=>s.alive=true);
  ws.on('close',()=>{clearTimeout(authTimer);sessions.delete(ws);});
  ws.on('message',(raw,binary)=>{
   if(binary||++s.count>120){ws.close(1008,'Message limit');return;}
   enqueue(ws,s,async()=>{
    let m;
    try{
     m=JSON.parse(raw.toString());
     if(!m||typeof m!=='object'||Array.isArray(m)||typeof m.requestId!=='string'||! /^[A-Za-z0-9_-]{1,128}$/.test(m.requestId))throw new Error('INVALID_ACTION');
     if(m.action==='auth'){
      if(s.token)throw new Error('ACCESS_DENIED');
      // Validate token against its application without requiring unrestricted path access.
      if(!await service.registry.verifyCredential(m.appId,m.token))throw new Error('ACCESS_DENIED');
      s.appId=m.appId;s.token=m.token;clearTimeout(authTimer);
      return send(ws,{requestId:m.requestId,success:true});
     }
     if(!s.token)throw new Error('ACCESS_DENIED');
     if(m.action==='unsubscribe'){s.subs.delete(m.path);return send(ws,{requestId:m.requestId,success:true});}
     if(m.action==='subscribe'){
      if(s.subs.size>=100&&!s.subs.has(m.path))throw new Error('INVALID_ACTION');
      const result=await service.execute({appId:s.appId,token:s.token,action:'get',path:m.path});
      s.subs.set(m.path,{path:m.path,revision:result.revision});
      send(ws,{requestId:m.requestId,success:true,result});
      await refresh(ws,s,s.subs.get(m.path));
      return;
     }
     const result=await service.execute({...m,appId:s.appId,token:s.token});
     send(ws,{requestId:m.requestId,success:true,result});
    }catch(e){send(ws,{requestId:typeof m?.requestId==='string'?m.requestId.slice(0,128):null,success:false,error:errorResponse(e).error});}
   });
  });
 });
 const timer=setInterval(()=>{for(const [ws,s] of sessions){if(!s.alive){ws.terminate();continue;}s.alive=false;s.count=0;ws.ping();enqueue(ws,s,async()=>{if(s.token&&!await service.registry.verifyCredential(s.appId,s.token))ws.close(1008,'Credential revoked');});}},30000);
 timer.unref();
 wss.drain=async()=>{draining=true;clearInterval(timer);unsubscribe();for(const ws of wss.clients)ws.close(1001,'Server shutdown');await Promise.allSettled([...tasks]);};
 wss.on('close',()=>{clearInterval(timer);unsubscribe();});
 return wss;
}
