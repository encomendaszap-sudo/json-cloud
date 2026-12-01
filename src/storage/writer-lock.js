import {open,unlink,realpath} from 'node:fs/promises';
import path from 'node:path';
export async function acquireWriter(root){
 if(!path.isAbsolute(root)||await realpath(root)!==root)throw Error('UNSAFE_DIRECTORY');
 const file=path.join(root,'.writer.lock');
 let handle;
 try{handle=await open(file,'wx',0o600);}catch(e){if(e.code==='EEXIST')throw Error('WRITER_LOCKED');throw e;}
 try{await handle.writeFile(JSON.stringify({pid:process.pid,startedAt:new Date().toISOString()}));await handle.sync();}catch(e){await handle.close();await unlink(file);throw e;}
 await handle.close();
 let released=false;
 return async()=>{if(released)return;released=true;await unlink(file);};
}
