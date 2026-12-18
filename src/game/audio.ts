import type { SoundEvent } from "./types";
import { roomLevels, type TowerSoundscape } from "./soundscape";
import { TowerMusic } from "./towerMusic";

const MIX_KEY = "skytoon:audioMix";
const DEFAULT_MIX = { music: 0.28, ambience: 1, effects: 0.8 };
export type AudioChannel = keyof typeof DEFAULT_MIX;

function readMix() {
  const levels = { ...DEFAULT_MIX };
  if (typeof window === "undefined") return levels;
  try {
    const saved = JSON.parse(window.localStorage.getItem(MIX_KEY) ?? "{}");
    for (const channel of Object.keys(levels) as AudioChannel[]) {
      if (Number.isFinite(saved?.[channel])) levels[channel] = Math.max(0, Math.min(1, saved[channel]));
    }
  } catch { /* SSR, restricted or corrupt storage */ }
  return levels;
}

let mix = readMix();
export function getAudioMix() {
  return mix;
}

export function setAudioLevel(channel: AudioChannel, level: number) {
  if (!Number.isFinite(level)) return;
  mix = { ...mix, [channel]: Math.min(1, Math.max(0, level)) };
  try { window.localStorage.setItem(MIX_KEY, JSON.stringify(mix)); } catch { /* Session only */ }
  if (channel === "ambience") applyAmbientAudio();
  if (channel === "effects") applyLiftMotorAudio();
  if (channel === "music" && !mix.music) stopMusic();
}

type AudioContextCtor = typeof AudioContext;

interface AmbientNodes {
  ctx: AudioContext;
  masterGain: GainNode;
  filter: BiquadFilterNode;
  droneA: OscillatorNode;
  droneB: OscillatorNode;
  lfo: OscillatorNode;
  lfoGain: GainNode;
  noiseSource?: AudioBufferSourceNode;
  noiseGain?: GainNode;
}

let audioCtx: AudioContext | null = null;
let audioCtxCtorUsed: AudioContextCtor | null = null;
let lastLiftDingMs = -Infinity;
let lastLiftFullMs = -Infinity;
let lastAngryMs = -Infinity;
let lastRelayEngageMs = -Infinity;
let lastRelayReleaseMs = -Infinity;
let lastFireAlarmMs = -Infinity;
let lastMetroMs = -Infinity;
let lastCleanMs = -Infinity;
let lastSantaBellsMs = -Infinity;
let currentVolume = 0.85;

let ambientNodes: AmbientNodes | null = null;
let ambientStopTimer: ReturnType<typeof setTimeout> | null = null;
let desiredAmbient = { enabled: false, muted: true, volume: 0.85 };

let desiredLiftMotor = { movingCount: 0, avgNormSpeed: 0, muted: true, volume: 0.85 };
let wasLiftMotorActive = false;

interface LiftMotorNodes {
  ctx: AudioContext;
  masterGain: GainNode;
  filter: BiquadFilterNode;
  /** Real elevator/industrial hum loop when Mixkit sample is available. */
  sampleSource?: AudioBufferSourceNode;
  humA?: OscillatorNode;
  humB?: OscillatorNode;
  tremolo?: OscillatorNode;
  tremoloGain?: GainNode;
  airNoise?: AudioBufferSourceNode;
  airGain?: GainNode;
}
let liftMotorNodes: LiftMotorNodes | null = null;
let liftMotorStopTimer: ReturnType<typeof setTimeout> | null = null;

const LIFT_DING_COOLDOWN_MS = 1200;
const LIFT_FULL_COOLDOWN_MS = 1800;
const ANGRY_COOLDOWN_MS = 1400;
const RELAY_CLICK_COOLDOWN_MS = 350;
const FIRE_ALARM_COOLDOWN_MS = 1800;
const METRO_COOLDOWN_MS = 2500;
const CLEAN_COOLDOWN_MS = 900;
const SANTA_BELLS_COOLDOWN_MS = 2000;

/** Real Mixkit recordings under /public/sfx (see CREDITS.md). Procedural noise remains the fallback. */
type AmbienceSampleKey = "crowd" | "crowdAlt" | "office" | "typing" | "footsteps" | "elevator";
const AMBIENCE_SAMPLE_URLS: Record<AmbienceSampleKey, readonly string[]> = {
  // Talking / murmur beds only — avoid ovation / cheering Mixkit IDs.
  crowd: ["/sfx/crowd-lobby.mp3?v=murmur2", "/sfx/crowd-talk.mp3?v=murmur2"],
  crowdAlt: ["/sfx/crowd-mall.mp3?v=murmur2", "/sfx/crowd-talk.mp3?v=murmur2"],
  office: ["/sfx/office-ambience.mp3"],
  typing: ["/sfx/keyboard-typing.mp3"],
  footsteps: ["/sfx/footsteps-indoor.mp3"],
  elevator: ["/sfx/elevator-hum.mp3", "/sfx/elevator-hum-alt.mp3"],
};
const ambienceSampleBuffers: Partial<Record<AmbienceSampleKey, AudioBuffer>> = {};
let ambienceSampleCtx: AudioContext | null = null;
let ambienceSampleLoadPromise: Promise<void> | null = null;

function clearAmbienceSampleCache(): void {
  for (const key of Object.keys(ambienceSampleBuffers) as AmbienceSampleKey[]) {
    delete ambienceSampleBuffers[key];
  }
  ambienceSampleCtx = null;
  ambienceSampleLoadPromise = null;
}

async function ensureAmbienceSamplesLoaded(ctx: AudioContext): Promise<void> {
  if (typeof fetch !== "function" || typeof ctx.decodeAudioData !== "function") return;
  if (ambienceSampleCtx !== ctx) {
    clearAmbienceSampleCache();
    ambienceSampleCtx = ctx;
  }
  if (ambienceSampleLoadPromise) {
    await ambienceSampleLoadPromise;
    return;
  }
  ambienceSampleLoadPromise = (async () => {
    await Promise.all(
      (Object.keys(AMBIENCE_SAMPLE_URLS) as AmbienceSampleKey[]).map(async (key) => {
        for (const url of AMBIENCE_SAMPLE_URLS[key]) {
          try {
            const res = await fetch(url);
            if (!res.ok) continue;
            const raw = await res.arrayBuffer();
            const copy = raw.slice(0);
            const decoded = await new Promise<AudioBuffer>((resolve, reject) => {
              try {
                const ret = ctx.decodeAudioData(copy, resolve, reject) as
                  | Promise<AudioBuffer>
                  | undefined;
                if (ret && typeof ret.then === "function") {
                  void ret.then(resolve, reject);
                }
              } catch (err) {
                reject(err);
              }
            });
            if (decoded && decoded.length > 0 && ctx === ambienceSampleCtx) {
              ambienceSampleBuffers[key] = decoded;
              return;
            }
          } catch {
            // Try next URL / leave procedural fallback
          }
        }
      }),
    );
  })();
  await ambienceSampleLoadPromise;
}

/** Kick off Mixkit sample decoding after a user gesture unlocks Web Audio. */
export function preloadAmbienceSamples(): void {
  const ctx = getAudioContext();
  if (!ctx) return;
  void ensureAmbienceSamplesLoaded(ctx).then(() => {
    if (desiredAmbient.enabled && !desiredAmbient.muted) applyAmbientAudio();
    applyLiftMotorAudio();
  });
}

function startLoopSource(
  ctx: AudioContext,
  buffer: AudioBuffer | undefined,
  dest: AudioNode,
  fallbackPink: boolean,
): { source: AudioBufferSourceNode; usedSample: boolean } {
  const source = ctx.createBufferSource();
  source.loop = true;
  if (buffer) {
    source.buffer = buffer;
    source.connect(dest);
    source.start();
    return { source, usedSample: true };
  }
  source.buffer = createLoopedNoiseBuffer(ctx, fallbackPink ? 2.2 : 1.8, fallbackPink);
  source.connect(dest);
  source.start();
  return { source, usedSample: false };
}

function resolveAudioContextCtor(): AudioContextCtor | null {
  const scope = (
    typeof window !== "undefined" ? window : globalThis
  ) as unknown as {
    AudioContext?: AudioContextCtor;
    webkitAudioContext?: AudioContextCtor;
  };
  return scope?.AudioContext ?? scope?.webkitAudioContext ?? null;
}

function getAudioContext(): AudioContext | null {
  const Ctor = resolveAudioContextCtor();
  if (!Ctor) return null;

  if (!audioCtx || audioCtxCtorUsed !== Ctor) {
    teardownAmbientNow();
    teardownLiftMotorNow();
    clearAmbienceSampleCache();
    wasLiftMotorActive = false;
    try {
      audioCtx = new Ctor();
      audioCtxCtorUsed = Ctor;
    } catch {
      audioCtx = null;
      audioCtxCtorUsed = null;
      return null;
    }
  }

  const ctx = audioCtx;
  if (!ctx) return null;

  if (ctx.state === "suspended" && typeof ctx.resume === "function") {
    void ctx
      .resume()
      .then(() => {
        if (desiredAmbient.enabled && !desiredAmbient.muted) {
          applyAmbientAudio();
        }
        applyLiftMotorAudio();
      })
      .catch(() => {
        // Ignore autoplay blocks until user gesture unlocks audio
      });
  }

  return ctx;
}

function teardownAmbientNow(): void {
  if (ambientStopTimer !== null) {
    clearTimeout(ambientStopTimer);
    ambientStopTimer = null;
  }
  const nodes = ambientNodes;
  ambientNodes = null;
  if (!nodes) return;

  const stopSafely = (node?: { stop?: () => void; disconnect?: () => void }) => {
    if (!node) return;
    try {
      node.stop?.();
    } catch {
      // Ignore already-stopped nodes
    }
    try {
      node.disconnect?.();
    } catch {
      // Ignore disconnect errors
    }
  };

  stopSafely(nodes.droneA);
  stopSafely(nodes.droneB);
  stopSafely(nodes.lfo);
  stopSafely(nodes.noiseSource);
  stopSafely(nodes.lfoGain);
  stopSafely(nodes.noiseGain);
  stopSafely(nodes.filter);
  stopSafely(nodes.masterGain);
}

function applyAmbientAudio(): void {
  const { enabled, muted, volume } = desiredAmbient;
  const safeVol = Math.max(0, Math.min(1, volume)) * mix.ambience;
  const shouldPlay = enabled && !muted && safeVol > 0.01;

  if (!shouldPlay) {
    if (!ambientNodes) return;
    const nodes = ambientNodes;
    try {
      const now = nodes.ctx.currentTime ?? 0;
      nodes.masterGain.gain.cancelScheduledValues?.(now);
      nodes.masterGain.gain.setValueAtTime(
        Math.max(0.0001, nodes.masterGain.gain.value || 0.0001),
        now,
      );
      nodes.masterGain.gain.linearRampToValueAtTime(0.0001, now + 0.12);
    } catch {
      // Fall through to clean teardown
    }

    if (ambientStopTimer !== null) {
      clearTimeout(ambientStopTimer);
    }
    ambientStopTimer = setTimeout(() => {
      ambientStopTimer = null;
      teardownAmbientNow();
    }, 150);
    return;
  }

  if (ambientStopTimer !== null) {
    clearTimeout(ambientStopTimer);
    ambientStopTimer = null;
  }

  const ctx = getAudioContext();
  if (!ctx || ctx.state !== "running") return;

  // Keep the sustained HVAC frequencies well below the room recordings.
  const targetGain = safeVol * 0.002;
  const now = ctx.currentTime ?? 0;

  if (ambientNodes && ambientNodes.ctx === ctx) {
    try {
      ambientNodes.masterGain.gain.cancelScheduledValues?.(now);
      ambientNodes.masterGain.gain.setValueAtTime(
        Math.max(0.0001, ambientNodes.masterGain.gain.value || 0.0001),
        now,
      );
      ambientNodes.masterGain.gain.linearRampToValueAtTime(
        targetGain,
        now + 0.18,
      );
    } catch {
      // Ignore gain automation errors on minimal mocks
    }
    return;
  }

  teardownAmbientNow();

  try {
    const masterGain = ctx.createGain();
    const filter = ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.setValueAtTime(220, now);
    if (filter.Q?.setValueAtTime) {
      filter.Q.setValueAtTime(0.7, now);
    }

    masterGain.gain.setValueAtTime(0.0001, now);
    masterGain.gain.linearRampToValueAtTime(targetGain, now + 0.35);

    // Warm low-frequency skyscraper HVAC & distant city breeze harmonic bed
    const droneA = ctx.createOscillator();
    droneA.type = "sine";
    droneA.frequency.setValueAtTime(65.41, now); // C2

    const droneB = ctx.createOscillator();
    droneB.type = "triangle";
    droneB.frequency.setValueAtTime(98.0, now); // G2

    // Gentle breeze LFO modulating the low-pass cutoff
    const lfo = ctx.createOscillator();
    lfo.type = "sine";
    lfo.frequency.setValueAtTime(0.14, now);
    const lfoGain = ctx.createGain();
    lfoGain.gain.setValueAtTime(55, now);
    lfo.connect(lfoGain);
    lfoGain.connect(filter.frequency);

    droneA.connect(filter);
    droneB.connect(filter);

    let noiseSource: AudioBufferSourceNode | undefined;
    let noiseGain: GainNode | undefined;
    if (
      typeof ctx.createBuffer === "function" &&
      typeof ctx.createBufferSource === "function"
    ) {
      const sampleRate = ctx.sampleRate || 44100;
      const length = Math.max(1024, Math.floor(sampleRate * 2));
      const buffer = ctx.createBuffer(1, length, sampleRate);
      const channel = buffer.getChannelData(0);
      let lastOut = 0;
      for (let i = 0; i < length; i++) {
        const white = Math.random() * 2 - 1;
        // Soft brownian breeze noise
        lastOut = (lastOut + 0.03 * white) / 1.03;
        channel[i] = lastOut * 2.4;
      }
      noiseSource = ctx.createBufferSource();
      noiseSource.buffer = buffer;
      noiseSource.loop = true;

      noiseGain = ctx.createGain();
      noiseGain.gain.setValueAtTime(0.32, now);
      noiseSource.connect(noiseGain);
      noiseGain.connect(filter);
      noiseSource.start(now);
    }

    filter.connect(masterGain);
    masterGain.connect(ctx.destination);

    droneA.start(now);
    droneB.start(now);
    lfo.start(now);

    ambientNodes = {
      ctx,
      masterGain,
      filter,
      droneA,
      droneB,
      lfo,
      lfoGain,
      noiseSource,
      noiseGain,
    };
  } catch {
    teardownAmbientNow();
  }
}

/**
 * Starts or stops the gentle low-pass filtered procedural city/tower breeze hum.
 * Gracefully no-ops in SSR or when Web Audio is unavailable.
 */
export function setAmbientAudio(
  enabled: boolean,
  muted: boolean,
  volume: number,
): void {
  desiredAmbient = { enabled, muted, volume };
  applyAmbientAudio();
}

/**
 * Soft door/contactor blip inspired by classic SimTower ElevatorOpen cues
 * (procedural — not ripped samples).
 */
function playLiftDoorBlip(ctx: AudioContext, now: number, engaging: boolean, volume: number): void {
  const perfNow = typeof performance !== "undefined" ? performance.now() : Date.now();
  const lastMs = engaging ? lastRelayEngageMs : lastRelayReleaseMs;
  if (perfNow - lastMs < RELAY_CLICK_COOLDOWN_MS) return;
  if (engaging) lastRelayEngageMs = perfNow;
  else lastRelayReleaseMs = perfNow;

  const prevVol = currentVolume;
  currentVolume = volume;
  // Door track + latch, with a longer release when the doors open.
  playNoiseBurst(ctx, now, engaging ? 0.22 : 0.36, engaging ? 880 : 630, 0.7, 0.065);
  playTone(ctx, {
    type: "sine",
    freqStart: engaging ? 420 : 360,
    freqEnd: engaging ? 240 : 190,
    startTime: now,
    duration: 0.07,
    peakGain: 0.034,
    attack: 0.004,
    filterFreq: 900,
  });
  playTone(ctx, {
    type: "triangle",
    freqStart: engaging ? 180 : 150,
    freqEnd: engaging ? 110 : 90,
    startTime: now + 0.02,
    duration: 0.09,
    peakGain: 0.022,
    attack: 0.006,
    filterFreq: 500,
  });
  currentVolume = prevVol;
}

function teardownLiftMotorNow(): void {
  if (liftMotorStopTimer !== null) {
    clearTimeout(liftMotorStopTimer);
    liftMotorStopTimer = null;
  }
  const nodes = liftMotorNodes;
  liftMotorNodes = null;
  if (!nodes) return;

  const stopSafely = (node?: { stop?: () => void; disconnect?: () => void }) => {
    if (!node) return;
    try {
      node.stop?.();
    } catch {
      // Ignore already-stopped nodes
    }
    try {
      node.disconnect?.();
    } catch {
      // Ignore disconnect errors
    }
  };

  stopSafely(nodes.sampleSource);
  stopSafely(nodes.humA);
  stopSafely(nodes.humB);
  stopSafely(nodes.tremolo);
  stopSafely(nodes.tremoloGain);
  stopSafely(nodes.airNoise);
  stopSafely(nodes.airGain);
  stopSafely(nodes.filter);
  stopSafely(nodes.masterGain);
}

function applyLiftMotorAudio(): void {
  const { movingCount, avgNormSpeed, muted, volume } = desiredLiftMotor;
  const safeVol = Math.max(0, Math.min(1, volume)) * mix.effects;
  const active = movingCount > 0 && !muted && safeVol > 0.01;

  // Avoid allocating Web Audio when lifts are silent and no motor graph exists.
  if (!active && !liftMotorNodes && !wasLiftMotorActive) return;

  const ctx = getAudioContext();
  if (!ctx || ctx.state !== "running") return;

  const now = ctx.currentTime ?? 0;
  if (active !== wasLiftMotorActive) {
    try {
      if (!muted && safeVol > 0.01) playLiftDoorBlip(ctx, now, active, safeVol);
    } catch {
      // Ignore one-shot click failures on minimal Web Audio mocks
    }
    wasLiftMotorActive = active;
  }

  if (!active) {
    if (!liftMotorNodes || liftMotorStopTimer !== null) return;
    const nodes = liftMotorNodes;
    try {
      nodes.masterGain.gain.cancelScheduledValues?.(now);
      nodes.masterGain.gain.setValueAtTime(
        Math.max(0.0001, nodes.masterGain.gain.value || 0.0001),
        now,
      );
      nodes.masterGain.gain.linearRampToValueAtTime(0.0001, now + 0.16);
    } catch {
      // Fall through to teardown
    }
    if (liftMotorStopTimer !== null) clearTimeout(liftMotorStopTimer);
    liftMotorStopTimer = setTimeout(() => {
      liftMotorStopTimer = null;
      teardownLiftMotorNow();
    }, 200);
    return;
  }

  if (liftMotorStopTimer !== null) {
    clearTimeout(liftMotorStopTimer);
    liftMotorStopTimer = null;
  }

  // Prefer real industrial/elevator hum sample; fall back to soft procedural whir.
  const speed = Math.max(0, Math.min(1, avgNormSpeed));
  const countBoost = Math.min(1.25, 0.7 + movingCount * 0.14);
  const sampleBuf = ambienceSampleBuffers.elevator;
  const targetGain = Math.max(
    0.0002,
    safeVol * (sampleBuf ? 0.042 + speed * 0.085 : 0.003 + speed * 0.008) * countBoost,
  );
  const humFreq = 210 + speed * 70;
  const airLevel = 0.08 + speed * 0.1;

  void ensureAmbienceSamplesLoaded(ctx);

  if (liftMotorNodes && liftMotorNodes.ctx === ctx) {
    // If samples finished loading after a procedural graph started, rebuild once.
    if (sampleBuf && !liftMotorNodes.sampleSource) {
      teardownLiftMotorNow();
    } else {
      try {
        const n = liftMotorNodes;
        n.masterGain.gain.cancelScheduledValues?.(now);
        n.masterGain.gain.setValueAtTime(Math.max(0.0001, n.masterGain.gain.value || 0.0001), now);
        n.masterGain.gain.linearRampToValueAtTime(targetGain, now + 0.12);
        if (n.sampleSource) {
          n.filter.frequency.setTargetAtTime(850 + speed * 1400, now, 0.06);
          n.sampleSource.playbackRate.setTargetAtTime(0.75 + speed * 0.45, now, 0.09);
        } else if (n.humA && n.humB && n.tremolo && n.tremoloGain) {
          n.humA.frequency.setValueAtTime(humFreq, now);
          n.humB.frequency.setValueAtTime(humFreq * 2, now);
          n.filter.frequency.setValueAtTime(900 + speed * 500, now);
          n.tremolo.frequency.setValueAtTime(7.5 + speed * 3.5, now);
          n.tremoloGain.gain.setValueAtTime(targetGain * 0.35, now);
          if (n.airGain) n.airGain.gain.setValueAtTime(airLevel, now);
        }
      } catch {
        // Ignore automation errors on minimal mocks
      }
      return;
    }
  }

  if (liftMotorNodes) teardownLiftMotorNow();
  try {
    const masterGain = ctx.createGain();
    const filter = ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.setValueAtTime(sampleBuf ? 1800 : 1100, now);
    if (filter.Q?.setValueAtTime) filter.Q.setValueAtTime(0.7, now);

    masterGain.gain.setValueAtTime(0.0001, now);
    masterGain.gain.linearRampToValueAtTime(targetGain, now + 0.22);
    filter.connect(masterGain);
    masterGain.connect(ctx.destination);

    if (sampleBuf && typeof ctx.createBufferSource === "function") {
      const sampleSource = ctx.createBufferSource();
      sampleSource.buffer = sampleBuf;
      sampleSource.loop = true;
      sampleSource.playbackRate.setValueAtTime(0.75 + speed * 0.45, now);
      sampleSource.connect(filter);
      sampleSource.start(now);
      liftMotorNodes = { ctx, masterGain, filter, sampleSource };
      return;
    }

    const humA = ctx.createOscillator();
    humA.type = "sine";
    humA.frequency.setValueAtTime(humFreq, now);
    const humB = ctx.createOscillator();
    humB.type = "triangle";
    humB.frequency.setValueAtTime(humFreq * 2, now);
    const humBGain = ctx.createGain();
    humBGain.gain.setValueAtTime(0.22, now);

    const tremolo = ctx.createOscillator();
    tremolo.type = "sine";
    tremolo.frequency.setValueAtTime(8.5, now);
    const tremoloGain = ctx.createGain();
    tremoloGain.gain.setValueAtTime(targetGain * 0.35, now);
    tremolo.connect(tremoloGain);
    tremoloGain.connect(masterGain.gain);

    humA.connect(filter);
    humB.connect(humBGain);
    humBGain.connect(filter);

    let airNoise: AudioBufferSourceNode | undefined;
    let airGain: GainNode | undefined;
    if (typeof ctx.createBuffer === "function" && typeof ctx.createBufferSource === "function") {
      const sampleRate = ctx.sampleRate || 44100;
      const length = Math.max(1024, Math.floor(sampleRate * 1.6));
      const buffer = ctx.createBuffer(1, length, sampleRate);
      const channel = buffer.getChannelData(0);
      let last = 0;
      for (let i = 0; i < length; i++) {
        const white = Math.random() * 2 - 1;
        last = (last + 0.015 * white) / 1.015;
        channel[i] = last * 1.2;
      }
      airNoise = ctx.createBufferSource();
      airNoise.buffer = buffer;
      airNoise.loop = true;
      airGain = ctx.createGain();
      airGain.gain.setValueAtTime(airLevel, now);
      const airFilter = ctx.createBiquadFilter();
      airFilter.type = "bandpass";
      airFilter.frequency.setValueAtTime(700, now);
      if (airFilter.Q?.setValueAtTime) airFilter.Q.setValueAtTime(0.8, now);
      airNoise.connect(airFilter);
      airFilter.connect(airGain);
      airGain.connect(filter);
      airNoise.start(now);
    }

    humA.start(now);
    humB.start(now);
    tremolo.start(now);

    liftMotorNodes = {
      ctx,
      masterGain,
      filter,
      humA,
      humB,
      tremolo,
      tremoloGain,
      airNoise,
      airGain,
    };
  } catch {
    teardownLiftMotorNow();
  }
}

/**
 * Classic SimTower-style elevator move whir while cars travel (procedural ElevatorMove feel).
 */
export function updateLiftMotorAudio(
  movingCount: number,
  avgNormSpeed: number,
  muted: boolean,
  volume: number,
): void {
  desiredLiftMotor = { movingCount, avgNormSpeed, muted, volume };
  applyLiftMotorAudio();
}

/**
 * Call from a user gesture (pointerdown / keydown) to eagerly unlock Web Audio.
 */
export function unlockAudio(): void {
  const ctx = getAudioContext();
  if (!ctx) return;
  const afterUnlock = () => {
    preloadAmbienceSamples();
    if (desiredAmbient.enabled && !desiredAmbient.muted) {
      applyAmbientAudio();
    }
    applyLiftMotorAudio();
  };
  if (ctx.state === "suspended" && typeof ctx.resume === "function") {
    void ctx
      .resume()
      .then(afterUnlock)
      .catch(() => {});
  } else if (ctx.state === "running") {
    afterUnlock();
  }
}

/**
 * Resets cached Web Audio context and cooldown timers (for tests).
 */
export function resetAudioState(): void {
  teardownAmbientNow();
  teardownLiftMotorNow();
  stopDiegeticSoundscape();
  clearAmbienceSampleCache();
  audioCtx = null;
  audioCtxCtorUsed = null;
  lastLiftDingMs = -Infinity;
  lastLiftFullMs = -Infinity;
  lastAngryMs = -Infinity;
  lastRelayEngageMs = -Infinity;
  lastRelayReleaseMs = -Infinity;
  lastFireAlarmMs = -Infinity;
  lastMetroMs = -Infinity;
  lastCleanMs = -Infinity;
  lastSantaBellsMs = -Infinity;
  lastStagePluckMs = 0;
  lastReverseMs = -Infinity;
  mix = readMix();
  stageNoteIdx = 0;
  currentVolume = 0.85;
  desiredAmbient = { enabled: false, muted: true, volume: 0.85 };
  desiredLiftMotor = { movingCount: 0, avgNormSpeed: 0, muted: true, volume: 0.85 };
  wasLiftMotorActive = false;
}

function playTone(
  ctx: AudioContext,
  opts: {
    type: OscillatorType;
    freqStart: number;
    freqEnd?: number;
    startTime: number;
    duration: number;
    peakGain: number;
    attack?: number;
    filterFreq?: number;
  },
): void {
  const {
    type,
    freqStart,
    freqEnd,
    startTime,
    duration,
    peakGain,
    attack = 0.008,
    filterFreq,
  } = opts;

  const osc = ctx.createOscillator();
  const gain = ctx.createGain();

  osc.type = type;
  osc.frequency.setValueAtTime(freqStart, startTime);
  if (freqEnd !== undefined && freqEnd !== freqStart) {
    osc.frequency.exponentialRampToValueAtTime(
      Math.max(20, freqEnd),
      startTime + duration,
    );
  }

  const scaledPeak = Math.max(0.0002, peakGain * currentVolume);
  gain.gain.setValueAtTime(0.0001, startTime);
  gain.gain.linearRampToValueAtTime(
    scaledPeak,
    startTime + Math.min(attack, duration * 0.4),
  );
  gain.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

  if (filterFreq) {
    const filter = ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.setValueAtTime(filterFreq, startTime);
    osc.connect(filter);
    filter.connect(gain);
  } else {
    osc.connect(gain);
  }

  gain.connect(ctx.destination);
  osc.start(startTime);
  osc.stop(startTime + duration + 0.02);
}

function playBuild(ctx: AudioContext, now: number): void {
  // Bouncy rising two-tone marimba/pop: C5 (523.25Hz) -> G5 (783.99Hz)
  playTone(ctx, {
    type: "triangle",
    freqStart: 500,
    freqEnd: 523.25,
    startTime: now,
    duration: 0.11,
    peakGain: 0.16,
    attack: 0.006,
  });
  playTone(ctx, {
    type: "sine",
    freqStart: 1046.5,
    startTime: now,
    duration: 0.06,
    peakGain: 0.05,
    attack: 0.004,
  });

  const t2 = now + 0.075;
  playTone(ctx, {
    type: "triangle",
    freqStart: 740,
    freqEnd: 783.99,
    startTime: t2,
    duration: 0.16,
    peakGain: 0.18,
    attack: 0.006,
  });
  playTone(ctx, {
    type: "sine",
    freqStart: 1567.98,
    startTime: t2,
    duration: 0.09,
    peakGain: 0.05,
    attack: 0.004,
  });
}

function playDemolish(ctx: AudioContext, now: number): void {
  // Soft playful downward thud/pop
  playTone(ctx, {
    type: "triangle",
    freqStart: 270,
    freqEnd: 92,
    startTime: now,
    duration: 0.16,
    peakGain: 0.18,
    attack: 0.005,
    filterFreq: 700,
  });
  playTone(ctx, {
    type: "sine",
    freqStart: 165,
    freqEnd: 68,
    startTime: now + 0.045,
    duration: 0.14,
    peakGain: 0.12,
    attack: 0.006,
  });
}

function playLiftDing(ctx: AudioContext, now: number): void {
  // Throttle elevator chimes so busy towers stay pleasant and relaxing
  const perfNow =
    typeof performance !== "undefined" ? performance.now() : Date.now();
  if (perfNow - lastLiftDingMs < LIFT_DING_COOLDOWN_MS) return;
  lastLiftDingMs = perfNow;

  // Classic 1994 SimTower: one bright brass bell "DING!" at F#6, not a ding-dong pair.
  const fundamental = 1480;
  playTone(ctx, {
    type: "sine",
    freqStart: fundamental,
    startTime: now,
    duration: 0.65,
    peakGain: 0.13,
    attack: 0.002,
  });
  playTone(ctx, {
    type: "triangle",
    freqStart: fundamental * 2,
    startTime: now,
    duration: 0.42,
    peakGain: 0.042,
    attack: 0.002,
  });
  playTone(ctx, {
    type: "sine",
    freqStart: fundamental * 2.76,
    startTime: now,
    duration: 0.28,
    peakGain: 0.026,
    attack: 0.002,
  });
  // Metallic door-latch click, then a short "shhk", 40ms after the strike.
  const latch = now + 0.04;
  playTone(ctx, {
    type: "triangle",
    freqStart: 1860,
    freqEnd: 640,
    startTime: latch,
    duration: 0.028,
    peakGain: 0.04,
    attack: 0.001,
    filterFreq: 2400,
  });
  playNoiseBurst(ctx, latch, 0.046, 2800, 2.8, 0.028);
}

function playCash(ctx: AudioContext, now: number): void {
  // Bright cheerful coin sparkle: B5 (987.77Hz) -> E6 (1318.51Hz)
  playTone(ctx, {
    type: "sine",
    freqStart: 987.77,
    startTime: now,
    duration: 0.09,
    peakGain: 0.12,
    attack: 0.004,
  });
  playTone(ctx, {
    type: "triangle",
    freqStart: 1975.53,
    startTime: now,
    duration: 0.07,
    peakGain: 0.04,
    attack: 0.003,
  });

  const t2 = now + 0.07;
  playTone(ctx, {
    type: "sine",
    freqStart: 1318.51,
    startTime: t2,
    duration: 0.24,
    peakGain: 0.14,
    attack: 0.004,
  });
  playTone(ctx, {
    type: "triangle",
    freqStart: 2637.02,
    startTime: t2,
    duration: 0.18,
    peakGain: 0.045,
    attack: 0.003,
  });
}

function playStarUp(ctx: AudioContext, now: number): void {
  // Triumphant 4-note cartoon fanfare: C5 -> E5 -> G5 -> C6
  const notes = [
    { freq: 523.25, delay: 0, dur: 0.13, gain: 0.14 },
    { freq: 659.25, delay: 0.1, dur: 0.13, gain: 0.15 },
    { freq: 783.99, delay: 0.2, dur: 0.14, gain: 0.16 },
    { freq: 1046.5, delay: 0.31, dur: 0.48, gain: 0.18 },
  ];

  for (const n of notes) {
    const t = now + n.delay;
    playTone(ctx, {
      type: "triangle",
      freqStart: n.freq,
      startTime: t,
      duration: n.dur,
      peakGain: n.gain,
      attack: 0.008,
    });
    playTone(ctx, {
      type: "sine",
      freqStart: n.freq * 2,
      startTime: t,
      duration: n.dur * 0.75,
      peakGain: n.gain * 0.32,
      attack: 0.006,
    });
  }

  // Warm supporting major harmony on final note
  playTone(ctx, {
    type: "sine",
    freqStart: 659.25,
    startTime: now + 0.31,
    duration: 0.45,
    peakGain: 0.07,
    attack: 0.012,
  });
}

function playVip(ctx: AudioContext, now: number): void {
  // Regal 3-note brass & chime fanfare: D5 -> F#5 -> A5 (+ D6 chime shimmer)
  const fanfare = [
    { freq: 587.33, delay: 0, dur: 0.15, gain: 0.13 },
    { freq: 739.99, delay: 0.12, dur: 0.15, gain: 0.14 },
    { freq: 880.0, delay: 0.24, dur: 0.42, gain: 0.16 },
  ];

  for (const note of fanfare) {
    const t = now + note.delay;
    // Warm filtered brass voice
    playTone(ctx, {
      type: "sawtooth",
      freqStart: note.freq,
      startTime: t,
      duration: note.dur,
      peakGain: note.gain * 0.65,
      attack: 0.014,
      filterFreq: 1650,
    });
    // Bright royal chime overtone
    playTone(ctx, {
      type: "triangle",
      freqStart: note.freq * 2,
      startTime: t,
      duration: note.dur * 0.85,
      peakGain: note.gain * 0.4,
      attack: 0.005,
    });
  }

  // Crown D6 sparkle on final hit
  playTone(ctx, {
    type: "sine",
    freqStart: 1174.66,
    startTime: now + 0.24,
    duration: 0.48,
    peakGain: 0.09,
    attack: 0.006,
  });
}

function playAngry(ctx: AudioContext, now: number): void {
  // Throttle frustration boops so full-lift crowd rejections stay playful
  const perfNow =
    typeof performance !== "undefined" ? performance.now() : Date.now();
  if (perfNow - lastAngryMs < ANGRY_COOLDOWN_MS) return;
  lastAngryMs = perfNow;

  // Tiny comical low trombone/boop
  playTone(ctx, {
    type: "sawtooth",
    freqStart: 225,
    freqEnd: 175,
    startTime: now,
    duration: 0.11,
    peakGain: 0.075,
    attack: 0.01,
    filterFreq: 520,
  });
  playTone(ctx, {
    type: "sawtooth",
    freqStart: 165,
    freqEnd: 118,
    startTime: now + 0.1,
    duration: 0.18,
    peakGain: 0.085,
    attack: 0.01,
    filterFreq: 420,
  });
}

function playClick(ctx: AudioContext, now: number): void {
  // Subtle tactile UI pop
  playTone(ctx, {
    type: "sine",
    freqStart: 640,
    freqEnd: 460,
    startTime: now,
    duration: 0.038,
    peakGain: 0.085,
    attack: 0.003,
  });
}

function playError(ctx: AudioContext, now: number): void {
  // Soft muted double-bonk
  playTone(ctx, {
    type: "triangle",
    freqStart: 195,
    freqEnd: 155,
    startTime: now,
    duration: 0.085,
    peakGain: 0.13,
    attack: 0.005,
    filterFreq: 480,
  });
  playTone(ctx, {
    type: "triangle",
    freqStart: 155,
    freqEnd: 120,
    startTime: now + 0.095,
    duration: 0.11,
    peakGain: 0.13,
    attack: 0.005,
    filterFreq: 420,
  });
}

function playLiftFull(ctx: AudioContext, now: number): void {
  const perfNow =
    typeof performance !== "undefined" ? performance.now() : Date.now();
  if (perfNow - lastLiftFullMs < LIFT_FULL_COOLDOWN_MS) return;
  lastLiftFullMs = perfNow;

  // Soft low double-knock when a car is full — a muted latch, not a harsh beep.
  playTone(ctx, {
    type: "sine",
    freqStart: 168,
    freqEnd: 112,
    startTime: now,
    duration: 0.028,
    peakGain: 0.036,
    attack: 0.001,
    filterFreq: 420,
  });
  playTone(ctx, {
    type: "sine",
    freqStart: 132,
    freqEnd: 88,
    startTime: now + 0.042,
    duration: 0.032,
    peakGain: 0.03,
    attack: 0.001,
    filterFreq: 340,
  });
}

function playContract(ctx: AudioContext, now: number): void {
  // Bright 3-note achievement chord (G5 -> B5 -> D6)
  [783.99, 987.77, 1174.66].forEach((freq, i) => {
    playTone(ctx, {
      type: "triangle",
      freqStart: freq,
      startTime: now + i * 0.07,
      duration: 0.24,
      peakGain: 0.12,
      attack: 0.006,
    });
  });
}

function playFireAlarm(ctx: AudioContext, now: number): void {
  const perfNow =
    typeof performance !== "undefined" ? performance.now() : Date.now();
  if (perfNow - lastFireAlarmMs < FIRE_ALARM_COOLDOWN_MS) return;
  lastFireAlarmMs = perfNow;

  // Classic urgent two-tone SimTower klaxon pulse: 880Hz -> 660Hz -> 880Hz (filtered at 1600Hz)
  playTone(ctx, {
    type: "square",
    freqStart: 880,
    freqEnd: 870,
    startTime: now,
    duration: 0.14,
    peakGain: 0.085,
    attack: 0.008,
    filterFreq: 1600,
  });
  playTone(ctx, {
    type: "sawtooth",
    freqStart: 660,
    freqEnd: 650,
    startTime: now + 0.16,
    duration: 0.14,
    peakGain: 0.085,
    attack: 0.008,
    filterFreq: 1600,
  });
  playTone(ctx, {
    type: "square",
    freqStart: 880,
    freqEnd: 870,
    startTime: now + 0.32,
    duration: 0.16,
    peakGain: 0.09,
    attack: 0.008,
    filterFreq: 1600,
  });
}

function playExtinguish(ctx: AudioContext, now: number): void {
  // Filtered white-noise water spray / steam whoosh (graceful fallback if createBuffer is absent)
  if (
    typeof ctx.createBuffer === "function" &&
    typeof ctx.createBufferSource === "function"
  ) {
    try {
      const sampleRate = ctx.sampleRate || 44100;
      const length = Math.max(512, Math.floor(sampleRate * 0.46));
      const buffer = ctx.createBuffer(1, length, sampleRate);
      const channel = buffer.getChannelData(0);
      for (let i = 0; i < length; i++) {
        channel[i] = Math.random() * 2 - 1;
      }

      const src = ctx.createBufferSource();
      src.buffer = buffer;

      const filter = ctx.createBiquadFilter();
      filter.type = "bandpass";
      filter.frequency.setValueAtTime(2400, now);
      filter.frequency.exponentialRampToValueAtTime(880, now + 0.42);
      if (filter.Q?.setValueAtTime) {
        filter.Q.setValueAtTime(1.2, now);
      }

      const gain = ctx.createGain();
      const peak = Math.max(0.0002, 0.11 * currentVolume);
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(peak, now + 0.04);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.44);

      src.connect(filter);
      filter.connect(gain);
      gain.connect(ctx.destination);
      src.start(now);
      src.stop(now + 0.46);
    } catch {
      // Gracefully ignore noise buffer errors on minimal Web Audio mocks
    }
  }

  // Soft uplifting two-note relief chime: C5 (523.25Hz) -> G5 (783.99Hz)
  playTone(ctx, {
    type: "sine",
    freqStart: 523.25,
    startTime: now + 0.14,
    duration: 0.22,
    peakGain: 0.11,
    attack: 0.01,
  });
  playTone(ctx, {
    type: "sine",
    freqStart: 783.99,
    startTime: now + 0.27,
    duration: 0.36,
    peakGain: 0.13,
    attack: 0.01,
  });
  playTone(ctx, {
    type: "triangle",
    freqStart: 1567.98,
    startTime: now + 0.27,
    duration: 0.24,
    peakGain: 0.04,
    attack: 0.008,
  });
}

function playClean(ctx: AudioContext, now: number): void {
  const perfNow =
    typeof performance !== "undefined" ? performance.now() : Date.now();
  if (perfNow - lastCleanMs < CLEAN_COOLDOWN_MS) return;
  lastCleanMs = perfNow;

  // Sparkling housekeeping shimmer arpeggio: C6 -> E6 -> G6 -> C7
  const sparkle = [
    { freq: 1046.5, type: "sine" as OscillatorType, delay: 0, dur: 0.14, gain: 0.08 },
    { freq: 1318.51, type: "triangle" as OscillatorType, delay: 0.055, dur: 0.15, gain: 0.075 },
    { freq: 1567.98, type: "sine" as OscillatorType, delay: 0.11, dur: 0.18, gain: 0.085 },
    { freq: 2093.0, type: "triangle" as OscillatorType, delay: 0.165, dur: 0.28, gain: 0.09 },
  ];

  for (const note of sparkle) {
    playTone(ctx, {
      type: note.type,
      freqStart: note.freq,
      startTime: now + note.delay,
      duration: note.dur,
      peakGain: note.gain,
      attack: 0.004,
    });
  }
}

function playMetroArrive(ctx: AudioContext, now: number): void {
  const perfNow =
    typeof performance !== "undefined" ? performance.now() : Date.now();
  if (perfNow - lastMetroMs < METRO_COOLDOWN_MS) return;
  lastMetroMs = perfNow;

  // Deep underground subway train rumble: 55Hz -> 72Hz -> 48Hz filtered sawtooth
  playTone(ctx, {
    type: "sawtooth",
    freqStart: 55,
    freqEnd: 72,
    startTime: now,
    duration: 0.34,
    peakGain: 0.095,
    attack: 0.05,
    filterFreq: 260,
  });
  playTone(ctx, {
    type: "sawtooth",
    freqStart: 72,
    freqEnd: 48,
    startTime: now + 0.32,
    duration: 0.42,
    peakGain: 0.085,
    attack: 0.03,
    filterFreq: 210,
  });

  // Pleasant two-tone Japanese / metro station departure chime: E5 (659.25Hz) -> A5 (880Hz)
  playTone(ctx, {
    type: "sine",
    freqStart: 659.25,
    startTime: now + 0.36,
    duration: 0.26,
    peakGain: 0.11,
    attack: 0.008,
  });
  playTone(ctx, {
    type: "triangle",
    freqStart: 1318.51,
    startTime: now + 0.36,
    duration: 0.16,
    peakGain: 0.032,
    attack: 0.005,
  });

  playTone(ctx, {
    type: "sine",
    freqStart: 880.0,
    startTime: now + 0.56,
    duration: 0.42,
    peakGain: 0.125,
    attack: 0.008,
  });
  playTone(ctx, {
    type: "triangle",
    freqStart: 1760.0,
    startTime: now + 0.56,
    duration: 0.26,
    peakGain: 0.036,
    attack: 0.005,
  });
}

function playQuarterReport(ctx: AudioContext, now: number): void {
  // Crisp 3-note brass + marimba fanfare when the Quarterly Evaluation Report arrives: C5, E5, G5
  const fanfare = [
    { freq: 523.25, delay: 0, dur: 0.16, gain: 0.12 },
    { freq: 659.25, delay: 0.11, dur: 0.16, gain: 0.13 },
    { freq: 783.99, delay: 0.22, dur: 0.46, gain: 0.15 },
  ];

  for (const note of fanfare) {
    const t = now + note.delay;
    playTone(ctx, {
      type: "sawtooth",
      freqStart: note.freq,
      startTime: t,
      duration: note.dur,
      peakGain: note.gain * 0.55,
      attack: 0.012,
      filterFreq: 1800,
    });
    playTone(ctx, {
      type: "triangle",
      freqStart: note.freq,
      startTime: t,
      duration: note.dur * 0.85,
      peakGain: note.gain * 0.5,
      attack: 0.005,
    });
  }
}

function playTreasure(ctx: AudioContext, now: number): void {
  // Sparkling ascending golden coin arpeggio: E5 -> G5 -> B5 -> E6, then a bright shimmer chime
  const coins = [
    { freq: 659.25, delay: 0, dur: 0.11, gain: 0.1 },
    { freq: 783.99, delay: 0.07, dur: 0.12, gain: 0.11 },
    { freq: 987.77, delay: 0.14, dur: 0.13, gain: 0.12 },
    { freq: 1318.51, delay: 0.21, dur: 0.3, gain: 0.14 },
  ];

  for (const note of coins) {
    playTone(ctx, {
      type: "sine",
      freqStart: note.freq,
      startTime: now + note.delay,
      duration: note.dur,
      peakGain: note.gain,
      attack: 0.004,
    });
  }

  playTone(ctx, {
    type: "triangle",
    freqStart: 2637.02,
    startTime: now + 0.21,
    duration: 0.24,
    peakGain: 0.05,
    attack: 0.003,
  });
  playTone(ctx, {
    type: "sine",
    freqStart: 3951.07,
    startTime: now + 0.21,
    duration: 0.18,
    peakGain: 0.022,
    attack: 0.002,
  });
}

function playSantaBells(ctx: AudioContext, now: number): void {
  const perfNow =
    typeof performance !== "undefined" ? performance.now() : Date.now();
  if (perfNow - lastSantaBellsMs < SANTA_BELLS_COOLDOWN_MS) return;
  lastSantaBellsMs = perfNow;

  // Joyful high-pitched jingle-bell sleigh shimmer: B6 -> D7 -> F#7 -> B7
  const bells = [
    { freq: 1975.53, delay: 0, dur: 0.16, gain: 0.07 },
    { freq: 2349.32, delay: 0.08, dur: 0.16, gain: 0.075 },
    { freq: 2959.96, delay: 0.16, dur: 0.18, gain: 0.08 },
    { freq: 3951.07, delay: 0.26, dur: 0.34, gain: 0.085 },
  ];

  for (const bell of bells) {
    const t = now + bell.delay;
    playTone(ctx, {
      type: "sine",
      freqStart: bell.freq,
      startTime: t,
      duration: bell.dur,
      peakGain: bell.gain,
      attack: 0.003,
    });
    playTone(ctx, {
      type: "triangle",
      freqStart: bell.freq * 2,
      startTime: t,
      duration: bell.dur * 0.55,
      peakGain: bell.gain * 0.35,
      attack: 0.002,
    });
  }
}

function playNoiseBurst(
  ctx: AudioContext,
  now: number,
  duration: number,
  centerFreq: number,
  q: number,
  peakGain: number,
): boolean {
  if (
    typeof ctx.createBuffer !== "function" ||
    typeof ctx.createBufferSource !== "function"
  ) {
    return false;
  }
  try {
    const sampleRate = ctx.sampleRate || 44100;
    const length = Math.max(256, Math.floor(sampleRate * duration));
    const buffer = ctx.createBuffer(1, length, sampleRate);
    const channel = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      const env = 1 - i / length;
      channel[i] = (Math.random() * 2 - 1) * env;
    }
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = "bandpass";
    filter.frequency.setValueAtTime(centerFreq, now);
    if (filter.Q?.setValueAtTime) {
      filter.Q.setValueAtTime(q, now);
    }
    const gain = ctx.createGain();
    const peak = Math.max(0.0002, peakGain * currentVolume);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(peak, now + Math.min(0.004, duration * 0.25));
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    src.start(now);
    src.stop(now + duration + 0.02);
    return true;
  } catch {
    return false;
  }
}

function playCameraShutter(ctx: AudioContext, now: number): void {
  // Crisp DSLR shutter: filtered noise click, mirror slap, and a short body snap
  playNoiseBurst(ctx, now, 0.028, 3400, 1.6, 0.11);
  playTone(ctx, {
    type: "triangle",
    freqStart: 2480,
    freqEnd: 920,
    startTime: now,
    duration: 0.026,
    peakGain: 0.075,
    attack: 0.001,
  });
  playTone(ctx, {
    type: "sine",
    freqStart: 210,
    freqEnd: 74,
    startTime: now + 0.012,
    duration: 0.055,
    peakGain: 0.09,
    attack: 0.002,
    filterFreq: 720,
  });
}

function playShopOpen(ctx: AudioContext, now: number): void {
  // Cheerful storefront bell plus a bright C-major triad chime
  playTone(ctx, {
    type: "sine",
    freqStart: 1567.98,
    startTime: now,
    duration: 0.28,
    peakGain: 0.11,
    attack: 0.004,
  });
  playTone(ctx, {
    type: "triangle",
    freqStart: 3135.96,
    startTime: now,
    duration: 0.14,
    peakGain: 0.034,
    attack: 0.003,
  });
  const triad = [1046.5, 1318.51, 1567.98];
  triad.forEach((freq, i) => {
    playTone(ctx, {
      type: "sine",
      freqStart: freq,
      startTime: now + 0.06 + i * 0.05,
      duration: 0.26,
      peakGain: 0.09,
      attack: 0.006,
    });
  });
}

function playLandExpand(ctx: AudioContext, now: number): void {
  // Warm low-to-high architectural expansion chord (C3–C4 rising an octave)
  const voices = [
    { from: 130.81, to: 261.63, delay: 0, dur: 0.62, gain: 0.1 },
    { from: 164.81, to: 329.63, delay: 0.05, dur: 0.64, gain: 0.09 },
    { from: 196.0, to: 392.0, delay: 0.1, dur: 0.66, gain: 0.09 },
    { from: 261.63, to: 523.25, delay: 0.16, dur: 0.78, gain: 0.11 },
  ];
  for (const voice of voices) {
    playTone(ctx, {
      type: "triangle",
      freqStart: voice.from,
      freqEnd: voice.to,
      startTime: now + voice.delay,
      duration: voice.dur,
      peakGain: voice.gain,
      attack: 0.02,
      filterFreq: 1480,
    });
  }
}

function playWeddingBells(ctx: AudioContext, now: number): void {
  // Resonant festive Cathedral church bell carillon: C5, E5, G5, C6 with rich bell overtones
  const bells = [
    { freq: 523.25, delay: 0, dur: 0.72, gain: 0.11 },
    { freq: 659.25, delay: 0.18, dur: 0.75, gain: 0.115 },
    { freq: 783.99, delay: 0.36, dur: 0.8, gain: 0.12 },
    { freq: 1046.5, delay: 0.56, dur: 1.15, gain: 0.135 },
  ];

  for (const bell of bells) {
    const t = now + bell.delay;
    // Fundamental warm bell body
    playTone(ctx, {
      type: "sine",
      freqStart: bell.freq,
      startTime: t,
      duration: bell.dur,
      peakGain: bell.gain,
      attack: 0.005,
    });
    // Octave metallic harmonic
    playTone(ctx, {
      type: "triangle",
      freqStart: bell.freq * 2,
      startTime: t,
      duration: bell.dur * 0.7,
      peakGain: bell.gain * 0.42,
      attack: 0.004,
    });
    // Shimmering church-bell inharmonic partial (~2.76x)
    playTone(ctx, {
      type: "sine",
      freqStart: bell.freq * 2.756,
      startTime: t,
      duration: bell.dur * 0.45,
      peakGain: bell.gain * 0.18,
      attack: 0.003,
    });
  }

  // Warm sustaining Cathedral harmony bed
  playTone(ctx, {
    type: "sine",
    freqStart: 392.0,
    startTime: now + 0.56,
    duration: 1.05,
    peakGain: 0.06,
    attack: 0.02,
  });
}

export function playSound(
  type: SoundEvent["type"],
  muted: boolean,
  volume = 0.85,
): void {
  if (muted || volume <= 0.01 || !mix.effects) return;
  currentVolume = Math.max(0, Math.min(1, volume)) * mix.effects;
  const ctx = getAudioContext();
  if (!ctx || ctx.state !== "running") return;

  const now = ctx.currentTime;

  switch (type) {
    case "build":
      playBuild(ctx, now);
      break;
    case "demolish":
      playDemolish(ctx, now);
      break;
    case "lift_ding":
      playLiftDing(ctx, now);
      break;
    case "lift_full":
      playLiftFull(ctx, now);
      break;
    case "cash":
      playCash(ctx, now);
      break;
    case "star_up":
      playStarUp(ctx, now);
      break;
    case "contract":
      playContract(ctx, now);
      break;
    case "vip":
      playVip(ctx, now);
      break;
    case "angry":
      playAngry(ctx, now);
      break;
    case "click":
      playClick(ctx, now);
      break;
    case "error":
      playError(ctx, now);
      break;
    case "fire_alarm":
      playFireAlarm(ctx, now);
      break;
    case "extinguish":
      playExtinguish(ctx, now);
      break;
    case "clean":
      playClean(ctx, now);
      break;
    case "metro_arrive":
      playMetroArrive(ctx, now);
      break;
    case "wedding_bells":
      playWeddingBells(ctx, now);
      break;
    case "quarter_report":
      playQuarterReport(ctx, now);
      break;
    case "treasure":
      playTreasure(ctx, now);
      break;
    case "santa_bells":
      playSantaBells(ctx, now);
      break;
    case "camera_shutter":
      playCameraShutter(ctx, now);
      break;
    case "shop_open":
      playShopOpen(ctx, now);
      break;
    case "land_expand":
      playLandExpand(ctx, now);
      break;
  }
}

function playMasteredCue(
  muted: boolean,
  masterVolume: number,
  render: (ctx: AudioContext, now: number) => void,
): void {
  if (muted || masterVolume <= 0.01 || !mix.effects) return;
  const previousVolume = currentVolume;
  currentVolume = Math.max(0, Math.min(1, masterVolume)) * mix.effects;
  try {
    const ctx = getAudioContext();
    if (!ctx || ctx.state !== "running") return;
    render(ctx, ctx.currentTime ?? 0);
  } catch {
    // Graceful no-op when Web Audio is missing or the mock is incomplete
  } finally {
    currentVolume = previousVolume;
  }
}

/**
 * Classic charming Two Point Hospital PA: soft E5 → C5 → G5 ding-dong-ding.
 * No-ops when muted, near-silent, or Web Audio is unavailable.
 */
export function playPaChime(muted: boolean, masterVolume = 1): void {
  playMasteredCue(muted, masterVolume, (ctx, now) => {
    const notes = [
      { freq: 659.25, delay: 0, dur: 0.5 },
      { freq: 523.25, delay: 0.32, dur: 0.56 },
      { freq: 783.99, delay: 0.64, dur: 0.92 },
    ];
    for (const note of notes) {
      const t = now + note.delay;
      playTone(ctx, {
        type: "triangle",
        freqStart: note.freq,
        startTime: t,
        duration: note.dur,
        peakGain: 0.09,
        attack: 0.02,
        filterFreq: 1680,
      });
      playTone(ctx, {
        type: "sine",
        freqStart: note.freq,
        startTime: t,
        duration: note.dur * 1.2,
        peakGain: 0.055,
        attack: 0.016,
      });
    }
  });
}

/**
 * Satisfying Factorio-style tech unlock: crisp C5 → E5 → G5 → C6 bell arpeggio.
 */
export function playResearchUnlock(muted: boolean, masterVolume = 1): void {
  playMasteredCue(muted, masterVolume, (ctx, now) => {
    const notes = [
      { freq: 523.25, delay: 0, dur: 0.16, gain: 0.12 },
      { freq: 659.25, delay: 0.075, dur: 0.16, gain: 0.13 },
      { freq: 783.99, delay: 0.15, dur: 0.18, gain: 0.14 },
      { freq: 1046.5, delay: 0.225, dur: 0.46, gain: 0.16 },
    ];
    for (const note of notes) {
      const t = now + note.delay;
      playTone(ctx, {
        type: "sine",
        freqStart: note.freq,
        startTime: t,
        duration: note.dur,
        peakGain: note.gain,
        attack: 0.003,
      });
      playTone(ctx, {
        type: "triangle",
        freqStart: note.freq * 2,
        startTime: t,
        duration: note.dur * 0.62,
        peakGain: note.gain * 0.34,
        attack: 0.002,
      });
    }
  });
}

/**
 * Celebratory Two Point Museum discovery: warm D5 → F#5 → A5 → D6 shimmer.
 */
export function playRelicFanfare(muted: boolean, masterVolume = 1): void {
  playMasteredCue(muted, masterVolume, (ctx, now) => {
    const notes = [
      { freq: 587.33, delay: 0, dur: 0.22, gain: 0.11 },
      { freq: 739.99, delay: 0.11, dur: 0.24, gain: 0.12 },
      { freq: 880.0, delay: 0.22, dur: 0.28, gain: 0.13 },
      { freq: 1174.66, delay: 0.34, dur: 0.72, gain: 0.15 },
    ];
    for (const note of notes) {
      const t = now + note.delay;
      playTone(ctx, {
        type: "triangle",
        freqStart: note.freq,
        startTime: t,
        duration: note.dur,
        peakGain: note.gain,
        attack: 0.008,
        filterFreq: 2400,
      });
      playTone(ctx, {
        type: "sine",
        freqStart: note.freq * 2,
        startTime: t,
        duration: note.dur * 0.7,
        peakGain: note.gain * 0.28,
        attack: 0.004,
      });
    }
    // Soft D-major shimmer under the final D6
    for (const freq of [587.33, 739.99, 880.0]) {
      playTone(ctx, {
        type: "sine",
        freqStart: freq,
        startTime: now + 0.34,
        duration: 0.7,
        peakGain: 0.045,
        attack: 0.02,
      });
    }
    playTone(ctx, {
      type: "sine",
      freqStart: 2349.32,
      startTime: now + 0.34,
      duration: 0.38,
      peakGain: 0.03,
      attack: 0.003,
    });
  });
}

/**
 * Bright classic tycoon award fanfare: G4 → B4 → D5 → G5, with a G-major triad under the last note.
 * No-ops when muted, near-silent, or Web Audio is unavailable.
 */
export function playAwardFanfare(muted: boolean, masterVolume = 1): void {
  playMasteredCue(muted, masterVolume, (ctx, now) => {
    const notes = [
      { freq: 392.0, delay: 0, dur: 0.18, gain: 0.12 },
      { freq: 493.88, delay: 0.12, dur: 0.18, gain: 0.13 },
      { freq: 587.33, delay: 0.24, dur: 0.2, gain: 0.14 },
      { freq: 783.99, delay: 0.36, dur: 0.62, gain: 0.16 },
    ];
    for (const note of notes) {
      const t = now + note.delay;
      playTone(ctx, {
        type: "triangle",
        freqStart: note.freq,
        startTime: t,
        duration: note.dur,
        peakGain: note.gain,
        attack: 0.006,
        filterFreq: 2800,
      });
      playTone(ctx, {
        type: "sine",
        freqStart: note.freq * 2,
        startTime: t,
        duration: note.dur * 0.7,
        peakGain: note.gain * 0.32,
        attack: 0.003,
      });
    }
    for (const freq of [392.0, 493.88, 587.33]) {
      playTone(ctx, {
        type: "sine",
        freqStart: freq,
        startTime: now + 0.36,
        duration: 0.6,
        peakGain: 0.05,
        attack: 0.016,
      });
    }
  });
}

/**
 * Brief mechanical clunk followed by a two-tone maintenance beep.
 * No-ops when muted, near-silent, or Web Audio is unavailable.
 */
export function playBreakdownAlert(muted: boolean, masterVolume = 1): void {
  playMasteredCue(muted, masterVolume, (ctx, now) => {
    playTone(ctx, {
      type: "sine",
      freqStart: 210,
      freqEnd: 78,
      startTime: now,
      duration: 0.055,
      peakGain: 0.11,
      attack: 0.002,
      filterFreq: 520,
    });
    playTone(ctx, {
      type: "triangle",
      freqStart: 140,
      freqEnd: 62,
      startTime: now + 0.012,
      duration: 0.07,
      peakGain: 0.07,
      attack: 0.002,
      filterFreq: 380,
    });
    playNoiseBurst(ctx, now, 0.04, 280, 0.9, 0.06);
    playTone(ctx, {
      type: "sine",
      freqStart: 880,
      startTime: now + 0.1,
      duration: 0.08,
      peakGain: 0.07,
      attack: 0.004,
      filterFreq: 1800,
    });
    playTone(ctx, {
      type: "sine",
      freqStart: 698.46,
      startTime: now + 0.2,
      duration: 0.11,
      peakGain: 0.075,
      attack: 0.004,
      filterFreq: 1600,
    });
  });
}

// ---------------------------------------------------------------------------
// Camera-Responsive Diegetic Soundscape (zero per-frame node allocations)
// ---------------------------------------------------------------------------
function createLoopedNoiseBuffer(ctx: AudioContext, durationSec: number, pink: boolean): AudioBuffer {
  const sampleRate = ctx.sampleRate || 44100;
  const len = Math.max(256, Math.floor(sampleRate * durationSec));
  const buffer = ctx.createBuffer(1, len, sampleRate);
  const data = buffer.getChannelData(0);
  let acc = 0;
  for (let i = 0; i < len; i++) {
    const white = Math.random() * 2 - 1;
    if (pink) {
      acc = acc * 0.94 + white * 0.18;
      data[i] = Math.max(-1, Math.min(1, acc));
    } else {
      data[i] = white * 0.65;
    }
  }
  return buffer;
}

let music: TowerMusic | null = null;
let lastStagePluckMs = 0;
let lastReverseMs = -Infinity;
let stageNoteIdx = 0;
const STAGE_PENTATONIC = [523.25, 587.33, 659.25, 783.99, 880.0, 1046.5] as const;

function stopMusic() {
  music?.stop();
  music = null;
}

function createRoomLoops(ctx: AudioContext) {
  const master = ctx.createGain();
  master.gain.setValueAtTime(0, ctx.currentTime);
  master.connect(ctx.destination);
  const sources: AudioScheduledSourceNode[] = [];
  const bufferCount = Object.keys(ambienceSampleBuffers).length;
  const dispose = () => {
    master.disconnect();
    for (const source of sources) {
      source.stop();
      source.disconnect();
    }
  };

  function loop(
    sample: AudioBuffer | undefined,
    type: BiquadFilterType,
    cutoff: number,
    pink: boolean,
    pulseHz?: number,
  ) {
    const filter = ctx.createBiquadFilter();
    filter.type = type;
    filter.frequency.setValueAtTime(cutoff, ctx.currentTime);
    filter.Q.setValueAtTime(0.6, ctx.currentTime);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0, ctx.currentTime);
    filter.connect(gain);
    gain.connect(master);
    const { source } = startLoopSource(ctx, sample, filter, pink);
    sources.push(source);

    // Recorded footsteps and keys have their own natural rhythms. Pulse
    // quiet filtered noise only if the corresponding download failed.
    const pulse = !sample && pulseHz ? ctx.createGain() : null;
    if (pulse && pulseHz) {
      pulse.gain.setValueAtTime(0, ctx.currentTime);
      const gate = ctx.createOscillator();
      gate.type = "square";
      gate.frequency.setValueAtTime(pulseHz, ctx.currentTime);
      gate.connect(pulse);
      pulse.connect(gain.gain);
      gate.start();
      sources.push(gate);
    }
    return (level: number, frequency?: number) => {
      const now = ctx.currentTime;
      gain.gain.setTargetAtTime(level, now, 0.12);
      pulse?.gain.setTargetAtTime(level * 0.85, now, 0.12);
      if (frequency !== undefined) filter.frequency.setTargetAtTime(frequency, now, 0.18);
    };
  }

  try {
    // Snapshot the decoded recordings per graph. Each source independently
    // falls back during slow or partial downloads.
    const { crowd, crowdAlt, footsteps, office, typing } = ambienceSampleBuffers;
    const lobby = loop(crowd ?? crowdAlt, "lowpass", 3000, true);
    const mall = crowdAlt && crowd ? loop(crowdAlt, "lowpass", 2600, true) : null;
    const officeRoom = office ? loop(office, "highpass", 130, true) : null;
    const steps = loop(footsteps, "lowpass", footsteps ? 6500 : 350, true, 1.9);
    const keys = loop(typing, "highpass", typing ? 140 : 3200, false, 8.5);
    const wind = loop(undefined, "lowpass", 380, true);
    const rain = loop(undefined, "bandpass", 2150, false);
    const tyres = loop(undefined, "bandpass", 480, true);
    const rumble = ctx.createOscillator();
    rumble.type = "triangle";
    const engine = ctx.createGain();
    engine.gain.setValueAtTime(0, ctx.currentTime);
    rumble.connect(engine);
    engine.connect(master);
    rumble.start();
    sources.push(rumble);

    function update(sc: TowerSoundscape, levels: ReturnType<typeof roomLevels>, volume: number) {
      const now = ctx.currentTime;
      master.gain.setTargetAtTime(volume, now, 0.06);
      wind(levels.wind, levels.indoors ? 210 : 490);
      rain(levels.rain, levels.indoors ? 680 : 2350);
      lobby((levels.lobby + (mall ? 0 : levels.mall * 0.4)) * (crowd || crowdAlt ? 1 : 0.045),
        levels.voiceCutoff);
      mall?.(levels.mall);
      steps(levels.steps * (footsteps ? 1 : 0.012));
      officeRoom?.(levels.office);
      keys(levels.typing * (typing ? 1 : 0.025));
      tyres(levels.vehicles * levels.presence * 0.045);
      rumble.frequency.setTargetAtTime(sc.nearMetro ? 58 : 78 + levels.vehicles * 36, now, 0.22);
      engine.gain.setTargetAtTime((sc.nearMetro ? 0.021 : levels.vehicles * 0.016) * levels.presence, now, 0.12);
    }

    return { ctx, bufferCount, update, dispose };
  } catch (err) {
    dispose();
    throw err;
  }
}

let roomLoops: ReturnType<typeof createRoomLoops> | null = null;
let lastShopSample: { floor: number; revenue: number } | null = null;
let lastCheckout = -Infinity;
let nextMouseClick = 0;
function stopRoomLoops() {
  roomLoops?.dispose();
  roomLoops = null;
  lastShopSample = null;
  lastCheckout = -Infinity;
  nextMouseClick = 0;
}

export function stopDiegeticSoundscape(): void {
  stopMusic();
  stopRoomLoops();
}

export function updateDiegeticSoundscape(
  sc: TowerSoundscape,
  enabled: boolean,
  muted: boolean,
  volume = 0.85,
  musicEnabled = enabled,
): void {
  const master = muted || volume <= 0.01 ? 0 : Math.min(1, volume);
  const ambience = enabled ? master * mix.ambience : 0;
  const score = musicEnabled ? master * mix.music : 0;
  if (!ambience) stopRoomLoops();
  if (!score) stopMusic();
  if (!ambience && !score) return;

  const ctx = getAudioContext();
  if (!ctx || ctx.state !== "running") return;
  const levels = roomLevels(sc);
  if (score) {
    music ??= new TowerMusic(ctx, sc.hour);
    music.update(sc.hour, score * (levels.night ? 0.65 : 1));
  }
  if (!ambience) return;

  void ensureAmbienceSamplesLoaded(ctx);
  if (roomLoops && (roomLoops.ctx !== ctx || roomLoops.bufferCount !== Object.keys(ambienceSampleBuffers).length)) {
    stopRoomLoops();
  }
  try {
    roomLoops ??= createRoomLoops(ctx);
    roomLoops.update(sc, levels, ambience);
  } catch {
    // Some hosts provide only a subset of the Web Audio API.
    stopRoomLoops();
    return;
  }

  const now = ctx.currentTime;
  const perfNow = typeof performance !== "undefined" ? performance.now() : Date.now();
  currentVolume = ambience * levels.presence;
  // Trigger the scanner and bag rustle only on a sale on the currently audible floor.
  const revenue = sc.shopRevenue ?? 0;
  if (levels.indoors && sc.hasCafe && lastShopSample?.floor === sc.focusFloor &&
      revenue > lastShopSample.revenue && now - lastCheckout > 4) {
    lastCheckout = now;
    playTone(ctx, { type: "sine", freqStart: 1150, startTime: now, duration: 0.095, peakGain: 0.023 });
    playNoiseBurst(ctx, now + 0.12, 0.26, 3300, 0.6, 0.044);
    playNoiseBurst(ctx, now + 0.2, 0.18, 2500, 0.75, 0.036);
  }
  lastShopSample = { floor: sc.focusFloor, revenue };
  if (levels.typing > 0 && now >= nextMouseClick) {
    nextMouseClick = now + 2.6 + Math.random() * 4;
    playNoiseBurst(ctx, now, 0.035, 2400, 1.6, 0.14 * levels.typing);
    playNoiseBurst(ctx, now + 0.085, 0.028, 3100, 1.8, 0.1 * levels.typing);
  }
  if (sc.reversing && sc.cutawayEnabled && perfNow - lastReverseMs > 820) {
    lastReverseMs = perfNow;
    playTone(ctx, { type: "sine", freqStart: 900, startTime: now, duration: 0.16, peakGain: 0.028 });
  }
  if (score && sc.hasActiveStage && !levels.night && perfNow - lastStagePluckMs > 1800) {
    lastStagePluckMs = perfNow;
    const freq = STAGE_PENTATONIC[stageNoteIdx++ % STAGE_PENTATONIC.length];
    playTone(ctx, { type: "triangle", freqStart: freq, startTime: now, duration: 0.5, peakGain: 0.06 * mix.music, filterFreq: 1800 });
    playTone(ctx, { type: "sine", freqStart: freq * 2, startTime: now + 0.01, duration: 0.28, peakGain: 0.025 * mix.music });
  }
}
