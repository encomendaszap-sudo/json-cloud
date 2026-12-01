import {randomUUID,randomBytes,createHash,timingSafeEqual} from 'node:crypto';
import {normalizeScopes,allowsPath} from '../permissions/policy.js';
const hash = token => createHash('sha256').update(token).digest('hex');
export class ApplicationRegistry {
  constructor(storage){this.storage=storage;}
  async create(name){
    if(typeof name!=='string'||!name.trim()||name.length>120)throw new Error('INVALID_NAME');
    const id='app_'+randomUUID();
    const record={id,name:name.trim(),createdAt:new Date().toISOString()};
    await this.storage.mutate('_system','applications',[id],'set',record);
    return record;
  }
  async get(id){
    if(typeof id!=='string'||!/^app_[0-9a-f-]{36}$/.test(id))return null;
    const result=await this.storage.get('_system','applications',[id]);
    return result.exists?result.value:null;
  }
  async list(){return Object.values((await this.storage.get('_system','applications')).value??{});}
  async issue(appId,{permissions=['read'],expiresAt=null,scopes=['*']}={}){
    if(!await this.get(appId))throw new Error('UNKNOWN_APPLICATION');
    if(!Array.isArray(permissions)||!permissions.length||permissions.some(p=>!['read','write'].includes(p)))throw new Error('INVALID_PERMISSIONS');
    if(expiresAt!==null&&(typeof expiresAt!=='string'||!Number.isFinite(Date.parse(expiresAt))||Date.parse(expiresAt)<=Date.now()))throw new Error('INVALID_EXPIRATION');
    scopes=normalizeScopes(scopes);
    const id=randomUUID();
    const token=id+'.'+randomBytes(32).toString('base64url');
    await this.storage.mutate('_system','credentials',[id],'set',{id,appId,permissions:[...new Set(permissions)],expiresAt,scopes,digest:hash(token),revoked:false,createdAt:new Date().toISOString()});
    return {id,token};
  }
  async listCredentials(appId){if(!await this.get(appId))throw new Error('UNKNOWN_APPLICATION');const r=await this.storage.get('_system','credentials');return Object.values(r.value??{}).filter(c=>c.appId===appId).map(({digest,...metadata})=>metadata);}
  async revoke(appId,id){
    const r=await this.storage.get('_system','credentials',[id]);
    if(!r.exists||r.value.appId!==appId)throw new Error('UNKNOWN_CREDENTIAL');
    await this.storage.mutate('_system','credentials',[id],'patch',{revoked:true});
  }
  async verifyCredential(appId,token){return !!await this.appAuth?.session(appId,token)||!!await this.#credential(appId,token);}
  async #credential(appId,token){
    if(typeof token!=='string'||!/^[0-9a-f-]{36}\.[A-Za-z0-9_-]{43}$/.test(token))return false;
    if(!await this.get(appId))return false;
    const r=await this.storage.get('_system','credentials',[token.split('.')[0]]);
    if(!r.exists)return false;
    const c=r.value;
    return c.appId===appId&&!c.revoked&&(!c.expiresAt||Date.parse(c.expiresAt)>Date.now())&&typeof c.digest==='string'&&/^[a-f0-9]{64}$/.test(c.digest)&&timingSafeEqual(Buffer.from(c.digest,'hex'),Buffer.from(hash(token),'hex'))?c:null;
  }
  async authenticate(appId,token,permission,path){if(token?.startsWith('usr_'))return !!await this.appAuth?.allows(appId,token,permission,path);const c=await this.#credential(appId,token);return !!c&&c.permissions.includes(permission)&&(path===undefined?(!c.scopes||c.scopes.includes('*')):allowsPath(c.scopes??['*'],path));
  }
}
