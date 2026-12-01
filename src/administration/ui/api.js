let csrf=null;
export function setCsrf(value){csrf=value;}
export async function api(path,method='GET',body){
 const headers={Accept:'application/json'};
 if(body!==undefined)headers['Content-Type']='application/json';
 if(csrf&&method!=='GET')headers['X-CSRF-Token']=csrf;
 const res=await fetch('/admin/api'+path,{method,headers,credentials:'same-origin',cache:'no-store',...(body!==undefined?{body:JSON.stringify(body)}:{})});
 let data;try{data=await res.json();}catch{data={error:res.status===503?'WRITER_PENDING':'SERVER_RESPONSE_INVALID'};}
 if(!res.ok||data.error){const e=new Error(data.error??'INTERNAL_ERROR');e.status=res.status;throw e;}
 return data;
}

export async function binary(path,method='GET',body){const headers={};if(body!==undefined)headers['Content-Type']='application/octet-stream';if(csrf&&method!=='GET')headers['X-CSRF-Token']=csrf;const res=await fetch('/admin/api/binary'+path,{method,headers,body,credentials:'same-origin',cache:'no-store'});if(!res.ok){let d;try{d=await res.json();}catch{}const e=Error(d?.error??'INTERNAL_ERROR');e.status=res.status;throw e;}return res;}
