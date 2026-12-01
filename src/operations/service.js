import {parsePath} from '../permissions/policy.js';
export class OperationService {
 #listeners=new Set();
 onChange(fn){this.#listeners.add(fn);return ()=>this.#listeners.delete(fn);}
 constructor(storage,registry,monitor){this.storage=storage;this.registry=registry;this.monitor=monitor;}
 async execute(input){return this.monitor?this.monitor.track(()=>this.#executeClient(input)):this.#executeClient(input);}
 async listAdminFiles(appId){if(!await this.registry.get(appId))throw new Error('UNKNOWN_APPLICATION');return this.storage.listFiles(appId);}
 async executeAdmin(input){
  if(!await this.registry.get(input.appId))throw new Error('UNKNOWN_APPLICATION');
  if(input.action!=='get'&&!Number.isSafeInteger(input.expectedRevision))throw new Error('REVISION_CONFLICT');
  return this.#execute(input,'_admin_'+(input.adminUsername??'owner'));
 }
 async #executeClient(input){
  const {appId,token,action,path}=input;
  parsePath(path);
  if(!await this.registry.authenticate(appId,token,['get','sync'].includes(action)?'read':'write',path))throw new Error('ACCESS_DENIED');
  const user=token.startsWith('usr_')?await this.registry.appAuth.session(appId,token):null;
  if(token.startsWith('usr_')&&!user)throw Error('ACCESS_DENIED');
  return this.#execute(input,user?.id??token.split('.')[0]);
 }
 async #execute({appId,action,path,data,expectedRevision,requestId,since},credentialId){
  if(!['get','sync','set','patch','push','remove'].includes(action))throw new Error('INVALID_ACTION');
  const [file,...keys]=parsePath(path);
  if(action==='sync')return this.storage.sync(appId,file,keys,since);
  if(action==='get')return this.storage.get(appId,file,keys);
  if(typeof requestId!=='string'||! /^[A-Za-z0-9_-]{1,128}$/.test(requestId))throw new Error('REQUEST_ID_REQUIRED');
  const result=await this.storage.mutate(appId,file,keys,action,data,{requestId,expectedRevision,credentialId});
  if(result.changed)for(const fn of this.#listeners){try{fn({appId,file,revision:result.revision});}catch{}}
  return result;
 }
}
