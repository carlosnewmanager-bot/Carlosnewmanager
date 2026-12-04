import {batchLinks,instagramProfileHandle} from './batch.js';
import {transcribeOnDevice,speechFormatOnDevice} from './local-transcription-client.js';
import {runQueue,enqueueLinks} from './queue.js';
import {researchPrompt,scriptRules,formatLabel} from './rules.js';
const $=id=>document.getElementById(id);
const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const safeNotion=url=>/^https:\/\/(app\.notion\.com\/(?:p\/)?|(?:www\.)?notion\.so\/)[\w-]+(?:\?[^\s]*)?$/.test(url||'');
const key='carlos-research-queue-v2';
let queue=[];try{queue=JSON.parse(localStorage.getItem(key)||'[]').filter(x=>x&&/^[\w-]{3,45}$/.test(x.code||'')).slice(0,100).map(x=>({...x,state:['checking','fetching','classifying','transcribing','syncing'].includes(x.state)?'pending':x.state}));}catch{}
let running=false,pause=false,record,scripts=[],pageIndex=0,cursors=[''],next=null,recordRows=[];
const attached=new Map();
function status(message,error=false){$('status').textContent=message;$('status').dataset.error=String(error);}
function persist(){try{localStorage.setItem(key,JSON.stringify(queue));}catch{status('此瀏覽器無法保存待處理佇列。請保持頁面開啟，完成 Notion 同步後再關閉。',true);}}
async function api(path,options={}){
 const response=await fetch(path,{...options,cache:'no-store'});const data=await response.json().catch(()=>({error:'服務未回傳可讀取結果。'}));
 if(!response.ok){if(data.signInPath?.startsWith('/signin-with-chatgpt?')){$('signin').href=data.signInPath;$('signin').hidden=false;}const error=new Error(data.error||'服務暫時無法完成操作。');error.status=response.status;throw error;}return data;
}
const post=(path,input)=>api(path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(input)});
function mode(){return document.querySelector('input[name="mode"]:checked').value;}
function modeChanged(){const current=mode();$('links-fields').hidden=current!=='links';$('search-fields').hidden=current==='links';$('query-label').textContent=current==='creator'?'創作者 IG 首頁或 Reels 網址':'主題關鍵字';$('query').placeholder=current==='creator'?'https://www.instagram.com/shadezahrai/':'Time Management／時間管理';$('start').textContent=current==='links'?'加入並自動開始':'搜尋並自動開始';}
for(const radio of document.querySelectorAll('input[name="mode"]'))radio.addEventListener('change',modeChanged);
const stateText={pending:'等待',retry:'準備重試',checking:'查重',fetching:'暫存影音',classifying:'辨識聲線',transcribing:'整理逐字稿',syncing:'同步中',done:'已同步',error:'需重試',skipped:'已略過'};
function drawQueue(){
 $('queue-count').textContent=queue.length;
 $('queue').innerHTML=queue.length?queue.map(x=>'<article class="queue-item"><div><h3>'+esc(x.researchId?x.researchId+'｜':'')+esc(x.title)+'</h3><span class="state '+esc(x.state)+'">'+esc(stateText[x.state]||x.state)+'</span><p>'+esc(x.message||'')+'</p><p>'+esc(x.creator||'')+' '+esc(x.speakerFormat?formatLabel(x.speakerFormat):'')+'</p></div><div class="actions">'+(x.segments?.length?'<button class="secondary" type="button" data-view="'+esc(x.code)+'">查看口白</button>':'')+(['error','skipped'].includes(x.state)?'<button class="text-button" type="button" data-retry="'+esc(x.code)+'">'+(x.state==='skipped'?'取消排除後重試':'重試本支')+'</button>':'')+'</div></article>').join(''):'<p class="empty">貼上幾支想研究的影片，這裡會顯示每一支的進度。</p>';
}
function changed(){persist();drawQueue();}
async function media(item){
 if(attached.has(item.code)){const file=attached.get(item.code);attached.delete(item.code);let metadata={};try{metadata=await api('/api/metadata?code='+encodeURIComponent(item.code));}catch{}return {file,metadata};}
 const response=await fetch('/api/media?code='+encodeURIComponent(item.code),{cache:'no-store'});
 if(!response.ok){const data=await response.json().catch(()=>({}));throw new Error(data.error||'無法取得公開影音。可附上同支影片檔案重試。');}
 const length=Number(response.headers.get('Content-Length'));if(length>70*1024*1024){await response.body?.cancel();throw new Error('影片超過70 MB，請剪短或改用音訊檔。');}
 const blob=await response.blob();if(blob.size>70*1024*1024)throw new Error('影片超過70 MB。');
 let metadata={};try{metadata=JSON.parse(decodeURIComponent(response.headers.get('X-IG-Metrics')||'%7B%7D'));}catch{}
 const creator=response.headers.get('X-IG-Creator');if(/^@[a-z0-9._]{1,30}$/.test(creator||''))metadata.creator=creator;
 try{const title=decodeURIComponent(response.headers.get('X-IG-Title')||'');if(title)metadata.title=title.slice(0,140);}catch{}
 return {file:new File([blob],item.code+'.mp4',{type:blob.type}),metadata};
}
async function start(){
 if(running)return;running=true;pause=false;$('pause').disabled=false;$('resume').disabled=true;
 let wake;try{wake=await navigator.wakeLock?.request('screen');}catch{}
 try{
  await runQueue(queue,{
   existing:async item=>{try{const existing=await api('/api/record?code='+encodeURIComponent(item.code));if(existing.indexState!=='已完成'){try{Object.assign(existing,await post('/api/repair',{code:item.code}));}catch(error){existing.indexWarning=error.message;}}return existing;}catch(error){if(error.status===404)return null;throw error;}},
   media,classify:speechFormatOnDevice,transcribe:transcribeOnDevice,
   sync:async item=>{const result=await post('/api/sync',item);return {...result,message:result.indexWarning||'逐字稿與創作者索引已同步'};}
  },{changed:()=>{changed();},stopped:()=>pause});
  status(pause?'已暫停。按「繼續待處理項目」可接續。':'本輪已處理完畢：'+queue.filter(x=>x.state==='done').length+' 支已同步，'+queue.filter(x=>x.state==='error').length+' 支待重試，'+queue.filter(x=>x.state==='skipped').length+' 支略過。');
  await Promise.allSettled([refreshRecords(),refreshCreators()]);
 }finally{running=false;$('pause').disabled=true;$('resume').disabled=false;await wake?.release().catch(()=>{});changed();}
}
$('research').addEventListener('submit',async event=>{
 event.preventDefault();const current=mode();let items;
 if(queue.length>=100){status('此瀏覽器佇列已達100支。請先清除已完成清單；Notion 紀錄會保留。',true);return;}
 try{
  if(current==='links'){
   const parsed=batchLinks($('links').value);items=parsed.items;
   if(!items.length)throw new Error('請貼上至少一個有效的 IG 影片連結。');
   if($('file').files.length&&items.length!==1)throw new Error('附檔時請只填入對應的一個影片連結。');
   if($('file').files[0])attached.set(items[0].code,$('file').files[0]);
   status('已解析 '+items.length+' 個連結；忽略重複 '+parsed.skipped+' 個、無效 '+parsed.invalid+' 個。');
  }else{
   $('start').disabled=true;status('正在搜尋並核對公開影片，請稍候…');
   const found=await api('/api/search?'+new URLSearchParams({mode:current,q:$('query').value,count:$('count').value}));items=found.items;
   status('找到 '+items.length+' 支可讀取候選（目標 '+found.requested+' 支）。'+found.coverage+(found.warnings.length?'\n'+found.warnings.join('\n'):''));
   if(!items.length)return;
  }
  const count=enqueueLinks(queue,items.slice(0,100-queue.length),{excludeDialogue:$('exclude').checked,topic:current==='keyword'?$('query').value.trim():''});
  if(!count){status('這批影片都已在佇列中。失敗項目可點「重試本支」。');return;}
  changed();if(current==='links'){$('links').value='';$('file').value='';}await start();
 }catch(error){status(error.message,true);}finally{$('start').disabled=false;}
});
$('pause').addEventListener('click',()=>{pause=true;status('將在目前這支處理完成後暫停。');});
$('resume').addEventListener('click',()=>start().catch(error=>status(error.message,true)));
$('clear-done').addEventListener('click',()=>{if(running){status('請先暫停處理再清除清單。');return;}queue=queue.filter(x=>x.state!=='done');changed();status('已清除本機完成清單；Notion 紀錄保留。');});
$('queue').addEventListener('click',event=>{const view=event.target.closest('[data-view]'),retry=event.target.closest('[data-retry]');if(view){display(queue.find(x=>x.code===view.dataset.view));$('result').scrollIntoView({behavior:'smooth'});}if(retry){const item=queue.find(x=>x.code===retry.dataset.retry);if(item){if(item.state==='skipped')item.excludeDialogue=false;item.state='retry';changed();start().catch(error=>status(error.message,true));}}});
$('paste').addEventListener('click',async()=>{try{$('links').value+=($('links').value?'\n':'')+await navigator.clipboard.readText();}catch{status('請長按輸入欄，再選「貼上」。');$('links').focus();}});
async function copy(text){try{await navigator.clipboard.writeText(text);status('已複製，可直接貼上使用。');}catch{status('未取得剪貼簿權限，請選取文字後複製。',true);}}
function scriptPlan(){const script=scripts.find(x=>x.workCode===$('work-code').value);$('script-plan').textContent=script?'既有作品 '+script.workCode+'：'+script.state+'；正式預計發布 '+(script.plannedAt||'尚未設定'):'正式作品的預計發布與狀態以 IG 工作台為準。';}
function display(value){
 if(!value)return;record=value;$('result').hidden=false;$('result-title').textContent=value.title;$('result-number').textContent=value.researchId||'TRANSCRIPT';
 const saved=safeNotion(value.url);$('sync-state').textContent=saved?'Notion 已儲存':'尚未同步';$('notion-result').hidden=!saved;if(saved)$('notion-result').href=value.url;
 $('original').href=value.originalUrl;$('speaker').textContent='說話形式：'+(value.speakerLabel||formatLabel(value.speakerFormat))+'（模型估計）';
 $('transcript').innerHTML=value.segments.map(row=>'<article class="cue"><div><small>繁體中文</small><p>'+esc(row.zh)+'</p></div><div lang="en"><small>English</small><p>'+esc(row.en)+'</p></div></article>').join('');
 $('plan').hidden=!saved;$('repair').hidden=!saved;
 const script=scripts.find(x=>x.url===value.scriptUrl);$('work-code').value=script?.workCode||'';
 if(value.plannedAt){const date=new Date(value.plannedAt);$('planned').value=Number.isFinite(date.getTime())?new Date(date.getTime()+8*3600000).toISOString().slice(0,16):'';}else $('planned').value='';scriptPlan();
}
$('work-code').addEventListener('change',scriptPlan);
$('copy').addEventListener('click',()=>record&&copy(record.segments.map(x=>x.zh).join('\n\n')));
$('prompt').addEventListener('click',()=>record&&copy(researchPrompt(record)));
$('plan').addEventListener('submit',async event=>{event.preventDefault();if(!record)return;const button=event.target.querySelector('button');button.disabled=true;try{
 const plannedAt=$('planned').value?$('planned').value+':00+08:00':null;
 const result=await post('/api/plan',{code:record.code,workCode:$('work-code').value,plannedAt});display({...record,...result});status(result.indexWarning?'規劃已儲存；創作者索引待修復：'+result.indexWarning:'已儲存研究稿規劃；既有 IG 發布紀錄保留。',!!result.indexWarning);await refreshRecords();
 }catch(error){status(error.message,true);}finally{button.disabled=false;}});
$('repair').addEventListener('click',async()=>{if(!record)return;$('repair').disabled=true;try{const result=await post('/api/repair',{code:record.code});display({...record,...result});status(result.indexWarning||'已補齊創作者索引。',!!result.indexWarning);await refreshCreators();}catch(error){status(error.message,true);}finally{$('repair').disabled=false;}});
$('download').addEventListener('click',async()=>{if(!record)return;$('download').disabled=true;try{const response=await fetch('/api/media?code='+encodeURIComponent(record.code),{cache:'no-store'});if(!response.ok)throw new Error('目前無法取得原片下載。');const blob=await response.blob();const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download='IG-'+record.code+'.mp4';a.click();setTimeout(()=>URL.revokeObjectURL(url),60000);status('已交給瀏覽器下載。iPhone 請到「檔案」的下載項目查看。');}catch(error){status(error.message,true);}finally{$('download').disabled=false;}});
const countLabel=n=>n==null?'未公開':Number(n).toLocaleString('zh-TW');
async function refreshRecords(){
 try{const data=await api('/api/records?cursor='+encodeURIComponent(cursors[pageIndex]));recordRows=data.records;next=data.next;
 $('records').innerHTML=recordRows.length?recordRows.map(row=>'<article class="record"><div><h3>'+esc(row.researchId||'')+'｜'+esc(row.title)+'</h3><p>'+esc(row.creator||'帳號待補')+' · '+esc(row.speakerLabel)+' · '+esc(row.date||'')+'</p><p>觀看 '+countLabel(row.views)+' · 收藏 '+countLabel(row.saves)+' · 讚 '+countLabel(row.likes)+' · 留言 '+countLabel(row.comments)+'</p><p>研究稿預計發布：'+esc(row.plannedAt||'尚未規劃')+'</p></div><div class="actions"><button class="secondary" type="button" data-code="'+esc(row.code)+'">查看口白</button><a href="'+esc(row.url)+'" target="_blank" rel="noopener">Notion 分頁</a></div></article>').join(''):'<p class="empty">目前沒有研究紀錄。從上方加入第一批影片。</p>';
 $('previous').disabled=pageIndex===0;$('next').disabled=next==null;$('page-label').textContent='第 '+(pageIndex+1)+' 頁';
 }catch(error){$('records').textContent='讀取失敗：'+error.message;throw error;}
}
async function refreshCreators(){try{const data=await api('/api/creators');$('creator-list').className='creator-grid';$('creator-list').innerHTML=data.creators.length?data.creators.map(x=>'<article class="creator-card"><h3>'+esc(x.handle)+'</h3><a href="'+esc(x.url)+'" target="_blank" rel="noopener">原片、逐字稿與腳本索引</a><a href="'+esc(x.profile)+'" target="_blank" rel="noopener">IG 帳號</a></article>').join(''):'<p class="muted">首次同步可辨識帳號的影片時，會自動新增創作者。</p>';}catch(error){$('creator-list').textContent='創作者讀取失敗：'+error.message;}}
$('records').addEventListener('click',async event=>{const button=event.target.closest('[data-code]');if(!button)return;button.disabled=true;try{display(await api('/api/record?code='+encodeURIComponent(button.dataset.code)));$('result').scrollIntoView({behavior:'smooth'});}catch(error){status(error.message,true);}finally{button.disabled=false;}});
$('refresh').addEventListener('click',async()=>{$('refresh').disabled=true;try{await refreshRecords();await refreshCreators();status('已重新讀取 Notion 最新紀錄。');}catch(error){status(error.message,true);}finally{$('refresh').disabled=false;}});
$('next').addEventListener('click',()=>{if(next!=null){pageIndex++;cursors[pageIndex]=next;refreshRecords().catch(error=>status(error.message,true));}});
$('previous').addEventListener('click',()=>{pageIndex=Math.max(0,pageIndex-1);refreshRecords().catch(error=>status(error.message,true));});
async function init(){
 $('rules').textContent=scriptRules;drawQueue();
 try{const config=await api('/api/config');$('destination').textContent='同步目的地：'+config.destination.title;
  for(const [id,url] of [['notion-home',config.destination.url],['creators-home',config.creatorsUrl]])if(safeNotion(url))$(id).href=url;
  await Promise.allSettled([refreshRecords(),refreshCreators(),(async()=>{try{const data=await api('/api/scripts');scripts=data.scripts;$('work-code').innerHTML='<option value="">尚未連結</option>'+scripts.filter(x=>/^CIG-\d{4,6}$/.test(x.workCode||'')).map(x=>'<option value="'+esc(x.workCode)+'">'+esc(x.workCode)+'｜'+esc(x.title)+'</option>').join('');}catch(error){$('script-plan').textContent='腳本清單讀取失敗：'+error.message;}})()]);
  status('工作區已載入。加入影片後會自動逐支處理；Notion 的讀取狀態請見各區塊。');
 }catch(error){status(error.message,true);$('records').textContent='尚未取得 Notion 紀錄。';}
}
init();
