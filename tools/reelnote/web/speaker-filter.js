const windowSamples = 160000;
const strideSamples = 80000;
const voiceSampleLength = 40000;
const modelUrl = "https://huggingface.co/csukuangfj/sherpa-onnx-pyannote-segmentation-3-0/resolve/9403a6902bb58e3d5ae8c7e77c3422de279db2e0/model.int8.onnx";
const embeddingBase = "https://huggingface.co/onnx-community/wespeaker-voxceleb-resnet34-LM/resolve/6a61a1833ff2583aabeba044f5c8221f00b67ceb/";
const runtimePath = "https://cdn.jsdelivr.net/npm/onnxruntime-web@1.21.0/dist/";
let model;

function voiceCounts(scores,valid,spoken,offset) {
  const counts = [0,0,0];
  for (let frame=0; frame<valid; frame+=1) {
    let label = 0;
    const start = frame*7;
    for (let index=1; index<7; index+=1) {
      if (scores[start+index]>scores[start+label]) label = index;
    }
    if (label>=1 && label<=3) counts[label-1]+=1;
    if (label && scores[start+label]>-.8) spoken[offset+frame] = 1;
  }
  return counts.sort((a,b)=>b-a);
}

async function compareVoiceSamples(audio,spoken,embed,segmentationFoundChange) {
  const samples = [];
  for (let start=0; start+voiceSampleLength<=audio.length; start+=voiceSampleLength) {
    const activity = spoken.subarray(Math.floor(start/270),Math.floor((start+voiceSampleLength)/270));
    if (activity.reduce((count,value)=>count+value,0)>=activity.length*.48) samples.push(start);
  }
  if (samples.length<2) return segmentationFoundChange ? "uncertain" : "solo";
  const embeddings = [];
  const count = Math.min(18,samples.length);
  for (let i=0; i<count; i+=1) {
    const start = samples[Math.round(i*(samples.length-1)/(count-1))];
    embeddings.push(await embed(audio.subarray(start,start+voiceSampleLength)));
  }
  const similarity = embeddings.map(a=>embeddings.map(b=>a.reduce((sum,value,index)=>sum+value*b[index],0)));
  const hasCompanion = (sample,other)=>similarity[sample].some((score,index)=>
    index!==sample && score>=.42 && similarity[other][index]<.36);
  let separated = false;
  for (let first=0; first<count; first+=1) {
    for (let second=first+1; second<count; second+=1) {
      if (similarity[first][second]>=.30) continue;
      if (hasCompanion(first,second) && hasCompanion(second,first)) return "dialogue";
      separated = true;
    }
  }
  if (segmentationFoundChange && separated) return "dialogue";
  return separated ? "uncertain" : "solo";
}

export async function estimateSpeechFormat(audio,session,Tensor,embed) {
  let speech = false;
  let segmentationFoundChange = false;
  const window = new Float32Array(windowSamples);
  const spoken = new Uint8Array(Math.ceil(audio.length/270));
  for (let start=0; start<audio.length; start+=strideSamples) {
    const clip = audio.subarray(start,start+windowSamples);
    if (clip.length<16000) break;
    window.fill(0);
    window.set(clip);
    const input = new Tensor("float32",window,[1,1,windowSamples]);
    const result = await session.run({[session.inputNames[0]]:input});
    const output = result[session.outputNames[0]];
    if (!output || output.dims.at(-1)!==7) throw new Error("語音格式模型回傳無效。");
    const frames = Math.min(output.dims.at(-2),Math.floor(clip.length/270));
    const [main,other] = voiceCounts(output.data,frames,spoken,Math.floor(start/270));
    input.dispose?.();
    output.dispose?.();
    if (main>=145 && other>=145) {
      if (!embed) return "dialogue";
      segmentationFoundChange = true;
    }
    if (main>=40) speech = true;
    if (start+windowSamples>=audio.length) break;
  }
  if (!speech) return "uncertain";
  return embed ? compareVoiceSamples(audio,spoken,embed,segmentationFoundChange) : "solo";
}

export async function inspectSpeechFormat(audio) {
  model ??= Promise.all([
    import("https://cdn.jsdelivr.net/npm/onnxruntime-web@1.21.0/dist/ort.wasm.min.mjs"),
    import("https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.7.6/dist/transformers.min.js"),
    fetch(embeddingBase+"preprocessor_config.json").then(reply=>{
      if (!reply.ok) throw new Error("聲線模型設定無法讀取。");
      return reply.json();
    })
  ]).then(async ([ort,transformers,config])=>{
      ort.env.wasm.wasmPaths = runtimePath;
      ort.env.wasm.numThreads = 1;
      const options = {executionProviders:["wasm"]};
      const session = await ort.InferenceSession.create(modelUrl,options);
      try {
        const comparison = await ort.InferenceSession.create(embeddingBase+"onnx/model_uint8.onnx",options);
        const preprocess = new transformers.WeSpeakerFeatureExtractor(config);
        const embed = async samples=>{
          const {input_features:features} = await preprocess(samples);
          const input = new ort.Tensor("float32",features.data,features.dims);
          const result = await comparison.run({[comparison.inputNames[0]]:input});
          const output = result[comparison.outputNames[0]];
          const norm = Math.hypot(...output.data);
          if (!norm) throw new Error("未能比對聲線。");
          const normalized = Float32Array.from(output.data,value=>value/norm);
          output.dispose?.();
          input.dispose?.();
          features.dispose?.();
          return normalized;
        };
        return {session,Tensor:ort.Tensor,embed};
      } catch(error) {
        await session.release();
        throw error;
      }
    }).catch(error=>{ model = undefined; throw error; });
  const {session,Tensor,embed} = await model;
  return estimateSpeechFormat(audio,session,Tensor,embed);
}
