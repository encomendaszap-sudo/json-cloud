import test from 'node:test';
import assert from 'node:assert/strict';
import {JsonCloud} from '../src/sdk/index.js';
test('HTTP mutation preserves request id and revision',async()=>{
 let request;
 const db=new JsonCloud({url:'http://localhost:3000',appId:'app_12345678-1234-1234-1234-123456789012',token:'test',fetch:async(url,opts)=>{request={url,opts};return new Response(JSON.stringify({revision:2,changed:true}));}});
 assert.equal((await db.ref('items/a').set({x:1},{requestId:'r1',expectedRevision:1})).revision,2);
 assert.equal(request.opts.headers['Idempotency-Key'],'r1');
 assert.equal(request.opts.headers['X-Expected-Revision'],'1');
 assert.equal(request.opts.method,'PUT');
 db.close();
});
