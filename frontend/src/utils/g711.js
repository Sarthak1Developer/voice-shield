// ITU-T G.711 mu-law codec — exact JS mirror of Android G711Codec.kt
// Enables real-time two-way voice audio between the Web/Emulator client
// and the original Android APK (whose VoipAudioStreamer streams ulaw audio_chunk frames over WSS).

const BIAS = 0x84; // 132
const CLIP = 32635;

/**
 * Convert 16-bit signed linear PCM sample (-32768..32767) to 8-bit G.711 mu-law byte.
 */
export function linearToUlaw(sample) {
  let s = Math.max(-32768, Math.min(32767, Math.round(sample)));
  const sign = s < 0 ? ((s = -s), 0x7f) : 0xff;
  if (s > CLIP) s = CLIP;
  s += BIAS;

  let exponent = 7;
  let expMask = 0x4000;
  while ((s & expMask) === 0 && exponent > 0) {
    exponent--;
    expMask >>= 1;
  }
  const mantissa = (s >> (exponent + 3)) & 0x0f;
  return (sign ^ ((exponent << 4) | mantissa)) & 0xff;
}

/**
 * Convert 8-bit G.711 mu-law byte back to 16-bit signed linear PCM sample.
 */
export function ulawToLinear(ulawByte) {
  const u = (~ulawByte) & 0xff;
  const sign = u & 0x80;
  const exponent = (u >> 4) & 0x07;
  const mantissa = u & 0x0f;
  let sample = ((mantissa << 3) + BIAS) << exponent;
  sample -= BIAS;
  return sign !== 0 ? -sample : sample;
}

function uint8ToBase64(bytes) {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

function base64ToUint8(base64) {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

/**
 * Downsample Float32 PCM from inputSampleRate to targetSampleRate (16000 Hz) and encode to G.711 mu-law base64.
 */
export function encodeFloat32ToUlawBase64(float32Samples, inputSampleRate, targetRate = 16000) {
  let pcm = float32Samples;
  if (inputSampleRate !== targetRate) {
    const ratio = inputSampleRate / targetRate;
    const outLen = Math.max(1, Math.round(float32Samples.length / ratio));
    pcm = new Float32Array(outLen);
    let outIdx = 0;
    let inIdx = 0;
    while (outIdx < outLen) {
      const nextIn = Math.round((outIdx + 1) * ratio);
      let acc = 0;
      let count = 0;
      for (let i = inIdx; i < nextIn && i < float32Samples.length; i++) {
        acc += float32Samples[i];
        count++;
      }
      pcm[outIdx] = count > 0 ? acc / count : 0;
      outIdx++;
      inIdx = nextIn;
    }
  }

  const ulaw = new Uint8Array(pcm.length);
  for (let i = 0; i < pcm.length; i++) {
    const clamped = Math.max(-1, Math.min(1, pcm[i]));
    const int16 = clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff;
    ulaw[i] = linearToUlaw(int16);
  }
  return uint8ToBase64(ulaw);
}

/**
 * Decode base64 G.711 mu-law (or raw 16-bit LE PCM) audio chunk to Float32Array for Web Audio playback.
 */
export function decodeAudioChunkToFloat32(base64Audio, codec = 'ulaw') {
  const bytes = base64ToUint8(base64Audio);
  if (codec === 'ulaw') {
    const out = new Float32Array(bytes.length);
    for (let i = 0; i < bytes.length; i++) {
      out[i] = ulawToLinear(bytes[i]) / 32768.0;
    }
    return out;
  }
  // Raw 16-bit little-endian PCM fallback
  const sampleCount = Math.floor(bytes.length / 2);
  const out = new Float32Array(sampleCount);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  for (let i = 0; i < sampleCount; i++) {
    out[i] = view.getInt16(i * 2, true) / 32768.0;
  }
  return out;
}
