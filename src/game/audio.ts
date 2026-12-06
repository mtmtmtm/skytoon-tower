import type { SoundEvent } from "./types";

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

interface LiftMotorNodes {
  ctx: AudioContext;
  masterGain: GainNode;
  motorFilter: BiquadFilterNode;
  motorOsc: OscillatorNode;
  gearOsc: OscillatorNode;
  gearGain: GainNode;
  pulleyLfo: OscillatorNode;
  pulleyLfoGain: GainNode;
  cableSource?: AudioBufferSourceNode;
  cableFilter?: BiquadFilterNode;
  cableGain?: GainNode;
}

interface CrowdAudioNodes {
  ctx: AudioContext;
  masterGain: GainNode;
  noiseSource: AudioBufferSourceNode;
  lowFilter: BiquadFilterNode;
  lowGain: GainNode;
  midFilter: BiquadFilterNode;
  midGain: GainNode;
  highFilter: BiquadFilterNode;
  highGain: GainNode;
  lfoA: OscillatorNode;
  lfoAGain: GainNode;
  lfoB: OscillatorNode;
  lfoBGain: GainNode;
}

let audioCtx: AudioContext | null = null;
let audioCtxCtorUsed: AudioContextCtor | null = null;
let lastLiftDingMs = -Infinity;
let lastLiftFullMs = -Infinity;
let lastAngryMs = -Infinity;
let lastRelayClickMs = -Infinity;
let lastFireAlarmMs = -Infinity;
let lastMetroMs = -Infinity;
let lastCleanMs = -Infinity;
let lastSantaBellsMs = -Infinity;
let currentVolume = 0.85;

let ambientNodes: AmbientNodes | null = null;
let ambientStopTimer: ReturnType<typeof setTimeout> | null = null;
let desiredAmbient = { enabled: false, muted: true, volume: 0.85 };

let liftMotorNodes: LiftMotorNodes | null = null;
let liftMotorStopTimer: ReturnType<typeof setTimeout> | null = null;
let desiredLiftMotor = { movingCount: 0, avgNormSpeed: 0, muted: true, volume: 0.85 };
let wasLiftMotorActive = false;

let crowdNodes: CrowdAudioNodes | null = null;
let crowdStopTimer: ReturnType<typeof setTimeout> | null = null;
let desiredCrowd = { crowdCount: 0, busyFactor: 1, muted: true, volume: 0.85 };

const LIFT_DING_COOLDOWN_MS = 1200;
const LIFT_FULL_COOLDOWN_MS = 1800;
const ANGRY_COOLDOWN_MS = 1400;
const RELAY_CLICK_COOLDOWN_MS = 350;
const FIRE_ALARM_COOLDOWN_MS = 1800;
const METRO_COOLDOWN_MS = 2500;
const CLEAN_COOLDOWN_MS = 900;
const SANTA_BELLS_COOLDOWN_MS = 2000;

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
    teardownCrowdNow();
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
        if (desiredLiftMotor.movingCount > 0 && !desiredLiftMotor.muted) {
          applyLiftMotorAudio();
        }
        if (desiredCrowd.crowdCount > 0 && !desiredCrowd.muted) {
          applyCrowdAudio();
        }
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
  const safeVol = Math.max(0, Math.min(1, volume));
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

  const targetGain = Math.max(0.0002, safeVol * 0.026);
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

  stopSafely(nodes.motorOsc);
  stopSafely(nodes.gearOsc);
  stopSafely(nodes.pulleyLfo);
  stopSafely(nodes.cableSource);
  stopSafely(nodes.gearGain);
  stopSafely(nodes.pulleyLfoGain);
  stopSafely(nodes.cableFilter);
  stopSafely(nodes.cableGain);
  stopSafely(nodes.motorFilter);
  stopSafely(nodes.masterGain);
}

function playLiftRelayClick(ctx: AudioContext, now: number, engaging: boolean, volume: number): void {
  const perfNow = typeof performance !== "undefined" ? performance.now() : Date.now();
  if (perfNow - lastRelayClickMs < RELAY_CLICK_COOLDOWN_MS) return;
  lastRelayClickMs = perfNow;

  const prevVol = currentVolume;
  currentVolume = volume;
  // Classic SimTower subtle mechanical door-latch / brake click (soft & unobtrusive)
  playTone(ctx, {
    type: "sine",
    freqStart: engaging ? 190 : 145,
    freqEnd: engaging ? 115 : 90,
    startTime: now,
    duration: 0.036,
    peakGain: 0.018,
    attack: 0.003,
    filterFreq: 340,
  });
  currentVolume = prevVol;
}

function applyLiftMotorAudio(): void {
  const { movingCount, avgNormSpeed, muted, volume } = desiredLiftMotor;
  const safeVol = Math.max(0, Math.min(1, volume));
  const clampedSpeed = Math.max(0, Math.min(1, avgNormSpeed));
  const shouldPlay = movingCount > 0 && !muted && safeVol > 0.01;

  if (!shouldPlay) {
    const wasActive = wasLiftMotorActive;
    wasLiftMotorActive = false;
    if (!liftMotorNodes) return;
    const nodes = liftMotorNodes;
    try {
      const now = nodes.ctx.currentTime ?? 0;
      if (wasActive && !muted && safeVol > 0.01 && nodes.ctx.state === "running") {
        playLiftRelayClick(nodes.ctx, now, false, safeVol);
      }
      nodes.masterGain.gain.cancelScheduledValues?.(now);
      nodes.masterGain.gain.setValueAtTime(
        Math.max(0.0001, nodes.masterGain.gain.value || 0.0001),
        now,
      );
      nodes.masterGain.gain.linearRampToValueAtTime(0.0001, now + 0.12);
    } catch {
      // Fall through to clean teardown
    }

    if (liftMotorStopTimer !== null) {
      clearTimeout(liftMotorStopTimer);
    }
    liftMotorStopTimer = setTimeout(() => {
      liftMotorStopTimer = null;
      teardownLiftMotorNow();
    }, 150);
    return;
  }

  if (liftMotorStopTimer !== null) {
    clearTimeout(liftMotorStopTimer);
    liftMotorStopTimer = null;
  }

  const ctx = getAudioContext();
  if (!ctx || ctx.state !== "running") return;

  const now = ctx.currentTime ?? 0;
  const countBoost = Math.min(1.2, 1 + (movingCount - 1) * 0.08);
  const speedGainFactor = 0.4 + clampedSpeed * 0.6;
  // Classic SimTower: ultra-gentle, silky traction whisper (never a harsh sawtooth buzz!)
  const targetGain = Math.max(0.0002, safeVol * 0.014 * speedGainFactor * countBoost);
  const motorFreq = 76 + clampedSpeed * 42; // Soft 76Hz -> 118Hz DC hoist glide
  const gearFreq = 152 + clampedSpeed * 84; // Subtle octave harmonic
  const filterFreq = 210 + clampedSpeed * 150;
  const pulleyRate = 3.2 + clampedSpeed * 4.0;

  if (liftMotorNodes && liftMotorNodes.ctx === ctx) {
    wasLiftMotorActive = true;
    try {
      liftMotorNodes.motorOsc.frequency.cancelScheduledValues?.(now);
      liftMotorNodes.motorOsc.frequency.setValueAtTime(
        liftMotorNodes.motorOsc.frequency.value || motorFreq,
        now,
      );
      liftMotorNodes.motorOsc.frequency.linearRampToValueAtTime(motorFreq, now + 0.08);

      liftMotorNodes.gearOsc.frequency.cancelScheduledValues?.(now);
      liftMotorNodes.gearOsc.frequency.setValueAtTime(
        liftMotorNodes.gearOsc.frequency.value || gearFreq,
        now,
      );
      liftMotorNodes.gearOsc.frequency.linearRampToValueAtTime(gearFreq, now + 0.08);

      liftMotorNodes.motorFilter.frequency.cancelScheduledValues?.(now);
      liftMotorNodes.motorFilter.frequency.setValueAtTime(
        liftMotorNodes.motorFilter.frequency.value || filterFreq,
        now,
      );
      liftMotorNodes.motorFilter.frequency.linearRampToValueAtTime(filterFreq, now + 0.08);

      liftMotorNodes.pulleyLfo.frequency.setValueAtTime(pulleyRate, now);

      liftMotorNodes.masterGain.gain.cancelScheduledValues?.(now);
      liftMotorNodes.masterGain.gain.setValueAtTime(
        Math.max(0.0001, liftMotorNodes.masterGain.gain.value || 0.0001),
        now,
      );
      liftMotorNodes.masterGain.gain.linearRampToValueAtTime(targetGain, now + 0.09);
    } catch {
      // Ignore gain automation errors on minimal mocks
    }
    return;
  }

  teardownLiftMotorNow();

  try {
    if (!wasLiftMotorActive) {
      playLiftRelayClick(ctx, now, true, safeVol);
    }
    wasLiftMotorActive = true;

    const masterGain = ctx.createGain();
    const motorFilter = ctx.createBiquadFilter();
    motorFilter.type = "lowpass";
    motorFilter.frequency.setValueAtTime(filterFreq, now);
    if (motorFilter.Q?.setValueAtTime) {
      motorFilter.Q.setValueAtTime(2.1, now);
    }

    masterGain.gain.setValueAtTime(0.0001, now);
    masterGain.gain.linearRampToValueAtTime(targetGain, now + 0.14);

    // Smooth silky electric elevator glide (pure sine — no harsh sawtooth buzz!)
    const motorOsc = ctx.createOscillator();
    motorOsc.type = "sine";
    motorOsc.frequency.setValueAtTime(motorFreq, now);

    // Subtle soft octave harmonic
    const gearOsc = ctx.createOscillator();
    gearOsc.type = "sine";
    gearOsc.frequency.setValueAtTime(gearFreq, now);
    const gearGain = ctx.createGain();
    gearGain.gain.setValueAtTime(0.18, now);

    // Gentle sheave modulation LFO
    const pulleyLfo = ctx.createOscillator();
    pulleyLfo.type = "sine";
    pulleyLfo.frequency.setValueAtTime(pulleyRate, now);
    const pulleyLfoGain = ctx.createGain();
    pulleyLfoGain.gain.setValueAtTime(14, now);
    pulleyLfo.connect(pulleyLfoGain);
    pulleyLfoGain.connect(motorFilter.frequency);

    motorOsc.connect(motorFilter);
    gearOsc.connect(gearGain);
    gearGain.connect(motorFilter);

    // Soft airy shaft wind / cable whisper (classic SimTower elevator glide)
    let cableSource: AudioBufferSourceNode | undefined;
    let cableFilter: BiquadFilterNode | undefined;
    let cableGain: GainNode | undefined;
    if (
      typeof ctx.createBuffer === "function" &&
      typeof ctx.createBufferSource === "function"
    ) {
      const sampleRate = ctx.sampleRate || 44100;
      const length = Math.max(1024, Math.floor(sampleRate * 1.5));
      const buffer = ctx.createBuffer(1, length, sampleRate);
      const channel = buffer.getChannelData(0);
      let prev = 0;
      for (let i = 0; i < length; i++) {
        prev = (prev + 0.08 * (Math.random() * 2 - 1)) / 1.08;
        channel[i] = prev * 2.2;
      }
      cableSource = ctx.createBufferSource();
      cableSource.buffer = buffer;
      cableSource.loop = true;

      cableFilter = ctx.createBiquadFilter();
      cableFilter.type = "bandpass";
      cableFilter.frequency.setValueAtTime(520, now);
      if (cableFilter.Q?.setValueAtTime) {
        cableFilter.Q.setValueAtTime(1.4, now);
      }

      cableGain = ctx.createGain();
      cableGain.gain.setValueAtTime(0.1, now);

      cableSource.connect(cableFilter);
      cableFilter.connect(cableGain);
      cableGain.connect(masterGain);
      cableSource.start(now);
    }

    motorFilter.connect(masterGain);
    masterGain.connect(ctx.destination);

    motorOsc.start(now);
    gearOsc.start(now);
    pulleyLfo.start(now);

    liftMotorNodes = {
      ctx,
      masterGain,
      motorFilter,
      motorOsc,
      gearOsc,
      gearGain,
      pulleyLfo,
      pulleyLfoGain,
      cableSource,
      cableFilter,
      cableGain,
    };
  } catch {
    teardownLiftMotorNow();
  }
}

/**
 * Drives the continuous procedural elevator traction motor, pulley whirr & steel cable sound
 * whenever one or more lift cars are moving. Pitch & volume track lift velocity smoothly!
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

function teardownCrowdNow(): void {
  if (crowdStopTimer !== null) {
    clearTimeout(crowdStopTimer);
    crowdStopTimer = null;
  }
  const nodes = crowdNodes;
  crowdNodes = null;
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

  stopSafely(nodes.noiseSource);
  stopSafely(nodes.lfoA);
  stopSafely(nodes.lfoB);
  stopSafely(nodes.lfoAGain);
  stopSafely(nodes.lfoBGain);
  stopSafely(nodes.lowFilter);
  stopSafely(nodes.midFilter);
  stopSafely(nodes.highFilter);
  stopSafely(nodes.lowGain);
  stopSafely(nodes.midGain);
  stopSafely(nodes.highGain);
  stopSafely(nodes.masterGain);
}

function applyCrowdAudio(): void {
  const { crowdCount, busyFactor, muted, volume } = desiredCrowd;
  const safeVol = Math.max(0, Math.min(1, volume));
  const shouldPlay = crowdCount >= 2 && !muted && safeVol > 0.01;

  if (!shouldPlay) {
    if (!crowdNodes) return;
    const nodes = crowdNodes;
    try {
      const now = nodes.ctx.currentTime ?? 0;
      nodes.masterGain.gain.cancelScheduledValues?.(now);
      nodes.masterGain.gain.setValueAtTime(
        Math.max(0.0001, nodes.masterGain.gain.value || 0.0001),
        now,
      );
      nodes.masterGain.gain.linearRampToValueAtTime(0.0001, now + 0.18);
    } catch {
      // Ignore gain automation errors on minimal mocks
    }
    if (crowdStopTimer !== null) clearTimeout(crowdStopTimer);
    crowdStopTimer = setTimeout(() => {
      crowdStopTimer = null;
      teardownCrowdNow();
    }, 220);
    return;
  }

  if (crowdStopTimer !== null) {
    clearTimeout(crowdStopTimer);
    crowdStopTimer = null;
  }

  const ctx = getAudioContext();
  if (!ctx || ctx.state !== "running") return;
  if (
    typeof ctx.createBuffer !== "function" ||
    typeof ctx.createBufferSource !== "function"
  ) {
    return;
  }

  const now = ctx.currentTime ?? 0;
  // Scale crowd murmur smoothly from gentle lobby chatter (2-10 pax) to lively rush bustle (60-140 pax)
  const crowdNorm = Math.min(1, Math.sqrt(Math.max(0, crowdCount) / 90));
  const safeBusy = Math.max(0.35, Math.min(1.4, busyFactor));
  const targetGain = Math.max(0.0002, safeVol * (0.012 + crowdNorm * 0.044) * safeBusy);

  if (crowdNodes && crowdNodes.ctx === ctx) {
    try {
      crowdNodes.masterGain.gain.cancelScheduledValues?.(now);
      crowdNodes.masterGain.gain.setValueAtTime(
        Math.max(0.0001, crowdNodes.masterGain.gain.value || 0.0001),
        now,
      );
      crowdNodes.masterGain.gain.linearRampToValueAtTime(targetGain, now + 0.25);
      crowdNodes.midFilter.frequency.setValueAtTime(780 + crowdNorm * 220, now);
    } catch {
      // Ignore automation errors on minimal mocks
    }
    return;
  }

  teardownCrowdNow();

  try {
    const sampleRate = ctx.sampleRate || 44100;
    const length = Math.max(2048, Math.floor(sampleRate * 4));
    const buffer = ctx.createBuffer(1, length, sampleRate);
    const channel = buffer.getChannelData(0);

    // Paul Kellet pink noise approximation with gentle syllabic envelope pockets for natural crowd murmur
    let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.99886 * b0 + white * 0.0555179;
      b1 = 0.99332 * b1 + white * 0.0750759;
      b2 = 0.96900 * b2 + white * 0.1538520;
      b3 = 0.86650 * b3 + white * 0.3104856;
      b4 = 0.55000 * b4 + white * 0.5329522;
      b5 = -0.7616 * b5 - white * 0.0168980;
      const pink = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.12;
      b6 = white * 0.115926;
      // Organic overlapping syllabic chatter cadence so it reads as people murmuring, not static hiss
      const t = i / sampleRate;
      const cadence =
        0.72 +
        0.16 * Math.sin(t * Math.PI * 2 * 2.25) +
        0.12 * Math.sin(t * Math.PI * 2 * 3.75 + 1.3);
      channel[i] = pink * cadence;
    }
    // Seamless crossfade over last 400 samples to prevent loop clicks
    const fade = Math.min(400, Math.floor(length / 8));
    for (let i = 0; i < fade; i++) {
      const a = i / fade;
      channel[length - fade + i] =
        channel[length - fade + i] * (1 - a) + channel[i] * a;
    }

    const noiseSource = ctx.createBufferSource();
    noiseSource.buffer = buffer;
    noiseSource.loop = true;

    const masterGain = ctx.createGain();
    masterGain.gain.setValueAtTime(0.0001, now);
    masterGain.gain.linearRampToValueAtTime(targetGain, now + 0.4);

    // 3 human voice-formant bandpass beds: warm lobby murmur (360Hz), chatter (860Hz), airy bustle (1850Hz)
    const lowFilter = ctx.createBiquadFilter();
    lowFilter.type = "bandpass";
    lowFilter.frequency.setValueAtTime(360, now);
    lowFilter.Q?.setValueAtTime?.(1.5, now);
    const lowGain = ctx.createGain();
    lowGain.gain.setValueAtTime(0.58, now);

    const midFilter = ctx.createBiquadFilter();
    midFilter.type = "bandpass";
    midFilter.frequency.setValueAtTime(780 + crowdNorm * 220, now);
    midFilter.Q?.setValueAtTime?.(2.1, now);
    const midGain = ctx.createGain();
    midGain.gain.setValueAtTime(0.5, now);

    const highFilter = ctx.createBiquadFilter();
    highFilter.type = "bandpass";
    highFilter.frequency.setValueAtTime(1850, now);
    highFilter.Q?.setValueAtTime?.(2.5, now);
    const highGain = ctx.createGain();
    highGain.gain.setValueAtTime(0.16, now);

    // Slow organic LFO swells on mid & upper voice bands so the crowd feels alive
    const lfoA = ctx.createOscillator();
    lfoA.type = "sine";
    lfoA.frequency.setValueAtTime(0.23, now);
    const lfoAGain = ctx.createGain();
    lfoAGain.gain.setValueAtTime(0.16, now);
    lfoA.connect(lfoAGain);
    lfoAGain.connect(midGain.gain);

    const lfoB = ctx.createOscillator();
    lfoB.type = "sine";
    lfoB.frequency.setValueAtTime(0.37, now);
    const lfoBGain = ctx.createGain();
    lfoBGain.gain.setValueAtTime(0.06, now);
    lfoB.connect(lfoBGain);
    lfoBGain.connect(highGain.gain);

    noiseSource.connect(lowFilter);
    lowFilter.connect(lowGain);
    lowGain.connect(masterGain);

    noiseSource.connect(midFilter);
    midFilter.connect(midGain);
    midGain.connect(masterGain);

    noiseSource.connect(highFilter);
    highFilter.connect(highGain);
    highGain.connect(masterGain);

    masterGain.connect(ctx.destination);

    noiseSource.start(now);
    lfoA.start(now);
    lfoB.start(now);

    crowdNodes = {
      ctx,
      masterGain,
      noiseSource,
      lowFilter,
      lowGain,
      midFilter,
      midGain,
      highFilter,
      highGain,
      lfoA,
      lfoAGain,
      lfoB,
      lfoBGain,
    };
  } catch {
    teardownCrowdNow();
  }
}

/**
 * Drives classic SimTower background crowd chatter & lobby murmur scaled by live tower population.
 * Gracefully no-ops in SSR or when Web Audio is unavailable.
 */
export function updateCrowdAudio(
  crowdCount: number,
  busyFactor: number,
  muted: boolean,
  volume: number,
): void {
  desiredCrowd = { crowdCount, busyFactor, muted, volume };
  applyCrowdAudio();
}

/**
 * Call from a user gesture (pointerdown / keydown) to eagerly unlock Web Audio.
 */
export function unlockAudio(): void {
  const ctx = getAudioContext();
  if (!ctx) return;
  if (ctx.state === "suspended" && typeof ctx.resume === "function") {
    void ctx
      .resume()
      .then(() => {
        if (desiredAmbient.enabled && !desiredAmbient.muted) {
          applyAmbientAudio();
        }
        if (desiredLiftMotor.movingCount > 0 && !desiredLiftMotor.muted) {
          applyLiftMotorAudio();
        }
        if (desiredCrowd.crowdCount >= 2 && !desiredCrowd.muted) {
          applyCrowdAudio();
        }
      })
      .catch(() => {});
  } else if (ctx.state === "running") {
    if (desiredAmbient.enabled && !desiredAmbient.muted) {
      applyAmbientAudio();
    }
    if (desiredLiftMotor.movingCount > 0 && !desiredLiftMotor.muted) {
      applyLiftMotorAudio();
    }
    if (desiredCrowd.crowdCount >= 2 && !desiredCrowd.muted) {
      applyCrowdAudio();
    }
  }
}

/**
 * Resets cached Web Audio context, cooldown timers, and ambient/motor/crowd nodes (for tests).
 */
export function resetAudioState(): void {
  teardownAmbientNow();
  teardownLiftMotorNow();
  teardownCrowdNow();
  audioCtx = null;
  audioCtxCtorUsed = null;
  lastLiftDingMs = -Infinity;
  lastLiftFullMs = -Infinity;
  lastAngryMs = -Infinity;
  lastRelayClickMs = -Infinity;
  lastFireAlarmMs = -Infinity;
  lastMetroMs = -Infinity;
  lastCleanMs = -Infinity;
  lastSantaBellsMs = -Infinity;
  currentVolume = 0.85;
  desiredAmbient = { enabled: false, muted: true, volume: 0.85 };
  desiredLiftMotor = { movingCount: 0, avgNormSpeed: 0, muted: true, volume: 0.85 };
  desiredCrowd = { crowdCount: 0, busyFactor: 1, muted: true, volume: 0.85 };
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

  // Classic 1994 SimTower brass tubular elevator "Ding-Dong" bell + soft pneumatic door slide
  // Note 1 ("Ding"): crisp B5 (987.77Hz) bell strike + bright octave shimmer
  playTone(ctx, {
    type: "sine",
    freqStart: 987.77,
    startTime: now,
    duration: 0.44,
    peakGain: 0.11,
    attack: 0.002,
  });
  playTone(ctx, {
    type: "triangle",
    freqStart: 1975.53,
    startTime: now,
    duration: 0.18,
    peakGain: 0.032,
    attack: 0.002,
  });
  // Note 2 ("Dong"): warm G5 (783.99Hz) resonant elevator chime
  playTone(ctx, {
    type: "sine",
    freqStart: 783.99,
    startTime: now + 0.11,
    duration: 0.56,
    peakGain: 0.1,
    attack: 0.003,
  });
  // Soft pneumatic elevator doors sliding open ("shhhk")
  playNoiseBurst(ctx, now + 0.05, 0.14, 1350, 1.8, 0.026);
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

  // Classic gentle muffled SimTower full-car double tone (warm low-passed triangle, non-grating)
  playTone(ctx, {
    type: "triangle",
    freqStart: 523.25,
    freqEnd: 493.88,
    startTime: now,
    duration: 0.09,
    peakGain: 0.055,
    attack: 0.004,
    filterFreq: 860,
  });
  playTone(ctx, {
    type: "triangle",
    freqStart: 440,
    freqEnd: 415.3,
    startTime: now + 0.11,
    duration: 0.12,
    peakGain: 0.055,
    attack: 0.004,
    filterFreq: 760,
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
  if (muted || volume <= 0.01) return;
  currentVolume = Math.max(0, Math.min(1, volume));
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
