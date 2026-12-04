(() => {
  'use strict';
  const KEY = 'carlos.c01.role-transition.v1';
  const COURSE = 'carlos-c01-role-transition';
  const $ = (s) => document.querySelector(s);
  const esc = (s = '') => String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const field = (id,label,hint,placeholder='',type='textarea') => ({id,label,hint,placeholder,type});
  const STEPS = [
    {name:'整理工作',title:'先寫下，我會怎麼回應？',sub:'接續單元一、二｜選一件需要分工、協調或提供支持的工作。先留下自己的初步判斷。',fields:[
      field('title','這件工作是什麼？','用一個容易辨認的名稱，方便下次回來繼續。','例如：協調本週兩項交付工作','input'),
      field('situation','目前發生了什麼事？','記下工作背景、相關人員、已發生的事與遇到的困難。準主管可用合作經驗或月報案例。','誰提出什麼需求？目前已經完成什麼？'),
      field('requirements','工作要達成什麼？','成果、品質、交付期限，以及不能自行更動的要求。','需要交出什麼？何時使用？有哪些必要限制？'),
      field('firstResponse','如果現在要回應，我會怎麼做？','先自己寫一至三句。若覺得焦急或不耐，也可記下第一反應，之後再依事實檢查。','我會先＿＿，由我＿＿；請同仁＿＿。'),
      field('role','這個回應，已顧到哪些管理責任？','回想規劃、組織、領導與控制，指出已顧到與仍缺少的動作。','我已顧到＿＿；還需要補上＿＿。')
    ]},
    {name:'情報活動',title:'先弄清楚，需要決定什麼。',sub:'對應單元三｜辨認問題，蒐集並釐清會影響判斷的資訊。',fields:[
      field('decision','這次需要我決定什麼？','把困難描述，改寫成具體需要作出的決定。','例如：哪些部分需要我協調？同仁可以繼續完成什麼？'),
      field('known','目前有哪些已知事實？','區分親自確認的資訊、他人的說法與自己的推測。','已確認＿＿；對方表示＿＿；我的推測是＿＿。'),
      field('unknown','哪些關鍵資訊還需要確認？','優先列出可能改變做法的資訊，例如任務經驗、目前工作量與所需支援，不必查完所有事情。','我需要向誰確認什麼？確認前，哪些決定應暫緩？')
    ],ai:'intelligence',response:'aiInfo',review:field('infoReview','看過 AI 回覆後，我要補問或修正什麼？','自行確認 AI 是否把推測當事實；不確定就標示待確認。','我要先確認＿＿；AI 提到的＿＿尚無依據，暫不採用。')},
    {name:'設計活動',title:'除了原來的做法，還有哪些安排？',sub:'對應單元三｜從分工、支援與工作安排，形成不同的處理方案。',fields:[
      field('optionA','方案一：我原先想到的安排','說清楚誰做什麼、需要哪些支援；可修正原先回應。','由＿＿處理＿＿；需要＿＿支援；前提是＿＿。'),
      field('optionB','方案二：另一個可考慮的安排','可以改變分工、取得支援，或在同意後調整工作順序、範圍與期限。','另一種做法是＿＿；需要＿＿；尚待確認＿＿。'),
      field('conditions','兩個方案各自需要什麼條件？','確認執行者的任務經驗、能力與工作量。尚未取得的人力、資訊或同意，請標示待確認。','方案一需要＿＿；方案二需要＿＿；仍待確認＿＿。')
    ],ai:'design',response:'aiDesign',review:field('designReview','我會保留或修改哪些方案？','AI 提出的做法可以採用一部分，也可以不採用；請說明理由。','我保留＿＿，因為＿＿；不採用＿＿，因為＿＿。')},
    {name:'選擇活動',title:'用相同標準比較，說明選擇理由。',sub:'對應單元三｜選擇目前條件下較合適的方案；資訊不足時，可以先確認再決定。',fields:[
      field('compareRequirements','符合要求嗎？','兩個方案同樣對照成果、品質、期限與權限要求。','方案一＿＿；方案二＿＿；未符合或待確認的要求是＿＿。'),
      field('compareConditions','實際做得到嗎？','比較這項任務的經驗、能力、目前工作量，以及資訊、時間與必要支援。','方案一的承接條件是＿＿；方案二是＿＿；仍缺少＿＿。'),
      field('compareImpact','投入與影響能接受嗎？','比較需要的人力、時間、其他工作受到的影響與風險。','方案一需投入＿＿，影響＿＿；方案二需投入＿＿，影響＿＿。'),
      field('choice','目前我選擇什麼？為什麼？','由自己決定。若沒有方案符合必要要求，就重新設計或提出協調；資訊不足時可先確認。','我選擇＿＿，依據是＿＿；需要留意＿＿。')
    ],ai:'choice',response:'aiChoice',review:field('choiceReview','比較 AI 的意見後，我保留或調整什麼？','指出一項有根據的調整，或說明維持原判斷的理由。','我採用／不採用＿＿，因為＿＿；仍需確認＿＿。')},
    {name:'形成安排',title:'把選擇，寫成彼此能執行的安排。',sub:'整合管理責任與決策判斷｜把同一件工作接下去，不另開一份作業。',fields:[
      field('result','成果與交付時間','說清楚要交出什麼、做到什麼程度、何時完成。','需要完成＿＿，符合＿＿，於＿＿交付。'),
      field('division','彼此分工與工作銜接','先聽同仁的做法，再約定誰做什麼、可自行決定的範圍，以及交接對象。','我負責＿＿；同仁負責＿＿；可自行決定＿＿；交接方式是＿＿。'),
      field('support','需要提供或取得的支援','寫明必要資訊、指導、資源或協調及提供者；也想想如何說明共同目標、支持同仁投入。','由＿＿提供＿＿；需要在＿＿前確認＿＿。'),
      field('checkpoint','何時確認？發生什麼情況就調整？','約定何時對照目標、品質標準與期限檢查；列出需要提早回報或調整的情況。','於＿＿確認＿＿；若＿＿，由＿＿提出，並調整＿＿。'),
      field('finalReason','我為什麼這樣安排？','回到工作要求、執行條件與投入影響，說明自己的判斷。','根據＿＿，我選擇＿＿；相較原先做法，我調整了＿＿。')
    ],ai:'arrangement',response:'aiFinal',review:field('nextUse','下次遇到類似情況，我會先做什麼？','用一句話，寫下可以帶回工作的一個動作。','下次同仁來求助時，我會先＿＿。')}
  ];
  const AI_FIELDS = {aiInfo:'情報活動 AI 回覆',aiDesign:'設計活動 AI 回覆',aiChoice:'選擇活動 AI 回覆',aiFinal:'工作安排 AI 檢查回覆'};
  const ALL_FIELDS = STEPS.flatMap(s => [...s.fields, ...(s.review ? [s.review] : [])]);
  const IDS = new Set([...ALL_FIELDS.map(f => f.id),...Object.keys(AI_FIELDS)]);
  const CHECKS = ['成果、品質與期限清楚。','彼此分工、權限與交接方式清楚。','必要支援已安排，或標示待確認。','選擇理由有目前資訊支持。','確認時間、檢查標準與調整情況清楚。'];
  let saveTimer, toastTimer, storageFailed=false, storageConflict=false;
  function id(){return globalThis.crypto?.randomUUID?.() || `draft-${Date.now()}-${Math.random().toString(36).slice(2)}`;}
  function blank(){return {id:id(),values:{},checks:[],step:0,updatedAt:new Date().toISOString()};}
  function validDraft(d){return d && typeof d==='object' && d.values && typeof d.values==='object' && !Array.isArray(d.values) && Object.entries(d.values).every(([k,v])=>IDS.has(k)&&typeof v==='string') && (!d.checks || (Array.isArray(d.checks)&&d.checks.every(v=>typeof v==='boolean')));}
  function normalize(d){return {id:id(),values:{...d.values},checks:(d.checks||[]).slice(0,5),step:Number.isInteger(d.step)?Math.max(0,Math.min(4,d.step)):0,updatedAt:typeof d.updatedAt==='string'?d.updatedAt:new Date().toISOString()};}
  let state={version:1,course:COURSE,drafts:[blank()],activeId:null};
  try {const s=JSON.parse(localStorage.getItem(KEY)||'null');if(s?.version===1 && s.course===COURSE && Array.isArray(s.drafts) && s.drafts.length && s.drafts.every(validDraft)){const ids=new Set();state={version:1,course:COURSE,drafts:s.drafts.map(d=>{const n=normalize(d);n.id=typeof d.id==='string'&&!ids.has(d.id)?d.id:n.id;ids.add(n.id);return n;}),activeId:s.activeId};}}
  catch {storageFailed=true;}
  if(!state.drafts.some(d=>d.id===state.activeId))state.activeId=state.drafts[0].id;
  const current=()=>state.drafts.find(d=>d.id===state.activeId);
  const val=k=>current().values[k]?.trim()||'';
  const v=k=>val(k)||'〔尚未填寫，請先追問，勿自行補充〕';
  function toast(s){$('#toast').textContent=s;$('#toast').classList.add('visible');clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('#toast').classList.remove('visible'),4500);}
  function persist(){clearTimeout(saveTimer);if(storageConflict){$('#save-state').textContent='另一分頁已更新，已暫停自動儲存。請先下載本頁備份，再重新載入。';$('#save-state').classList.add('error');return;}try{localStorage.setItem(KEY,JSON.stringify(state));storageFailed=false;$('#save-state').classList.remove('error');$('#save-state').textContent='已儲存在此瀏覽器 · '+new Date().toLocaleTimeString('zh-TW',{hour:'2-digit',minute:'2-digit'});}catch{storageFailed=true;$('#save-state').textContent='無法自動儲存，請立即下載備份；目前填答仍留在本頁。';$('#save-state').classList.add('error');}}
  function changed(){current().updatedAt=new Date().toISOString();$('#save-state').textContent='儲存中…';clearTimeout(saveTimer);saveTimer=setTimeout(persist,350);updateProgress();updateDraftOptions();refreshPrompt();}
  function updateDraftOptions(){const select=$('#draft-select');select.replaceChildren(...state.drafts.map((d,i)=>{const o=document.createElement('option');o.value=d.id;o.textContent=d.values.title||`未命名工作 ${i+1}`;return o;}));select.value=state.activeId;}
  function updateProgress(){const count=STEPS.filter(s=>s.fields.some(f=>val(f.id))).length;$('#progress-label').textContent=`已填寫 ${count} / 5 個階段`;$('#progress').value=count;document.querySelectorAll('.step-button').forEach((b,i)=>b.classList.toggle('filled',STEPS[i].fields.some(f=>val(f.id))));}
  function fieldHTML(f){return `<div class="field"><label for="f-${f.id}">${esc(f.label)}</label><p class="hint" id="hint-${f.id}">${esc(f.hint)}</p>${f.type==='input'?`<input id="f-${f.id}" data-field="${f.id}" value="${esc(current().values[f.id]||'')}" placeholder="${esc(f.placeholder)}" aria-describedby="hint-${f.id}" autocomplete="off">`:`<textarea id="f-${f.id}" data-field="${f.id}" placeholder="${esc(f.placeholder)}" aria-describedby="hint-${f.id}" rows="4">${esc(current().values[f.id]||'')}</textarea>`}</div>`;}
  function sharedContext(){return `【工作背景】\n工作：${v('title')}\n情境：${v('situation')}\n成果與必要要求：${v('requirements')}\n我的初步回應：${v('firstResponse')}\n管理責任檢查：${v('role')}\n\n【目前掌握】\n需要決定：${v('decision')}\n已知資訊：${v('known')}\n待確認資訊：${v('unknown')}\n我的查證與修正：${v('infoReview')}`;}
  function optionsContext(){return `【方案草稿】\n方案一：${v('optionA')}\n方案二：${v('optionB')}\n成立條件：${v('conditions')}\n我的方案修訂：${v('designReview')}`;}
  function comparisonContext(){return `【我的比較與選擇】\n工作要求：${v('compareRequirements')}\n執行條件：${v('compareConditions')}\n投入與影響：${v('compareImpact')}\n目前選擇與理由：${v('choice')}\n比較後的修正：${v('choiceReview')}`;}
  const RULES='請擔任管理思考的協作夥伴，協助我運用情報、設計與選擇三項決策活動。只根據我提供的資料；區分已知、假設與待確認。先釐清事實，不把我的焦急或推測當作員工動機。不因年資較長，就認定熟悉這項任務或有時間承接；確認任務經驗、能力、目前工作量與支援。不替未取得的權限、資源或承諾背書，不自行延後必要期限。尚未填寫不等於沒有問題，重要資料缺少時請先提問。最後由我查證並作決定。';
  function prompt(type){const context=sharedContext();const request={
    intelligence:'請先協助情報活動：\n1. 用一句話整理目前需要作出的決定。\n2. 分列已知事實、我的推測、仍待確認資訊，避免把第一反應當成事實。\n3. 提出最多三個最可能改變選擇的關鍵問題，說明為何要問、應向誰確認；依情境考慮任務經驗、目前工作量、權限與支援。\n這一輪先釐清問題，不要直接替我選方案。',
    design:'請協助設計活動：根據已知要求，檢查我的方案；若尚缺第二個方案，提出一個不同且具體的候選安排。從分工、必要支援、工作順序或經同意的範圍與期限調整思考。請以方案一／方案二呈現：誰做什麼、需要哪些支援、成立條件、待確認事項。條件不足的方案須標示為候選，不視為已可執行；這一輪先不要替我選擇。',
    choice:'請協助選擇活動：用相同面向比較兩方案，表格列為「符合要求嗎」「實際做得到嗎」「投入與影響能接受嗎」，欄為方案一、方案二、依據或待確認事項。這三個面向是本課練習工具，不是賽門原始的固定三項標準。\n比較成果、品質、期限與權限；這項任務的經驗、能力、目前工作量與支援；投入、風險及對其他工作的影響。檢查我的選擇理由是否受目前資訊支持。若沒有方案符合必要要求，請指出應補查、重新設計或協調什麼，不要只選相對較好的方案。我會自行決定採用或不採用哪些建議。',
    arrangement:'請檢查我寫的工作安排，逐項指出清楚之處與需要補充之處：成果品質與期限、彼此分工及可決定範圍、工作交接、必要支援、選擇理由、對照標準的確認時間與調整條件。也留意是否說清共同目標，提供適合同仁任務經驗與工作量的支持。請用「原內容／可能缺口／建議追問」呈現，不新增未獲同意的承諾或工作條件。最後提出最多三項優先修訂建議；不要直接把推測補成定案。'
  }[type];
    let s=RULES+'\n\n'+context;
    if(type!=='intelligence')s+='\n\n'+optionsContext();
    if(type==='choice'||type==='arrangement')s+='\n\n'+comparisonContext();
    if(type==='arrangement')s+=`\n\n【我寫的工作安排】\n成果與時間：${v('result')}\n分工與交接：${v('division')}\n必要支援：${v('support')}\n確認與調整：${v('checkpoint')}\n安排理由：${v('finalReason')}`;
    return s+'\n\n'+request;
  }
  function refreshPrompt(){const el=$('#prompt');if(el){const start=el.scrollTop;el.value=prompt(STEPS[current().step].ai);el.scrollTop=start;}}
  function aiHTML(s){return `<section class="ai-box" aria-label="AI 協作提示詞"><div class="ai-heading"><h3>${s.ai==='arrangement'?'需要時，請 AI 再檢查安排（選用）':'帶著自己的想法，與 AI 對照'}</h3><span class="tag">複製 → 貼上 → 判讀 → 修訂</span></div><p>下方會帶入目前填答，可先檢查再複製。AI 回覆可貼回作為紀錄，之後請把自己確認採用的內容填回上方，下一階段會沿用；AI 回覆本身不會自動當成事實。</p><label class="fine" for="prompt">本階段提示詞（隨填答更新）</label><textarea id="prompt" class="prompt-preview" readonly rows="9"></textarea><div class="ai-actions"><button id="copy-prompt" class="button primary">複製本階段提示詞</button><div class="ai-links"><a href="https://chatgpt.com/" target="_blank" rel="noopener noreferrer">ChatGPT ↗</a><a href="https://gemini.google.com/" target="_blank" rel="noopener noreferrer">Gemini ↗</a><a href="https://claude.ai/" target="_blank" rel="noopener noreferrer">Claude ↗</a></div></div><p>請自行選用 AI 工具；本頁不需 AI 金鑰。工具的帳號、額度與資料規則依各服務而定。</p><div class="response">${fieldHTML(field(s.response,'貼回 AI 回覆（選填）','可保留完整回覆，也可以只記下需要討論的部分。','將 AI 的回覆貼在這裡，方便自己回看。'))}</div></section>`;}
  function render(focus=false){const n=current().step,s=STEPS[n];updateDraftOptions();$('#steps').innerHTML=STEPS.map((step,i)=>`<button class="step-button" data-step="${i}" ${i===n?'aria-current="step"':''}><span class="step-number">${String(i+1).padStart(2,'0')}</span><strong>${step.name}</strong></button>`).join('');
    let extra=n===0?'<div class="notice"><b>尚未開始帶人，也能練習。</b><p>選一件曾參與、需要與人合作的工作，想像自己負責協調；或使用課內新增的虛構月報情境。</p><button id="load-case" class="button small secondary">另開一份月報案例練習</button></div>':'';
    if(n===0)extra+='<div class="role-grid"><div><b>規劃</b>設定目標，安排達成目標的行動。</div><div><b>組織</b>安排工作與資源，明確權責及合作方式。</div><div><b>領導</b>透過溝通、影響與激勵，朝共同目標努力。</div><div><b>控制</b>依目標建立標準，比較實際表現，必要時修正。</div></div><div class="notice"><b>先察覺第一反應，再確認事實。</b><p>覺得焦急或不耐時，先留意自己的反應，避免急著接手或責備。直覺可以是起點，接著仍要檢查判斷依據。</p></div>';
    if(n===1)extra='<div class="notice">資訊、時間與思考能力有限時，先找可能改變判斷的關鍵資訊，不必等所有事情都查清楚。資訊不足時，可以回頭確認。</div>';
    if(n===2)extra='<div class="notice"><b>分工要看這項任務的條件。</b><p>資深不等於熟悉每個任務。先聽同仁的做法，確認任務經驗、目前工作量與所需支援，再約定責任與可自行決定的範圍。</p><p>可以組合不同做法；涉及範圍、期限或權限的調整，請標示需要誰同意。</p></div>';
    if(n===3)extra='<div class="notice"><p>以下三個比較面向是本課的練習工具，不是賽門原始的固定三項標準。</p><p>資訊不足，就補充確認；沒有符合必要要求的方案，就重新設計或提出協調。</p></div>';
    $('#step-content').innerHTML=`<div class="stage-heading"><div><p class="eyebrow">${s.name}</p><h2 id="stage-title" tabindex="-1">${s.title}</h2></div><span class="stage-index" aria-hidden="true">${String(n+1).padStart(2,'0')}</span></div><p class="stage-sub">${s.sub}</p>${extra}<div class="fields">${s.fields.map(fieldHTML).join('')}</div>${s.ai?aiHTML(s):''}${s.review?`<div class="response">${fieldHTML(s.review)}</div>`:''}${n===4?`<section class="completion"><h3>完成前，用五個問題自查</h3><p>勾選代表自己的檢查紀錄，並非系統認定已完成。尚未確認的部分請留在安排裡。</p><ul class="check-list">${CHECKS.map((t,i)=>`<li><label><input type="checkbox" data-check="${i}" ${current().checks[i]?'checked':''}>${t}</label></li>`).join('')}</ul></section><button id="show-report" class="button secondary response">展開我的完整練習紀錄</button><div id="report-view" hidden></div>`:''}`;
    $('#prev').disabled=n===0;$('#next').textContent=n===4?'前往保存成果 ↓':'下一階段 →';
    updateProgress();refreshPrompt();if(storageFailed){$('#save-state').textContent='無法讀取或儲存草稿，請下載備份保留本頁內容。';$('#save-state').classList.add('error');}
    if(focus)$('#stage-title').focus({preventScroll:true});
  }
  async function copy(text){try{if(!navigator.clipboard?.writeText)throw Error();await navigator.clipboard.writeText(text);toast('已複製，請貼到自己選用的 AI 工具。');}catch{const t=$('#prompt');if(t){t.focus();t.select();try{if(document.execCommand('copy')){toast('已複製提示詞。');return;}}catch{}toast('無法自動複製，提示詞已選取，請按 Ctrl+C／⌘C，或長按複製。');}}}
  function reportHTML(){const d=current();return `<article class="report"><h2>${esc(d.values.title||'我的工作安排')}</h2><p>主管角色轉換｜個人練習紀錄<br>由學員自行填寫與確認；空白表示尚未填寫。</p>${STEPS.map(s=>`<h3>${s.name}</h3><dl>${[...s.fields,...(s.review?[s.review]:[])].map(f=>`<dt>${esc(f.label)}</dt><dd>${esc(d.values[f.id]||'〔尚未填寫〕')}</dd>`).join('')}${s.response?`<dt>${esc(AI_FIELDS[s.response])}（參考紀錄）</dt><dd>${esc(d.values[s.response]||'〔未記錄〕')}</dd>`:''}</dl>`).join('')}<h3>自行檢查</h3><ul>${CHECKS.map((c,i)=>`<li>${d.checks[i]?'已勾選':'未勾選'}：${c}</li>`).join('')}</ul></article>`;}
  function markdown(){return `# ${val('title')||'我的工作安排'}\n\n卡洛斯｜主管角色轉換・個人練習紀錄\n\n`+STEPS.map(s=>`## ${s.name}\n\n`+[...s.fields,...(s.review?[s.review]:[])].map(f=>`### ${f.label}\n${val(f.id)||'〔尚未填寫〕'}\n`).join('\n')+(s.response?`\n### ${AI_FIELDS[s.response]}（參考紀錄）\n${val(s.response)||'〔未記錄〕'}\n`:'')).join('\n')+'\n## 自行檢查\n'+CHECKS.map((c,i)=>`- [${current().checks[i]?'x':' '}] ${c}`).join('\n');}
  function download(content,name,type){const blob=new Blob([content],{type});const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1500);toast('已送出下載，請確認瀏覽器的下載紀錄。');}
  function confirmAction(title,message,action){$('#dialog-title').textContent=title;$('#dialog-message').textContent=message;$('#dialog-confirm').onclick=()=>{$('#confirm-dialog').close();action();};$('#dialog-cancel').onclick=()=>$('#confirm-dialog').close();$('#confirm-dialog').showModal();}
  function addDraft(values={}){persist();const d=blank();d.values={...values};state.drafts.push(d);state.activeId=d.id;persist();render(true);}
  function go(n){current().step=n;persist();render(true);$('#workspace').scrollIntoView({behavior:'auto'});}
  $('#step-content').addEventListener('input',e=>{const k=e.target.dataset.field;if(!IDS.has(k))return;current().values[k]=e.target.value;changed();});
  $('#step-content').addEventListener('change',e=>{if(e.target.dataset.check!==undefined){current().checks[Number(e.target.dataset.check)]=e.target.checked;changed();}});
  $('#step-content').addEventListener('click',e=>{const b=e.target.closest('button');if(!b)return;if(b.id==='copy-prompt')copy($('#prompt').value);if(b.id==='load-case'){addDraft({title:'課內月報案例練習',situation:'我是剛上任的洛斯課長，仍需處理部分客戶工作。小林熟悉部門業務，但第一次彙整部門月報。週四下午三點，小林已完成大部分初稿；有兩份資料數字對不起來，他已請同仁確認，其中一位尚未回覆，因此來求助。',requirements:'已提供上月範例。週四下午交初稿；週五中午前由我確認後提交，供週五下午主管會議使用。我週四下班前另有客戶報價需要完成。資料差異仍需查證。'});toast('已另開月報案例；原本的練習仍保留。');}if(b.id==='show-report'){const el=$('#report-view');el.hidden=!el.hidden;if(!el.hidden)el.innerHTML=reportHTML();b.textContent=el.hidden?'展開我的完整練習紀錄':'收起完整練習紀錄';}});
  $('#steps').addEventListener('click',e=>{const b=e.target.closest('[data-step]');if(b)go(Number(b.dataset.step));});
  $('#prev').addEventListener('click',()=>go(Math.max(0,current().step-1)));
  $('#next').addEventListener('click',()=>{if(current().step<4)go(current().step+1);else{persist();$('#save-tools').scrollIntoView();toast('請檢查尚未確認的內容，再下載保存自己的成果。');}});
  $('#new-draft').addEventListener('click',()=>addDraft());
  $('#draft-select').addEventListener('change',e=>{persist();state.activeId=e.target.value;persist();render();});
  $('#backup').addEventListener('click',()=>{persist();download(JSON.stringify({...state,exportedAt:new Date().toISOString()},null,2),'卡洛斯_主管角色轉換_續寫備份.json','application/json;charset=utf-8');});
  $('#restore').addEventListener('click',()=>$('#import-file').click());
  $('#import-file').addEventListener('change',async e=>{const f=e.target.files[0];e.target.value='';if(!f)return;try{if(f.size>5*1024*1024)throw Error('備份超過 5 MB，請確認檔案。');const s=JSON.parse(await f.text());if(s?.course!==COURSE||s.version!==1||!Array.isArray(s.drafts)||!s.drafts.length||!s.drafts.every(validDraft))throw Error('這不是本課可讀取的續寫備份，原有作答未變更。');confirmAction('匯入續寫備份',`將新增 ${s.drafts.length} 件練習，保留目前作答；重複匯入會新增副本。`,()=>{const imported=s.drafts.map(normalize);state.drafts.push(...imported);state.activeId=imported[0].id;persist();render();toast('備份已匯入，原有練習仍保留。');});}catch(err){toast(err instanceof SyntaxError?'檔案不是有效 JSON，原有作答未變更。':err.message);}});
  $('#markdown').addEventListener('click',()=>download(markdown(),'卡洛斯_主管角色轉換_練習紀錄.md','text/markdown;charset=utf-8'));
  $('#print').addEventListener('click',()=>{$('#print-report').innerHTML=reportHTML();window.print();});
  $('#delete-draft').addEventListener('click',()=>confirmAction('刪除目前這件練習？','請先下載備份。刪除後無法復原，其他練習仍會保留。',()=>{state.drafts=state.drafts.filter(d=>d.id!==state.activeId);if(!state.drafts.length)state.drafts=[blank()];state.activeId=state.drafts[0].id;persist();render();toast('已刪除該件練習。');}));
  window.addEventListener('pagehide',persist);
  window.addEventListener('beforeprint',()=>{$('#print-report').innerHTML=reportHTML();});
  window.addEventListener('storage',e=>{if(e.key===KEY){storageConflict=true;clearTimeout(saveTimer);persist();toast('另一分頁已更新，已暫停本頁自動儲存。請先下載本頁備份，再重新載入。');}});
  render();
})();
