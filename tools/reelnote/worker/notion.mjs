import { destination,creatorsDestination,scriptsDestination } from './destination.mjs';
import { researchPrompt,formatLabel } from '../web/rules.js';
const connector = 'asdk_app_69c18c28f1188191bf5b8445c4ab0a2e';
const actions = {fetch:'fetch',query:'query_data_sources',create:'notion_create_pages',update:'notion_update_page'};
export class AppError extends Error { constructor(message,status=400,details={}) { super(message); this.status=status; this.details=details; } }
function unpack(result) {
  if (result?.isError) throw new AppError('Notion 回報處理失敗，請先重新整理確認是否已有紀錄。',502);
  if (result?.structuredContent != null) return result.structuredContent;
  const text = result?.content?.find(x=>x.type==='text')?.text;
  try { return JSON.parse(text); } catch { throw new AppError('Notion 回傳格式無法讀取。',502); }
}
export async function invoke(binding,kind,args) {
  if (!destination || !binding?.invoke) throw new AppError('Notion 連線尚未就緒。',503);
  const response = await binding.invoke(connector,actions[kind],{...args,link_id:destination.account});
  if (response?.status==='success') return unpack(response.result);
  const code = response?.error?.code || response?.code || response?.status;
  if (code==='reauthentication_required') throw new AppError('請重新登入 ChatGPT，連接卡洛斯的 Notion。',401,{signInPath:'/signin-with-chatgpt?return_to=%2F'});
  if (code==='consent_required') throw new AppError('Notion 需要你的寫入授權。請依連線提示完成授權後，再點重試同步。',403);
  throw new AppError('Notion 無法完成操作。請重新整理確認結果後再重試。',502,{code,retryAfter:response?.retry_after});
}
export function validNotionUrl(url) { return typeof url==='string' && /^https:\/\/(?:app\.notion\.com\/(?:p\/)?|(?:www\.)?notion\.so\/)[\w-]+(?:\?[^\s]*)?$/.test(url); }
function canonicalNotionUrl(url) { return url.replace(/^(https:\/\/app\.notion\.com\/)(?=[a-f0-9]{32}(?:\?|$))/,'$1p/'); }
async function viewPage(binding,view,cursor,pageSize=100){
 const result=await invoke(binding,'query',{data:{mode:'view',view_url:view,page_size:pageSize,...(cursor?{start_cursor:cursor}:{})}});
 if(!Array.isArray(result.results))throw new AppError('Notion 檢視清單無法讀取。',502);return result;
}
async function readView(binding,view,match=()=>true,maximum=1000){
 const rows=[];let cursor;
 for(let page=0;page<10;page++){
  const data=await viewPage(binding,view,cursor);rows.push(...data.results.filter(match));
  if(rows.length>=maximum||!data.has_more)return rows.slice(0,maximum);
  if(typeof data.next_cursor!=='string')throw new AppError('Notion 分頁缺少游標。',502);cursor=data.next_cursor;
 }
 throw new AppError('資料量超過本次網頁查詢範圍，請從 Notion 總表查看。',422);
}
// View mode preserves rich text as Markdown, including escaped underscores and auto-linked account names.
export function notionText(value){return typeof value==='string'?value.replace(/\[([^\]]+)\]\([^)]*\)/g,'$1').replace(/\\([_\*`\[\]()])/g,'$1').trim():String(value??'');}
const relationUrls=value=>{try{return (Array.isArray(value)?value:JSON.parse(value||'[]')).filter(validNotionUrl).map(canonicalNotionUrl);}catch{return [];}};
export const pageId=url=>String(url).match(/([a-f0-9]{32}|[a-f0-9]{8}-[a-f0-9-]{27})(?:\?|$)/i)?.[1];
const today=()=>new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Taipei',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
function projectResearch(rows){
 return rows.filter(row=>validNotionUrl(row.url)).map(row=>({url:canonicalNotionUrl(row.url),title:row['影片'],code:notionText(row['素材識別碼']).replace(/^ig:/,''),originalUrl:row['原影片連結'],date:row['date:研究日期:start'],researchId:row['研究編號']?'CRL-'+row['研究編號']:'',creator:notionText(row['創作者帳號']),creatorUrl:relationUrls(row['創作者'])[0]||'',scriptUrl:relationUrls(row['對應腳本'])[0]||'',plannedAt:row['date:預計發布:start']||'',speakerLabel:row['說話形式']||'無法判定',views:row['觀看量']??null,saves:row['收藏數']??null,likes:row['按讚數']??null,comments:row['留言數']??null,indexState:row['索引狀態']||''}));
}
export async function listRecordsPage(binding,cursor){
 const result=await viewPage(binding,destination.view,cursor,50);
 if(result.has_more&&typeof result.next_cursor!=='string')throw new AppError('Notion 分頁缺少游標。',502);
 return {records:projectResearch(result.results),next:result.has_more?result.next_cursor:null};
}
export async function listRecords(binding,filter){
 const options=typeof filter==='string'?{code:filter}:filter||{};
 return projectResearch(await readView(binding,destination.view,row=>(!options.code||notionText(row['素材識別碼'])==='ig:'+options.code)&&(!options.creator||notionText(row['創作者帳號'])===options.creator),options.code?1:1000));
}
export async function listScripts(binding){
 const rows=await readView(binding,scriptsDestination.view);
 return rows.filter(x=>validNotionUrl(x.url)).map(x=>({url:canonicalNotionUrl(x.url),workCode:notionText(x['作品編號']),title:notionText(x['文案']),plannedAt:x['date:預計發布:start']||'',state:x['狀態']}));
}
export async function listCreators(binding){
 const rows=await readView(binding,creatorsDestination.view);
 return rows.filter(x=>validNotionUrl(x.url)).map(x=>({url:canonicalNotionUrl(x.url),handle:notionText(x['創作者']),profile:/^@[a-z0-9._]{1,30}$/.test(notionText(x['創作者']))?'https://www.instagram.com/'+notionText(x['創作者']).slice(1)+'/':''}));
}
const creatorWrites=new Map();
async function ensureCreator(binding,handle){
 if(!handle)return null;
 if(creatorWrites.has(handle))return creatorWrites.get(handle);
 const task=(async()=>{
  const rows=await readView(binding,creatorsDestination.view,row=>notionText(row['創作者'])===handle,1);
  if(rows[0]&&validNotionUrl(rows[0].url))return {url:canonicalNotionUrl(rows[0].url),handle};
  const result=await invoke(binding,'create',{parent:{data_source_id:creatorsDestination.source},pages:[{properties:{'創作者':handle,'IG 網址':'https://www.instagram.com/'+handle.slice(1)+'/' ,'date:首次收錄:start':today()},content:'## 對標創作者\n\n[開啟 IG 帳號](https://www.instagram.com/'+handle.slice(1)+'/)\n\n以下逐支列出原片、研究逐字稿與卡洛斯對應腳本。'}]});
  const page=result.pages?.[0];if(!validNotionUrl(page?.url))throw new AppError('創作者新增結果尚未確認，請重新整理後重試。',502);return {url:canonicalNotionUrl(page.url),handle};
 })();creatorWrites.set(handle,task);try{return await task;}finally{creatorWrites.delete(handle);}
}
function creatorSection(row){return '## Reel '+row.code+'\n\n'+(row.researchId||'研究編號待載入')+'\n\n[原影片]('+row.originalUrl+') · <mention url="'+row.url+'">研究逐字稿</mention>\n\n'+(row.scriptUrl?'<mention url="'+row.scriptUrl+'">卡洛斯對應腳本</mention>':'對應腳本：待連結')+'\n\n預計發布：'+(row.plannedAt||'尚未規劃')+'\n\n';}
export async function repairIndex(binding,row){
 if(!row.creator)return {...row,indexWarning:'原片未提供創作者帳號，尚未建立創作者索引。'};
 const creator=await ensureCreator(binding,row.creator);
 const page=await invoke(binding,'fetch',{id:creator.url});
 const text=String(page.text||'');const heading='## Reel '+row.code;const start=text.indexOf(heading+'\n');
 const replacement=creatorSection(row);
 if(start<0)await invoke(binding,'update',{page_id:pageId(creator.url),command:'insert_content',content:replacement});
 else{const remainder=text.slice(start);const end=remainder.search(/\n## |\n<\/content>/);const old=end<0?remainder.trimEnd():remainder.slice(0,end).trimEnd();if(old!==replacement.trimEnd())await invoke(binding,'update',{page_id:pageId(creator.url),command:'update_content',content_updates:[{old_str:old,new_str:replacement.trimEnd()}]});}
 await invoke(binding,'update',{page_id:pageId(row.url),command:'update_properties',properties:{'創作者':[creator.url],'索引狀態':'已完成'}});
 return {...row,creatorUrl:creator.url,indexState:'已完成'};
}
export function cleanRecord(input) {
  if (!input || typeof input.code!=='string' || !/^[A-Za-z0-9_-]{3,45}$/.test(input.code) ||
      typeof input.title!=='string' || !input.title.trim() || input.title.length>140 ||
      input.originalUrl!=='https://www.instagram.com/reel/'+input.code+'/' ||
      !Array.isArray(input.segments) || !input.segments.length || input.segments.length>240 ||
      input.segments.some(row=>!row || ['zh','en'].some(k=>typeof row[k]!=='string'||!row[k].trim()||row[k].length>4000))) throw new AppError('請確認原影片連結、研究標題與中英逐字稿。');
  if(input.creator && !/^@[a-z0-9._]{1,30}$/.test(input.creator))throw new AppError('創作者帳號格式不正確。');
  const metrics={};for(const name of ['views','saves','likes','comments']){const n=input[name];metrics[name]=Number.isSafeInteger(n)&&n>=0?n:null;}
  return {...metrics,creator:input.creator||'',speakerFormat:['solo','dialogue','uncertain'].includes(input.speakerFormat)?input.speakerFormat:'uncertain',topic:typeof input.topic==='string'?input.topic.slice(0,90):'',code:input.code,title:input.title.trim(),originalUrl:input.originalUrl,segments:input.segments.map(({zh,en})=>({zh:zh.trim(),en:en.trim()}))};
}
function fenced(text,language='') { const max = Math.max(2,...Array.from(text.matchAll(/`+/g),x=>x[0].length)); const fence='`'.repeat(max+1); return fence+language+'\n'+text+'\n'+fence; }
export function pageContent(record) {
  return ['## 原影片連結',record.originalUrl,'## 完整中文口白',fenced(record.segments.map(x=>x.zh).join('\n\n')),
    '## 英文口白',fenced(record.segments.map(x=>x.en).join('\n\n')),
    '## 說話形式',formatLabel(record.speakerFormat)+'（模型估計）','## 腳本最佳化指令｜待 ChatGPT 核讀',fenced(researchPrompt(record)),'## 核對說明','由瀏覽器內 Whisper、Marian 與 OpenCC 產生。轉錄與翻譯可能有誤，引用前請對照原片。',
    '## 雙語資料｜供研究工作台讀取',fenced(JSON.stringify(record.segments),'json')].join('\n\n');
}
const writes = new Map();
export async function saveRecord(binding,record,user) {
  const key=user+':'+record.code;
  if (writes.has(key)) throw new AppError('這支影片正在同步，請稍後重新整理。',409);
  const operation=(async()=>{
    const [existing] = await listRecords(binding,record.code);
    if(existing){try{return {...await repairIndex(binding,existing),duplicate:true};}catch(error){return {...existing,duplicate:true,indexWarning:error.message};}}
    const props={'影片':record.title,'素材識別碼':'ig:'+record.code,'原影片連結':record.originalUrl,'date:研究日期:start':today(),'階段':'雙語就緒','轉錄方式':'瀏覽器內 Whisper / Marian / OpenCC','創作者帳號':record.creator,'說話形式':formatLabel(record.speakerFormat),'搜尋主題':record.topic,'索引狀態':'待補齊'};
    for(const [key,name] of Object.entries({views:'觀看量',saves:'收藏數',likes:'按讚數',comments:'留言數'}))if(record[key]!==null)props[name]=record[key];
    const result=await invoke(binding,'create',{parent:{data_source_id:destination.source},pages:[{properties:props,content:pageContent(record)}]});
    const page=result.pages?.[0];
    if(!page||!validNotionUrl(page.url))throw new AppError('Notion 尚未確認寫入結果，請重新整理清單確認，勿重複送出。',502);
    const base={url:canonicalNotionUrl(page.url),title:record.title,code:record.code,originalUrl:record.originalUrl,date:today(),creator:record.creator};
    try{const [stored]=await listRecords(binding,record.code);return await repairIndex(binding,stored||base);}
    catch(error){return {...base,indexWarning:'逐字稿已儲存；創作者索引尚未完成：'+error.message};}
  })();
  writes.set(key,operation);
  try { return await operation; } finally { writes.delete(key); }
}
export async function readRecord(binding,code) {
  const [row]=await listRecords(binding,code);
  if (!row) throw new AppError('研究庫找不到這支影片。',404);
  const page=await invoke(binding,'fetch',{id:row.url});
  if (page.truncated) throw new AppError('Notion 內容未完整讀取，請開啟原頁查看。',502);
  const section=String(page.text||'').split('## 雙語資料｜供研究工作台讀取')[1]||'';
  const data=section.match(/`{3,}json\s*\n([^]*?)\n`{3,}/)?.[1];
  let segments; try { segments=JSON.parse(data); } catch { throw new AppError('這筆紀錄沒有可讀取的雙語資料，請開啟 Notion 原頁查看。',422); }
  return {...row,...cleanRecord({...row,segments,speakerFormat:({'單人口播':'solo','多人說話':'dialogue'})[row.speakerLabel]||'uncertain'})};
}

export async function savePlan(binding,input){
 if(!input||!/^[A-Za-z0-9_-]{3,45}$/.test(input.code||''))throw new AppError('請選擇研究影片。');
 const [row]=await listRecords(binding,input.code);if(!row)throw new AppError('找不到研究紀錄。',404);
 const workCode=String(input.workCode||'').trim();
 if(workCode&&!/^CIG-\d{4,6}$/.test(workCode))throw new AppError('請選擇既有 CIG 作品編號。');
 const planned=input.plannedAt;
 if(planned && (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:00\+08:00$/.test(planned)||(!Number.isFinite(Date.parse(planned))||new Date(Date.parse(planned)+8*3600000).toISOString().slice(0,16)!==planned.slice(0,16))))throw new AppError('請填寫有效的台北時間。');
 const scripts=workCode?await listScripts(binding):[];const script=scripts.find(x=>x.workCode===workCode);
 if(workCode&&!script)throw new AppError('找不到指定的 CIG 腳本。',404);
 const properties={'對應腳本':script?[script.url]:[],'date:預計發布:start':planned||null,'date:預計發布:is_datetime':planned?1:0};
 // The explicit save action changes the research plan. Existing IG publication dates/statuses are read-only here.
 await invoke(binding,'update',{page_id:pageId(row.url),command:'update_properties',properties});
 const updated={...row,scriptUrl:script?.url||'',plannedAt:planned||'',script};
 try{return await repairIndex(binding,updated);}catch(error){return {...updated,indexWarning:error.message};}
}
