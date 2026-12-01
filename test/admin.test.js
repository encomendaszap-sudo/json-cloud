import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {JsonStorage} from '../src/storage/json-storage.js';
import {AdminAuth} from '../src/administration/auth.js';
test('admin provisioning and session revocation',async t=>{
 const dir=await mkdtemp(path.join(tmpdir(),'json-cloud-'));
 t.after(()=>rm(dir,{recursive:true,force:true}));
 const auth=new AdminAuth(new JsonStorage(dir));
 await auth.provision('long-test-password-only');
 await assert.rejects(auth.provision('another-long-password'));
 assert.equal(await auth.login('wrong','test'),null);
 const s=await auth.login('long-test-password-only','test');
 assert.equal(auth.session(s.token).csrf,s.csrf);
 auth.logout(s.token);assert.equal(auth.session(s.token),null);
});
