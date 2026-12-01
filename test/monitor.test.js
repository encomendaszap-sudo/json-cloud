import test from 'node:test';
import assert from 'node:assert/strict';
import {Monitor} from '../src/audit/monitor.js';
test('counts success and failure without exposing payloads',async()=>{
 const m=new Monitor(null);
 await m.track(async()=>42);
 await assert.rejects(m.track(async()=>{throw Error('secret');}));
 assert.deepEqual(m.metrics().operations,{success:1,error:1});
});
