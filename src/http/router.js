import express from 'express';
import {errorResponse} from '../operations/errors.js';
const actions={GET:'get',POST:'push',PUT:'set',PATCH:'patch',DELETE:'remove'};
function integer(value){if(value===undefined)return undefined;if(typeof value!=='string'||!/^\d+$/.test(value)||!Number.isSafeInteger(Number(value)))throw new Error('INVALID_CURSOR');return Number(value);}
export function createDataRouter(service){
 const router=express.Router();
 router.use(async(req,res)=>{
  res.set('Cache-Control','no-store');
  try{
   const action=actions[req.method];
   if(!action)return res.status(405).set('Allow','GET, POST, PUT, PATCH, DELETE').json({error:'METHOD_NOT_ALLOWED'});
   const parts=req.path.slice(1).split('/').map(decodeURIComponent);
   const [appId,...keys]=parts;
   const token=/^Bearer ([^\s]+)$/i.exec(req.get('Authorization')??'')?.[1];
   if(!token)return res.status(401).json({error:'AUTH_REQUIRED'});
   const since=integer(req.query.since);
   if(since!==undefined&&action!=='get')throw new Error('INVALID_CURSOR');
   const result=await service.execute({appId,token,action:since===undefined?action:'sync',path:keys.join('/'),data:req.body,requestId:req.get('Idempotency-Key'),expectedRevision:integer(req.get('X-Expected-Revision')),since});
   return res.status(action==='push'?201:200).json(result);
  }catch(e){const {status,error}=errorResponse(e);return res.status(status).json({error});}
 });
 return router;
}
