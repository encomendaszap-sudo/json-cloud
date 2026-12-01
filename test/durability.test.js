import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {JsonStorage} from '../src/storage/json-storage.js';
test('replay after restart returns same push ID and revision',async t=>{
 const dir=await mkdtemp(path.join(tmpdir(),'json-cloud-'));
 t.after(()=>rm(dir,{recursive:true,force:true}));
 const opts={requestId:'r1',credentialId:'c1',expectedRevision:0};
 const first=await new JsonStorage(dir).mutate('app_a','items',[],'push',{name:'A'},opts);
 const db=new JsonStorage(dir);
 assert.deepEqual(await db.mutate('app_a','items',[],'push',{name:'A'},opts),first);
 assert.equal(Object.keys((await db.get('app_a','items')).value).length,1);
 await assert.rejects(db.mutate('app_a','items',[],'push',{name:'B'},opts),/REQUEST_ID_REUSED/);
 await assert.rejects(db.mutate('app_a','items',[],'push',{name:'B'},{...opts,requestId:'r2'}),/REVISION_CONFLICT/);
});
