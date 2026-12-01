import {readdir,lstat,unlink,realpath} from 'node:fs/promises';
import path from 'node:path';
import {JsonStorage} from '../storage/json-storage.js';
import {acquireWriter} from '../storage/writer-lock.js';
export async function cleanupProject(root,app,{apply=false}={}){
 if(!/^app_[0-9a-f-]{36}$/.test(app)||!path.isAbsolute(root)||await realpath(root)!==root)throw Error('INVALID_APPLICATION');
 const release=await acquireWriter(root);
 try{return await sweepProject(root,app,{apply});}finally{await release();}
}
export async function sweepProject(root,app,{apply=false}={}){
 if(!/^app_[0-9a-f-]{36}$/.test(app)||!path.isAbsolute(root)||await realpath(root)!==root)throw Error('INVALID_APPLICATION');
  const storage=new JsonStorage(root);
  if(!(await storage.get('_system','applications',[app])).exists)throw Error('UNKNOWN_APPLICATION');
  const records=(await storage.get('_system','files_'+app)).value??{};
  const live=new Set(Object.values(records).map(r=>r.hash));
  const removed=[];let bytes=0;
  for(const kind of ['originals','variants']){
   const dir=path.join(root,'blobs',app,kind);
   try{if(await realpath(dir)!==dir)throw Error('UNSAFE_DIRECTORY');}catch(e){if(e.code==='ENOENT')continue;throw e;}
   for(const name of await readdir(dir)){
    const match=(kind==='originals'?/^([a-f0-9]{64})$/:/^([a-f0-9]{64})-v1-(?:auto|\d{1,4})x(?:auto|\d{1,4})\.webp$/).exec(name);
    if(!match)continue;
    const referenced=live.has(match[1]);if(referenced&&kind==='originals')continue;
    const target=path.join(dir,name),st=await lstat(target);
    if(!st.isFile()||Date.now()-st.mtimeMs<(referenced?30*86400000:86400000))continue;
    if(apply)await unlink(target);
    removed.push(kind+'/'+name);bytes+=st.size;
   }
  }
  return {app,apply,files:removed,bytes};
}
