export {OfflineQueue,BrowserQueueStore} from './offline.js';
const id=()=>globalThis.crypto.randomUUID();
export class JsonCloudError extends Error{constructor(code,status){super(code);this.code=code;this.status=status;}}
export class JsonCloud{
 #token;#ws;#pending=new Map();#subs=new Map();#connecting;#timer;#closed=false;#delay=500;
 constructor({url,appId,token,fetch:fetcher=globalThis.fetch,WebSocket:Socket=globalThis.WebSocket,timeout=10000}){
  const u=new URL(url);if(!['https:','http:'].includes(u.protocol)||u.username||u.password||u.search||u.hash||u.pathname!=='/')throw Error('INVALID_URL');
  if(u.protocol==='http:'&&!['localhost','127.0.0.1','[::1]'].includes(u.hostname))throw Error('HTTPS_REQUIRED');
  if(!/^app_[0-9a-f-]{36}$/.test(appId)||typeof token!=='string'||!token)throw Error('INVALID_CREDENTIALS');
  this.url=u.origin;this.appId=appId;this.#token=token;this.fetch=fetcher;this.Socket=Socket;this.timeout=timeout;
 }
 ref(path){if(typeof path!=='string'||path.split('/').some(k=>! /^[A-Za-z0-9_-]{1,128}$/.test(k)||['__proto__','constructor','prototype'].includes(k))||path.split('/').length>65)throw Error('INVALID_PATH');return new Reference(this,path);}
 async #http(m){
  const method={get:'GET',sync:'GET',set:'PUT',patch:'PATCH',push:'POST',remove:'DELETE'}[m.action];
  const headers={Authorization:'Bearer '+this.#token};
  if(method!=='GET')headers['Idempotency-Key']=m.requestId;
  if(m.expectedRevision!==undefined)headers['X-Expected-Revision']=String(m.expectedRevision);
  if(m.data!==undefined)headers['Content-Type']='application/json';
  const res=await this.fetch(this.url+'/api/'+this.appId+'/'+m.path+(m.action==='sync'?'?since='+m.since:''),{method,headers,signal:AbortSignal.timeout(this.timeout),...(m.data!==undefined?{body:JSON.stringify(m.data)}:{})});
  const data=await res.json();if(!res.ok)throw new JsonCloudError(data.error??'HTTP_ERROR',res.status);return data;
 }
 async execute(action,path,data,options={}){
  if(this.#closed)throw new JsonCloudError('CLOSED');
  const m={action,path,data,requestId:options.requestId??id(),expectedRevision:options.expectedRevision,since:options.since};
  if(this.#ws?.readyState===1&&!this.#connecting){try{return await this.#rpc(m);}catch(e){if(e instanceof JsonCloudError&&e.code!=='TRANSPORT_LOST')throw e;}}
  return this.#http(m);
 }
 #rpc(m){
  const ws=this.#ws;if(ws?.readyState!==1)return Promise.reject(new JsonCloudError('TRANSPORT_LOST'));
  return new Promise((resolve,reject)=>{
   if(this.#pending.has(m.requestId)){reject(new JsonCloudError('REQUEST_IN_FLIGHT'));return;}
   const timer=setTimeout(()=>{this.#pending.delete(m.requestId);reject(new JsonCloudError('TRANSPORT_LOST'));ws.close();},this.timeout);
   this.#pending.set(m.requestId,{resolve,reject,timer});
   try{ws.send(JSON.stringify(m));}catch{clearTimeout(timer);this.#pending.delete(m.requestId);reject(new JsonCloudError('TRANSPORT_LOST'));}
  });
 }
 #emit(sub,result){for(const l of sub.listeners)try{l.value(result.exists?result.value:undefined,result);}catch{}}
 #error(sub,e){for(const l of sub.listeners)try{l.error?.(e);}catch{}}
 #message(event){let m;try{m=JSON.parse(event.data);}catch{return;}
  if(m.type==='change'){const s=this.#subs.get(m.path);if(s)this.#emit(s,m);return;}
  if(m.type==='subscription_error'){const s=this.#subs.get(m.path);if(s){this.#error(s,new JsonCloudError(m.error));this.#subs.delete(m.path);}return;}
  const p=this.#pending.get(m.requestId);if(!p)return;clearTimeout(p.timer);this.#pending.delete(m.requestId);m.success?p.resolve(m.result):p.reject(new JsonCloudError(m.error));
 }
 #retry(){if(this.#closed||!this.#subs.size||this.#timer)return;this.#timer=setTimeout(()=>{this.#timer=null;this.connect().catch(()=>{});},this.#delay+Math.random()*250);this.#delay=Math.min(this.#delay*2,30000);}
 async connect(){
  if(this.#closed)throw new JsonCloudError('CLOSED');
  if(this.#connecting)return this.#connecting;
  if(this.#ws?.readyState===1)return;
  if(!this.Socket)throw new JsonCloudError('WEBSOCKET_UNAVAILABLE');
  this.#connecting=(async()=>{
   const ws=new this.Socket(this.url.replace(/^http/,'ws')+'/ws');this.#ws=ws;
   ws.addEventListener('message',e=>{if(this.#ws===ws)this.#message(e);});
   ws.addEventListener('close',()=>{if(this.#ws!==ws)return;this.#ws=null;for(const p of this.#pending.values()){clearTimeout(p.timer);p.reject(new JsonCloudError('TRANSPORT_LOST'));}this.#pending.clear();this.#retry();});
   await new Promise((resolve,reject)=>{const timer=setTimeout(()=>{ws.close();reject(new JsonCloudError('TRANSPORT_LOST'));},this.timeout);ws.addEventListener('open',()=>{clearTimeout(timer);resolve();},{once:true});ws.addEventListener('close',()=>{clearTimeout(timer);reject(new JsonCloudError('TRANSPORT_LOST'));},{once:true});ws.addEventListener('error',()=>{clearTimeout(timer);reject(new JsonCloudError('TRANSPORT_LOST'));},{once:true});});
   await this.#rpc({action:'auth',requestId:id(),appId:this.appId,token:this.#token});
   for(const [path,sub] of this.#subs){try{await this.#subscribe(path,sub);}catch(e){if(e.code==='TRANSPORT_LOST')throw e;this.#error(sub,e);this.#subs.delete(path);}}
   this.#delay=500;
  })();
  try{await this.#connecting;}catch(e){this.#ws?.close();if(e.code==='ACCESS_DENIED'){for(const sub of this.#subs.values())this.#error(sub,e);this.#subs.clear();}else this.#retry();throw e;}finally{this.#connecting=null;}
 }
 async #subscribe(path,sub){const result=await this.#rpc({action:'subscribe',path,requestId:id()});if(this.#subs.get(path)===sub)this.#emit(sub,result);else await this.#rpc({action:'unsubscribe',path,requestId:id()});}
 subscribe(path,value,error){
  if(this.#closed)throw new JsonCloudError('CLOSED');
  if(typeof value!=='function')throw Error('INVALID_LISTENER');
  const listener={value,error};let sub=this.#subs.get(path);
  if(sub){sub.listeners.add(listener);this.execute('get',path).then(r=>{if(sub.listeners.has(listener))value(r.exists?r.value:undefined,r);}).catch(e=>error?.(e));}
  else{sub={listeners:new Set([listener])};this.#subs.set(path,sub);if(this.#ws?.readyState===1&&!this.#connecting)this.#subscribe(path,sub).catch(e=>this.#error(sub,e));else this.connect().catch(e=>this.#error(sub,e));}
  return ()=>{sub.listeners.delete(listener);if(!sub.listeners.size&&this.#subs.get(path)===sub){this.#subs.delete(path);if(this.#ws?.readyState===1&&!this.#connecting)this.#rpc({action:'unsubscribe',path,requestId:id()}).catch(()=>{});}};
 }
 close(){this.#closed=true;clearTimeout(this.#timer);this.#subs.clear();this.#ws?.close();}
}
class Reference{
 constructor(db,path){this.db=db;this.path=path;}
 child(key){return this.db.ref(this.path+'/'+key);}
 get(){return this.db.execute('get',this.path);}
 set(data,opts){return this.db.execute('set',this.path,data,opts);}
 patch(data,opts){return this.db.execute('patch',this.path,data,opts);}
 push(data,opts){return this.db.execute('push',this.path,data,opts);}
 remove(opts){return this.db.execute('remove',this.path,undefined,opts);}
 sync(since){return this.db.execute('sync',this.path,undefined,{since});}
 onValue(fn,onError){return this.db.subscribe(this.path,fn,onError);}
}
