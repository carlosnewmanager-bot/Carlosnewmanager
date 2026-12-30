/* Carlos C02 workbook V8. No network/API calls. */
'use strict';
(() => {
 const C = window.C02_CONFIG;
 if (!C) { document.querySelector('#step-content').textContent = '設定檔未載入，請保留完整assets資料夾再開啟index.html。'; return; }
 const KEY = 'carlos.c02.v221.workbook.v8';
 const SCHEMA = 'carlos.c02.workbook';
 const DATA_VERSION = 8;
 const LEGACY_KEYS = ['carlos.c02.v220.workbook.v7','carlos.c02.v219.workbook.v6','carlos.c02.v218.workbook.v5','carlos.c02.v216.workbook.v4','carlos.c02.v215.workbook.v3','carlos.c02.v214.workbook.v2','carlos.c02.v213.workbook.v1'];
 const STEPS = ['帶入回應', '複製提示詞', '完成一輪', '自己定稿', '保存帶走'];
 const FIELD_KEYS = ['class_context','latest_response','review_focus','self_context','final_response','decision_reason','ai_record'];
 const $ = s => document.querySelector(s);
 const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const uid = () => (window.crypto?.randomUUID ? crypto.randomUUID() : 'd-'+Date.now()+'-'+Math.random().toString(36).slice(2));
 const now = () => new Date().toISOString();
 const timeLabel = value => value && !Number.isNaN(Date.parse(value)) ? new Date(value).toLocaleString('zh-TW', {hour12:false}) : '尚無紀錄';
 let storageOK = true, saveError = '', lastSaved = '', toastTimer;
 function makeDraft(mode, name) { return {id:uid(),mode,name,createdAt:now(),updatedAt:now(),step:1,fields:Object.fromEntries(FIELD_KEYS.map(k=>[k,''])),aiStatus:'unrecorded',checks:[false,false,false],copyRecord:null,contextCopyRecord:null,activityHistory:[]}; }
 let state = {schema:SCHEMA,schema_version:DATA_VERSION,course_version:C.meta.version,activeMode:'class',activeIds:{},drafts:[],lastSavedAt:'',migratedLegacyIds:[]};
 function normalizeDraft(raw, imported = false) {
  if (!raw || !['class','self'].includes(raw.mode) || !raw.fields || typeof raw.fields!=='object' || Array.isArray(raw.fields)) throw new Error('草稿模式或欄位格式不符。');
  const draft = makeDraft(raw.mode, String(raw.name || (raw.mode==='class'?'課堂練習':'自己的情境')).slice(0,100)+(imported?'（匯入副本）':''));
  if (!imported && typeof raw.id==='string') draft.id=raw.id;
  const allowed = raw.mode==='class' ? ['class_context','latest_response','review_focus','final_response','decision_reason','ai_record'] : FIELD_KEYS.filter(k=>k!=='class_context');
  for (const key of allowed) { if (typeof raw.fields[key]==='string') { if(raw.fields[key].length>100000) throw new Error('單一欄位超過10萬字。'); draft.fields[key]=raw.fields[key]; } }
  draft.aiStatus=['completed','not_used','unrecorded'].includes(raw.aiStatus)?raw.aiStatus:'unrecorded';
  draft.checks=Array.isArray(raw.checks)?[0,1,2].map(i=>raw.checks[i]===true):[false,false,false];
  draft.step=Number.isInteger(raw.step)&&raw.step>=1&&raw.step<=5?raw.step:1;
  for(const key of ['copyRecord','contextCopyRecord']) if(raw[key] && ['clipboard','browser','manual'].includes(raw[key].method) && typeof raw[key].at==='string' && !Number.isNaN(Date.parse(raw[key].at))) draft[key]={method:raw[key].method,at:raw[key].at};
  if(raw.mode==='class' && !draft.fields.class_context.trim()) draft.copyRecord=null;
  if(typeof raw.createdAt==='string'&&!Number.isNaN(Date.parse(raw.createdAt))) draft.createdAt=raw.createdAt;
  if(typeof raw.updatedAt==='string'&&!Number.isNaN(Date.parse(raw.updatedAt))) draft.updatedAt=raw.updatedAt;
  if(raw.legacy && typeof raw.legacy==='object' && !Array.isArray(raw.legacy)) draft.legacy=JSON.parse(JSON.stringify(raw.legacy));
  if(Array.isArray(raw.activityHistory)) draft.activityHistory=JSON.parse(JSON.stringify(raw.activityHistory));
  draft.recordScopeChanged=raw.recordScopeChanged===true;
  return draft;
 }
 function legacyAllowed(raw) { return raw?.schema===SCHEMA && ({1:'V2.13 R9',2:'V2.14 R9',3:'V2.15 R9',4:'V2.16 R9',5:'V2.18 R9',6:'V2.19 R9',7:'V2.20 R9'})[raw.schema_version]===raw.course_version && Array.isArray(raw.drafts) && raw.drafts.length>0 && raw.drafts.length<=200; }
 function migrateDraft(raw, version, source) {
  const copy=normalizeDraft(raw,true);
  copy.name=String(raw.name||'前版草稿').slice(0,60)+'（'+version+'待核對）';
  if(raw.mode==='self'){copy.fields.self_context=[raw.fields.self_context||'',raw.fields.self_information?'【前版已知／解讀／待查】\n'+raw.fields.self_information:'',raw.fields.self_goal?'【前版想推進的結果】\n'+raw.fields.self_goal:'',raw.fields.self_limits?'【前版權限與限制】\n'+raw.fields.self_limits:''].filter(Boolean).join('\n\n');}
  if(typeof raw.fields.final_response==='string' && raw.fields.final_response.trim()) copy.fields.latest_response=raw.fields.final_response;
  copy.fields.final_response='';copy.fields.decision_reason='';copy.fields.ai_record='';
  copy.aiStatus='unrecorded';copy.checks=[false,false,false];copy.copyRecord=null;copy.contextCopyRecord=null;copy.step=1;
  copy.activityHistory=[];copy.recordScopeChanged=false;
  copy.legacy={course_version:version,source,imported_at:now(),original_draft:JSON.parse(JSON.stringify(raw))};
  return copy;
 }
 try {
  const stored=localStorage.getItem(KEY);
  if(stored) {
   const parsed=JSON.parse(stored);
   if(parsed.schema!==SCHEMA||parsed.schema_version!==DATA_VERSION||parsed.course_version!==C.meta.version||!Array.isArray(parsed.drafts)||parsed.drafts.length>200) throw new Error('儲存格式不符');
   state={...state,drafts:parsed.drafts.map(d=>normalizeDraft(d)),activeMode:parsed.activeMode==='self'?'self':'class',activeIds:parsed.activeIds||{},lastSavedAt:parsed.lastSavedAt||'',migratedLegacyIds:Array.isArray(parsed.migratedLegacyIds)?parsed.migratedLegacyIds.filter(x=>typeof x==='string'):[]};
   lastSaved=state.lastSavedAt;
  }
 } catch(e) { storageOK=false; saveError='目前無法讀取瀏覽器草稿，原儲存資料不會被覆寫。這次仍可填寫，請下載JSON保存。'; }
 for(const mode of ['class','self']) {
  if(!state.drafts.some(d=>d.mode===mode)) state.drafts.push(makeDraft(mode,mode==='class'?'課堂練習 1':'自己的情境 1'));
  if(!state.drafts.some(d=>d.id===state.activeIds[mode]&&d.mode===mode)) state.activeIds[mode]=state.drafts.find(d=>d.mode===mode).id;
 }
 const current=()=>state.drafts.find(d=>d.id===state.activeIds[state.activeMode]&&d.mode===state.activeMode);
 let legacySources=[];
 function migrationId(key,draft){return JSON.stringify([key,draft.id||'',draft.updatedAt||draft.createdAt||'',draft.name||'']);}
 function scanLegacy(){
  legacySources=[];
  for(const key of LEGACY_KEYS){try{const value=localStorage.getItem(key);if(!value)continue;const raw=JSON.parse(value);if(!legacyAllowed(raw))continue;const drafts=raw.drafts.filter(d=>!state.migratedLegacyIds.includes(migrationId(key,d)));if(drafts.length)legacySources.push({key,raw,drafts});}catch(e){/* Read-only discovery: old data is never removed or rewritten. */}}
 }
 function renderLegacyOffer(){
  scanLegacy();const count=legacySources.reduce((n,x)=>n+x.drafts.length,0);const area=$('#legacy-upgrade');area.hidden=count===0;
  if(count)area.innerHTML=`<strong>找到${count}份前版草稿。</strong><p>可帶成新版待核對副本；舊草稿及原始文字保留，原AI操作紀錄不會當成新版已完成。</p><button id="migrate-legacy" class="button secondary small">帶入前版草稿（原稿保留）</button>`;
 }
 function importLegacyLocal(){
  try{scanLegacy();const count=legacySources.reduce((n,x)=>n+x.drafts.length,0);if(count+state.drafts.length>200)throw new Error('草稿總數超過200份，請先下載備份。');const copies=[];const ids=[];for(const source of legacySources){for(const draft of source.drafts){copies.push(migrateDraft(draft,source.raw.course_version,source.key));ids.push(migrationId(source.key,draft));}}if(!copies.length){toast('沒有尚未帶入的前版草稿。');return;}state.drafts.push(...copies);state.migratedLegacyIds.push(...ids);state.activeMode=copies[0].mode;state.activeIds[copies[0].mode]=copies[0].id;persist();render();toast('已新增'+copies.length+'份待核對副本；前版原稿未改。');}catch(e){toast('未帶入，原稿保留：'+e.message);}
 }
 function legacyNotice(d){
  if(!d.legacy)return '';
  const raw=d.legacy.original_draft||{};const fields=raw.fields||{};
  const labels={class_context:'前版情境',latest_response:'前版帶入稿',fixed_answer:'前版目標題答覆（僅供回看）',final_response:'前版本人定稿',decision_reason:'前版採否理由',ai_record:'前版AI紀錄',self_context:'前版自用情境',self_information:'前版已知／解讀／待查',self_goal:'前版工作目標',self_limits:'前版限制'};
  return `<div class="notice"><strong>這是${esc(d.legacy.course_version)}帶入的待核對副本。</strong><p>文字保留，情境與稿件尚未對齊本版。請重新核對公司報表業績口徑、80／50萬進度、品質客訴時序與完整條件後繼續；前版AI紀錄不算本次操作。</p><details><summary>閱讀前版內容與紀錄</summary><div class="details-body">${Object.entries(fields).filter(([,v])=>typeof v==='string'&&v.trim()).map(([k,v])=>`<h4>${esc(labels[k]||k)}</h4><p class="legacy-text">${esc(v)}</p>`).join('')}<p>前版AI狀態：${esc(raw.aiStatus||'未記錄')}（歷史，非本版完成）</p><button id="download-legacy" class="button secondary small">下載此份前版原始紀錄</button></div></details></div>`;
 }
 function beforeFieldChange(key,value){
  const d=current();if(d.fields[key]===value)return;
  if(['class_context','latest_response','review_focus','self_context','self_information','self_goal','self_limits'].includes(key)){
   if(d.aiStatus==='completed'||d.copyRecord){d.activityHistory.push({at:now(),reason:'帶入內容已變更',aiStatus:d.aiStatus,fields:JSON.parse(JSON.stringify(d.fields)),copyRecord:d.copyRecord});d.recordScopeChanged=true;}
   d.copyRecord=null;d.aiStatus='unrecorded';d.checks=[false,false,false];
  }
 }
 function persist() {
  if(!storageOK) { updateSaveState(); return false; }
  const oldTime=state.lastSavedAt; state.lastSavedAt=now();
  try { localStorage.setItem(KEY,JSON.stringify(state)); lastSaved=state.lastSavedAt; updateSaveState(); return true; }
  catch(e) { state.lastSavedAt=oldTime; storageOK=false; saveError='瀏覽器未能保存這次變更；草稿暫留本頁，請立即下載JSON，勿只關閉頁面。'; updateSaveState(); return false; }
 }
 function updateSaveState() {
  $('#save-state').textContent=storageOK?(lastSaved?'已保存到此瀏覽器 · '+timeLabel(lastSaved):'尚無瀏覽器保存紀錄'):'未保存到瀏覽器｜請下載JSON';
  $('#storage-warning').hidden=storageOK;
  $('#storage-warning').textContent=saveError;
 }
 function touch(){current().updatedAt=now();persist();}
 function toast(message){clearTimeout(toastTimer);$('#toast').textContent=message;$('#toast').classList.add('show');toastTimer=setTimeout(()=>$('#toast').classList.remove('show'),4500);}
 function field(key,label,hint='',short=false) {
  return `<div class="field"><label for="${key}">${label}</label>${hint?`<p class="hint" id="${key}-hint">${hint}</p>`:''}<textarea maxlength="100000" id="${key}" data-field="${key}"${hint?` aria-describedby="${key}-hint"`:''}${short?' class="short"':''}>${esc(current().fields[key])}</textarea></div>`;
 }
 function questionReview(){
  if(state.activeMode==='class'){
   const groups=C.case.core_groups||[];
   return `<h4>課堂三組工作問題｜核對參照</h4><ul>${groups.map(q=>`<li><strong>${esc(q.label||q.title||q.question||q.name||'')}</strong><br>${esc(q.focus||q.check||q.summary||'')}</li>`).join('')}</ul><p>依自己貼入的完整情境核對：做法、目標與反映、客訴。三組合成同一稿，AI只追一個真缺口；不是再交三篇或另外補答目標題。</p>`;
  }
  const checks=C.personal_review_checks||['對方實際問了什麼？','哪些已答，哪些待查？','本人支持與後續是否可行？'];
  return `<h4>回到自己事件的問題</h4><ul>${checks.map(q=>`<li>${esc(q)}</li>`).join('')}</ul><p>只依自己的情境；不套課堂數字、公司期限、求償或保固條件。</p>`;
 }
 function toolDetails(){return `<details><summary>展開三個工具與有效回應標準</summary><div class="details-body">${C.theory.map(t=>`<div class="tool-card"><strong>${esc(t.title)}</strong><p>${esc(t.summary)}</p><small>${esc(t.attribution)}。${esc(t.limit)}</small></div>`).join('')}<h4>有效回應的檢查</h4><ul>${C.criteria.map(t=>`<li>${esc(t)}</li>`).join('')}</ul>${questionReview()}</div></details>`;}
 function list(items){return '<ul>'+items.map(v=>'<li>'+esc(v)+'</li>').join('')+'</ul>';}
 function caseDetails(){return `<div class="notice">公司以B2B為主，也有部分B2C；業績採公司報表確認的銷售金額，兩通路同口徑合計。先複製課堂情境，貼到下方「我提供的課堂情境」並核對。按鈕不會自動填入答案；若換自己的事件，請切換「我的情境」。</div><div class="actions"><button id="copy-context" class="button secondary">複製課堂情境</button><button id="context-select" class="button secondary">手動全選情境</button></div><p id="context-copy-feedback" class="hint" role="status">課堂情境卡可展開閱讀；實際送給AI的情境只取自本人欄位。</p><details id="case-details"><summary>閱讀完整課堂情境卡</summary><div class="details-body"><label for="context-card-preview">課堂情境卡（供複製，非本人已作答）</label><textarea id="context-card-preview" class="prompt-preview" readonly>${esc(C.case.context_card)}</textarea></div></details><div id="context-manual-copy" class="notice" hidden><p>情境卡已選取。請按Ctrl/Cmd+C或長按複製，再貼入下方情境欄並核對。</p><button id="context-manual-confirm" class="button secondary small">我已手動複製情境</button></div>`;}
 function selectContextCard(){ $('#case-details').open=true;const area=$('#context-card-preview');area.focus();area.select();area.setSelectionRange(0,area.value.length);$('#context-manual-copy').hidden=false;$('#context-copy-feedback').textContent='未確認自動複製；情境卡已選取，請手動複製並貼入下方欄位。'; }
 async function copyClassContext(){let method='';try{if(!navigator.clipboard?.writeText)throw new Error('unavailable');await navigator.clipboard.writeText(C.case.context_card);method='clipboard';}catch(e){try{$('#case-details').open=true;const area=$('#context-card-preview');area.focus();area.select();if(document.execCommand('copy'))method='browser';}catch(_){}}if(method){current().contextCopyRecord={method,at:now()};touch();$('#context-copy-feedback').textContent='已複製課堂情境；請本人貼入下方情境欄並核對，欄位沒有自動代填。';toast('已複製情境卡，請貼入並核對。');}else selectContextCard();}
 function aiLinks(){return `<div class="ai-links" aria-label="外部AI入口"><a href="https://chatgpt.com/" target="_blank" rel="noopener noreferrer">ChatGPT ↗</a><a href="https://gemini.google.com/app" target="_blank" rel="noopener noreferrer">Gemini ↗</a><a href="https://claude.ai/new" target="_blank" rel="noopener noreferrer">Claude ↗</a></div>`;}
 function composePrompt(draft=current()) {
  const fields=draft.fields;
  const template=draft.mode==='class'?C.course_prompt_template:C.personal_prompt_template;
  const text=template.replace(/\{\{([a-z_]+)\}\}/g,(_,key)=>fields[key]?.trim() || (key==='review_focus'?'（未指定，可忽略）':'（尚未提供，保留待確認）'));
  return text+(!template.includes('{{review_focus}}')&&fields.review_focus.trim()?'\n\n【我想優先核對的地方（選填）】\n'+fields.review_focus.trim():'');
 }
 function validToCopy(){const d=current();if(d.mode==='class'&&!d.fields.class_context.trim()){toast('請先貼入完整情境並核對；可使用「複製課堂情境」。');return false;}if(!d.fields.latest_response.trim()){toast('請先貼入自己的完整回應；尚未作答可照實填「未完成」。');return false;}if(d.mode==='self'&&!d.fields.self_context.trim()){toast('請先提供自己的情境與對方原話；記不清可標轉述。');return false;}return true;}
 function showManual(){const area=$('#prompt-preview');$('#manual-copy').hidden=false;area.focus();area.select();area.setSelectionRange(0,area.value.length);$('#copy-feedback').textContent='未確認自動複製。提示詞已選取，請按 Ctrl/Cmd+C，手機可長按全選複製。';}
 async function copyPrompt(){if(!validToCopy())return;const value=composePrompt();let method='';try{if(!navigator.clipboard?.writeText)throw new Error('unavailable');await navigator.clipboard.writeText(value);method='clipboard';}catch(e){try{const area=$('#prompt-preview');area.focus();area.select();if(document.execCommand('copy'))method='browser';}catch(_){}}
  if(method){current().copyRecord={method,at:now()};touch();$('#copy-feedback').textContent='已複製完整提示詞。請自行貼到外部AI新對話送出；本頁沒有傳送內容。';toast('已複製提示詞，尚未送至AI。');}else showManual();
 }
 function statusItems(d=current()) {
  const f=d.fields;const ai={unrecorded:'尚未記錄，不推定已操作',completed:'本人記錄：已實際完成一輪',not_used:'本人記錄：未使用AI／自行檢查'}[d.aiStatus];
  const rows=[];if(d.mode==='class')rows.push(['本人提供的完整情境',f.class_context.trim()?'已有貼入內容（需本人核對）':'尚未貼入']);rows.push(['自己的完整回應',f.latest_response.trim()?'已有內容（未評分）':'尚未填寫']);
  rows.push(['想核對點（選填）',f.review_focus.trim()?'已有選填內容':'未填，仍可完成演練'],['複製提示詞',d.copyRecord?(d.copyRecord.method==='manual'?'本人確認手動複製':'瀏覽器回報複製成功'):'尚無複製紀錄'],['AI操作',ai],['本人定稿',f.final_response.trim()?'已有填寫內容':'尚未填寫'],['一句採否理由',f.decision_reason.trim()?'已有填寫內容':'尚未填寫']);
  return rows;
 }
 function render(){
  const d=current();let step=d.step;
  $('#mode-class').setAttribute('aria-pressed',String(state.activeMode==='class'));$('#mode-self').setAttribute('aria-pressed',String(state.activeMode==='self'));
  $('#mode-notice').textContent=state.activeMode==='class'?'必要兩項：情境與全部條件、同一份最新完整回應。想核對點選填；工具與標準已提供。課堂與自用草稿分開保存。':'課後用自己的事件；不沿用課堂人物、數字、公司期限或求償條件。只核對此事件的事實、期限與權限；未知可寫「待確認」。';
  $('#draft-select').innerHTML=state.drafts.filter(x=>x.mode===state.activeMode).map(x=>`<option value="${esc(x.id)}"${x.id===d.id?' selected':''}>${esc(x.name)}</option>`).join('');
  $('#steps').innerHTML=STEPS.map((label,i)=>`<button class="step-button" data-step="${i+1}"${i+1===step?' aria-current="step"':''}><span class="step-number">${i+1}</span><strong>${label}</strong></button>`).join('');
  const subtitles=['沿用自己的稿，不貼示例當作本人答案。','先看預覽，再自行貼至外部AI新對話。','只完成一輪：AI問，我回答，再讀簡短回饋。','核對引句與建議，自己修回同一稿。','保存的是填答紀錄，並非能力或成效證明。'];
  let body=legacyNotice(d)+(d.recordScopeChanged?'<p class="notice">帶入內容已更動，先前對話僅供參考；本次AI操作狀態已重設，歷史仍保留在備份。</p>':'')+`<div class="stage-heading"><h2 tabindex="-1" id="stage-title">${STEPS[step-1]}</h2><span class="stage-index" aria-hidden="true">0${step}</span></div><p class="stage-sub">${subtitles[step-1]}</p>`;
  if(step===1){
   body+=state.activeMode==='class'?caseDetails():`<div class="notice">課後再換自己的情境。使用代稱；不確定可標「待確認」，原話記不清就標「我的轉述」。</div>`;
   body+=toolDetails();
   if(state.activeMode==='class')body+=`<div class="fields">${field('class_context','1. 情境與全部條件（必要）','使用上方「複製課堂情境」後貼入，核對三組原話、全部資料、待查與權限。提示詞只使用自己貼入的情境。')}${field('latest_response','2. 我的最新完整回應（必要）','貼入剛才整合後的同一份完整稿；已接首輪與兩個接話，不另交逐題實答。')}${field('review_focus','想請AI優先核對的地方（選填）','可留白，不影響複製或完成這一輪。',true)}</div>`;
   else body+=`<div class="fields">${field('self_context','1. 我的情境與全部條件（必要）','可整理：對象與原話、已知／自己的解讀／待查、想推進的結果、權限與限制。未知可標待確認，不套課堂角色。')}${field('latest_response','2. 我的最新完整回應（必要）','先自己寫，再讓AI檢查。')}${field('review_focus','想優先核對的地方（選填）','可留白，AI仍只找一個真實缺口。',true)}</div>`;
  }
  if(step===2)body+=`<div class="notice">預覽已帶入${d.mode==='class'?'本人貼入的完整情境與回應、工具及標準':'本人提供的完整情境與回應、工具及標準'}。不會自動送出，也不用填API金鑰。</div><label for="prompt-preview"><strong>完整提示詞預覽</strong></label><textarea id="prompt-preview" class="prompt-preview" readonly spellcheck="false">${esc(composePrompt())}</textarea><div class="actions"><button id="copy-prompt" class="button primary">複製完整提示詞</button><button id="manual-select" class="button secondary">手動全選複製</button></div><p id="copy-feedback" class="hint" role="status">請檢查自己的內容，複製後再選外部工具。</p><div id="manual-copy" class="notice" hidden><p>提示詞已選取。電腦按 Ctrl/Cmd+C；手機長按全選並複製。完成後可按下方自行記錄。</p><button id="manual-confirm" class="button secondary small">我已手動複製</button></div>${aiLinks()}<p class="fine">外部工具需網路與自己的可用帳號。請自己貼上並送出；開啟連結不代表已完成AI操作。</p>`;
  if(step===3)body+=`<div class="flow"><div><b>AI問一題</b>先核對情境、自己的判斷依據與對方觀點，只找一個真缺口；沒有缺口就反思，不硬挑錯。</div><div><b>我來回答</b>知道的照實說，待查的說下一步；等我回答再回饋。</div><div><b>讀短回饋</b>核對確實出現的原句、清楚處、待檢查處與一個方向。</div></div>${aiLinks()}<div class="notice">${d.mode==='class'?'課堂兩個接話已在第三次任務處理，本頁不重演兩輪。':''}支持已清楚就保留，依自己的情境決定適切說法，不必改成同一語氣。AI若補造動機、數字、權限或上級決定，請指出並回到已知條件。</div><div class="field"><label for="ai-status">這次AI操作的實際情況</label><select id="ai-status"><option value="unrecorded">尚未記錄</option><option value="completed">我已實際完成一輪AI問答</option><option value="not_used">我未使用AI／改用教材自查</option></select><p class="hint">由本人照實記錄；頁面無法驗證外部對話或能力達成。</p></div><details><summary>選填：保存AI實問、我的實答與回饋</summary><div class="details-body">${field('ai_record','本次對話紀錄（選填）','可留在原AI工具，不必來回貼整篇；只記實際發生的內容。')}</div></details>`;
  if(step===4)body+=`<details><summary>回看問題，再檢查自己的定稿</summary><div class="details-body">${questionReview()}</div></details><div class="checks" aria-label="定稿前自查">${C.criteria.map((v,i)=>`<label><input type="checkbox" data-check="${i}"${d.checks[i]?' checked':''}><span>${esc(v)}</span></label>`).join('')}</div><p class="hint">勾選只記錄自查，不是評分。已清楚的內容可保留；不必採用AI每項建議。</p><div class="actions"><button id="use-my-draft" class="button secondary small">帶入我的最新稿作修訂起點</button></div><div class="fields">${field('final_response','我自己完成的定稿','在同一件事上，說清一項適切支持與可行回覆；不把示例當本人表現。')}${field('decision_reason','一句採用／不採用／保留的理由','指出我接受或保留哪一點、為什麼。未使用AI可記教材自查的理由。',true)}</div>`;
  if(step===5)body+=`<ul class="status-list">${statusItems().map(([label,value])=>`<li><span>${esc(label)}</span><strong>${esc(value)}</strong></li>`).join('')}</ul><div class="notice">以上依本頁填寫與本人記錄顯示，不代表已通過評量、取得員工信任或改善工作績效。尚未做的部分保留未完成即可。</div><div class="field"><label for="draft-name">草稿名稱（選填）</label><input id="draft-name" value="${esc(d.name)}" maxlength="100"></div><div class="actions"><button id="save-now" class="button primary">保存到此瀏覽器</button><a class="button secondary" href="#save-tools">下載備份與閱讀文件 ↓</a></div><details><summary>看看這次的閱讀紀錄</summary><div class="report-preview">${esc(reportText())}</div></details>`;
  $('#step-content').innerHTML=body;
  if(step===3)$('#ai-status').value=d.aiStatus;
  $('#prev').disabled=step===1;$('#next').disabled=step===5;
  updateSaveState();renderLegacyOffer();
 }
 function changeStep(value){current().step=value;persist();render();$('#stage-title').focus({preventScroll:true});$('#workspace').scrollIntoView({behavior:'smooth',block:'start'});}
 function reportParts(d=current()) {
  const f=d.fields;const parts=[['模式',d.mode==='class'?'課堂案例':'我的情境'],['草稿',d.name],['版本',C.meta.version+' · 演練頁V8'],['匯出時間',new Date().toLocaleString('zh-TW',{hour12:false})]];
  if(d.mode==='class')parts.push(['我提供的情境與全部條件',f.class_context||'尚未貼入；未自動補入課堂事實']);
  else parts.push(['我的情境與全部條件',f.self_context||'尚未填寫']);
  parts.push(['我的最新完整回應',f.latest_response||'尚未填寫'],['想優先核對（選填）',f.review_focus||'未填'],['本次AI操作情況',statusItems(d).find(x=>x[0]==='AI操作')[1]],['本次AI對話紀錄（選填）',f.ai_record||'未在本頁保存；不推定是否操作'],['本人定稿',f.final_response||'尚未填寫'],['一句採否／保留理由',f.decision_reason||'尚未填寫']);
  if(d.legacy)parts.push(['前版遷移紀錄（不是本版完成證據）',JSON.stringify(d.legacy,null,2)]);
  if(d.activityHistory.length)parts.push(['帶入內容改動前的歷史（不是目前操作狀態）',JSON.stringify(d.activityHistory,null,2)]);
  return parts;
 }
 function reportText(){return reportParts().map(([h,t])=>h+'\n'+t).join('\n\n')+'\n\n本文件為本人填答與紀錄，不代表能力或工作成效已驗證。';}
 function reportMarkup(){return `<article class="reading"><h1>管理溝通｜我的演練紀錄</h1>${reportParts().map(([h,t])=>`<section><h3>${esc(h)}</h3><p>${esc(t)}</p></section>`).join('')}<hr><p>卡洛斯｜新手主管實戰管理。理論與提問協助檢查，填答不代表能力或工作成效已驗證；未知及未做部分照實保留。</p></article>`;}
 function download(name,body,type){const url=URL.createObjectURL(new Blob([body],{type}));const a=document.createElement('a');a.href=url;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),5000);}
 function fileName(suffix){return 'C02-'+(state.activeMode==='class'?'課堂':'自用')+'-'+new Date().toISOString().slice(0,10)+suffix;}
 function exportJSON(){persist();download('C02-全部草稿-續寫備份.json',JSON.stringify({schema:SCHEMA,schema_version:DATA_VERSION,course_version:C.meta.version,exported_at:now(),drafts:state.drafts},null,2),'application/json;charset=utf-8');toast('已交給瀏覽器下載JSON；請確認下載位置。');}
 async function importFile(file){if(!file)return;try{if(file.size>6*1024*1024)throw new Error('檔案超過6MB。');const raw=JSON.parse(await file.text());if(raw.schema!==SCHEMA||!Array.isArray(raw.drafts)||raw.drafts.length<1)throw new Error('不是C02演練頁續寫備份。');const native=raw.schema_version===DATA_VERSION&&raw.course_version===C.meta.version;const legacy=legacyAllowed(raw);if(!native&&!legacy)throw new Error('不支援此版本；原備份及本頁作答未變更。');if(raw.drafts.length+state.drafts.length>200)throw new Error('草稿總數超過200份。');const copies=raw.drafts.map(d=>native?normalizeDraft(d,true):migrateDraft(d,raw.course_version,'JSON備份'));state.drafts.push(...copies);const first=copies[0];state.activeMode=first.mode;state.activeIds[first.mode]=first.id;first.step=1;persist();render();toast(legacy?'已新增前版待核對副本，原文與歷史完整保留。':'已新增'+copies.length+'份匯入副本；原草稿保留。');}catch(e){toast('未匯入，原草稿未變更：'+e.message);}finally{$('#import-file').value='';}}
 $('#legacy-upgrade').addEventListener('click',e=>{if(e.target.closest('#migrate-legacy'))importLegacyLocal();});

 $('#steps').addEventListener('click',e=>{const b=e.target.closest('[data-step]');if(b)changeStep(Number(b.dataset.step));});
 for(const mode of ['class','self'])$('#mode-'+mode).addEventListener('click',()=>{state.activeMode=mode;current().step=1;persist();render();});
 $('#draft-select').addEventListener('change',e=>{state.activeIds[state.activeMode]=e.target.value;persist();render();});
 $('#new-draft').addEventListener('click',()=>{if(state.drafts.length>=200){toast('草稿上限200份，請先下載備份。');return;}const mode=state.activeMode;const count=state.drafts.filter(d=>d.mode===mode).length+1;const d=makeDraft(mode,(mode==='class'?'課堂練習 ':'自己的情境 ')+count);state.drafts.push(d);state.activeIds[mode]=d.id;persist();render();toast('已新增空白草稿，原稿保留。');});
 $('#prev').addEventListener('click',()=>changeStep(Math.max(1,current().step-1)));$('#next').addEventListener('click',()=>changeStep(Math.min(5,current().step+1)));
 $('#step-content').addEventListener('input',e=>{const key=e.target.dataset.field;if(key&&FIELD_KEYS.includes(key)){beforeFieldChange(key,e.target.value);current().fields[key]=e.target.value;touch();}if(e.target.id==='draft-name'){current().name=e.target.value||'未命名草稿';touch();const opt=$('#draft-select').selectedOptions[0];if(opt)opt.textContent=current().name;}});
 $('#step-content').addEventListener('change',e=>{if(e.target.id==='ai-status'){current().aiStatus=e.target.value;touch();}if(e.target.dataset.check!==undefined){current().checks[Number(e.target.dataset.check)]=e.target.checked;touch();}});
 $('#step-content').addEventListener('click',e=>{const id=e.target.closest('button')?.id;if(id==='copy-context')copyClassContext();if(id==='context-select')selectContextCard();if(id==='context-manual-confirm'){current().contextCopyRecord={method:'manual',at:now()};touch();$('#context-copy-feedback').textContent='已記錄本人確認手動複製情境；請貼入並核對，尚未送給AI。';toast('請把複製的情境貼入下方欄位。');}if(id==='copy-prompt')copyPrompt();if(id==='manual-select'){if(validToCopy())showManual();}if(id==='manual-confirm'){current().copyRecord={method:'manual',at:now()};touch();$('#copy-feedback').textContent='已記錄本人確認手動複製，尚未自動送出任何內容。';toast('已記錄手動複製；請自行貼至外部AI。');}if(id==='download-legacy' && current().legacy){download('C02-前版原始紀錄.json',JSON.stringify(current().legacy,null,2),'application/json;charset=utf-8');}if(id==='use-my-draft'){if(current().fields.final_response.trim()&&!confirm('以自己的帶入稿取代目前定稿欄？其他欄位保留。'))return;current().fields.final_response=current().fields.latest_response;touch();$('#final_response').value=current().fields.final_response;}if(id==='save-now'){const ok=persist();toast(ok?'已保存到此瀏覽器，建議另下載JSON備份。':'尚未保存到瀏覽器，請下載JSON。');}});
 $('#export-json').addEventListener('click',exportJSON);$('#import-json').addEventListener('click',()=>$('#import-file').click());$('#import-file').addEventListener('change',e=>importFile(e.target.files[0]));
 $('#reading').addEventListener('click',()=>{const css='body{max-width:850px;margin:35px auto;padding:0 24px;font:17px/1.8 system-ui,sans-serif;color:#18202d}h1,h3{color:#0f1e3a}section p{white-space:pre-wrap;overflow-wrap:anywhere}h3{margin:26px 0 8px}@media print{@page{size:A4;margin:18mm}body{margin:0;font-size:11pt}section{break-inside:avoid}}';download(fileName('-閱讀文件.html'),'<!doctype html><html lang="zh-Hant"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>管理溝通演練紀錄</title><style>'+css+'</style>'+reportMarkup()+'</html>','text/html;charset=utf-8');});
 $('#print').addEventListener('click',()=>{$('#print-report').innerHTML=reportMarkup();window.print();});
 // Pure prompt composer exposed for local functional QA; it never sends data.
 window.C02_WORKBOOK={composePrompt,exportSchema:SCHEMA,exportDataVersion:DATA_VERSION,storageKey:KEY};
 updateSaveState();persist();render();
})();
