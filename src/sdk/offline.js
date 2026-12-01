// Explicit durable outbox; one active consumer per queue namespace.
export class OfflineQueue {
 #tail=Promise.resolve();#timer;#stopped=true;
 constructor(db,store,{interval=5000,onStatus=()=>{}}={}){
  this.db=db;this.store=store;this.interval=interval;this.onStatus=onStatus;
 }
 #serial(fn){const p=this.#tail.catch(()=>{}).then(fn);this.#tail=p;return p;}
 async enqueue(action,path,data,options={}){
  this.db.ref(path);
  if(!['set','patch','push','remove'].includes(action))throw Error('INVALID_ACTION');
  if(action!=='remove'&&data===undefined)throw Error('INVALID_JSON');
  const requestId=options.requestId??crypto.randomUUID();
  if(!/^[A-Za-z0-9_-]{1,128}$/.test(requestId))throw Error('INVALID_REQUEST_ID');
  const entry=JSON.parse(JSON.stringify({action,path,data,requestId,expectedRevision:options.expectedRevision,createdAt:Date.now()}));
  return this.#serial(async()=>{const rows=await this.store.load();if(rows.length>=1000)throw Error('OFFLINE_QUEUE_FULL');if(rows.some(r=>r.requestId===requestId))throw Error('REQUEST_ID_REUSED');await this.store.save([...rows,entry]);return {queued:true,requestId};});
 }
 list(){return this.#serial(()=>this.store.load());}
 flush(){return this.#serial(async()=>{
  const rows=await this.store.load();
  while(rows.length){
   const r=rows[0];let result;
   try{result=await this.db.execute(r.action,r.path,r.data,{requestId:r.requestId,expectedRevision:r.expectedRevision});}
   catch(e){return {pending:rows.length,blocked:e.code??'TRANSPORT_ERROR',requestId:r.requestId};}
   if(!result||typeof result.changed!=='boolean'||!Number.isSafeInteger(result.revision))return {pending:rows.length,blocked:'INVALID_ACK',requestId:r.requestId};
   await this.store.save(rows.slice(1));rows.shift();
  }
  return {pending:0};
 });}
 discard(requestId){return this.#serial(async()=>{const rows=await this.store.load();await this.store.save(rows.filter(r=>r.requestId!==requestId));});}
 start(){if(!this.#stopped)return;this.#stopped=false;const tick=async()=>{try{const status=await this.flush();this.onStatus(status);}catch(e){try{this.onStatus({blocked:e.code??'LOCAL_STORAGE_ERROR'});}catch{}}finally{if(!this.#stopped)this.#timer=setTimeout(tick,this.interval);}};void tick();}
 stop(){this.#stopped=true;clearTimeout(this.#timer);}
}
export class BrowserQueueStore {
 constructor(namespace,storage=globalThis.localStorage){if(typeof namespace!=='string'||!namespace||!storage)throw Error('INVALID_QUEUE_STORE');this.key='json-cloud:outbox:'+namespace;this.storage=storage;}
 async load(){const rows=JSON.parse(this.storage.getItem(this.key)??'[]');if(!Array.isArray(rows))throw Error('INVALID_QUEUE');return rows;}
 async save(rows){this.storage.setItem(this.key,JSON.stringify(rows));}
}
