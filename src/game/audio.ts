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

let audioCtx: AudioContext | null = null;
let audioCtxCtorUsed: AudioContextCtor | null = null;
let lastLiftDingMs = -Infinity;
let lastLiftFullMs = -Infinity;
let lastAngryMs = -Infinity;
let lastRelayClickMs = -Infinity;
let currentVolume = 0.85;

let ambientNodes: AmbientNodes | null = null;
let ambientStopTimer: ReturnType<typeof setTimeout> | null = null;
let desiredAmbient = { enabled: false, muted: true, volume: 0.85 };

let liftMotorNodes: LiftMotorNodes | null = null;
let liftMotorStopTimer: ReturnType<typeof setTimeout> | null = null;
let desiredLiftMotor = { movingCount: 0, avgNormSpeed: 0, muted: true, volume: 0.85 };
let wasLiftMotorActive = false;

const LIFT_DING_COOLDOWN_MS = 1200;
const LIFT_FULL_COOLDOWN_MS = 1800;
const ANGRY_COOLDOWN_MS = 1400;
const RELAY_CLICK_COOLDOWN_MS = 350;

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
  // Tactile low mechanical solenoid/brake relay clunk
  playTone(ctx, {
    type: "triangle",
    freqStart: engaging ? 155 : 120,
    freqEnd: engaging ? 92 : 68,
    startTime: now,
    duration: 0.055,
    peakGain: 0.048,
    attack: 0.004,
    filterFreq: 420,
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
  const countBoost = Math.min(1.35, 1 + (movingCount - 1) * 0.14);
  const speedGainFactor = 0.45 + clampedSpeed * 0.55;
  const targetGain = Math.max(0.0002, safeVol * 0.042 * speedGainFactor * countBoost);
  const motorFreq = 58 + clampedSpeed * 56; // 58Hz launch -> 114Hz cruise
  const gearFreq = 118 + clampedSpeed * 112; // harmonic traction gear whirr
  const filterFreq = 260 + clampedSpeed * 280;
  const pulleyRate = 5.5 + clampedSpeed * 8.5;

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

    // Warm electric traction hoist hum (tracks elevator inertia velocity!)
    const motorOsc = ctx.createOscillator();
    motorOsc.type = "sawtooth";
    motorOsc.frequency.setValueAtTime(motorFreq, now);

    // Subtle harmonic hoist gear / pulley whirr
    const gearOsc = ctx.createOscillator();
    gearOsc.type = "triangle";
    gearOsc.frequency.setValueAtTime(gearFreq, now);
    const gearGain = ctx.createGain();
    gearGain.gain.setValueAtTime(0.45, now);

    // Rhythmic sheave / pulley modulation LFO
    const pulleyLfo = ctx.createOscillator();
    pulleyLfo.type = "sine";
    pulleyLfo.frequency.setValueAtTime(pulleyRate, now);
    const pulleyLfoGain = ctx.createGain();
    pulleyLfoGain.gain.setValueAtTime(36, now);
    pulleyLfo.connect(pulleyLfoGain);
    pulleyLfoGain.connect(motorFilter.frequency);

    motorOsc.connect(motorFilter);
    gearOsc.connect(gearGain);
    gearGain.connect(motorFilter);

    // Soft filtered steel cable friction whisper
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
      for (let i = 0; i < length; i++) {
        channel[i] = Math.random() * 2 - 1;
      }
      cableSource = ctx.createBufferSource();
      cableSource.buffer = buffer;
      cableSource.loop = true;

      cableFilter = ctx.createBiquadFilter();
      cableFilter.type = "bandpass";
      cableFilter.frequency.setValueAtTime(920, now);
      if (cableFilter.Q?.setValueAtTime) {
        cableFilter.Q.setValueAtTime(3.0, now);
      }

      cableGain = ctx.createGain();
      cableGain.gain.setValueAtTime(0.16, now);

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
      })
      .catch(() => {});
  } else if (ctx.state === "running") {
    if (desiredAmbient.enabled && !desiredAmbient.muted) {
      applyAmbientAudio();
    }
    if (desiredLiftMotor.movingCount > 0 && !desiredLiftMotor.muted) {
      applyLiftMotorAudio();
    }
  }
}

/**
 * Resets cached Web Audio context, cooldown timers, and ambient/motor nodes (for tests).
 */
export function resetAudioState(): void {
  teardownAmbientNow();
  teardownLiftMotorNow();
  audioCtx = null;
  audioCtxCtorUsed = null;
  lastLiftDingMs = -Infinity;
  lastLiftFullMs = -Infinity;
  lastAngryMs = -Infinity;
  lastRelayClickMs = -Infinity;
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

  // Classic gentle metallic elevator bell chime: E6 (1318.51Hz) sine + shimmer overtones
  playTone(ctx, {
    type: "sine",
    freqStart: 1318.51,
    startTime: now,
    duration: 0.55,
    peakGain: 0.09,
    attack: 0.004,
  });
  playTone(ctx, {
    type: "triangle",
    freqStart: 2637.02,
    startTime: now,
    duration: 0.28,
    peakGain: 0.035,
    attack: 0.003,
  });
  playTone(ctx, {
    type: "sine",
    freqStart: 3951.07,
    startTime: now,
    duration: 0.16,
    peakGain: 0.015,
    attack: 0.002,
  });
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

  // Cartoon full-elevator double beep ("meep-meep!")
  playTone(ctx, {
    type: "square",
    freqStart: 440,
    freqEnd: 410,
    startTime: now,
    duration: 0.08,
    peakGain: 0.075,
    attack: 0.005,
    filterFreq: 1100,
  });
  playTone(ctx, {
    type: "square",
    freqStart: 370,
    freqEnd: 330,
    startTime: now + 0.095,
    duration: 0.11,
    peakGain: 0.075,
    attack: 0.005,
    filterFreq: 950,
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
  }
}
