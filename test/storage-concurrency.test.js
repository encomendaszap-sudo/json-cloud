import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {JsonStorage} from '../src/storage/json-storage.js';
test('instances share write queue and no-op receipt does not create visible data',async t=>{
 const dir=await mkdtemp(path.join(tmpdir(),'json-cloud-'));t.after(()=>rm(dir,{recursive:true,force:true}));
 const a=new JsonStorage(dir),b=new JsonStorage(dir);
 const opts={requestId:'remove1',credentialId:'c1'};
 await a.mutate('app_a','items',[],'remove',undefined,opts);
 assert.equal((await b.get('app_a','items')).exists,false);
 await Promise.all(Array.from({length:30},(_,i)=>(i%2?a:b).mutate('app_a','items',[String(i)],'set',i)));
 const r=await a.get('app_a','items');
 assert.equal(Object.keys(r.value).length,30);
 assert.equal(r.revision,30);
});
