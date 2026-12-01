export function parseOrigins(raw=''){
 return new Set(raw.split(',').map(s=>s.trim()).filter(Boolean).map(s=>{const u=new URL(s);if(!['https:','http:'].includes(u.protocol)||u.origin!==s||u.username||u.password)throw Error('INVALID_CORS_ORIGIN');return s;}));
}
export function cors(origins){
 return (req,res,next)=>{
  res.vary('Origin');
  const origin=req.get('Origin');
  if(origin&&origins.has(origin)){
   res.set('Access-Control-Allow-Origin',origin);
   res.set('Access-Control-Allow-Methods','GET, POST, PUT, PATCH, DELETE, OPTIONS');
   res.set('Access-Control-Allow-Headers','Authorization, Content-Type, Idempotency-Key, X-Expected-Revision');
   res.set('Access-Control-Expose-Headers','Content-Disposition, X-Image-Cache, Content-Range, Accept-Ranges');
   res.set('Access-Control-Max-Age','600');
  }
  if(req.method==='OPTIONS')return origin&&origins.has(origin)?res.status(204).end():res.status(403).json({error:'ORIGIN_DENIED'});
  next();
 };
}
