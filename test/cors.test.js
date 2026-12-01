import test from 'node:test';
import assert from 'node:assert/strict';
import {parseOrigins,cors} from '../src/http/cors.js';
test('CORS exact origins and preflight',()=>{
 const middleware=cors(parseOrigins('https://app.example.com'));
 for(const [origin,status] of [['https://app.example.com',204],['https://evil.example.com',403]]){
  const headers={};let code;
  const res={vary(){},set(k,v){headers[k]=v;return this;},status(n){code=n;return this;},end(){},json(){}};
  middleware({method:'OPTIONS',get:()=>origin},res,()=>assert.fail('unexpected next'));
  assert.equal(code,status);
  assert.equal(headers['Access-Control-Allow-Origin'],status===204?origin:undefined);
 }
 assert.throws(()=>parseOrigins('*'));
 assert.throws(()=>parseOrigins('https://app.example.com/path'));
});
