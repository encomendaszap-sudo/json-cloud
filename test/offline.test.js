import test from 'node:test';
import assert from 'node:assert/strict';
import {OfflineQueue} from '../src/sdk/offline.js';
test('outbox survives recreation, retries same id, blocks conflict',async()=>{
 let rows=[],calls=[],fail=true;
 const store={load:async()=>structuredClone(rows),save:async r=>{rows=structuredClone(r);}};
 const db={ref(){},async execute(a,p,d,o){calls.push(o.requestId);if(fail)throw Object.assign(Error('conflict'),{code:'REVISION_CONFLICT'});return {changed:true,revision:1};}};
 const q=new OfflineQueue(db,store);
 await q.enqueue('push','items',{x:1},{requestId:'r1',expectedRevision:0});
 assert.equal((await q.flush()).blocked,'REVISION_CONFLICT');
 const reopened=new OfflineQueue(db,store);fail=false;
 assert.equal((await reopened.flush()).pending,0);
 assert.deepEqual(calls,['r1','r1']);assert.deepEqual(rows,[]);
});
