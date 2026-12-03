import { instagramVideo } from './instagram.mjs';
import { destination } from './destination.mjs';
import { AppError, cleanRecord, listRecords, readRecord, saveRecord } from './notion.mjs';
const responseJson=(data,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}});
export default {async fetch(request,env,ctx) {
  const url=new URL(request.url);
  if (url.pathname.startsWith('/api/')) {
    const user=request.headers.get('oai-authenticated-user-id');
    if (!user) return responseJson({error:'請先使用你的 ChatGPT 帳號登入。',signInPath:'/signin-with-chatgpt?return_to=%2F'},401);
    const binding=ctx?.props?.CONNECTORS;
    try {
      if (request.method==='GET' && url.pathname==='/api/config') return responseJson({destination:{title:destination.title,url:destination.url},transcription:'on-device'});
      if (request.method==='GET' && url.pathname==='/api/records') return responseJson({records:await listRecords(binding)});
      const code=url.searchParams.get('code');
      if (request.method==='GET' && ['/api/record','/api/media'].includes(url.pathname)) {
        if (!/^[A-Za-z0-9_-]{3,45}$/.test(code||'')) throw new AppError('請貼上有效的 Reel 連結。');
        if (url.pathname==='/api/record') return responseJson(await readRecord(binding,code));
        return await instagramVideo(code) || responseJson({error:'IG 目前未提供這支影片的公開影音。請附上同一支影片的 MP4 或 M4A，再重新送出。'},422);
      }
      if (request.method==='POST' && url.pathname==='/api/sync') {
        if (request.headers.get('Origin')!==url.origin) throw new AppError('請從卡洛斯研究室送出。',403);
        if (!request.headers.get('Content-Type')?.startsWith('application/json')) throw new AppError('請傳送 JSON。',415);
        if (Number(request.headers.get('Content-Length'))>1024*1024) throw new AppError('逐字稿過長。',413);
        const reader=request.body?.getReader(); if (!reader) throw new AppError('沒有逐字稿。');
        const chunks=[]; let length=0;
        for (;;) {const {done,value}=await reader.read();if(done)break;length+=value.length;if(length>1024*1024){await reader.cancel();throw new AppError('逐字稿過長。',413);}chunks.push(value);}
        const bytes=new Uint8Array(length);let at=0;for(const c of chunks){bytes.set(c,at);at+=c.length;}
        let input;try{input=JSON.parse(new TextDecoder().decode(bytes));}catch{throw new AppError('逐字稿格式不正確。');}
        return responseJson(await saveRecord(binding,cleanRecord(input),user));
      }
      return responseJson({error:'找不到此功能。'},404);
    } catch(error) { return responseJson({error:error instanceof AppError?error.message:'服務暫時無法完成操作，請稍後再試。',...(error instanceof AppError?error.details:{})},error instanceof AppError?error.status:502); }
  }
  const path=url.pathname==='/'?'/index.html':url.pathname;
  const asset=typeof ASSETS==='undefined'?null:ASSETS[path];
  if (!asset) return new Response('Not found',{status:404});
  return new Response(Uint8Array.from(atob(asset.data),c=>c.charCodeAt(0)),{headers:{'Content-Type':asset.type,'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'same-origin','X-Frame-Options':'DENY'}});
}};
