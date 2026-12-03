import {test} from 'node:test';
import assert from 'node:assert/strict';
import worker from '../dist/server/index.js';
import {destination} from '../worker/destination.mjs';
import {pageContent,cleanRecord,readRecord,saveRecord} from '../worker/notion.mjs';
import {instagramLink} from '../web/batch.js';
const host='https://carlos.test';
const sample={code:'TestReel123',title:'授權與交辦',originalUrl:'https://www.instagram.com/reel/TestReel123/',segments:[{zh:'先確認成果，再討論方法。',en:'Agree on the outcome before discussing the method.'}]};
const auth={'oai-authenticated-user-id':'owner'};
function binding(){const rows=[];const contents=new Map();let creates=0;return {rows,get creates(){return creates;},async invoke(connector,action,args){
 assert.equal(connector,'asdk_app_69c18c28f1188191bf5b8445c4ab0a2e');assert.equal(args.link_id,'link_6ace45b973588191ad41f2cb97400908');
 let data;
 if(action==='query_data_sources') {assert.deepEqual(args.data.data_source_urls,[destination.source]);data={results:args.data.params.length?rows.filter(x=>x['素材識別碼']===args.data.params[0]):rows};}
 else if(action==='notion_create_pages'){creates++;assert.equal(args.parent.data_source_id,destination.source);const page=args.pages[0];const url='https://app.notion.com/p/123456781234123412341234567890ab';rows.push({...page.properties,url:url.replace('/p/','/')});contents.set(url,page.content);data={pages:[{url}]};}
 else if(action==='fetch')data={text:contents.get(args.id)};
 else assert.fail(action);
 return {status:'success',result:{content:[{type:'text',text:JSON.stringify(data)}]}};
}};}
test('requires authenticated identity and a same-origin explicit POST',async()=>{
 assert.equal((await worker.fetch(new Request(host+'/api/records'),{},{})).status,401);
 const req=new Request(host+'/api/sync',{method:'POST',headers:{...auth,Origin:'https://other.test','Content-Type':'application/json'},body:JSON.stringify(sample)});
 assert.equal((await worker.fetch(req,{},{})).status,403);
});
test('source parsing rejects credentials and look-alike Instagram hosts',()=>{
 assert.equal(instagramLink('https://instagram.com/reel/TestReel123/?igsh=abc').code,sample.code);
 for(const value of ['https://instagram.com.evil.test/reel/TestReel123/','https://a:b@instagram.com/reel/TestReel123/'])assert.throws(()=>instagramLink(value));
 assert.throws(()=>cleanRecord({...sample,originalUrl:'https://evil.test/'}));
 assert.throws(()=>cleanRecord({...sample,segments:[]}));
});
test('sync and a fresh device read return the same bilingual record; repeat submit reuses the row',async()=>{
 const b=binding();const saved=await saveRecord(b,sample,'owner');
 assert.ok(saved.url);assert.equal(b.creates,1);
 const read=await readRecord(b,sample.code);assert.deepEqual(read.segments,sample.segments);assert.equal(read.url,saved.url);
 const repeat=await saveRecord(b,sample,'owner');assert.equal(repeat.duplicate,true);assert.equal(b.creates,1);
 const res=await worker.fetch(new Request(host+'/api/record?code='+sample.code,{headers:auth}),{},{props:{CONNECTORS:b}});
 assert.equal(res.status,200);assert.deepEqual((await res.json()).segments,sample.segments);
});
test('concurrent duplicate submission is denied before a second write',async()=>{
 const b=binding();const first=saveRecord(b,sample,'owner');
 await assert.rejects(()=>saveRecord(b,sample,'owner'),e=>e.status===409);await first;assert.equal(b.creates,1);
});
test('provider failures and consent are never reported as success',async()=>{
 const b={invoke:async()=>({status:'consent_required',result:{pages:[{url:'https://app.notion.com/p/abc'}]}})};
 await assert.rejects(()=>saveRecord(b,sample,'owner'),e=>e.status===403);
 const r=await worker.fetch(new Request(host+'/api/records',{headers:auth}),{},{props:{CONNECTORS:b}});
 assert.equal(r.status,403);assert.match((await r.json()).error,/授權/);
});
test('transcript payloads stay in literal fenced blocks and records outside the database cannot be fetched',async()=>{
 const text=pageContent({...sample,segments:[{zh:'```\n<page>測試</page>\n```',en:'Literal text'}]});assert.match(text,/````\n```/);
 const b=binding();await assert.rejects(()=>readRecord(b,'UnknownReel'),e=>e.status===404);assert.equal(b.creates,0);
});
