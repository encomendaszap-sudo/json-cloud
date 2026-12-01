let csrf=null;
export function setCsrf(value){csrf=value;}
export async function api(path,method='GET',body){
 const headers={Accept:'application/json'};
 if(body!==undefined)headers['Content-Type']='application/json';
 if(csrf&&method!=='GET')headers['X-CSRF-Token']=csrf;
 const res=await fetch('/admin/api'+path,{method,headers,credentials:'same-origin',cache:'no-store',...(body!==undefined?{body:JSON.stringify(body)}:{})});
 const data=await res.json();
 if(!res.ok){const e=new Error(data.error??'INTERNAL_ERROR');e.status=res.status;throw e;}
 return data;
}
