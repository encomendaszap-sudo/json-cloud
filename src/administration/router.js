import express from 'express';
import {errorResponse} from '../operations/errors.js';
const cookie='__Host-jsoncloud-admin';
function token(req){return (req.get('Cookie')??'').split(';').map(s=>s.trim()).find(s=>s.startsWith(cookie+'='))?.slice(cookie.length+1);}
export function createAdminRouter(auth,registry,service){
 const r=express.Router();
 r.use((_req,res,next)=>{res.set('Cache-Control','no-store');next();});
 r.post('/login',async(req,res)=>{
  if(!req.is('application/json'))return res.status(415).json({error:'JSON_REQUIRED'});
  const s=await auth.login(req.body?.password,req.ip);
  if(!s)return res.status(401).json({error:'INVALID_CREDENTIALS'});
  res.cookie(cookie,s.token,{secure:true,httpOnly:true,sameSite:'strict',path:'/',maxAge:28800000});
  res.json({csrf:s.csrf});
 });
 r.use((req,res,next)=>{
  const s=auth.session(token(req));
  if(!s)return res.status(401).json({error:'AUTH_REQUIRED'});
  if(req.method!=='GET'&&req.get('X-CSRF-Token')!==s.csrf)return res.status(403).json({error:'CSRF_REQUIRED'});
  req.adminSession=s;next();
 });
 r.get('/session',(req,res)=>res.json({csrf:req.adminSession.csrf}));
 r.post('/logout',(req,res)=>{auth.logout(token(req));res.clearCookie(cookie,{secure:true,httpOnly:true,sameSite:'strict',path:'/'}).json({success:true});});
 r.get('/applications',async(_req,res)=>res.json(await registry.list()));
 r.post('/applications',async(req,res)=>res.status(201).json(await registry.create(req.body?.name)));
 r.get('/applications/:id/credentials',async(req,res)=>res.json(await registry.listCredentials(req.params.id)));
 r.post('/applications/:id/credentials',async(req,res)=>res.status(201).json(await registry.issue(req.params.id,req.body??{})));
 r.delete('/applications/:id/credentials/:credential',async(req,res)=>{await registry.revoke(req.params.id,req.params.credential);res.json({success:true});});
 r.get('/applications/:id/files',async(req,res)=>res.json(await service.listAdminFiles(req.params.id)));
 r.get('/applications/:id/data',async(req,res)=>res.json(await service.executeAdmin({appId:req.params.id,action:'get',path:req.query.path})));
 r.post('/applications/:id/data',async(req,res)=>{
  const {action,path,data,expectedRevision,requestId}=req.body??{};
  if(!['set','remove'].includes(action))return res.status(400).json({error:'INVALID_ACTION'});
  res.json(await service.executeAdmin({appId:req.params.id,action,path,data,expectedRevision,requestId}));
 });
 r.use((e,_req,res,_next)=>{const known=['INVALID_NAME','INVALID_PERMISSIONS','INVALID_EXPIRATION','INVALID_SCOPES','INVALID_PATH','UNKNOWN_APPLICATION','UNKNOWN_CREDENTIAL'];const mapped=errorResponse(e);res.status(e.message==='RATE_LIMIT'?429:known.includes(e.message)?400:mapped.status).json({error:e.message==='RATE_LIMIT'||known.includes(e.message)?e.message:mapped.error});});
 return r;
}
