import { createLocalTranscriber } from "./local-transcription.js";

const transcribe = createLocalTranscriber();
let queue = Promise.resolve();
self.onmessage = ({data:{id,audio,mode}}) => {
  queue = queue.then(()=>run(id,audio,mode));
};
async function run(id,audio,mode) {
  try {
    if (mode==="speech-format") {
      const {inspectSpeechFormat} = await import("./speaker-filter.js");
      self.postMessage({id,format:await inspectSpeechFormat(audio)});
      return;
    }
    const segments = await transcribe(audio,progress=>self.postMessage({id,progress}));
    self.postMessage({id,segments});
  } catch (error) {
    const detail = mode==="speech-format" ? "無法完成說話者辨識，請重試或取消排除對談。" : error instanceof Error && /[\u3400-\u9fff]/.test(error.message) ? error.message :
      "無法在此裝置載入或執行模型。請保持網路連線並重試，或改用電腦。";
    self.postMessage({id,error:detail});
  }
}
