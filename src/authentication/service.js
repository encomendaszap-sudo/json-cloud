import {randomUUID,randomBytes,createHash,scrypt,timingSafeEqual} from 'node:crypto';
import {promisify} from 'node:util';
import {parsePath,normalizeScopes,allowsPath} from '../permissions/policy.js';
const derive=promisify(scrypt), hash=s=>createHash('sha256').update(s).digest('hex');
export class AppAuth {
 constructor(storage,registry){this.storage=storage;this.registry=registry;this.sessions=new Map();this.queue=Promise.resolve();this.attempts=new Map();}
 async users(app){if(!await this.registry.get(app))throw Error('UNKNOWN_APPLICATION');return (await this.storage.get('_system','app_users',[app])).value??{};}
 async create(app,{login,password,name,role='user',permissions=['read','write'],scopes=['*']},actor){
  if(!await this.registry.get(app))throw Error('UNKNOWN_APPLICATION');
  if(typeof login!=='string'||!login.trim()||login.length>128||typeof password!=='string'||password.length<4||password.length>256||typeof name!=='string'||!name.trim()||name.length>128||typeof role!=='string'||! /^[a-zA-Z0-9_-]{1,64}$/.test(role)||!Array.isArray(permissions)||permissions.some(p=>!['read','write'].includes(p)))throw Error('INVALID_ACCOUNT');
  login=login.trim().toLowerCase();scopes=normalizeScopes(scopes);
  const task=this.queue.catch(()=>{}).then(async()=>{
   const users=await this.users(app);
   if(actor==='bootstrap'){if(Object.keys(users).length||role!=='admin')throw Error('ACCESS_DENIED');}
   else if(actor?.role!=='admin')throw Error('ACCESS_DENIED');
   if(Object.values(users).some(u=>u.login===login))throw Error('ADMIN_ALREADY_EXISTS');
   const id='user_'+randomUUID(),salt=randomBytes(32).toString('hex'),digest=(await derive(password,salt,64)).toString('hex');
   const user={id,login,name,role,permissions,scopes};
   await this.storage.mutate('_system','app_users',[app,id],'set',{...user,salt,digest});return user;
  });this.queue=task;return task;
 }
 async login(app,login,password,ip){
  if(!await this.registry.get(app)||typeof login!=='string'||login.length>128||typeof password!=='string'||password.length>256)return null;
  const now=Date.now();for(const [k,v] of this.attempts)if(v.until<=now)this.attempts.delete(k);
  const key=app+':'+ip;const a=this.attempts.get(key)??{count:0,until:now+60000};if(a.count>=10||this.attempts.size>=10000&&!this.attempts.has(key))throw Error('RATE_LIMIT');a.count++;this.attempts.set(key,a);
  const u=Object.values(await this.users(app)).find(u=>u.login===login.trim().toLowerCase());
  const digest=await derive(password,u?.salt??'dummy',64);if(!u||u.disabled||!timingSafeEqual(digest,Buffer.from(u.digest,'hex')))return null;
  for(const [k,v] of this.sessions)if(v.until<=now)this.sessions.delete(k);
  if(this.sessions.size>=10000)throw Error('RATE_LIMIT');
  const token='usr_'+randomBytes(32).toString('base64url');this.sessions.set(hash(token),{app,id:u.id,until:now+28800000});const {salt,digest:ignored,...user}=u;return {token,user};
 }
 async session(app,token){if(typeof token!=='string'||!/^usr_[A-Za-z0-9_-]{43}$/.test(token))return null;const s=this.sessions.get(hash(token));if(!s||s.app!==app||s.until<=Date.now())return null;const u=(await this.users(app))[s.id];if(!u||u.disabled)return null;const {salt,digest,...user}=u;return user;}
 logout(token){if(typeof token==='string')this.sessions.delete(hash(token));}
 async update(app,id,body,actor){
  if(actor?.role!=='admin')throw Error('ACCESS_DENIED');
  const task=this.queue.catch(()=>{}).then(async()=>{
   const users=await this.users(app),u=Object.hasOwn(users,id)?users[id]:null;if(!u)throw Error('INVALID_ACCOUNT');
   const role=body.role??u.role,permissions=body.permissions??u.permissions,scopes=normalizeScopes(body.scopes??u.scopes),disabled=body.disabled??u.disabled??false;
   if(typeof role!=='string'||! /^[a-zA-Z0-9_-]{1,64}$/.test(role)||!Array.isArray(permissions)||permissions.some(p=>!['read','write'].includes(p))||typeof disabled!=='boolean')throw Error('INVALID_ACCOUNT');
   if(u.role==='admin'&&!u.disabled&&(role!=='admin'||disabled)&&!Object.values(users).some(v=>v.id!==id&&v.role==='admin'&&!v.disabled))throw Error('ACCESS_DENIED');
   await this.storage.mutate('_system','app_users',[app,id],'patch',{role,permissions,scopes,disabled});return {id,role,permissions,scopes,disabled};
  });this.queue=task;return task;
 }
 async share(app,actor,{path,userId,enabled=true}){
  const [file,owner,...rest]=parsePath(path);
  if(file!=='private'||!owner||!rest.length||actor.role!=='admin'&&actor.id!==owner||typeof enabled!=='boolean')throw Error('ACCESS_DENIED');
  const users=await this.users(app);if(!Object.hasOwn(users,userId)||users[userId].disabled)throw Error('INVALID_ACCOUNT');
  const key=hash(JSON.stringify([path,userId]));
  await this.storage.mutate('_system','app_shares',[app,key],enabled?'set':'remove',{path,userId});
  return {success:true};
 }
 async allows(app,token,permission,path){const u=await this.session(app,token);if(!u)return false;if(u.role==='admin')return true;if(!u.permissions.includes(permission)||path===undefined||!allowsPath(u.scopes,path))return false;const [file,owner]=parsePath(path);if(file==='private'&&owner===u.id||file==='public'&&permission==='read')return true;if(file!=='private'||permission!=='read')return false;const shares=(await this.storage.get('_system','app_shares',[app])).value??{};return Object.values(shares).some(s=>s.userId===u.id&&allowsPath([s.path],path));}
}
