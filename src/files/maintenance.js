import {sweepProject} from './cleanup.js';
import {serialize} from './coordination.js';
export function startFileMaintenance(storage,registry){
 let stopped=false,running=Promise.resolve();
 let busy=false;
 const tick=()=>{if(busy||stopped)return;busy=true;running=running.then(async()=>{if(stopped)return;for(const app of await registry.list()){if(stopped)break;try{const result=await serialize(app.id,()=>sweepProject(storage.root,app.id,{apply:true}));if(result.files.length)console.info('JSON Cloud file cleanup',app.id,result.files.length,result.bytes);}catch(e){console.error('JSON Cloud file cleanup failed',app.id,e.message);}}}).catch(e=>console.error('JSON Cloud maintenance failed',e.message)).finally(()=>{busy=false;});};
 const timer=setInterval(tick,3600000);timer.unref();
 return async()=>{stopped=true;clearInterval(timer);await running;};
}
