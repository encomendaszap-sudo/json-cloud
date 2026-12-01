import express from 'express';
import {serialize} from '../files/coordination.js';
import {createFileRouter} from '../files/router.js';
import {errorResponse} from '../operations/errors.js';
const cookie='__Host-jsoncloud-admin';
function token(req){return (req.get('Cookie')??'').split(';').map(s=>s.trim()).find(s=>s.startsWith(cookie+'='))?.slice(cookie.length+1);}
export function createAdminRouter(auth,registry,service,monitor){
 const r=express.Router();
 const audit=async(action,appId=null,outcome='success')=>{try{await monitor.record(action,appId,outcome);}catch{monitor.auditFailures=(monitor.auditFailures??0)+1;}};
 r.use((_req,res,next)=>{res.set('Cache-Control','no-store');next();});
 r.get('/setup',async(_req,res)=>res.json({required:await auth.needsSetup()}));
 r.post('/setup',async(req,res)=>{
  if(!req.is('application/json'))return res.status(415).json({error:'JSON_REQUIRED'});
  if(!await auth.needsSetup())return res.status(409).json({error:'ADMIN_ALREADY_EXISTS'});
  if(req.body?.password!==req.body?.confirmation)return res.status(400).json({error:'PASSWORD_MISMATCH'});
  try{await auth.setup(req.body?.password);}catch(e){if(e.message==='SETUP_DENIED')return res.status(403).json({error:'SETUP_DENIED'});throw e;}
  await audit('initial_setup');const s=await auth.login(req.body.password,req.ip,'owner');if(!s)return res.status(201).json({success:true});res.cookie(cookie,s.token,{secure:true,httpOnly:true,sameSite:'strict',path:'/',maxAge:28800000});res.status(201).json({success:true,csrf:s.csrf});
 });
 r.post('/login',async(req,res)=>{
  if(!req.is('application/json'))return res.status(415).json({error:'JSON_REQUIRED'});
  const s=await auth.login(req.body?.password,req.ip,req.body?.username??'owner');
  if(!s){await audit('login',null,'failure');return res.status(401).json({error:'INVALID_CREDENTIALS'});}
  await audit('login');
  res.cookie(cookie,s.token,{secure:true,httpOnly:true,sameSite:'strict',path:'/',maxAge:28800000});
  res.json({csrf:s.csrf});
 });
 r.use(async(req,res,next)=>{
  const s=await auth.authorizedSession(token(req));
  if(!s)return res.status(401).json({error:'AUTH_REQUIRED'});
  if(req.method!=='GET'&&req.get('X-CSRF-Token')!==s.csrf)return res.status(403).json({error:'CSRF_REQUIRED'});
  req.adminSession=s;next();
 });
 const owner=(req,res,next)=>req.adminSession.role==='owner'?next():res.status(403).json({error:'ACCESS_DENIED'});
 r.use('/applications/:id',(req,res,next)=>{const s=req.adminSession;if(s.role==='owner'||(s.appIds.includes(req.params.id)&&(['GET','HEAD'].includes(req.method)||s.role==='manager')))return next();res.status(403).json({error:'ACCESS_DENIED'});});
 r.get('/accounts',owner,async(_req,res)=>res.json(await auth.listAccounts()));
 r.post('/accounts',owner,async(req,res)=>{const {username,password,role,appIds}=req.body??{};if(!Array.isArray(appIds)||appIds.length>100)throw new Error('INVALID_ACCOUNT');for(const id of appIds)if(!await registry.get(id))throw new Error('INVALID_ACCOUNT');await auth.createAccount(username,password,role,appIds);res.status(201).json({success:true});});
 r.delete('/accounts/:username',owner,async(req,res)=>{await auth.disableAccount(req.params.username);res.json({success:true});});
 r.get('/metrics',owner,(_req,res)=>res.json({...monitor.metrics(),auditFailures:monitor.auditFailures??0}));
 r.get('/audit',owner,async(req,res)=>res.json(await monitor.recent(req.query.day??new Date().toISOString().slice(0,10))));
 r.get('/session',(req,res)=>res.json({csrf:req.adminSession.csrf,role:req.adminSession.role,username:req.adminSession.username}));
 r.post('/logout',async(req,res)=>{auth.logout(token(req));await audit('logout');res.clearCookie(cookie,{secure:true,httpOnly:true,sameSite:'strict',path:'/'}).json({success:true});});
 r.get('/applications',async(req,res)=>res.json((await registry.list()).filter(a=>req.adminSession.role==='owner'||req.adminSession.appIds.includes(a.id))));
 r.post('/applications',owner,async(req,res)=>{const a=await registry.create(req.body?.name);await audit('application_create',a.id);if(req.body?.integration===true){try{const k=await registry.issue(a.id,{permissions:['read','write'],scopes:['*']});await audit('credential_issue',a.id);return res.status(201).json({...a,integrationToken:k.token});}catch{ return res.status(201).json({...a,integrationError:'CREDENTIAL_ISSUE_FAILED'});}}res.status(201).json(a);});
 r.get('/applications/:id/users',owner,async(req,res)=>res.json(Object.values(await registry.appAuth.users(req.params.id)).map(({salt,digest,...u})=>u)));
 r.post('/applications/:id/users',owner,async(req,res)=>res.status(201).json(await registry.appAuth.create(req.params.id,req.body??{},{role:'admin'})));
 r.patch('/applications/:id/users/:user',owner,async(req,res)=>res.json(await registry.appAuth.update(req.params.id,req.params.user,req.body??{},{role:'admin'})));
 r.post('/applications/:id/shares',owner,async(req,res)=>res.json(await registry.appAuth.share(req.params.id,{role:'admin'},req.body??{})));
 r.post('/applications/:id/initial-admin',owner,async(req,res)=>res.status(201).json(await registry.appAuth.create(req.params.id,{...req.body,role:'admin'},'bootstrap')));
 r.get('/applications/:id/credentials',async(req,res)=>res.json(await registry.listCredentials(req.params.id)));
 r.post('/applications/:id/credentials',async(req,res)=>{const k=await registry.issue(req.params.id,req.body??{});await audit('credential_issue',req.params.id);res.status(201).json(k);});
 r.delete('/applications/:id/credentials/:credential',async(req,res)=>{await registry.revoke(req.params.id,req.params.credential);await audit('credential_revoke',req.params.id);res.json({success:true});});
 r.use('/binary/:id',(req,res,next)=>{const s=req.adminSession;if(s.role==='owner'||(s.appIds.includes(req.params.id)&&(['GET','HEAD'].includes(req.method)||s.role==='manager')))return next();res.status(403).json({error:'ACCESS_DENIED'});});
 r.use('/binary',createFileRouter(registry.storage,registry,{administrative:true}));
 r.get('/applications/:id/blobs',async(req,res)=>{if(!await registry.get(req.params.id))throw Error('UNKNOWN_APPLICATION');const records=(await registry.storage.get('_system','files_'+req.params.id)).value??{};res.json(Object.values(records));});
 r.delete('/applications/:id/blobs/:file',async(req,res)=>{if(!await registry.get(req.params.id)||! /^[a-f0-9-]{36}$/.test(req.params.file))return res.status(404).json({error:'NOT_FOUND'});await serialize(req.params.id,()=>registry.storage.mutate('_system','files_'+req.params.id,[req.params.file],'remove'));await audit('file_reference_remove',req.params.id);res.json({success:true});});
 r.get('/applications/:id/files',async(req,res)=>res.json(await service.listAdminFiles(req.params.id)));
 r.get('/applications/:id/data',async(req,res)=>res.json(await service.executeAdmin({appId:req.params.id,action:'get',path:req.query.path})));
 r.post('/applications/:id/data',async(req,res)=>{
  const {action,path,data,expectedRevision,requestId}=req.body??{};
  if(!['set','remove'].includes(action))return res.status(400).json({error:'INVALID_ACTION'});
  const result=await service.executeAdmin({appId:req.params.id,action,path,data,expectedRevision,requestId,adminUsername:req.adminSession.username});await audit('data_'+action,req.params.id);res.json(result);
 });
 r.use((e,_req,res,_next)=>{const known=['INVALID_ACCOUNT','INVALID_PASSWORD','ADMIN_ALREADY_EXISTS','INVALID_NAME','INVALID_PERMISSIONS','INVALID_EXPIRATION','INVALID_SCOPES','INVALID_PATH','UNKNOWN_APPLICATION','UNKNOWN_CREDENTIAL'];const mapped=errorResponse(e);res.status(e.message==='RATE_LIMIT'?429:known.includes(e.message)?400:mapped.status).json({error:e.message==='RATE_LIMIT'||known.includes(e.message)?e.message:mapped.error});});
 return r;
}
