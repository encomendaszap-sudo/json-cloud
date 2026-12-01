import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm,mkdir} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {JsonStorage} from '../src/storage/json-storage.js';
import {createBackup,verifyBackup,restoreToNewRoot} from '../src/backup/service.js';
test('backup preserves revision and receipt and refuses overwrite',async t=>{
 const dir=await mkdtemp(path.join(tmpdir(),'json-cloud-'));t.after(()=>rm(dir,{recursive:true,force:true}));
 const root=path.join(dir,'data'),dest=path.join(dir,'restored'),id='app_12345678-1234-1234-1234-123456789012';
 const db=new JsonStorage(root),opts={requestId:'r1',credentialId:'c1'};
 const first=await db.mutate(id,'items',[],'push',{x:1},opts);
 const backup=await createBackup(root);assert.equal(verifyBackup(backup).files,1);
 await restoreToNewRoot(backup,dest);
 assert.deepEqual(await new JsonStorage(dest).mutate(id,'items',[],'push',{x:1},opts),first);
 await assert.rejects(restoreToNewRoot(backup,dest),/DESTINATION_EXISTS/);
 backup.entries[0].sha256='bad';assert.throws(()=>verifyBackup(backup),/INVALID_BACKUP/);
});
