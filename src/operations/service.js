import {parsePath} from '../permissions/policy.js';
export class OperationService {
 #listeners=new Set();
 onChange(fn){this.#listeners.add(fn);return ()=>this.#listeners.delete(fn);}
 constructor(storage,registry){this.storage=storage;this.registry=registry;}
 async execute({appId,token,action,path,data,expectedRevision,requestId,since}){
  if(!['get','sync','set','patch','push','remove'].includes(action))throw new Error('INVALID_ACTION');
  const [file,...keys]=parsePath(path);
  if(!await this.registry.authenticate(appId,token,['get','sync'].includes(action)?'read':'write',path))throw new Error('ACCESS_DENIED');
  if(action==='sync')return this.storage.sync(appId,file,keys,since);
  if(action==='get')return this.storage.get(appId,file,keys);
  if(typeof requestId!=='string'||! /^[A-Za-z0-9_-]{1,128}$/.test(requestId))throw new Error('REQUEST_ID_REQUIRED');
  const result=await this.storage.mutate(appId,file,keys,action,data,{requestId,expectedRevision,credentialId:token.split('.')[0]});
  if(result.changed)for(const fn of this.#listeners){try{fn({appId,file,revision:result.revision});}catch{}}
  return result;
 }
}
