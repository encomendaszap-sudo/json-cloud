import test from 'node:test';
import assert from 'node:assert/strict';
import {createFileClient} from '../src/files/sdk.js';
const appId='app_12345678-1234-1234-1234-123456789abc',id='12345678-1234-1234-1234-123456789abc';
test('file SDK uses project, bearer and resize parameters',async()=>{
 const calls=[];const client=createFileClient({baseUrl:'https://example.test',appId,token:()=> 'session',fetcher:async(url,options)=>{calls.push({url,options});return new Response('abc');}});
 await client.download(id,{width:300,height:200});
 assert.equal(calls[0].url,'https://example.test/files/'+appId+'/'+id+'?w=300&h=200');
 assert.equal(calls[0].options.headers.Authorization,'Bearer session');
 await assert.rejects(client.download('../secret'),/INVALID_FILE_ID/);
});
test('file SDK exposes HTTP errors',async()=>{
 const client=createFileClient({baseUrl:'https://example.test',appId,token:'session',fetcher:async()=>Response.json({error:'ACCESS_DENIED'},{status:403})});
 await assert.rejects(client.list(),e=>e.status===403&&e.message==='ACCESS_DENIED');
});
