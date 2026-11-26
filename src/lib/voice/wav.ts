import { maxWavBytes } from "./contracts";

const sampleRate = 16_000;
const tag = (view: DataView, offset: number, text: string) =>
  [...text].every((character, index) => view.getUint8(offset + index) === character.charCodeAt(0));

export function isVoiceWav(bytes: Uint8Array) {
  if (bytes.length < 46 || bytes.length > maxWavBytes || bytes.length % 2 !== 0) return false;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  return tag(view, 0, "RIFF") && view.getUint32(4, true) === bytes.length - 8
    && tag(view, 8, "WAVE") && tag(view, 12, "fmt ") && view.getUint32(16, true) === 16
    && view.getUint16(20, true) === 1 && view.getUint16(22, true) === 1
    && view.getUint32(24, true) === sampleRate && view.getUint32(28, true) === sampleRate * 2
    && view.getUint16(32, true) === 2 && view.getUint16(34, true) === 16
    && tag(view, 36, "data") && view.getUint32(40, true) === bytes.length - 44;
}

export function encodeVoiceWav(samples: Float32Array) {
  const wav = new ArrayBuffer(44 + samples.length * 2);
  const view = new DataView(wav);
  function putTag(offset: number, text: string) {
    for (let index = 0; index < text.length; index++) view.setUint8(offset + index, text.charCodeAt(index));
  }
  putTag(0, "RIFF");
  view.setUint32(4, wav.byteLength - 8, true);
  putTag(8, "WAVE");
  putTag(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  putTag(36, "data");
  view.setUint32(40, samples.length * 2, true);
  for (let index = 0; index < samples.length; index++) {
    const sample = Math.max(-1, Math.min(1, samples[index]));
    view.setInt16(44 + index * 2, sample < 0 ? sample * 32768 : sample * 32767, true);
  }
  return wav;
}

export async function convertRecording(blob: Blob) {
  const decoder = new AudioContext();
  try {
    const decoded = await decoder.decodeAudioData(await blob.arrayBuffer());
    const length = Math.min(Math.round(decoded.duration * sampleRate), (maxWavBytes - 44) / 2);
    const resampler = new OfflineAudioContext(1, length, sampleRate);
    const source = resampler.createBufferSource();
    source.buffer = decoded;
    source.connect(resampler.destination);
    source.start();
    const pcm = await resampler.startRendering();
    return new Blob([encodeVoiceWav(pcm.getChannelData(0))], { type: "audio/wav" });
  } finally {
    await decoder.close();
  }
}
