import { writable } from 'svelte/store';
import { clamp } from '../helpers';
import { audioSettings, getAudioSettings } from '../stores/audio';

export type SceneAudio = {
  type?: string;
  music?: string | null;
  sound?: string;
  audioKind?: 'music' | 'sound';
  stopMusic?: boolean;
  audioId?: string;
  audioLayer?: number;
  audioLoop?: boolean;
  audioBoomerang?: boolean;
  audioVolume?: number;
  fadeInSeconds?: number;
  fadeOutSeconds?: number;
  audioRangeMode?: 'full' | 'partial';
  audioStartSeconds?: number;
  audioStopSeconds?: number;
  stopMusicIds?: string[];
  stopMusicLayers?: number[];
  stopSounds?: boolean;
};

type ActiveAudio = {
  element: HTMLAudioElement;
  id: string;
  layer: number;
  volume: number;
  fadeFrame: number | null;
  source: string;
  startSeconds: number;
  stopSeconds: number | null;
  shouldLoop: boolean;
  shouldBoomerang: boolean;
  direction: 'forward' | 'reverse';
  durationSeconds: number;
  boundaryInProgress: boolean;
  reversedSourceUrl: string;
  reversedSourcePromise: Promise<string> | null;
};

type TrackPlaybackSettings = {
  categoryVolume: number;
  createWhenDisabled: boolean;
  enabled: boolean;
};

const activeMusic = new Map<string, ActiveAudio>();
const activeSounds = new Map<string, ActiveAudio>();
const pendingPlayback = new Set<HTMLAudioElement>();
const unlockedAudioPool: HTMLAudioElement[] = [];
const unlockingAudio = new Set<HTMLAudioElement>();
const silentWaveData = 'data:audio/wav;base64,UklGRioAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQYAAACAgICAgA==';
const unlockedAudioPoolSize = 8;
export const storyAudioBlocked = writable(false);
let storyAudioPaused = false;

if (typeof window !== 'undefined') {
  audioSettings.subscribe((settings) => {
    for (const track of activeMusic.values()) {
      updateTrackSettings(track, settings.musicVolume, settings.musicEnabled);
    }

    for (const sound of activeSounds.values()) {
      updateTrackSettings(sound, settings.soundsVolume, settings.soundsEnabled);
    }
  });

  // A story scene can arrive after the click that advanced into it. When a
  // browser declines that delayed playback, retry on the player's next input.
  window.addEventListener('pointerdown', retryPendingPlayback);
  window.addEventListener('keydown', retryPendingPlayback);
}

export function applySceneAudio(sceneAudio: SceneAudio | SceneAudio[]): void {
  const cues = Array.isArray(sceneAudio) ? sceneAudio : [sceneAudio];

  for (const cue of cues) {
    const stopsLegacyMusic = cue.type === 'stop-music';
    const stopsSelectedMusic = cue.type === 'stop-audio' && cue.stopMusic !== false;

    if (cue.stopMusic || cue.music === null || stopsLegacyMusic || stopsSelectedMusic) {
      stopMusic(cue.stopMusicIds, cue.stopMusicLayers, cue.fadeOutSeconds ?? 0);
    }

    if (cue.stopSounds) {
      stopSounds(cue.fadeOutSeconds ?? 0);
    }

    if (cue.music) {
      playMusic(cue);
    }

    if (cue.sound) {
      playSound(cue);
    }
  }
}

// Prime browser media playback during the player's Play-button gesture so
// audio loaded after the asynchronous save response can begin immediately.
export function unlockAudioPlayback(): void {
  if (typeof window === 'undefined') {
    return;
  }

  retryPendingPlayback();

  // Safari and stricter desktop browsers can grant playback permission to the
  // media element that received the gesture instead of every future element.
  // Prime a small reusable pool now, then assign real scene sources later.
  const neededElements = Math.max(
    0,
    unlockedAudioPoolSize - unlockedAudioPool.length - unlockingAudio.size
  );

  for (let index = 0; index < neededElements; index += 1) {
    const unlocker = new Audio(silentWaveData);

    unlockingAudio.add(unlocker);
    unlockedAudioPool.push(unlocker);

    void unlocker.play().then(() => {
      unlockingAudio.delete(unlocker);

      // A real track may already have claimed this element while the silent
      // play promise was settling. Never pause an element after that handoff.
      if (unlocker.getAttribute('src') === silentWaveData) {
        unlocker.pause();
        unlocker.currentTime = 0;
      }
    }).catch(() => {
      unlockingAudio.delete(unlocker);

      const pooledIndex = unlockedAudioPool.indexOf(unlocker);

      if (pooledIndex >= 0) {
        unlockedAudioPool.splice(pooledIndex, 1);
      }

      // The pending-playback retry remains available on the next input.
    });
  }
}

// Retry the real pending tracks from a visible user action. This is the only
// standards-compliant fallback when a browser rejects delayed autoplay.
export function retryBlockedAudioPlayback(): void {
  retryPendingPlayback();
}

export function playMusic(cue: SceneAudio): void {
  if (typeof window === 'undefined' || !cue.music) {
    return;
  }

  const settings = getAudioSettings();
  playTrack(
    activeMusic,
    cue.music,
    cue,
    {
      categoryVolume: settings.musicVolume,
      createWhenDisabled: true,
      enabled: settings.musicEnabled
    }
  );
}

export function stopMusic(
  ids: string[] = [],
  layers: number[] = [],
  fadeOutSeconds = 0
): void {
  const hasFilter = ids.length > 0 || layers.length > 0;

  for (const [id, track] of activeMusic.entries()) {
    const selected = !hasFilter || ids.includes(id) || layers.includes(track.layer);

    if (selected) {
      fadeAndRelease(activeMusic, id, track, fadeOutSeconds);
    }
  }
}

export function playSound(cue: SceneAudio): void {
  if (typeof window === 'undefined' || !cue.sound) {
    return;
  }

  const settings = getAudioSettings();
  playTrack(
    activeSounds,
    cue.sound,
    cue,
    {
      categoryVolume: settings.soundsVolume,
      createWhenDisabled: false,
      enabled: settings.soundsEnabled
    }
  );
}

export function stopSounds(fadeOutSeconds = 0): void {
  for (const [id, sound] of activeSounds.entries()) {
    fadeAndRelease(activeSounds, id, sound, fadeOutSeconds);
  }
}

export function pauseStoryAudio(): void {
  storyAudioPaused = true;

  for (const track of [...activeMusic.values(), ...activeSounds.values()]) {
    track.element.pause();
  }
}

export function resumeStoryAudio(): void {
  const settings = getAudioSettings();

  storyAudioPaused = false;

  for (const track of activeMusic.values()) {
    if (settings.musicEnabled) {
      void safelyPlay(track.element);
    }
  }

  for (const sound of activeSounds.values()) {
    if (settings.soundsEnabled) {
      void safelyPlay(sound.element);
    }
  }
}

function playTrack(
  collection: Map<string, ActiveAudio>,
  source: string,
  cue: SceneAudio,
  settings: TrackPlaybackSettings
): void {
  const id = cue.audioId?.trim() || source;

  if ((!settings.enabled && !settings.createWhenDisabled) || collection.has(id)) {
    return;
  }

  const track = createTrack(source, id, cue);
  // Boundary handling is intentionally manual so full files and partial
  // segments follow the same reliable loop and boomerang path.
  track.element.loop = false;
  collection.set(id, track);
  configurePlaybackBoundaries(collection, track);

  if (track.shouldBoomerang) {
    track.reversedSourcePromise = createReversedAudioUrl(track.source);
  }

  scheduleNaturalFadeOut(track, cue.fadeOutSeconds ?? 0);
  prepareTrack(
    track,
    settings.categoryVolume,
    settings.enabled,
    cue.fadeInSeconds ?? 0
  );

  track.element.addEventListener('error', () => {
    releaseTrack(collection, id);
  }, { once: true });
}

function createTrack(source: string, id: string, cue: SceneAudio): ActiveAudio {
  const partialRange = cue.audioRangeMode === 'partial';
  const startSeconds = partialRange
    ? Math.max(0, Number(cue.audioStartSeconds ?? 0))
    : 0;
  const configuredStop = partialRange
    ? Number(cue.audioStopSeconds ?? 0)
    : 0;

  return {
    element: createPlaybackElement(source),
    id,
    layer: clamp(Math.round(Number(cue.audioLayer ?? 1)), 1, 10),
    volume: clamp(Number(cue.audioVolume ?? 1), 0, 1),
    fadeFrame: null,
    source,
    startSeconds,
    stopSeconds: configuredStop > startSeconds ? configuredStop : null,
    shouldLoop: Boolean(cue.audioLoop),
    shouldBoomerang: Boolean(cue.audioBoomerang),
    direction: 'forward',
    durationSeconds: 0,
    boundaryInProgress: false,
    reversedSourceUrl: '',
    reversedSourcePromise: null
  };
}

function createPlaybackElement(source: string): HTMLAudioElement {
  const element = unlockedAudioPool.pop() ?? new Audio();

  element.src = source;
  element.preload = 'auto';
  element.load();

  return element;
}

function configurePlaybackBoundaries(
  collection: Map<string, ActiveAudio>,
  track: ActiveAudio
): void {
  const synchronizeMetadata = (): void => {
    if (track.direction === 'forward' && Number.isFinite(track.element.duration)) {
      track.durationSeconds = track.element.duration;
    }

    seekToDirectionStart(track);
  };

  track.element.addEventListener('loadedmetadata', synchronizeMetadata);

  track.element.addEventListener('timeupdate', () => {
    const boundary = directionEndSeconds(track);

    if (!Number.isFinite(boundary)
      || track.element.currentTime < boundary - 0.025) {
      return;
    }

    void handlePlaybackBoundary(collection, track);
  });

  track.element.addEventListener('ended', () => {
    void handlePlaybackBoundary(collection, track);
  });
}

async function handlePlaybackBoundary(
  collection: Map<string, ActiveAudio>,
  track: ActiveAudio
): Promise<void> {
  if (track.boundaryInProgress || collection.get(track.id) !== track) {
    return;
  }

  track.boundaryInProgress = true;
  track.element.pause();

  if (track.shouldBoomerang && track.direction === 'forward') {
    const reversedSourceUrl = await track.reversedSourcePromise;

    if (collection.get(track.id) !== track) {
      return;
    }

    if (reversedSourceUrl) {
      track.reversedSourceUrl = reversedSourceUrl;
      await switchTrackDirection(track, 'reverse', reversedSourceUrl);
      track.boundaryInProgress = false;
      return;
    }
  }

  if (track.shouldBoomerang
    && track.direction === 'reverse'
    && track.shouldLoop) {
    await switchTrackDirection(track, 'forward', track.source);
    track.boundaryInProgress = false;
    return;
  }

  if (!track.shouldBoomerang && track.shouldLoop) {
    seekToDirectionStart(track);
    track.boundaryInProgress = false;
    await safelyPlay(track.element);
    return;
  }

  if (track.shouldBoomerang
    && track.direction === 'forward'
    && track.shouldLoop) {
    // If reverse decoding fails, preserve the author's loop instead of ending.
    seekToDirectionStart(track);
    track.boundaryInProgress = false;
    await safelyPlay(track.element);
    return;
  }

  releaseTrack(collection, track.id);
}

async function switchTrackDirection(
  track: ActiveAudio,
  direction: 'forward' | 'reverse',
  source: string
): Promise<void> {
  track.direction = direction;
  track.element.loop = false;
  track.element.src = source;
  track.element.load();

  await waitForMetadata(track.element);
  seekToDirectionStart(track);

  if (!storyAudioPaused) {
    await safelyPlay(track.element);
  }
}

function seekToDirectionStart(track: ActiveAudio): void {
  const start = directionStartSeconds(track);

  if (Number.isFinite(start)) {
    track.element.currentTime = Math.max(0, start);
  }
}

function directionStartSeconds(track: ActiveAudio): number {
  if (track.direction === 'forward') {
    return track.startSeconds;
  }

  return Math.max(0, track.durationSeconds - originalEndSeconds(track));
}

function directionEndSeconds(track: ActiveAudio): number {
  if (track.direction === 'forward') {
    return originalEndSeconds(track);
  }

  return Math.max(0, track.durationSeconds - track.startSeconds);
}

function originalEndSeconds(track: ActiveAudio): number {
  return track.stopSeconds ?? track.durationSeconds;
}

function waitForMetadata(element: HTMLAudioElement): Promise<void> {
  if (element.readyState >= HTMLMediaElement.HAVE_METADATA) {
    return Promise.resolve();
  }

  return new Promise((resolve) => {
    element.addEventListener('loadedmetadata', () => {
      resolve();
    }, { once: true });
  });
}

async function createReversedAudioUrl(source: string): Promise<string> {
  try {
    const response = await fetch(source);

    if (!response.ok) {
      return '';
    }

    const encodedAudio = await response.arrayBuffer();
    const AudioContextConstructor = window.AudioContext
      ?? (window as typeof window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;

    if (!AudioContextConstructor) {
      return '';
    }

    const context = new AudioContextConstructor();
    const decodedAudio = await context.decodeAudioData(encodedAudio.slice(0));
    const reversedAudio = reverseAudioBuffer(context, decodedAudio);
    const wave = encodeWaveFile(reversedAudio);

    await context.close();
    return URL.createObjectURL(new Blob([wave], { type: 'audio/wav' }));
  } catch {
    return '';
  }
}

function reverseAudioBuffer(
  context: AudioContext,
  source: AudioBuffer
): AudioBuffer {
  const reversed = context.createBuffer(
    source.numberOfChannels,
    source.length,
    source.sampleRate
  );

  for (let channelIndex = 0; channelIndex < source.numberOfChannels; channelIndex += 1) {
    const channel = source.getChannelData(channelIndex);
    const reversedChannel = reversed.getChannelData(channelIndex);

    for (let sampleIndex = 0; sampleIndex < channel.length; sampleIndex += 1) {
      reversedChannel[sampleIndex] = channel[channel.length - sampleIndex - 1];
    }
  }

  return reversed;
}

function encodeWaveFile(buffer: AudioBuffer): ArrayBuffer {
  const channelCount = buffer.numberOfChannels;
  const bytesPerSample = 2;
  const blockAlignment = channelCount * bytesPerSample;
  const dataLength = buffer.length * blockAlignment;
  const wave = new ArrayBuffer(44 + dataLength);
  const view = new DataView(wave);
  let offset = 0;

  writeWaveText(view, 0, 'RIFF');
  view.setUint32(4, 36 + dataLength, true);
  writeWaveText(view, 8, 'WAVE');
  writeWaveText(view, 12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, channelCount, true);
  view.setUint32(24, buffer.sampleRate, true);
  view.setUint32(28, buffer.sampleRate * blockAlignment, true);
  view.setUint16(32, blockAlignment, true);
  view.setUint16(34, bytesPerSample * 8, true);
  writeWaveText(view, 36, 'data');
  view.setUint32(40, dataLength, true);
  offset = 44;

  for (let sampleIndex = 0; sampleIndex < buffer.length; sampleIndex += 1) {
    for (let channelIndex = 0; channelIndex < channelCount; channelIndex += 1) {
      const sample = Math.max(
        -1,
        Math.min(1, buffer.getChannelData(channelIndex)[sampleIndex])
      );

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

function prepareTrack(
  track: ActiveAudio,
  categoryVolume: number,
  enabled: boolean,
  fadeInSeconds: number
): void {
  const targetVolume = track.volume * categoryVolume;
  track.element.volume = fadeInSeconds > 0 ? 0 : targetVolume;
  track.element.muted = !enabled;

  if (enabled && !storyAudioPaused) {
    void safelyPlay(track.element);
  }

  if (fadeInSeconds > 0) {
    fadeTrack(track, targetVolume, fadeInSeconds);
  }
}

function updateTrackSettings(
  track: ActiveAudio,
  categoryVolume: number,
  enabled: boolean
): void {
  track.element.muted = !enabled;
  track.element.volume = track.volume * categoryVolume;

  if (enabled && !storyAudioPaused) {
    void safelyPlay(track.element);
  } else {
    track.element.pause();
  }
}

function fadeAndRelease(
  collection: Map<string, ActiveAudio>,
  id: string,
  track: ActiveAudio,
  fadeOutSeconds: number
): void {
  if (fadeOutSeconds <= 0) {
    releaseTrack(collection, id);
    return;
  }

  fadeTrack(track, 0, fadeOutSeconds, () => {
    releaseTrack(collection, id);
  });
}

function fadeTrack(
  track: ActiveAudio,
  targetVolume: number,
  durationSeconds: number,
  onComplete?: () => void
): void {
  const startVolume = track.element.volume;
  const startedAt = performance.now();
  const durationMs = Math.max(1, durationSeconds * 1000);

  if (track.fadeFrame !== null) {
    cancelAnimationFrame(track.fadeFrame);
  }

  const update = (now: number): void => {
    const progress = Math.min(1, (now - startedAt) / durationMs);
    track.element.volume = clamp(
      startVolume + ((targetVolume - startVolume) * progress),
      0,
      1
    );

    if (progress < 1) {
      track.fadeFrame = requestAnimationFrame(update);
      return;
    }

    track.fadeFrame = null;
    onComplete?.();
  };

  track.fadeFrame = requestAnimationFrame(update);
}

function scheduleNaturalFadeOut(track: ActiveAudio, fadeOutSeconds: number): void {
  if (track.shouldLoop || track.shouldBoomerang || fadeOutSeconds <= 0) {
    return;
  }

  const beginFadeNearEnd = (): void => {
    const playbackEnd = track.stopSeconds ?? track.element.duration;

    if (!Number.isFinite(playbackEnd)
      || track.element.currentTime < playbackEnd - fadeOutSeconds) {
      return;
    }

    track.element.removeEventListener('timeupdate', beginFadeNearEnd);
    fadeTrack(track, 0, fadeOutSeconds);
  };

  track.element.addEventListener('timeupdate', beginFadeNearEnd);
}

function releaseTrack(collection: Map<string, ActiveAudio>, id: string): void {
  const track = collection.get(id);

  if (!track) {
    return;
  }

  if (track.fadeFrame !== null) {
    cancelAnimationFrame(track.fadeFrame);
  }

  track.element.pause();
  pendingPlayback.delete(track.element);
  updatePlaybackBlockedState();

  if (track.reversedSourceUrl) {
    URL.revokeObjectURL(track.reversedSourceUrl);
  } else if (track.reversedSourcePromise) {
    void track.reversedSourcePromise.then((sourceUrl) => {
      if (sourceUrl) {
        URL.revokeObjectURL(sourceUrl);
      }
    });
  }

  track.element.removeAttribute('src');
  track.element.load();
  collection.delete(id);
}

function retryPendingPlayback(): void {
  if (storyAudioPaused) {
    return;
  }

  for (const audio of pendingPlayback) {
    void safelyPlay(audio);
  }
}

async function safelyPlay(audio: HTMLAudioElement): Promise<boolean> {
  try {
    await audio.play();
    pendingPlayback.delete(audio);
    updatePlaybackBlockedState();
    return true;
  } catch (error) {
    const blockedByPolicy = error instanceof DOMException
      && error.name === 'NotAllowedError';

    // A NotAllowedError means the browser specifically requires another user
    // gesture. Decode, network, and source errors cannot be fixed by retrying.
    if (blockedByPolicy) {
      pendingPlayback.add(audio);
      storyAudioBlocked.set(true);
    }

    if (error instanceof DOMException) {
      console.warn(
        `[Story audio] Playback failed (${error.name}): ${error.message}`
      );
    } else {
      console.warn('[Story audio] Playback failed.', error);
    }

    return false;
  }
}

function updatePlaybackBlockedState(): void {
  storyAudioBlocked.set(pendingPlayback.size > 0);
}
