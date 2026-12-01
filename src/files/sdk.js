export function createFileClient({baseUrl,appId,token,fetcher=globalThis.fetch}){
 if(!/^app_[0-9a-f-]{36}$/.test(appId))throw Error('INVALID_APPLICATION');
 const base=new URL(baseUrl);if(!['https:','http:'].includes(base.protocol))throw Error('INVALID_URL');
 const endpoint=new URL('/files/'+appId,base).href;
 async function request(method,id,params={},body){
  if(id!==undefined&&!/^[a-f0-9-]{36}$/.test(id))throw Error('INVALID_FILE_ID');
  const url=new URL(endpoint+(id?'/'+id:''));
  for(const [k,v] of Object.entries(params))if(v!==undefined)url.searchParams.set(k,String(v));
  const credential=typeof token==='function'?await token():token;
  if(!credential)throw Error('AUTH_REQUIRED');
  const headers={Authorization:'Bearer '+credential};
  if(body!==undefined)headers['Content-Type']='application/octet-stream';
  const response=await fetcher(url.href,{method,headers,body,redirect:'error'});
  if(!response.ok){let detail;try{detail=await response.json();}catch{}const error=new Error(detail?.error??'HTTP_'+response.status);error.status=response.status;throw error;}
  return response;
 }
 return {
  async upload(bytes,{name=bytes?.name,visibility='private'}={}){return (await request('POST',undefined,{name,visibility},bytes)).json();},
  async list(search){return (await request('GET',undefined,{search})).json();},
  async download(id,{width,height}={}){return (await request('GET',id,{w:width,h:height})).blob();},
  async remove(id){return (await request('DELETE',id)).json();},
  async objectUrl(id,options){return URL.createObjectURL(await this.download(id,options));}
 };
}
