import {api} from './api.js';
const $=id=>document.getElementById(id);
export function createExplorer(run){
 let app=null,version=0,current=null,writable=false;
 const base=()=>'/applications/'+app.id;
 function clear(){version++;current=null;$('editor').hidden=true;$('jsonValue').value='';$('children').replaceChildren();$('importData').value='';}
 function button(label,fn){const b=document.createElement('button');b.type='button';b.textContent=label;b.addEventListener('click',run(fn));return b;}
 async function files(){const v=version,a=app;const list=await api(base()+'/files');if(v!==version||a!==app)return;$('files').replaceChildren(...list.map(f=>button(f,()=>open(f))));}
 async function open(path){clear();const v=version,a=app;$('dataPath').value=path;const result=await api(base()+'/data?path='+encodeURIComponent(path));if(v!==version||a!==app)return;current={path,revision:result.revision,exists:result.exists};$('revision').textContent='Revisão '+result.revision+(result.exists?'':' · Novo registro');$('jsonValue').value=JSON.stringify(result.exists?result.value:{},null,2);$('editor').hidden=false;$('deleteData').disabled=!result.exists;const value=result.value;if(value&&typeof value==='object'&&!Array.isArray(value))$('children').replaceChildren(...Object.keys(value).slice(0,200).map(k=>button(k,()=>open(path+'/'+k))));}
 async function mutate(action){if(!current||!app||!writable)return;const c=current,a=app,v=version;const data=action==='set'?JSON.parse($('jsonValue').value):undefined;if(!confirm(action==='set'?'Salvar este conteúdo no caminho selecionado?':'Excluir o caminho selecionado? A raiz será esvaziada.'))return;await api(base()+'/data','POST',{action,path:c.path,data,expectedRevision:c.revision,requestId:crypto.randomUUID()});if(v!==version||a!==app)return;await open(c.path);await files();}
 $('pathForm').addEventListener('submit',run(()=>open($('dataPath').value.trim())));
 $('saveData').addEventListener('click',run(()=>mutate('set')));
 $('deleteData').addEventListener('click',run(()=>mutate('remove')));
 $('importData').addEventListener('change',run(async()=>{const f=$('importData').files[0],v=version;if(!f)return;if(f.size>900000)throw new Error('FILE_TOO_LARGE');const data=JSON.parse(await f.text());if(v===version)$('jsonValue').value=JSON.stringify(data,null,2);}));
 $('exportData').addEventListener('click',run(()=>{const data=JSON.stringify(JSON.parse($('jsonValue').value),null,2);const url=URL.createObjectURL(new Blob([data],{type:'application/json'}));const a=document.createElement('a');a.href=url;a.download=current.path.replaceAll('/','-')+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}));
 return {async select(a,write=false){clear();app=a;writable=write;$('saveData').hidden=!write;$('deleteData').hidden=!write;$('importData').disabled=!write;$('jsonValue').readOnly=!write;$('explorer').hidden=!a;$('files').replaceChildren();$('dataPath').value='';$('explorerApp').textContent=a?.name??'';if(a)await files();}};
}
