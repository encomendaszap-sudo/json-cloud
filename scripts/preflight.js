import {createApp} from '../server.js';
import {stat,statfs,lstat} from 'node:fs/promises';
import path from 'node:path';
if(Number(process.versions.node.split('.')[0])!==22)throw Error('NODE_22_REQUIRED');
const port=Number(process.env.PORT??3000);
if(!Number.isInteger(port)||port<1||port>65535)throw Error('INVALID_PORT');
const app=await createApp();
const root=app.locals.services.storage.root;
const info=await stat(root);
if(process.platform!=='win32'&&(info.mode&0o077))throw Error('DATA_DIR_NOT_PRIVATE');
const fs=await statfs(root);
let locked=false;
try{await lstat(path.join(root,'.writer.lock'));locked=true;}catch(e){if(e.code!=='ENOENT')throw e;}
console.log(JSON.stringify({node:process.version,port,privateDirectory:true,freeBytes:fs.bavail*fs.bsize,writerLockPresent:locked},null,2));
