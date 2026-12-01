import {parsePath} from '../permissions/policy.js';
export class OperationService {
 constructor(storage,registry){this.storage=storage;this.registry=registry;}
 async execute({appId,token,action,path,data,expectedRevision,requestId}){
  if(!['get','set','patch','push','remove'].includes(action))throw new Error('INVALID_ACTION');
  const [file,...keys]=parsePath(path);
  if(!await this.registry.authenticate(appId,token,action==='get'?'read':'write',path))throw new Error('ACCESS_DENIED');
  if(action==='get')return this.storage.get(appId,file,keys);
  // Fail closed until durable revision/idempotency support is implemented.
  if(expectedRevision!==undefined||requestId!==undefined)throw new Error('DURABLE_MUTATIONS_NOT_READY');
  return this.storage.mutate(appId,file,keys,action,data);
 }
}
