import { destination } from './destination.mjs';
const connector = 'asdk_app_69c18c28f1188191bf5b8445c4ab0a2e';
const actions = {fetch:'fetch',query:'query_data_sources',create:'notion_create_pages'};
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
const select = 'SELECT url, "影片", "素材識別碼", "原影片連結", "date:研究日期:start" FROM "'+destination.source+'"';
export async function listRecords(binding,code) {
  const result = await invoke(binding,'query',{data:{mode:'sql',data_source_urls:[destination.source],
    query:select+(code?' WHERE "素材識別碼" = ?':' ORDER BY createdTime DESC')+' LIMIT 40',params:code?['ig:'+code]:[]}});
  if (!Array.isArray(result.results)) throw new AppError('Notion 清單無法讀取。',502);
  return result.results.filter(row=>validNotionUrl(row.url)).map(row=>({url:canonicalNotionUrl(row.url),title:row['影片'],code:String(row['素材識別碼']||'').replace(/^ig:/,''),originalUrl:row['原影片連結'],date:row['date:研究日期:start']}));
}
export function cleanRecord(input) {
  if (!input || typeof input.code!=='string' || !/^[A-Za-z0-9_-]{3,45}$/.test(input.code) ||
      typeof input.title!=='string' || !input.title.trim() || input.title.length>140 ||
      input.originalUrl!=='https://www.instagram.com/reel/'+input.code+'/' ||
      !Array.isArray(input.segments) || !input.segments.length || input.segments.length>240 ||
      input.segments.some(row=>!row || ['zh','en'].some(k=>typeof row[k]!=='string'||!row[k].trim()||row[k].length>4000))) throw new AppError('請確認原影片連結、研究標題與中英逐字稿。');
  return {code:input.code,title:input.title.trim(),originalUrl:input.originalUrl,segments:input.segments.map(({zh,en})=>({zh:zh.trim(),en:en.trim()}))};
}
function fenced(text,language='') { const max = Math.max(2,...Array.from(text.matchAll(/`+/g),x=>x[0].length)); const fence='`'.repeat(max+1); return fence+language+'\n'+text+'\n'+fence; }
export function pageContent(record) {
  return ['## 原影片連結',record.originalUrl,'## 完整中文口白',fenced(record.segments.map(x=>x.zh).join('\n\n')),
    '## 英文口白',fenced(record.segments.map(x=>x.en).join('\n\n')),
    '## 核對說明','由瀏覽器內 Whisper、Marian 與 OpenCC 產生。轉錄與翻譯可能有誤，引用前請對照原片。',
    '## 雙語資料｜供研究工作台讀取',fenced(JSON.stringify(record.segments),'json')].join('\n\n');
}
const writes = new Map();
export async function saveRecord(binding,record,user) {
  const key=user+':'+record.code;
  if (writes.has(key)) throw new AppError('這支影片正在同步，請稍後重新整理。',409);
  const operation=(async()=>{
    const [existing] = await listRecords(binding,record.code);
    if (existing) return {...existing,duplicate:true};
    const date=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Taipei',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
    const result=await invoke(binding,'create',{parent:{data_source_id:destination.source},pages:[{properties:{
      '影片':record.title,'素材識別碼':'ig:'+record.code,'原影片連結':record.originalUrl,'date:研究日期:start':date,
      '階段':'雙語就緒','轉錄方式':'瀏覽器內 Whisper / Marian / OpenCC'},content:pageContent(record)}]});
    const page=result.pages?.[0];
    if (!page || !validNotionUrl(page.url)) throw new AppError('Notion 尚未確認寫入結果，請重新整理清單確認，勿重複送出。',502);
    return {url:page.url,title:record.title,code:record.code,originalUrl:record.originalUrl,date};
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
  return {...row,...cleanRecord({...row,segments})};
}
