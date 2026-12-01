import {randomUUID} from 'node:crypto';
export class Monitor {
 constructor(storage){this.storage=storage;this.started=Date.now();this.counts={success:0,error:0};this.connections=()=>({active:0,authenticated:0,subscriptions:0});}
 async track(fn){try{const r=await fn();this.counts.success++;return r;}catch(e){this.counts.error++;throw e;}}
 metrics(){return {uptimeSeconds:Math.floor((Date.now()-this.started)/1000),operations:{...this.counts},connections:this.connections(),memoryBytes:process.memoryUsage().rss};}
 async record(action,appId=null,outcome='success'){
  if(!['application_create','credential_issue','credential_revoke','data_set','data_remove','login','logout'].includes(action))throw new Error('INVALID_ACTION');
  if(appId!==null&&!/^app_[0-9a-f-]{36}$/.test(appId))throw new Error('INVALID_APPLICATION');
  const at=new Date().toISOString(),day=at.slice(0,10);
  await this.storage.mutate('_system','audit_'+day,[randomUUID()],'set',{at,action,appId,outcome:outcome==='success'?'success':'failure'});
 }
 async recent(day){if(typeof day!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(day))throw new Error('INVALID_PATH');const r=await this.storage.get('_system','audit_'+day);return Object.values(r.value??{}).sort((a,b)=>b.at.localeCompare(a.at)).slice(0,200);}
}
