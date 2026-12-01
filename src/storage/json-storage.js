import { mkdir, readFile, open, rename, unlink, realpath, lstat } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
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
export class JsonStorage {
  #queues = new Map();
  constructor(root){if(!path.isAbsolute(root))throw new Error('ABSOLUTE_PATH_REQUIRED');this.root=path.resolve(root);}
  async #directory(appId){
    segment(appId);
    await mkdir(this.root,{recursive:true,mode:0o700});
    const root=await realpath(this.root);
    const dir=path.join(root,'applications',appId);
    await mkdir(dir,{recursive:true,mode:0o700});
    if(await realpath(dir)!==dir)throw new Error('UNSAFE_DIRECTORY');
    return dir;
  }
  async #file(appId,file){return path.join(await this.#directory(appId),segment(file)+'.json');}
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
  async get(appId,file,keys=[]){
    keys.forEach(segment);
    const loaded=await this.#load(await this.#file(appId,file));
    if(!loaded.exists)return {exists:false};
    let value=loaded.value;
    for(const k of keys){if(!object(value)||!Object.hasOwn(value,k))return {exists:false};value=value[k];}
    return {exists:true,value};
  }
  async mutate(appId,file,keys,action,value){
    keys.forEach(segment);
    if(keys.length>64)throw new Error('MAX_DEPTH');
    if(!['set','patch','remove','push'].includes(action))throw new Error('INVALID_ACTION');
    if(action!=='remove')validate(value);
    const target=await this.#file(appId,file);
    const previous=this.#queues.get(target)||Promise.resolve();
    const task=previous.catch(()=>{}).then(async()=>{
      const loaded=await this.#load(target);
      let root=loaded.value;
      let parent=null,key=null,node=root;
      for(const k of keys){
        if(!object(node))throw new Error('PATH_CONFLICT');
        parent=node;key=k;
        if(!Object.hasOwn(node,k)){
          if(action==='remove')return {changed:false};
          node[k]={};
        }
        node=node[k];
      }
      let id;
      if(action==='remove'){
        if(!loaded.exists)return {changed:false};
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
      }
      await this.#save(target,root);
      return {changed:true,...(id?{id}:{})};
    });
    this.#queues.set(target,task);
    try{return await task;}finally{if(this.#queues.get(target)===task)this.#queues.delete(target);}
  }
}
