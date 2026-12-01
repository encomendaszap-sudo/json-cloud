import { mkdir, readFile, open, rename, unlink, realpath, lstat, readdir } from 'node:fs/promises';
import { randomUUID, createHash } from 'node:crypto';
import path from 'node:path';

const forbidden = new Set(['__proto__','constructor','prototype']);
function segment(s) {
  if(typeof s !== 'string' || !/^[a-zA-Z0-9_-]{1,128}$/.test(s) || forbidden.has(s)) throw new Error('INVALID_PATH');
  return s;
}
function object(v){return v !== null && typeof v === 'object' && !Array.isArray(v);}
function validate(v, depth=0){
  if(depth>64) throw new Error('MAX_DEPTH');
  if(v===null || typeof v==='string' || typeof v==='boolean' || (typeof v==='number' && Number.isFinite(v))) return;
  if(Array.isArray(v)){for(const x of v) validate(x,depth+1);return;}
  if(!object(v) || ![Object.prototype,null].includes(Object.getPrototypeOf(v))) throw new Error('INVALID_JSON');
  for(const [k,x] of Object.entries(v)){segment(k);validate(x,depth+1);}
}
const queues = new Map();
const depths=new Map();
let pending=0;
export class JsonStorage {
  #queues = queues;
  constructor(root){if(!path.isAbsolute(root))throw new Error('ABSOLUTE_PATH_REQUIRED');this.root=path.resolve(root);}
  async #directory(appId){
    segment(appId);
    await mkdir(this.root,{recursive:true,mode:0o700});
    const root=await realpath(this.root);
    if(root!==this.root)throw new Error('UNSAFE_DIRECTORY');
    const dir=path.join(root,'applications',appId);
    await mkdir(dir,{recursive:true,mode:0o700});
    if(await realpath(dir)!==dir)throw new Error('UNSAFE_DIRECTORY');
    return dir;
  }
  async #file(appId,file){const dir=await this.#directory(appId);segment(file);if(appId!=='_system'){try{await lstat(path.join(dir,file+'.json'));throw new Error('LEGACY_MIGRATION_REQUIRED');}catch(e){if(e.code!=='ENOENT')throw e;}}return path.join(dir,file+(appId==='_system'?'.json':'.state.json'));}
  async #load(file){
    try {
      const stat=await lstat(file);
      if(!stat.isFile() || stat.isSymbolicLink())throw new Error('UNSAFE_FILE');
      if(stat.size>10*1024*1024)throw new Error('FILE_TOO_LARGE');
      return {exists:true,value:JSON.parse(await readFile(file,'utf8'))};
    } catch(e){if(e.code==='ENOENT')return {exists:false,value:{}};throw e;}
  }
  async #save(file,value){
    validate(value);
    const data=JSON.stringify(value);
    if(Buffer.byteLength(data)>10*1024*1024)throw new Error('FILE_TOO_LARGE');
    const temp=file+'.'+randomUUID()+'.tmp';
    try{
      const handle=await open(temp,'wx',0o600);
      try{await handle.writeFile(data);await handle.sync();}finally{await handle.close();}
      await rename(temp,file);
      const dir=await open(path.dirname(file),'r');
      try{await dir.sync();}finally{await dir.close();}
    }finally{await unlink(temp).catch(e=>{if(e.code!=='ENOENT')throw e;});}
  }
  async listFiles(appId){
    if(appId==='_system')throw new Error('INVALID_APPLICATION');
    const entries=await readdir(await this.#directory(appId),{withFileTypes:true});
    return entries.filter(e=>e.isFile()&&/^[A-Za-z0-9_-]{1,128}\.state\.json$/.test(e.name)).map(e=>e.name.slice(0,-11)).sort();
  }
  async get(appId,file,keys=[]){
    keys.forEach(segment);
    const loaded=await this.#load(await this.#file(appId,file));
    const state=appId==='_system'?{value:loaded.value,revision:0}:loaded.exists?loaded.value:{value:{},revision:0};
    const meta=appId==='_system'?{}:{revision:state.revision};
    if(!loaded.exists||state.present===false)return {exists:false,...meta};
    let value=state.value;
    for(const k of keys){if(!object(value)||!Object.hasOwn(value,k))return {exists:false,...meta};value=value[k];}
    return {exists:true,value,...meta};
  }
  async sync(appId,file,keys=[],since=0){
    if(appId==='_system')throw new Error('INVALID_APPLICATION');
    keys.forEach(segment);
    if(!Number.isSafeInteger(since)||since<0)throw new Error('INVALID_CURSOR');
    const loaded=await this.#load(await this.#file(appId,file));
    const state=loaded.exists?loaded.value:{value:{},revision:0,history:[]};
    const history=state.history??[];
    const revision=state.revision;
    const covered=since<=revision&&(since===revision||(history.length>0&&since>=history[0].revision-1));
    const overlaps=p=>keys.every((k,i)=>i>=p.length||p[i]===k);
    if(covered&&!history.some(e=>e.revision>since&&overlaps(e.keys)))return {mode:'unchanged',revision};
    let value=state.value,exists=loaded.exists&&state.present!==false;
    for(const k of keys){if(!object(value)||!Object.hasOwn(value,k)){exists=false;break;}value=value[k];}
    return {mode:'snapshot',revision,exists,...(exists?{value}:{})};
  }
  async mutate(appId,file,keys,action,value,options={}){
    keys.forEach(segment);
    if(keys.length>64)throw new Error('MAX_DEPTH');
    if(!['set','patch','remove','push'].includes(action))throw new Error('INVALID_ACTION');
    if(action!=='remove')validate(value);
    const target=await this.#file(appId,file);
    if(pending>=256||(depths.get(target)??0)>=64)throw Error('STORAGE_BUSY');
    pending++;depths.set(target,(depths.get(target)??0)+1);
    const previous=this.#queues.get(target)||Promise.resolve();
    const task=previous.catch(()=>{}).then(async()=>{
      const loaded=await this.#load(target);
      const durable=appId!=='_system';
      const state=durable?(loaded.exists?loaded.value:{value:{},revision:0,receipts:{}}):{value:loaded.value,revision:0,receipts:{}};
      const {requestId,credentialId,expectedRevision}=options;
      let receiptKey, fingerprint;
      if(durable&&requestId!==undefined){
        segment(requestId);segment(credentialId);
        receiptKey=createHash('sha256').update(JSON.stringify([credentialId,requestId])).digest('hex');
        fingerprint=createHash('sha256').update(JSON.stringify([keys,action,value,expectedRevision])).digest('hex');
        const prior=state.receipts[receiptKey];
        if(prior){if(prior.fingerprint!==fingerprint)throw new Error('REQUEST_ID_REUSED');return prior.result;}
        if(Object.keys(state.receipts).length>=10000)throw new Error('RECEIPT_LIMIT');
      }
      if(expectedRevision!==undefined&&(!Number.isSafeInteger(expectedRevision)||expectedRevision<0||expectedRevision!==state.revision))throw new Error('REVISION_CONFLICT');
      let root=state.value;
      let present=loaded.exists&&state.present!==false;
      const finish=async(changed,id)=>{
        const result={changed,...(id?{id}:{}),...(durable?{revision:state.revision+(changed?1:0)}:{})};
        if(durable){state.value=root;state.present=present;state.revision=result.revision;if(changed){state.history=[...(state.history??[]),{revision:state.revision,keys:[...keys]}].slice(-256);}if(receiptKey)state.receipts[receiptKey]={fingerprint,result};if(changed||receiptKey)await this.#save(target,state);}
        else if(changed)await this.#save(target,root);
        return result;
      };
      let parent=null,key=null,node=root;
      for(const k of keys){
        if(!object(node))throw new Error('PATH_CONFLICT');
        parent=node;key=k;
        if(!Object.hasOwn(node,k)){
          if(action==='remove')return finish(false);
          node[k]={};
        }
        node=node[k];
      }
      let id;
      if(action==='remove'){
        if(!present)return finish(false);
        if(parent)delete parent[key];else root={};
      }else{
        let next=value;
        if(action==='patch'){
          if(!object(node)||!object(value))throw new Error('PATCH_REQUIRES_OBJECT');
          next={...node,...value};
        }
        if(action==='push'){
          if(!object(node))throw new Error('PUSH_REQUIRES_OBJECT');
          id=randomUUID();next={...node,[id]:value};
        }
        if(parent)parent[key]=next;else root=next;
        present=true;
      }
      return finish(true,id);
    });
    this.#queues.set(target,task);
    try{return await task;}finally{pending--;const count=depths.get(target)-1;if(count)depths.set(target,count);else depths.delete(target);if(this.#queues.get(target)===task)this.#queues.delete(target);}
  }
}
