import { instagramLink } from './batch.js';
import { transcribeOnDevice } from './local-transcription-client.js';
const $=id=>document.getElementById(id);
const escape=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let record, busy=false, recordsLoaded=false;
function status(text,error=false){$('status').textContent=text;$('status').dataset.error=String(error);}
async function api(path,options={}){
  const r=await fetch(path,{...options,cache:'no-store'});
  const data=await r.json().catch(()=>({error:'服務未回傳可讀取結果。'}));
  if(!r.ok){if(data.signInPath?.startsWith('/signin-with-chatgpt?')){$('signin').href=data.signInPath;$('signin').hidden=false;}throw new Error(data.error||'操作失敗，請稍後再試。');}
  return data;
}
const safeNotion=url=>/^https:\/\/(app\.notion\.com\/(?:p\/)?|(?:www\.)?notion\.so\/)[\w-]+(?:\?[^\s]*)?$/.test(url||'');
function display(value){
  record=value;$('result').hidden=false;
  $('transcript').innerHTML=value.segments.map(row=>'<article class="cue"><div><small>繁體中文</small><p>'+escape(row.zh)+'</p></div><div lang="en"><small>English</small><p>'+escape(row.en)+'</p></div></article>').join('');
  const saved=safeNotion(value.url);$('sync-state').textContent=saved?'已存入 Notion':'尚未同步';
  $('notion-result').hidden=!saved;if(saved)$('notion-result').href=value.url;
  $('retry').hidden=saved;
}
async function refresh(){
 try{
  const {records}=await api('/api/records');recordsLoaded=true;
  $('records').innerHTML=records.length?records.map(row=>'<article class="record"><div><h3>'+escape(row.title)+'</h3><span>'+escape(row.date||'')+' · '+escape(row.code)+'</span></div><button class="secondary" type="button" data-code="'+escape(row.code)+'">查看逐字稿</button></article>').join(''):'<p class="muted">還沒有研究紀錄。從上方貼上第一支 Reel 開始。</p>';
 }catch(error){recordsLoaded=false;$('records').textContent='讀取失敗：'+error.message;throw error;}
}
async function sync(){
 if(!record?.segments?.length)throw new Error('請先產生逐字稿。');
 $('retry').disabled=true;
 try{
  const result=await api('/api/sync',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(record)});
  if(result.duplicate){display(await api('/api/record?code='+encodeURIComponent(record.code)));status('這支 Reel 已有紀錄，已讀取 Notion 中的同一份逐字稿。');}
  else{display({...record,...result});status('已同步到卡洛斯 Notion。其他裝置登入後按「重新整理」即可查看。');}
  try{await refresh();}catch{status('逐字稿已儲存，但清單重新整理失敗。可先開啟上方 Notion 紀錄。',true);}
 }finally{$('retry').disabled=false;}
}
$('research').addEventListener('submit',async event=>{
 event.preventDefault();if(busy)return;busy=true;$('start').disabled=true;$('retry').hidden=true;
 try{
  const source=instagramLink($('url').value);
  if(!/^https:\/\/www\.instagram\.com\/reels?\//.test(source.url))throw new Error('第一階段請使用 Reel 連結。');
  // Persisted lookup happens before the expensive model load; repeated submissions reuse the existing record.
  status('確認是否已有這支影片的研究紀錄…');
  try{const existing=await api('/api/record?code='+encodeURIComponent(source.code));display(existing);status('已讀取同一支 Reel 的既有 Notion 紀錄。');return;}catch(error){if(!error.message.includes('找不到這支影片'))throw error;}
  let file=$('file').files[0];
  if(!file){
   status('正在取得 IG 公開影音…');
   const response=await fetch('/api/media?code='+encodeURIComponent(source.code),{cache:'no-store'});
   if(!response.ok){const data=await response.json();throw new Error(data.error||'無法取得影片。');}
   const blob=await response.blob();file=new File([blob],source.code+'.mp4',{type:blob.type});
  }
  const segments=await transcribeOnDevice(file,message=>status(message));
  display({code:source.code,originalUrl:'https://www.instagram.com/reel/'+source.code+'/',title:$('title').value.trim(),segments});
  status('逐字稿已產生，正在同步 Notion…');await sync();
 }catch(error){status(error.message,true);if(record?.segments?.length&&!safeNotion(record.url))$('retry').hidden=false;}
 finally{busy=false;$('start').disabled=false;}
});
$('retry').addEventListener('click',async()=>{try{await sync();}catch(error){status(error.message,true);}});
$('paste').addEventListener('click',async()=>{try{$('url').value=await navigator.clipboard.readText();}catch{status('Safari 未允許讀取剪貼簿。請長按連結欄位，再選「貼上」。');$('url').focus();}});
async function copy(text){try{await navigator.clipboard.writeText(text);status('已複製。');}catch{status('此瀏覽器無法自動複製，請長按逐字稿文字選取複製。',true);}}
$('copy').addEventListener('click',()=>record&&copy(record.segments.map(x=>x.zh).join('\n\n')));
$('prompt').addEventListener('click',()=>record&&copy('請以卡洛斯「新手主管的實戰顧問」視角，研究以下原片逐字稿。先核對原意，再找出與角色轉換、團隊帶領或組織影響有關的一個具體管理情境。區分原片主張與已查證事實，提出有前3秒開場、情境、方法與收尾的原創繁中口播，不要逐句改寫或假稱已查證。\n原影片：'+record.originalUrl+'\n\n'+record.segments.map(x=>x.zh+'\n'+x.en).join('\n\n')));
$('refresh').addEventListener('click',async()=>{if(busy)return;$('refresh').disabled=true;try{await refresh();status('已重新讀取 Notion 最新紀錄。');}catch(error){status(error.message,true);}finally{$('refresh').disabled=false;}});
$('records').addEventListener('click',async event=>{const button=event.target.closest('button[data-code]');if(!button||busy)return;button.disabled=true;try{display(await api('/api/record?code='+encodeURIComponent(button.dataset.code)));$('result').scrollIntoView({behavior:'smooth'});}catch(error){status(error.message,true);}finally{button.disabled=false;}});
async function init(){
 try{const config=await api('/api/config');$('destination').textContent='同步目的地：'+config.destination.title;
  if(safeNotion(config.destination.url)){const a=document.createElement('a');a.href=config.destination.url;a.target='_blank';a.rel='noopener';a.textContent=' 開啟 Notion 研究庫';$('destination').append(a);}
  await refresh();status('已確認目的地：卡洛斯｜短影音研究庫。可以開始研究第一支 Reel。');
 }catch(error){status(error.message,true);if(!recordsLoaded)$('records').textContent='尚未取得 Notion 紀錄。';}
}
init();
