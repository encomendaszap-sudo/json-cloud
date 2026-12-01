import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {JsonStorage} from '../src/storage/json-storage.js';
test('sync returns scoped snapshots only when needed',async t=>{
 const dir=await mkdtemp(path.join(tmpdir(),'json-cloud-'));
 t.after(()=>rm(dir,{recursive:true,force:true}));
 const db=new JsonStorage(dir);
 await db.mutate('app_a','orders',['a'],'set',1);
 await db.mutate('app_a','orders',['b'],'set',2);
 const reopened=new JsonStorage(dir);
 assert.deepEqual(await reopened.sync('app_a','orders',['a'],1),{mode:'unchanged',revision:2});
 assert.deepEqual(await reopened.sync('app_a','orders',['a'],0),{mode:'snapshot',revision:2,exists:true,value:1});
 await reopened.mutate('app_a','orders',[],'set',{b:3});
 assert.deepEqual(await reopened.sync('app_a','orders',['a'],2),{mode:'snapshot',revision:3,exists:false});
});
