import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm,mkdir,writeFile,readFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {JsonStorage} from '../src/storage/json-storage.js';
import {ApplicationRegistry} from '../src/applications/registry.js';
import {createBackup,verifyBackup,restoreToNewRoot} from '../src/backup/service.js';
test('project backup excludes other projects and restores original bytes',async()=>{
 const root=await mkdtemp(path.join(tmpdir(),'cloud-backup-'));
 try{const storage=new JsonStorage(root),registry=new ApplicationRegistry(storage),a=await registry.create('A'),b=await registry.create('B');
 const bytes=Buffer.from('original'),hash=createHash('sha256').update(bytes).digest('hex');
 const dir=path.join(root,'blobs',a.id,'originals');await mkdir(dir,{recursive:true});await writeFile(path.join(dir,hash),bytes);
 await registry.issue(a.id);await registry.issue(b.id);
 const backup=await createBackup(root,a.id);verifyBackup(backup);
 assert.equal(backup.version,2);assert.ok(backup.entries.every(e=>e.appId===a.id||e.appId==='_system'));
 const dest=path.join(root,'restored');await restoreToNewRoot(backup,dest);
 assert.deepEqual(await readFile(path.join(dest,'blobs',a.id,'originals',hash)),bytes);
 const restored=new ApplicationRegistry(new JsonStorage(dest));assert.equal((await restored.list()).length,1);assert.equal(await restored.get(b.id),null);
 }finally{await rm(root,{recursive:true,force:true});}
});
