import {open,unlink,realpath,readFile} from 'node:fs/promises';
import {constants} from 'node:fs';
import {spawnSync} from 'node:child_process';
import path from 'node:path';
export async function acquireWriter(root){
 if(!path.isAbsolute(root)||await realpath(root)!==root)throw Error('UNSAFE_DIRECTORY');
 const file=path.join(root,'.writer.lock');
 // Keep the kernel lock inode permanently; the OS releases the lock on exit.
 let guard;
 if(process.platform==='linux'){
  guard=await open(path.join(root,'.writer.guard'),constants.O_CREAT|constants.O_RDWR|constants.O_NOFOLLOW,0o600);
  const result=spawnSync('flock',['-n','-E','75','3'],{stdio:['ignore','ignore','pipe',guard.fd]});
  if(result.error||result.status!==0){await guard.close();throw Error(result.status===75?'WRITER_LOCKED':'WRITER_GUARD_UNAVAILABLE');}
 }
 let handle;
 try{
  try{handle=await open(file,'wx',0o600);}catch(e){
   if(e.code!=='EEXIST')throw e;
   if(!guard)throw Error('WRITER_LOCKED');
   // Legacy deployments also respect this marker. Never remove a live owner's marker.
   let owner;
   try{owner=JSON.parse(await readFile(file,'utf8'));}catch{throw Error('WRITER_LOCKED');}
   if(!Number.isSafeInteger(owner.pid)||owner.pid<=0)throw Error('WRITER_LOCKED');
   try{process.kill(owner.pid,0);throw Error('WRITER_LOCKED');}catch(err){if(err.code!=='ESRCH')throw Error('WRITER_LOCKED');}
   await unlink(file);
   console.info('JSON Cloud: recovered abandoned writer lock');
   handle=await open(file,'wx',0o600);
  }
  try{await handle.writeFile(JSON.stringify({pid:process.pid,startedAt:new Date().toISOString()}));await handle.sync();}
  catch(e){await handle.close();await unlink(file);throw e;}
  await handle.close();
 }catch(e){await guard?.close();throw e;}
 let released=false;
 return async()=>{if(released)return;released=true;try{await unlink(file);}finally{await guard?.close();}};
}
