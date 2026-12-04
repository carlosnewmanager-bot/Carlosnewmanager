const models = {
  speech:{id:"Xenova/whisper-base",revision:"64da57285918e20ea79ea5c88eed7197933abaa8"},
  toChinese:{id:"Xenova/opus-mt-en-zh",revision:"046f55aec303cdee3e0318604406d4df20f1e8ea"},
  toEnglish:{id:"Xenova/opus-mt-zh-en",revision:"39d480d52a9ea3065a1f117adfe4dbc55de10e6f"}
};
const loadLibraries = () => Promise.all([
  import("https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.7.6/dist/transformers.min.js"),
  import("https://cdn.jsdelivr.net/npm/opencc-js@1.0.5/dist/esm/cn2t.js")
]);
export const localAudioRate = 16000;
export const localAudioLimit = 240;

async function speechLanguage(recognize,audio,Tensor) {
  const generation = recognize.model.generation_config;
  const {input_features} = await recognize.processor(audio.subarray(0,30*localAudioRate));
  const decoder_input_ids = new Tensor("int64",[BigInt(generation.decoder_start_token_id)],[1,1]);
  const result = await recognize.model({input_features,decoder_input_ids,use_cache:false});
  const scores = result.logits.data;
  const [language] = Object.entries(generation.lang_to_id).reduce((best,candidate)=>
    scores[candidate[1]]>scores[best[1]] ? candidate : best);
  for (const tensor of Object.values(result)) tensor.dispose?.();
  input_features.dispose?.();
  return language.slice(2,-2);
}

function speechCues(chunks,duration,mandarin) {
  const cues = [];
  for (const {text,timestamp:[start,end]=[]} of chunks) {
    const original = text?.trim();
    if (!original || !Number.isFinite(start) || start<0 || start>=duration || /^\s*[\[(][^\])]+[\])]\s*$/.test(original)) continue;
    const until = Number.isFinite(end) && end>start ? Math.min(end,duration) : undefined;
    const previous = cues.at(-1);
    if (previous?.end && until && until-previous.start<=8 && start-previous.end<.5 && !/[.!?。！？]$/.test(previous.original)) {
      previous.end = until;
      previous.original += (mandarin ? "" : " ") + original;
    } else {
      cues.push({start,end:until,original});
    }
  }
  return cues;
}

export function createLocalTranscriber(load=loadLibraries,device="wasm") {
  let libraries;
  const sessions = new Map();

  async function getLibraries() {
    libraries ??= load().then(([transformers,opencc])=>{
      if (device === "wasm") {
        transformers.env.allowLocalModels = false;
        const wasm = transformers.env.backends.onnx.wasm;
        wasm.numThreads = 1;
        wasm.proxy = false;
      }
      return {pipeline:transformers.pipeline,Tensor:transformers.Tensor,toTraditional:opencc.Converter({from:"cn",to:"twp"})};
    }).catch(error=>{ libraries = undefined; throw error; });
    return libraries;
  }

  function session(kind,pipeline,task) {
    if (!sessions.has(kind)) {
      const model = models[kind];
      sessions.set(kind,pipeline(task,model.id,{revision:model.revision,device,dtype:"q8"})
        .catch(error=>{ sessions.delete(kind); throw error; }));
    }
    return sessions.get(kind);
  }

  return async function transcribe(audio,progress=()=>{}) {
    const duration = audio?.length / localAudioRate;
    if (!(audio instanceof Float32Array) || !duration || duration > localAudioLimit) {
      throw new Error("請選擇四分鐘以內的 MP4 或 M4A。");
    }
    if (!audio.some(level=>Math.abs(level)>.0005)) throw new Error("影片中未偵測到可用音訊。");
    progress("正在載入語音模型。首次使用需要下載模型。");
    const {pipeline,Tensor,toTraditional} = await getLibraries();
    const recognize = await session("speech",pipeline,"automatic-speech-recognition");
    progress("正在辨識口白。");
    const language = await speechLanguage(recognize,audio,Tensor);
    const mandarin = language==="zh";
    const speech = await recognize(audio,{
      language,task:mandarin || language==="en" ? "transcribe" : "translate",
      return_timestamps:true,chunk_length_s:28,stride_length_s:4
    });
    const cues = speechCues(speech.chunks ?? [],duration,mandarin);
    if (!cues.length) throw new Error("未辨識到口白。請確認影片含有清晰語音。");
    const other = mandarin ? "toChinese" : "toEnglish";
    if (sessions.has(other)) {
      const previous = await sessions.get(other);
      await previous.dispose();
      sessions.delete(other);
    }
    progress("正在載入翻譯模型。首次使用需要下載模型。");
    const translate = await session(mandarin ? "toEnglish" : "toChinese",pipeline,"translation");
    progress(mandarin ? "正在翻譯英文。" : "正在翻譯繁體中文。");
    for (const cue of cues) {
      const tokens = Math.min(64,Math.max(18,Math.ceil(cue.original.length*(mandarin ? 2 : .33))));
      const [translated] = await translate(cue.original,{
        max_new_tokens:tokens,num_beams:1,no_repeat_ngram_size:3,repetition_penalty:1.1
      });
      const target = translated?.translation_text?.trim();
      if (!target) throw new Error("翻譯未能完整配對，請重試。");
      cue.en = mandarin ? target : cue.original;
      cue.zh = toTraditional(mandarin ? cue.original : target);
      delete cue.original;
    }
    return cues;
  };
}
