import {mkdir,readdir,lstat,readFile,writeFile,realpath,rename,rm,mkdtemp} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import path from 'node:path';
import {JsonStorage} from '../storage/json-storage.js';
const hash=b=>createHash('sha256').update(b).digest('hex');
const validApp=s=>typeof s==='string'&&(s==='_system'||/^app_[0-9a-f-]{36}$/.test(s));
const validFile=s=>typeof s==='string'&&/^[A-Za-z0-9_-]{1,128}(?:\.state)?\.json$/.test(s);
const limit=100*1024*1024;
async function absent(p){try{await lstat(p);}catch(e){if(e.code==='ENOENT')return;throw e;}throw Error('DESTINATION_EXISTS');}
export async function createBackup(root,appId=null){
 if(!path.isAbsolute(root)||await realpath(root)!==root)throw Error('UNSAFE_DIRECTORY');
 if(appId!==null&&(!validApp(appId)||appId==='_system'))throw Error('INVALID_APPLICATION');
 const base=path.join(root,'applications');
 if(await realpath(base)!==base)throw Error('UNSAFE_DIRECTORY');
 const entries=[];let bytes=0;
 const storage=new JsonStorage(root);
 if(appId!==null){const app=await storage.get('_system','applications',[appId]);if(!app.exists)throw Error('UNKNOWN_APPLICATION');for(const [name,value] of [['applications',{[appId]:app.value}],['app_users',{[appId]:(await storage.get('_system','app_users',[appId])).value??{}}],['app_shares',{[appId]:(await storage.get('_system','app_shares',[appId])).value??{}}],['files_'+appId,(await storage.get('_system','files_'+appId)).value??{}],['credentials',Object.fromEntries(Object.entries((await storage.get('_system','credentials')).value??{}).filter(([,v])=>v.appId===appId))]]){const data=Buffer.from(JSON.stringify(value));bytes+=data.length;if(bytes>limit||data.length>10*1024*1024)throw Error('BACKUP_LIMIT');entries.push({appId:'_system',name:name+'.json',sha256:hash(data),data:data.toString('base64')});}}
 const apps=appId?[appId]:await readdir(base);
 for(const id of apps){
  if(!validApp(id))throw Error('INVALID_APPLICATION');
  const dir=path.join(base,id);
  if(appId!==null){try{await lstat(dir);}catch(e){if(e.code==='ENOENT')continue;throw e;}}
  if(await realpath(dir)!==dir||!(await lstat(dir)).isDirectory())throw Error('UNSAFE_DIRECTORY');
  for(const name of await readdir(dir)){
   if(!validFile(name))throw Error('UNEXPECTED_FILE');
   const file=path.join(dir,name),st=await lstat(file);
   if(!st.isFile()||st.size>10*1024*1024)throw Error('UNSAFE_FILE');
   bytes+=st.size;if(bytes>limit||entries.length>=10000)throw Error('BACKUP_LIMIT');
   const data=await readFile(file);JSON.parse(data.toString('utf8'));
   entries.push({appId:id,name,sha256:hash(data),data:data.toString('base64')});
  }
 }
 {
  const blobs=path.join(root,'blobs');let ids=[];try{if(await realpath(blobs)!==blobs)throw Error('UNSAFE_DIRECTORY');ids=appId?[appId]:await readdir(blobs);}catch(e){if(e.code!=='ENOENT')throw e;}
  for(const id of ids){if(!validApp(id)||id==='_system')throw Error('INVALID_APPLICATION');const dir=path.join(blobs,id,'originals');try{if(await realpath(dir)!==dir)throw Error('UNSAFE_DIRECTORY');}catch(e){if(e.code==='ENOENT')continue;throw e;}for(const name of await readdir(dir)){if(!/^[a-f0-9]{64}$/.test(name))throw Error('UNEXPECTED_FILE');const file=path.join(dir,name),st=await lstat(file);if(!st.isFile()||st.size>10*1024*1024)throw Error('UNSAFE_FILE');bytes+=st.size;if(bytes>limit||entries.length>=10000)throw Error('BACKUP_LIMIT');const data=await readFile(file);if(hash(data)!==name)throw Error('INVALID_FILE');entries.push({appId:id,name:'blob-'+name,sha256:name,data:data.toString('base64')});}}
 }
 return {version:appId===null?1:2,createdAt:new Date().toISOString(),scope:appId??'full',entries,manifestHash:hash(JSON.stringify(entries.map(({appId,name,sha256})=>[appId,name,sha256])))};
}
export function verifyBackup(backup){
 if(![1,2].includes(backup?.version)||!(backup.scope==='full'||(validApp(backup.scope)&&backup.scope!=='_system'))||!Array.isArray(backup.entries)||backup.entries.length>10000)throw Error('INVALID_BACKUP');
 const seen=new Set();let bytes=0;
 for(const e of backup.entries){
  if(!e||!validApp(e.appId)||!(validFile(e.name)||((backup.scope==='full'||backup.version===2)&&e.appId!=='_system'&&/^blob-[a-f0-9]{64}$/.test(e.name)&&e.name.slice(5)===e.sha256))||(backup.scope!=='full'&&e.appId!==backup.scope&&!(backup.version===2&&e.appId==='_system'&&['applications.json','app_users.json','app_shares.json','credentials.json','files_'+backup.scope+'.json'].includes(e.name)))||typeof e.data!=='string'||e.data.length>14*1024*1024)throw Error('INVALID_BACKUP');
  const key=e.appId+'/'+e.name;if(seen.has(key))throw Error('INVALID_BACKUP');seen.add(key);
  const b=Buffer.from(e.data,'base64');bytes+=b.length;
  if(bytes>limit||b.length>10*1024*1024||hash(b)!==e.sha256||b.toString('base64')!==e.data)throw Error('INVALID_BACKUP');
  if(!/^blob-[a-f0-9]{64}$/.test(e.name)){const value=JSON.parse(b.toString('utf8'));if(backup.scope!=='full'&&e.appId==='_system'){if(!value||typeof value!=='object'||Array.isArray(value))throw Error('INVALID_BACKUP');if(['applications.json','app_users.json','app_shares.json'].includes(e.name)&&Object.keys(value).some(k=>k!==backup.scope))throw Error('INVALID_BACKUP');if(e.name==='credentials.json'&&Object.values(value).some(v=>v?.appId!==backup.scope))throw Error('INVALID_BACKUP');}}
 }
 if(backup.manifestHash!==undefined&&backup.manifestHash!==hash(JSON.stringify(backup.entries.map(({appId,name,sha256})=>[appId,name,sha256]))))throw Error('INVALID_BACKUP');
 return {files:seen.size,bytes};
}
export async function restoreToNewRoot(backup,destination){
 verifyBackup(backup);
 if(backup.scope!=='full'&&backup.version!==2)throw Error('FULL_BACKUP_REQUIRED');
 if(!path.isAbsolute(destination)||path.resolve(destination)!==destination)throw Error('UNSAFE_DIRECTORY');
 const parent=path.dirname(destination);if(await realpath(parent)!==parent)throw Error('UNSAFE_DIRECTORY');
 await absent(destination);
 const staging=await mkdtemp(path.join(parent,'.json-cloud-restore-'));
 try{
  await mkdir(path.join(staging,'applications'),{mode:0o700});
  for(const e of backup.entries){const binary=/^blob-[a-f0-9]{64}$/.test(e.name);const dir=binary?path.join(staging,'blobs',e.appId,'originals'):path.join(staging,'applications',e.appId);await mkdir(dir,{recursive:true,mode:0o700});await writeFile(path.join(dir,binary?e.name.slice(5):e.name),Buffer.from(e.data,'base64'),{flag:'wx',mode:0o600});}
  // Reserve the destination exclusively; never replace an existing data directory.
  await mkdir(destination,{mode:0o700});
  await rename(path.join(staging,'applications'),path.join(destination,'applications'));
  if(backup.entries.some(e=>/^blob-[a-f0-9]{64}$/.test(e.name)))await rename(path.join(staging,'blobs'),path.join(destination,'blobs'));
 }finally{await rm(staging,{recursive:true,force:true});}
}
