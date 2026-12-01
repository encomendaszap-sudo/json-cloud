import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {acquireWriter} from '../src/storage/writer-lock.js';
test('exclusive writer lock',async t=>{
 const root=await mkdtemp(path.join(tmpdir(),'json-cloud-'));t.after(()=>rm(root,{recursive:true,force:true}));
 const release=await acquireWriter(root);
 await assert.rejects(acquireWriter(root),/WRITER_LOCKED/);
 await release();await release();
 await (await acquireWriter(root))();
});
