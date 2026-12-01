import {createFileClient} from '../files/sdk.js';
export function createClient({baseUrl,appId,token,fetcher=globalThis.fetch}){
 if(!/^app_[a-f0-9-]{36}$/.test(appId))throw Error('INVALID_APPLICATION');
 const base=new URL(baseUrl);if(!['http:','https:'].includes(base.protocol))throw Error('INVALID_URL');
 let session=null;const sockets=new Set();
 const closeSockets=()=>{for(const ws of sockets)ws.close();sockets.clear();};
 const credential=async()=>session?.token??(typeof token==='function'?await token():token);
 const auth='/api/auth/'+appId;
 async function call(path,method='GET',body,headers={},anonymous=false){
  const t=anonymous?null:await credential();if(!anonymous&&!t)throw Error('AUTH_REQUIRED');
  const res=await fetcher(new URL(path,base),{method,headers:{...headers,...(t?{Authorization:'Bearer '+t}:{}),...(body!==undefined?{'Content-Type':'application/json'}:{})},body:body===undefined?undefined:JSON.stringify(body),redirect:'error'});
  const data=await res.json();if(!res.ok){const e=Error(data.error??'HTTP_'+res.status);e.status=res.status;throw e;}return data;
 }
 function dataPath(p){if(typeof p!=='string'||!p.split('/').every(s=>/^[A-Za-z0-9_-]{1,128}$/.test(s)&&!['__proto__','constructor','prototype'].includes(s)))throw Error('INVALID_PATH');return '/api/'+appId+'/'+p;}
 function write(method,p,data,{requestId,expectedRevision}={}){if(!requestId)throw Error('REQUEST_ID_REQUIRED');return call(dataPath(p),method,data,{'Idempotency-Key':requestId,...(expectedRevision===undefined?{}:{'X-Expected-Revision':String(expectedRevision)})});}
 return {files:createFileClient({baseUrl,appId,token:credential,fetcher}),
 async login(login,password){closeSockets();session=await call(auth+'/login','POST',{login,password},{},true);return session.user;},
 async logout(){try{return await call(auth+'/logout','POST');}finally{session=null;closeSockets();}},
 me:()=>call(auth+'/me'),users:()=>call(auth+'/users'),createUser:data=>call(auth+'/users','POST',data),updateUser:(id,data)=>call(auth+'/users/'+encodeURIComponent(id),'PATCH',data),share:data=>call(auth+'/shares','POST',data),
 get:p=>call(dataPath(p)),sync:(p,since)=>call(dataPath(p)+'?since='+encodeURIComponent(since)),
 set:(p,d,o)=>write('PUT',p,d,o),patch:(p,d,o)=>write('PATCH',p,d,o),push:(p,d,o)=>write('POST',p,d,o),remove:(p,o)=>write('DELETE',p,undefined,o),
 async connect({WebSocketImpl=globalThis.WebSocket,onEvent=()=>{}}={}){
 const t=await credential();if(!t)throw Error('AUTH_REQUIRED');const url=new URL('/ws',base);url.protocol=base.protocol==='https:'?'wss:':'ws:';
 const ws=new WebSocketImpl(url.href),pending=new Map();sockets.add(ws);ws.addEventListener('close',()=>sockets.delete(ws));let seq=0;
 const fail=()=>{for(const p of pending.values()){clearTimeout(p.timer);p.reject(Error('SOCKET_CLOSED'));}pending.clear();};
 ws.addEventListener('close',fail);ws.addEventListener('error',fail);
 ws.addEventListener('message',e=>{let m;try{m=JSON.parse(e.data);}catch{return;}const p=pending.get(m.requestId);if(p){pending.delete(m.requestId);clearTimeout(p.timer);m.success?p.resolve(m.result):p.reject(Error(m.error));}else onEvent(m);});
 function request(message){return new Promise((resolve,reject)=>{const requestId=message.requestId??(['set','patch','push','remove'].includes(message.action)?null:'sdk_'+(++seq));if(!requestId)return reject(Error('REQUEST_ID_REQUIRED'));if(pending.has(requestId))return reject(Error('REQUEST_PENDING'));const timer=setTimeout(()=>{pending.delete(requestId);reject(Error('SOCKET_TIMEOUT'));},15000);pending.set(requestId,{resolve,reject,timer});try{ws.send(JSON.stringify({...message,requestId}));}catch(e){clearTimeout(timer);pending.delete(requestId);reject(e);}});}
 try{await new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(Error('SOCKET_TIMEOUT')),10000);ws.addEventListener('open',()=>{clearTimeout(timer);resolve();},{once:true});ws.addEventListener('error',()=>{clearTimeout(timer);reject(Error('SOCKET_ERROR'));},{once:true});});await request({action:'auth',appId,token:t});}catch(e){ws.close();throw e;}
 return {request,subscribe:path=>request({action:'subscribe',path}),unsubscribe:path=>request({action:'unsubscribe',path}),close:()=>ws.close()};
 }};
}
