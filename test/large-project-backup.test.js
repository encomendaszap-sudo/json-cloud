import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,writeFile,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {JsonStorage} from '../src/storage/json-storage.js';
import {ApplicationRegistry} from '../src/applications/registry.js';
import {createLargeBackup,verifyLargeBackup,restoreLargeBackup} from '../src/backup/large.js';
test('large project backup isolates registry and restores bytes',async()=>{
 const temp=await mkdtemp(path.join(tmpdir(),'cloud-large-'));
 try{const root=path.join(temp,'data');await mkdir(root);const storage=new JsonStorage(root),registry=new ApplicationRegistry(storage),a=await registry.create('A'),b=await registry.create('B');const key=await registry.issue(a.id);await registry.issue(b.id);
 const data=Buffer.from('binary'),hash=createHash('sha256').update(data).digest('hex'),dir=path.join(root,'blobs',a.id,'originals');await mkdir(dir,{recursive:true});await writeFile(path.join(dir,hash),data);
 const backup=path.join(temp,'backup'),restored=path.join(temp,'restored');await createLargeBackup(root,backup,a.id);await verifyLargeBackup(backup);await restoreLargeBackup(backup,restored);const reg=new ApplicationRegistry(new JsonStorage(restored));assert.equal((await reg.list()).length,1);assert.equal(await reg.get(b.id),null);assert.equal(await reg.verifyCredential(a.id,key.token),true);assert.deepEqual(await readFile(path.join(restored,'blobs',a.id,'originals',hash)),data);
 }finally{await rm(temp,{recursive:true,force:true});}
});
