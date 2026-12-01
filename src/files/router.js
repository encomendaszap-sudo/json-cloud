import express from 'express';
import {createHash,randomUUID} from 'node:crypto';
import {mkdir,writeFile,rename,unlink,stat,lstat,realpath} from 'node:fs/promises';
import path from 'node:path';
const hash=b=>createHash('sha256').update(b).digest('hex');
const hex=/^[a-f0-9]{64}$/;
const idPattern=/^[a-f0-9-]{36}$/;
const pending=new Map();
let active=0;
import {serialize} from './coordination.js';
const quota=Number(process.env.FILE_PROJECT_QUOTA_BYTES??536870912);
if(!Number.isSafeInteger(quota)||quota<10485760)throw Error('INVALID_FILE_PROJECT_QUOTA');
async function directory(root,...parts){const dir=path.join(root,...parts);await mkdir(dir,{recursive:true,mode:0o700});if(await realpath(dir)!==dir)throw Error('UNSAFE_DIRECTORY');return dir;}
async function atomic(target,bytes){const temp=target+'.'+randomUUID()+'.tmp';try{await writeFile(temp,bytes,{flag:'wx',mode:0o600});await rename(temp,target);}finally{await unlink(temp).catch(()=>{});}}
function deliver(res,file){return new Promise((resolve,reject)=>{const done=()=>resolve();res.once('close',done);res.sendFile(file,e=>{res.off('close',done);if(e)reject(e);else resolve();});});}
function mime(b){if(b.length>=5&&b.toString('ascii',0,5)==='%PDF-')return 'application/pdf';if(b.length>=12&&b.toString('ascii',0,4)==='RIFF'&&b.toString('ascii',8,12)==='WAVE')return 'audio/wav';if(b.length>=3&&b.toString('ascii',0,3)==='ID3')return 'audio/mpeg';if(b.length>=12&&b.toString('ascii',4,8)==='ftyp')return 'video/mp4';if(b.length>=8&&b.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])))return 'image/png';if(b.length>=3&&b[0]===255&&b[1]===216&&b[2]===255)return 'image/jpeg';if(b.length>=12&&b.toString('ascii',0,4)==='RIFF'&&b.toString('ascii',8,12)==='WEBP')return 'image/webp';return 'application/octet-stream';}
export function createFileRouter(storage,registry,{administrative=false}={}){
 const r=express.Router();
 r.use('/:app',async(q,s,n)=>{s.set({'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'});if(administrative){if(!q.adminSession||!await registry.get(q.params.app))return s.status(403).json({error:'ACCESS_DENIED'});return n();}q.fileToken=/^Bearer ([^\s]+)$/i.exec(q.get('Authorization')??'')?.[1];if(!q.fileToken)return s.status(401).json({error:'AUTH_REQUIRED'});if(!await registry.verifyCredential(q.params.app,q.fileToken))return s.status(403).json({error:'ACCESS_DENIED'});q.fileUser=await registry.appAuth?.session(q.params.app,q.fileToken);n();});
 const allowed=(q,permission,p)=>administrative?Promise.resolve(!!q.adminSession&&(permission==='read'||q.adminSession.role!=='viewer')):registry.authenticate(q.params.app,q.fileToken,permission,p);
 r.post('/:app',async(q,s,n)=>{if(active>=4)return s.status(503).json({error:'STORAGE_BUSY'});active++;let released=false;const release=()=>{if(!released){released=true;active--;}};s.once('finish',release);s.once('close',release);n();},express.raw({type:()=>true,limit:'10mb'}),async(q,s)=>{
  const app=q.params.app,u=q.fileUser,visibility=q.query.visibility??'private';
  if(!['private','public'].includes(visibility)||!Buffer.isBuffer(q.body)||!q.body.length)return s.status(400).json({error:'INVALID_FILE'});
  const owner=u?.id??'integration',id=randomUUID(),acl=visibility==='public'?'public/files/'+id:'private/'+owner+'/files/'+id;
  if(!await allowed(q,'write',acl))return s.status(403).json({error:'ACCESS_DENIED'});
  const name=typeof q.query.name==='string'?q.query.name.trim():id;if(!name||name.length>255||/[\x00-\x1f\x7f/\\]/.test(name))return s.status(400).json({error:'INVALID_FILENAME'});
  return serialize(app,async()=>{
  const records=(await storage.get('_system','files_'+app)).value??{};
  const used=Object.values(records).reduce((n,v)=>n+v.size,0);
  if(used+q.body.length>quota)return s.status(413).json({error:'PROJECT_QUOTA_EXCEEDED'});
  if(!await allowed(q,'write',acl))return s.status(403).json({error:'ACCESS_DENIED'});
  const digest=hash(q.body),dir=await directory(storage.root,'blobs',app,'originals'),target=path.join(dir,digest);
  try{if(!(await lstat(target)).isFile())throw Error('UNSAFE_FILE');}catch(e){if(e.code!=='ENOENT')throw e;await atomic(target,q.body);}
  const record={name,id,hash:digest,size:q.body.length,type:mime(q.body),owner,visibility,acl,createdAt:new Date().toISOString()};
  await storage.mutate('_system','files_'+app,[id],'set',record);
  s.status(201).json({...record,url:'/files/'+app+'/'+id});
  });
 });
 r.get('/:app',async(q,s)=>{
  const records=(await storage.get('_system','files_'+q.params.app)).value??{};
  const result=[];const search=typeof q.query.search==='string'?q.query.search.toLowerCase().slice(0,255):'';
  for(const rec of Object.values(records)){if(search&&!String(rec.name??rec.id).toLowerCase().includes(search))continue;if(await allowed(q,'read',rec.acl))result.push({...rec,url:'/files/'+q.params.app+'/'+rec.id});}
  s.json(result);
 });
 r.delete('/:app/:id',async(q,s)=>{
  const {app,id}=q.params;if(!idPattern.test(id))return s.status(404).json({error:'NOT_FOUND'});
  return serialize(app,async()=>{
  const rec=(await storage.get('_system','files_'+app,[id])).value;
  if(!rec||!await allowed(q,'write',rec.acl))return s.status(404).json({error:'NOT_FOUND'});
  await storage.mutate('_system','files_'+app,[id],'remove');
  s.json({success:true});
  });
 });
 r.get('/:app/:id',async(q,s)=>{
  const {app,id}=q.params;if(!idPattern.test(id))return s.status(404).json({error:'NOT_FOUND'});
  return serialize(app,async()=>{
  const rec=(await storage.get('_system','files_'+app,[id])).value;
  if(!rec||!await allowed(q,'read',rec.acl))return s.status(404).json({error:'NOT_FOUND'});
  if(!hex.test(rec.hash))throw Error('INVALID_FILE');
  const original=path.join(storage.root,'blobs',app,'originals',rec.hash);
  if(await realpath(path.dirname(original))!==path.dirname(original)||!(await lstat(original)).isFile())throw Error('UNSAFE_FILE');
  const {w,h}=q.query;
  if(w===undefined&&h===undefined){s.set('Content-Security-Policy',"default-src 'none'; sandbox");s.type(rec.type);if(rec.type==='application/octet-stream'||rec.type==='application/pdf')s.attachment(rec.name??id).type('application/octet-stream');return deliver(s,original);}
  const valid=v=>v===undefined||typeof v==='string'&&/^[1-9]\d{0,3}$/.test(v)&&Number(v)<=2048;
  if(!valid(w)||!valid(h)||!['image/png','image/jpeg','image/webp'].includes(rec.type))return s.status(400).json({error:'INVALID_RESIZE'});
  const dir=await directory(storage.root,'blobs',app,'variants'),key=rec.hash+'-v1-'+(w??'auto')+'x'+(h??'auto')+'.webp',target=path.join(dir,key);
  try{if(!(await lstat(target)).isFile())throw Error('UNSAFE_FILE');s.set('X-Image-Cache','HIT');}catch(e){
   if(e.code!=='ENOENT')throw e;
   if(!pending.has(target)){if(pending.size>=2)return s.status(503).json({error:'STORAGE_BUSY'});
    const job=(async()=>{let sharp;try{sharp=(await import('sharp')).default;}catch{throw Error('IMAGE_ENGINE_UNAVAILABLE');}
     const bytes=await sharp(original,{limitInputPixels:25000000}).rotate().resize({width:w?Number(w):undefined,height:h?Number(h):undefined,fit:'inside',withoutEnlargement:true}).webp({quality:80}).toBuffer();await atomic(target,bytes);
    })();pending.set(target,job);job.finally(()=>pending.delete(target)).catch(()=>{});
   }
   await pending.get(target);s.set('X-Image-Cache','MISS');
  }
  s.type('image/webp');await deliver(s,target);
  });
 });
 r.use((e,q,s,n)=>{if(s.headersSent)return n(e);if(e.code==='ENOENT'||e.status===404)return s.status(404).json({error:'NOT_FOUND'});s.status(e.status===413?413:e.message==='IMAGE_ENGINE_UNAVAILABLE'?503:500).json({error:e.status===413?'FILE_TOO_LARGE':e.message==='IMAGE_ENGINE_UNAVAILABLE'?e.message:'INTERNAL_ERROR'});});
 return r;
}
