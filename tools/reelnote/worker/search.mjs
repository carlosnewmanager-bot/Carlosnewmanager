import { publicCreatorReels,publicReelDetails,publicTopicReels } from './instagram.mjs';
import { instagramLink,instagramProfileHandle } from '../web/batch.js';
import { AppError } from './notion.mjs';
export const rankingWeights={views:.50,saves:.22,likes:.15,comments:.13};
const metric=n=>Number.isSafeInteger(n)&&n>=0?n:null;
export function rankReels(items){
 const fields=Object.entries(rankingWeights);
 const peaks=Object.fromEntries(fields.map(([key])=>[key,Math.max(1,...items.map(x=>Math.log1p(metric(x[key])??0)))]));
 return items.map(item=>{let total=0,weight=0;for(const [key,w] of fields){const n=metric(item[key]);if(n===null)continue;weight+=w;total+=Math.log1p(n)/peaks[key]*w;}return {...item,rankScore:weight?total/weight:null};})
 .sort((a,b)=>(b.rankScore??-1)-(a.rankScore??-1)||(b.views??-1)-(a.views??-1));
}
export function parseSearchResults(html){
 const found=new Map();
 for(const [,attributes] of html.matchAll(/<a\b([^>]+)>/gi)){
  if(!/\bclass=["'][^"']*\bresult__a\b/.test(attributes))continue;
  const href=attributes.match(/\bhref=["']([^"']+)["']/i)?.[1];if(!href)continue;
  try{const url=new URL(href.replaceAll('&amp;','&'),'https://html.duckduckgo.com');const target=['duckduckgo.com','html.duckduckgo.com'].includes(url.hostname)&&url.pathname==='/l/'?url.searchParams.get('uddg'):url.href;const item=instagramLink(target||'');if(!item.url.includes('/reel/'))continue;found.set(item.code,{...item,expectedCreator:item.creator,creator:''});}catch{}
  if(found.size>=30)break;
 }
 return [...found.values()];
}
async function publicIndex(query,creator){
 const url=new URL('https://html.duckduckgo.com/html/');
 url.search=new URLSearchParams({q:creator?'site:instagram.com/'+creator+'/reel/':'site:instagram.com/reel/ "'+query.replaceAll('"','')+'"'});
 const response=await fetch(url,{redirect:'manual',signal:AbortSignal.timeout(8000),headers:{Accept:'text/html','Accept-Language':'en-US,en;q=0.8'}});
 if(response.status!==200)throw new Error('公開索引搜尋暫不可用（HTTP '+response.status+'）');
 return parseSearchResults((await response.text()).slice(0,1000000));
}
export async function searchReels(mode,raw,count){
 if(!['creator','keyword'].includes(mode)||!['10','20'].includes(String(count)))throw new AppError('請選擇創作者或關鍵字，以及10／20支。');
 const query=String(raw||'').trim().replace(/\s+/g,' ');
 if(!query||query.length>200)throw new AppError('請輸入關鍵字或完整創作者網址。');
 const handle=mode==='creator'?instagramProfileHandle(query):'';
 if(mode==='creator'&&!handle)throw new AppError('請貼上創作者的 IG 首頁或 Reels 網址。');
 if(mode==='keyword'&&query.length>90)throw new AppError('關鍵字限90字以內。');
 const results=await Promise.allSettled([mode==='creator'?publicCreatorReels(handle):publicTopicReels(query),publicIndex(query,handle)]);
 const warnings=results.flatMap((r,i)=>r.status==='rejected'?[(i?'公開索引':'IG 公開頁')+'：'+r.reason.message]:[]);
 const combined=new Map();for(const result of results)if(result.status==='fulfilled')for(const item of result.value){if(!combined.has(item.code))combined.set(item.code,item);}
 const candidates=[...combined.values()].slice(0,30);const iterator=candidates.values();const verified=[];const deadline=AbortSignal.timeout(10000);
 await Promise.all(Array.from({length:3},async()=>{for(const candidate of iterator){if(deadline.aborted)break;try{
  const details=await publicReelDetails(candidate.code,'reel',deadline);
  if(!details?.creator||(handle&&details.creator!=='@'+handle)||(candidate.expectedCreator&&details.creator!==candidate.expectedCreator))continue;
  verified.push({...candidate,title:details.title||candidate.title||'Reel '+candidate.code,creator:details.creator,...details.metrics});
 }catch{}}}));
 if(!verified.length)warnings.push('目前沒有找到可讀取的公開 Reel。可改貼單支連結；沒有用示例或歷史快照補結果。');
 return {items:rankReels(verified).slice(0,Number(count)),found:verified.length,requested:Number(count),warnings,provider:'IG 公開頁＋公開網頁索引',coverage:'只代表本次可讀到的候選；不是全站熱門排名。收藏等未公開數據留空。'};
}
