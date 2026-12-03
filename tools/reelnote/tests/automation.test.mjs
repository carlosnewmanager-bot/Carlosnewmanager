import {test} from 'node:test';
import assert from 'node:assert/strict';
import {runQueue,enqueueLinks} from '../web/queue.js';
import {rankReels,parseSearchResults} from '../worker/search.mjs';
import {researchPrompt} from '../web/rules.js';
import {savePlan,saveRecord,notionText} from '../worker/notion.mjs';
import {destination,creatorsDestination,scriptsDestination} from '../worker/destination.mjs';
const segments=[{zh:'先確認成果。',en:'Agree on the outcome first.'}];
const item=code=>({code,title:'管理研究',originalUrl:'https://www.instagram.com/reel/'+code+'/',creator:'@shadezahrai',segments});
const success=result=>({status:'success',result:{content:[{type:'text',text:JSON.stringify(result)}]}});
function nativeFixture(){
 const videos=[],creators=[],bodies=new Map(),calls=[];let creates=0;
 return {calls,videos,creators,get creates(){return creates;},async invoke(connector,action,args){
  assert.equal(args.link_id,'link_6ace45b973588191ad41f2cb97400908');calls.push({action,args});
  if(action==='query_data_sources'){
   const source=args.data.view_url===destination.view?destination.source:args.data.view_url===creatorsDestination.view?creatorsDestination.source:scriptsDestination.source;
   if(source===scriptsDestination.source)return success({results:[{url:'https://app.notion.com/p/22222222222222222222222222222222','作品編號':'CIG-0001','文案':'原創稿','狀態':'草稿','date:預計發布:start':'2026-12-20T12:00:00+08:00'}]});
   const rows=source===destination.source?videos:creators;const col=source===destination.source?'素材識別碼':'創作者';
   return success({results:rows,has_more:false});
  }
  if(action==='notion_create_pages'){
   creates++;const isCreator=args.parent.data_source_id===creatorsDestination.source;const id=String(creates).padStart(32,'0');const url='https://app.notion.com/p/'+id;const p=args.pages[0];bodies.set(url,p.content);(isCreator?creators:videos).push({...p.properties,url,...(!isCreator?{'研究編號':videos.length+1}:{})});return success({pages:[{id,url}]});
  }
  if(action==='fetch')return success({text:bodies.get(args.id)||''});
  if(action==='notion_update_page'){
   const url='https://app.notion.com/p/'+args.page_id;const row=[...videos,...creators].find(r=>r.url===url);
   if(args.command==='update_properties')Object.assign(row,args.properties);
   else if(args.command==='insert_content')bodies.set(url,(bodies.get(url)||'')+'\n'+args.content);
   else for(const update of args.content_updates)bodies.set(url,bodies.get(url).replace(update.old_str,update.new_str));
   return success({page_id:args.page_id});
  }
  assert.fail(action);
 }};
}

test('batch continues after one sync error and retries its saved transcript without retranscribing',async()=>{
 const q=[];enqueueLinks(q,[{code:'First123'},{code:'Second123'},{code:'First123'}]);assert.equal(q.length,2);
 let transcriptions=0,fail=true;const order=[];
 const services={existing:async()=>null,media:async x=>({file:{code:x.code},metadata:{}}),classify:async()=> 'solo',transcribe:async file=>{transcriptions++;order.push(file.code);return segments;},sync:async x=>{if(x.code==='First123'&&fail)throw new Error('Notion 暫不可用');return {url:'https://app.notion.com/p/abc'};}};
 await runQueue(q,services);assert.deepEqual(q.map(x=>x.state),['error','done']);assert.deepEqual(order,['First123','Second123']);
 q[0].state='retry';fail=false;await runQueue(q,services);assert.equal(q[0].state,'done');assert.equal(transcriptions,2);
});
test('exclude dialogue rejects both multiple speakers and uncertain classification',async()=>{
 const q=['multi123','unknown123','single123'].map(code=>({code,state:'pending',excludeDialogue:true}));let transcriptions=0;
 await runQueue(q,{existing:async()=>null,media:async x=>({file:x}),classify:async file=>file.code==='multi123'?'dialogue':file.code==='unknown123'?'uncertain':'solo',transcribe:async()=>{transcriptions++;return segments;},sync:async()=>({})});
 assert.deepEqual(q.map(x=>x.state),['skipped','skipped','done']);assert.equal(transcriptions,1);
});
test('pause stops before the next clip and newly appended links are retained',async()=>{
 const q=[];enqueueLinks(q,[{code:'First123'}]);let stop=false;
 await runQueue(q,{existing:async()=>null,media:async()=>({file:{}}),classify:async()=> 'solo',transcribe:async()=>segments,sync:async()=>{enqueueLinks(q,[{code:'Later123'}]);stop=true;return {};}},{stopped:()=>stop});
 assert.deepEqual(q.map(x=>x.state),['done','pending']);
});
test('ranking leaves unknown metrics absent and public index parser rejects non-IG and fake redirect hosts',()=>{
 const ranked=rankReels([{code:'low',views:1,saves:null},{code:'high',views:10000,saves:null}]);assert.equal(ranked[0].code,'high');assert.equal(ranked[0].saves,null);
 const target=encodeURIComponent('https://www.instagram.com/user/reel/Valid123/');
 const html='<a class="result__a" href="https://duckduckgo.com/l/?uddg='+target+'">valid</a><a class="result__a" href="https://duckduckgo.com.evil.test/l/?uddg='+target+'">bad</a><a class="result__a" href="https://example.com/reel/Fake123/">bad</a>';
 assert.deepEqual(parseSearchResults(html).map(x=>x.code),['Valid123']);
});
test('two clips from the same creator create one creator with linked research sections',async()=>{
 const b=nativeFixture();const first=await saveRecord(b,item('One123'),'owner'),second=await saveRecord(b,item('Two123'),'owner');
 assert.equal(b.creators.length,1);assert.equal(b.videos.length,2);assert.equal(first.creatorUrl,second.creatorUrl);assert.equal(first.researchId,'CRL-1');
 const count=b.creates;const repeat=await saveRecord(b,item('One123'),'owner');assert.equal(repeat.duplicate,true);assert.equal(b.creates,count);
 const updates=b.calls.filter(x=>x.action==='notion_update_page');assert.ok(updates.some(x=>x.args.content?.includes('## Reel One123')));assert.ok(updates.some(x=>x.args.content?.includes('## Reel Two123')));
});
test('research plan links an existing CIG script without changing its actual publication state',async()=>{
 const b=nativeFixture();await saveRecord(b,item('Plan123'),'owner');
 const result=await savePlan(b,{code:'Plan123',workCode:'CIG-0001',plannedAt:'2026-12-12T12:00:00+08:00'});
 assert.equal(result.scriptUrl,'https://app.notion.com/p/22222222222222222222222222222222');assert.equal(result.script.state,'草稿');
 assert.ok(!b.calls.some(c=>c.action==='notion_update_page'&&c.args.page_id==='22222222222222222222222222222222'));
 await assert.rejects(()=>savePlan(b,{code:'Plan123',workCode:'CIG-9999',plannedAt:null}),e=>e.status===404);
 await assert.rejects(()=>savePlan(b,{code:'Plan123',workCode:'',plannedAt:'2026-02-31T12:00:00+08:00'}));
});
test('script prompt carries the sourced Carlos rules and distinguishes claims from verified facts',()=>{
 const prompt=researchPrompt(item('Prompt123'));assert.match(prompt,/前三秒鉤子/);assert.match(prompt,/未取得來源的主張標示待查證/);assert.match(prompt,/不生成 SRT/);assert.match(prompt,/CIG/);
});

test('native Notion view Markdown escapes and auto-links preserve machine identity',()=>{
 assert.equal(notionText('ig:DZ\\_Gsu6vSy2'),'ig:DZ_Gsu6vSy2');
 assert.equal(notionText('@[dovile.productivity.coach](http://dovile.productivity.coach)'),'@dovile.productivity.coach');
});
