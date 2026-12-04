import { localAudioLimit, localAudioRate } from "./local-transcription.js";

const jobs = new Map();
let worker;
let jobId = 0;
const Audio = () => window.AudioContext || window.webkitAudioContext;
const OfflineAudio = () => window.OfflineAudioContext || window.webkitOfflineAudioContext;
export function localTranscriptionSupported() {
  return Boolean(window.Worker && window.WebAssembly && Audio() && OfflineAudio());
}

export async function decodeForTranscription(file,maxSeconds) {
  if (file.size>70*1024*1024) throw new Error("影片太大，請先剪短或改用 M4A 音訊。");
  const Context = Audio();
  const Offline = OfflineAudio();
  if (!Context || !Offline) throw new Error("瀏覽器無法處理音軌，請改用 Safari、Chrome 或 Edge。");
  const context = new Context();
  let source;
  try { source = await context.decodeAudioData(await file.arrayBuffer()); }
  catch { throw new Error("瀏覽器無法讀取這個檔案的音軌。請改用 MP4 或 M4A。"); }
  finally { await context.close().catch(()=>{}); }
  if (source.duration>maxSeconds) throw new Error("音訊超過此模式長度上限，請先剪短再試。");
  if (!source.duration) throw new Error("此檔案沒有可辨識的音軌。");
  const mix = new Offline(1,Math.ceil(source.duration*localAudioRate),localAudioRate);
  const node = mix.createBufferSource();
  node.buffer = source;
  node.connect(mix.destination);
  node.start();
  return (await mix.startRendering()).getChannelData(0);
}

function resetWorker(message) {
  worker?.terminate();
  worker = undefined;
  for (const job of jobs.values()) {
    clearTimeout(job.timer);
    job.reject(new Error(message));
  }
  jobs.clear();
}

function getWorker() {
  if (worker) return worker;
  worker = new Worker(new URL("./local-transcription-worker.js",import.meta.url),{type:"module"});
  worker.onmessage = ({data:{id,progress,segments,format,error}})=>{
    const job = jobs.get(id);
    if (!job) return;
    if (progress) { job.progress(progress); return; }
    jobs.delete(id);
    clearTimeout(job.timer);
    if (error) job.reject(new Error(error));
    else job.resolve(format ?? segments);
    if(job.mode==="speech-format" && jobs.size===0){worker?.terminate();worker=undefined;}
  };
  worker.onerror = ()=>resetWorker("裝置轉錄工具無法啟動。請重新整理頁面或改用電腦。");
  return worker;
}

async function runLocalAudioJob(file,progress,mode) {
  if (!localTranscriptionSupported()) throw new Error("此瀏覽器不支援裝置轉錄，請更新 Safari 或使用 Chrome、Edge。");
  progress(mode==="speech-format" ? "正在辨識是否為多人對談…" : "正在讀取音軌。裝置轉錄支援四分鐘以內的影片。");
  if(mode==="speech-format" && jobs.size===0){worker?.terminate();worker=undefined;}
  const audio = await decodeForTranscription(file,localAudioLimit);
  const target = getWorker();
  const id = ++jobId;
  return new Promise((resolve,reject)=>{
    const timer = setTimeout(()=>resetWorker("裝置轉錄逾時。請讓頁面保持開啟，或改用較短的影片。"),8*60*1000);
    jobs.set(id,{resolve,reject,timer,progress,mode});
    try { target.postMessage({id,audio,mode},[audio.buffer]); }
    catch { resetWorker("無法送出音軌，請重新整理後重試。"); }
  });
}

export function transcribeOnDevice(file,progress) {
  return runLocalAudioJob(file,progress,"transcript");
}

export function speechFormatOnDevice(file,progress) {
  return runLocalAudioJob(file,progress,"speech-format");
}
