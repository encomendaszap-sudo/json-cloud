import {acquireWriter} from '../src/storage/writer-lock.js';
import {readFile,writeFile,lstat} from 'node:fs/promises';
import path from 'node:path';
import {createBackup,verifyBackup,restoreToNewRoot} from '../src/backup/service.js';
const [action,file,arg]=process.argv.slice(2);
if(!file||!path.isAbsolute(file))throw Error('ABSOLUTE_BACKUP_PATH_REQUIRED');
if(action==='create'){
 const release=await acquireWriter(process.env.DATA_DIR);
 try{
 const backup=await createBackup(process.env.DATA_DIR,arg??null);
 await writeFile(file,JSON.stringify(backup),{flag:'wx',mode:0o600});
 console.log(verifyBackup(backup));
 }finally{await release();}
}else if(action==='verify'||action==='restore'){
 const st=await lstat(file);if(!st.isFile()||st.size>150*1024*1024)throw Error('INVALID_BACKUP');
 const backup=JSON.parse(await readFile(file,'utf8'));
 console.log(verifyBackup(backup));
 if(action==='restore')await restoreToNewRoot(backup,arg);
}else throw Error('INVALID_ACTION');
