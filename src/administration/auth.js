import {randomBytes,createHash,timingSafeEqual,scrypt} from 'node:crypto';
import {promisify} from 'node:util';
const derive=promisify(scrypt);
const digest=s=>createHash('sha256').update(s).digest('hex');
export class AdminAuth {
 #sessions=new Map(); #attempts=new Map(); #busy=0;
 constructor(storage){this.storage=storage;}
 async provision(password){
  if(typeof password!=='string'||password.length<16||password.length>256)throw new Error('INVALID_PASSWORD');
  if((await this.storage.get('_system','admin',['owner'])).exists)throw new Error('ADMIN_ALREADY_EXISTS');
  const salt=randomBytes(32).toString('hex');
  const hash=(await derive(password,salt,64)).toString('hex');
  await this.storage.mutate('_system','admin',['owner'],'set',{salt,hash});
 }
 async login(password,ip){
  const now=Date.now();
  for(const [k,v] of this.#attempts)if(v.until<=now)this.#attempts.delete(k);
  for(const [k,v] of this.#sessions)if(v.until<=now)this.#sessions.delete(k);
  if(this.#attempts.size>=10000&&!this.#attempts.has(ip))throw new Error('RATE_LIMIT');
  const a=this.#attempts.get(ip)??{count:0,until:now+900000};
  if(a.count>=5||this.#busy>=4)throw new Error('RATE_LIMIT');
  a.count++;this.#attempts.set(ip,a);
  if(typeof password!=='string'||password.length>256)return null;
  this.#busy++;
  try{
   const r=await this.storage.get('_system','admin',['owner']);
   const hash=await derive(password,r.value?.salt??'dummy-salt',64);
   if(!r.exists||!timingSafeEqual(hash,Buffer.from(r.value.hash,'hex')))return null;
   if(this.#sessions.size>=1000)throw new Error('RATE_LIMIT');
   const token=randomBytes(32).toString('base64url'),csrf=randomBytes(32).toString('base64url');
   this.#sessions.set(digest(token),{csrf,until:now+28800000});
   return {token,csrf};
  }finally{this.#busy--;}
 }
 session(token){if(typeof token!=='string'||token.length!==43)return null;const s=this.#sessions.get(digest(token));return s&&s.until>Date.now()?s:null;}
 logout(token){if(typeof token==='string')this.#sessions.delete(digest(token));}
}
