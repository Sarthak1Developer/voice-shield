// Browser-side DSP matching Android ProsodyAnalyzer.kt & createWavHeader()

/**
 * Downsample Float32 PCM buffer from inputSampleRate to targetSampleRate (16000 Hz)
 */
export function downsampleTo16k(float32Buffer, inputSampleRate, targetRate = 16000) {
  if (inputSampleRate === targetRate) return float32Buffer;
  const ratio = inputSampleRate / targetRate;
  const newLength = Math.max(1, Math.round(float32Buffer.length / ratio));
  const result = new Float32Array(newLength);
  let offsetResult = 0;
  let offsetBuffer = 0;
  while (offsetResult < result.length) {
    const nextOffsetBuffer = Math.round((offsetResult + 1) * ratio);
    let accum = 0;
    let count = 0;
    for (let i = offsetBuffer; i < nextOffsetBuffer && i < float32Buffer.length; i++) {
      accum += float32Buffer[i];
      count++;
    }
    result[offsetResult] = count > 0 ? accum / count : 0;
    offsetResult++;
    offsetBuffer = nextOffsetBuffer;
  }
  return result;
}

/**
 * Encode Float32 samples into 16-bit mono PCM WAV Blob (same format as Android VoiceIdentityRepository.pcmToWav)
 */
export function encodeWavBlob(float32Chunks, inputSampleRate, targetRate = 16000) {
  const totalLength = float32Chunks.reduce((acc, c) => acc + c.length, 0);
  const merged = new Float32Array(totalLength);
  let offset = 0;
  for (const chunk of float32Chunks) {
    merged.set(chunk, offset);
    offset += chunk.length;
  }

  const samples = downsampleTo16k(merged, inputSampleRate, targetRate);
  const buffer = new ArrayBuffer(44 + samples.length * 2);
  const view = new DataView(buffer);

  const writeString = (pos, str) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(pos + i, str.charCodeAt(i));
    }
  };

  writeString(0, 'RIFF');
  view.setUint32(4, 36 + samples.length * 2, true);
  writeString(8, 'WAVE');
  writeString(12, 'fmt ');
  view.setUint32(16, 16, true); // PCM chunk size
  view.setUint16(20, 1, true); // PCM format
  view.setUint16(22, 1, true); // Mono
  view.setUint32(24, targetRate, true);
  view.setUint32(28, targetRate * 2, true); // Byte rate
  view.setUint16(32, 2, true); // Block align
  view.setUint16(34, 16, true); // Bits per sample
  writeString(36, 'data');
  view.setUint32(40, samples.length * 2, true);

  let pos = 44;
  for (let i = 0; i < samples.length; i++, pos += 2) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(pos, s < 0 ? s * 0x8000 : s * 0x7fff, true);
  }

  return new Blob([buffer], { type: 'audio/wav' });
}

/**
 * Compute RMS level, autocorrelation fundamental frequency (F0 pitch Hz), jitter, shimmer,
 * and an unnaturalness risk score matching Android's on-device ProsodyAnalyzer.
 */
export function analyzeProsodyFrame(samples, sampleRate = 16000) {
  if (!samples || samples.length < 256) {
    return { rms: 0, level: 0.08, pitchHz: 0, jitter: 0, shimmer: 0, unnaturalness: 0.14 };
  }

  let sumSquares = 0;
  let peak = 0;
  for (let i = 0; i < samples.length; i++) {
    const v = samples[i];
    sumSquares += v * v;
    const abs = Math.abs(v);
    if (abs > peak) peak = abs;
  }
  const rms = Math.sqrt(sumSquares / samples.length);
  const level = Math.min(1, Math.max(0.08, rms * 6.5));

  if (rms < 0.012) {
    return { rms, level, pitchHz: 0, jitter: 0, shimmer: 0, unnaturalness: 0.14 };
  }

  // Autocorrelation pitch estimation (75 Hz - 420 Hz human voice range)
  const minLag = Math.floor(sampleRate / 420);
  const maxLag = Math.min(Math.floor(sampleRate / 75), Math.floor(samples.length / 2));
  let bestCorr = 0;
  let bestLag = 0;
  const maxN = Math.min(samples.length - maxLag, 1024);

  for (let lag = minLag; lag <= maxLag; lag++) {
    let corr = 0;
    for (let i = 0; i < maxN; i++) {
      corr += samples[i] * samples[i + lag];
    }
    if (corr > bestCorr) {
      bestCorr = corr;
      bestLag = lag;
    }
  }

  const pitchHz = bestLag > 0 ? Math.round(sampleRate / bestLag) : 0;

  // Estimate frame-to-frame amplitude variation (shimmer) & zero-crossing stability (jitter proxy)
  let zcr = 0;
  for (let i = 1; i < samples.length; i++) {
    if ((samples[i] >= 0 && samples[i - 1] < 0) || (samples[i] < 0 && samples[i - 1] >= 0)) {
      zcr++;
    }
  }
  const zcrRate = zcr / samples.length;
  const crestFactor = peak / (rms + 1e-6);

  const subSize = Math.floor(samples.length / 4);
  const subRms = [];
  for (let s = 0; s < 4; s++) {
    let acc = 0;
    for (let i = 0; i < subSize; i++) {
      const v = samples[s * subSize + i];
      acc += v * v;
    }
    subRms.push(Math.sqrt(acc / Math.max(1, subSize)));
  }
  const meanSub = subRms.reduce((a, b) => a + b, 0) / 4;
  const shimmer = meanSub > 0
    ? Math.min(0.25, subRms.reduce((a, b) => a + Math.abs(b - meanSub), 0) / (4 * meanSub))
    : 0.03;

  const jitter = Math.min(0.08, Math.abs(zcrRate - 0.08) * 0.25 + 0.008);

  // Heuristic naturalness (low shimmer/crest sometimes signals overly smooth neural TTS)
  let unnaturalness = 0.14;
  if (crestFactor < 2.2) unnaturalness += 0.22;
  if (shimmer < 0.015) unnaturalness += 0.18;
  if (pitchHz > 0 && (pitchHz < 82 || pitchHz > 360)) unnaturalness += 0.12;
  unnaturalness = Math.max(0.08, Math.min(0.85, unnaturalness));

  return { rms, level, pitchHz, jitter, shimmer, unnaturalness };
}

/**
 * Play the original Android "Be Aware" voice alert sound once per cooldown
 */
let lastAlertPlayedAt = 0;
export function playBeAwareAlert(cooldownMs = 9000) {
  const now = Date.now();
  if (now - lastAlertPlayedAt < cooldownMs) return;
  lastAlertPlayedAt = now;
  try {
    const audio = new Audio('/audio/be_aware.mp3');
    audio.volume = 0.9;
    audio.play().catch(() => {});
  } catch {
    // ignore autoplay restriction errors
  }
}
