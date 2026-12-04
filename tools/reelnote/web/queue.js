export async function runQueue(items,services,{changed=()=>{},stopped=()=>false}={}){
  for(let i=0;i<items.length;i++){
    if(stopped())break;
    const item=items[i];
    if(!['pending','retry'].includes(item.state))continue;
    const progress=message=>{item.message=message;changed(item);};
    try{
      item.state='checking';changed(item);
      const existing=await services.existing(item);
      if(existing){Object.assign(item,existing,{state:'done',message:existing.indexWarning||'已讀取既有 Notion 紀錄'});changed(item);continue;}
      if(!item.segments?.length){
        item.state='fetching';progress('正在暫存公開影音…');
        let file;
        try{
          const media=await services.media(item);file=media.file;Object.assign(item,media.metadata);
          item.state='classifying';progress('正在辨識說話形式…');
          try{item.speakerFormat=await services.classify(file,progress);}catch(error){item.speakerFormat='uncertain';item.classificationError=error.message;}
          if(item.excludeDialogue&&item.speakerFormat!=='solo'){item.state='skipped';progress('略過：'+(item.speakerFormat==='dialogue'?'多人說話':'無法判定說話形式'));continue;}
          item.state='transcribing';changed(item);
          item.segments=await services.transcribe(file,progress);
          if(!item.segments?.length)throw new Error('未辨識到口白。');
        }finally{file=null;}
      }
      item.state='syncing';progress('正在同步 Notion…');
      const result=await services.sync(item);Object.assign(item,result,{state:'done',message:result.indexWarning||result.message||'逐字稿已同步；原片暫存已釋放'});
    }catch(error){item.state='error';item.message=error.message||'處理失敗';}
    changed(item);
  }
}
export function enqueueLinks(queue,items,options={}){
  let added=0;
  for(const item of items){if(queue.some(old=>old.code===item.code))continue;queue.push({...item,...options,originalUrl:'https://www.instagram.com/reel/'+item.code+'/',title:item.title||'Reel '+item.code,state:'pending',message:'等待處理'});added++;}
  return added;
}
