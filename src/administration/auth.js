import {randomBytes,createHash,timingSafeEqual,scrypt} from 'node:crypto';
import {promisify} from 'node:util';
const derive=promisify(scrypt);
const digest=s=>createHash('sha256').update(s).digest('hex');
export class AdminAuth {
 #sessions=new Map(); #attempts=new Map(); #busy=0;
 constructor(storage){this.storage=storage;}
 #setupCode=null; #setupBusy=false;
 async needsSetup(){return !(await this.storage.get('_system','admin',['owner'])).exists;}
 async enableSetup(){if(await this.needsSetup()){this.#setupCode=randomBytes(24).toString('base64url');console.info('JSON Cloud initial setup code: '+this.#setupCode);}}
 async setup(code,password){if(this.#setupBusy||!this.#setupCode||typeof code!=='string'||!timingSafeEqual(Buffer.from(digest(code)),Buffer.from(digest(this.#setupCode))))throw Error('SETUP_DENIED');this.#setupBusy=true;try{await this.provision(password);this.#setupCode=null;}finally{this.#setupBusy=false;}}
 async provision(password){
  if(typeof password!=='string'||(password.length<16&&!(process.env.ADMIN_DEV_PIN==='true'&&/^\d{4}$/.test(password)))||password.length>256)throw new Error('INVALID_PASSWORD');
  if((await this.storage.get('_system','admin',['owner'])).exists)throw new Error('ADMIN_ALREADY_EXISTS');
  const salt=randomBytes(32).toString('hex');
  const hash=(await derive(password,salt,64)).toString('hex');
  await this.storage.mutate('_system','admin',['owner'],'set',{salt,hash});
 }
 async createAccount(username,password,role,appIds){
  if(typeof username!=='string'||! /^[a-z0-9_-]{3,64}$/.test(username)||username==='owner'||!['manager','viewer'].includes(role)||!Array.isArray(appIds)||!appIds.length||appIds.length>100||appIds.some(id=>typeof id!=='string'||!/^app_[0-9a-f-]{36}$/.test(id)))throw new Error('INVALID_ACCOUNT');
  if(typeof password!=='string'||password.length<16||password.length>256)throw new Error('INVALID_PASSWORD');
  const salt=randomBytes(32).toString('hex'),hash=(await derive(password,salt,64)).toString('hex');
  // Serialize account creation to prevent duplicate usernames.
  const task=(this.accountQueue??Promise.resolve()).catch(()=>{}).then(async()=>{
   if((await this.storage.get('_system','admin',[username])).exists)throw new Error('ADMIN_ALREADY_EXISTS');
   await this.storage.mutate('_system','admin',[username],'set',{salt,hash,role,appIds:[...new Set(appIds)],disabled:false});
  });this.accountQueue=task;await task;
 }
 async listAccounts(){const r=await this.storage.get('_system','admin');return Object.entries(r.value??{}).filter(([id])=>id!=='owner').map(([username,a])=>({username,role:a.role,appIds:a.appIds,disabled:a.disabled}));}
 async disableAccount(username){
  if(username==='owner'||typeof username!=='string'||! /^[a-z0-9_-]{3,64}$/.test(username))throw new Error('INVALID_ACCOUNT');
  if(!(await this.storage.get('_system','admin',[username])).exists)throw new Error('INVALID_ACCOUNT');
  await this.storage.mutate('_system','admin',[username],'patch',{disabled:true});
  for(const [key,s] of this.#sessions)if(s.username===username)this.#sessions.delete(key);
 }
 async login(password,ip,username='owner'){
  const now=Date.now();
  for(const [k,v] of this.#attempts)if(v.until<=now)this.#attempts.delete(k);
  for(const [k,v] of this.#sessions)if(v.until<=now)this.#sessions.delete(k);
  if(this.#attempts.size>=10000&&!this.#attempts.has(ip))throw new Error('RATE_LIMIT');
  const a=this.#attempts.get(ip)??{count:0,until:now+900000};
  if(a.count>=5||this.#busy>=4)throw new Error('RATE_LIMIT');
  a.count++;this.#attempts.set(ip,a);
  if(typeof password!=='string'||password.length>256||typeof username!=='string'||! /^[a-z0-9_-]{3,64}$/.test(username))return null;
  this.#busy++;
  try{
   const r=await this.storage.get('_system','admin',[username]);
   const hash=await derive(password,r.value?.salt??'dummy-salt',64);
   if(!r.exists||r.value.disabled||!timingSafeEqual(hash,Buffer.from(r.value.hash,'hex')))return null;
   if(this.#sessions.size>=1000)throw new Error('RATE_LIMIT');
   const token=randomBytes(32).toString('base64url'),csrf=randomBytes(32).toString('base64url');
   this.#sessions.set(digest(token),{csrf,username,role:username==='owner'?'owner':r.value.role,appIds:r.value.appIds??[],until:now+28800000});
   return {token,csrf};
  }finally{this.#busy--;}
 }
 async authorizedSession(token){const s=this.session(token);if(!s)return null;const r=await this.storage.get('_system','admin',[s.username]);return r.exists&&!r.value.disabled?s:null;}
 session(token){if(typeof token!=='string'||token.length!==43)return null;const s=this.#sessions.get(digest(token));return s&&s.until>Date.now()?s:null;}
 logout(token){if(typeof token==='string')this.#sessions.delete(digest(token));}
}
