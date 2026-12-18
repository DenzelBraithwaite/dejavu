/// <reference lib="webworker" />

type ReverseAudioRequest = {
  channelBuffers: ArrayBuffer[];
  sampleRate: number;
};

type ReverseAudioResponse = {
  error?: string;
  waveBuffer?: ArrayBuffer;
};

const workerScope = self as DedicatedWorkerGlobalScope;

workerScope.addEventListener('message', (event: MessageEvent<ReverseAudioRequest>) => {
  try {
    const channels = event.data.channelBuffers.map((buffer) => new Float32Array(buffer));
    const waveBuffer = encodeReversedWave(channels, event.data.sampleRate);
    const response: ReverseAudioResponse = {
      waveBuffer
    };

    workerScope.postMessage(response, [waveBuffer]);
  } catch (error) {
    const response: ReverseAudioResponse = {
      error: error instanceof Error ? error.message : 'Audio reversal failed.'
    };

    workerScope.postMessage(response);
  }
});

function encodeReversedWave(channels: Float32Array[], sampleRate: number): ArrayBuffer {
  const channelCount = channels.length;
  const sampleCount = channels[0]?.length ?? 0;
  const bytesPerSample = 2;
  const blockAlignment = channelCount * bytesPerSample;
  const dataLength = sampleCount * blockAlignment;
  const wave = new ArrayBuffer(44 + dataLength);
  const view = new DataView(wave);
  let offset = 44;

  writeWaveText(view, 0, 'RIFF');
  view.setUint32(4, 36 + dataLength, true);
  writeWaveText(view, 8, 'WAVE');
  writeWaveText(view, 12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, channelCount, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * blockAlignment, true);
  view.setUint16(32, blockAlignment, true);
  view.setUint16(34, bytesPerSample * 8, true);
  writeWaveText(view, 36, 'data');
  view.setUint32(40, dataLength, true);

  for (let sampleIndex = sampleCount - 1; sampleIndex >= 0; sampleIndex -= 1) {
    for (let channelIndex = 0; channelIndex < channelCount; channelIndex += 1) {
      const sample = Math.max(-1, Math.min(1, channels[channelIndex][sampleIndex]));

      view.setInt16(
        offset,
        sample < 0 ? sample * 0x8000 : sample * 0x7fff,
        true
      );
      offset += bytesPerSample;
    }
  }

  return wave;
}

function writeWaveText(view: DataView, offset: number, value: string): void {
  for (let index = 0; index < value.length; index += 1) {
    view.setUint8(offset + index, value.charCodeAt(index));
  }
}

export {};
