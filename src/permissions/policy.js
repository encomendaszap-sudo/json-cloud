const forbidden=new Set(['__proto__','constructor','prototype']);
export function parsePath(path){
 if(typeof path!=='string'||path.length>8192)throw new Error('INVALID_PATH');
 const parts=path.split('/');
 if(parts.length>65||parts.some(p=>! /^[A-Za-z0-9_-]{1,128}$/.test(p)||forbidden.has(p)))throw new Error('INVALID_PATH');
 return parts;
}
export function normalizeScopes(scopes){
 if(!Array.isArray(scopes)||!scopes.length||scopes.length>100)throw new Error('INVALID_SCOPES');
 return [...new Set(scopes.map(s=>s==='*'?s:parsePath(s).join('/')))];
}
export function allowsPath(scopes,path){
 const target=parsePath(path).join('/');
 return Array.isArray(scopes)&&scopes.some(s=>s==='*'||target===s||target.startsWith(s+'/'));
}
