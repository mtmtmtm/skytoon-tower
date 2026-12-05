import type { SoundEvent } from "./types";

type AudioContextCtor = typeof AudioContext;

let audioCtx: AudioContext | null = null;
let lastLiftDingMs = 0;
let lastLiftFullMs = 0;
let lastAngryMs = 0;
let currentVolume = 0.85;

const LIFT_DING_COOLDOWN_MS = 1200;
const LIFT_FULL_COOLDOWN_MS = 1800;
const ANGRY_COOLDOWN_MS = 1400;

function getAudioContext(): AudioContext | null {
  if (typeof window === "undefined") return null;

  if (!audioCtx) {
    const win = window as unknown as {
      AudioContext?: AudioContextCtor;
      webkitAudioContext?: AudioContextCtor;
    };
    const Ctor = win.AudioContext ?? win.webkitAudioContext;
    if (!Ctor) return null;
    try {
      audioCtx = new Ctor();
    } catch {
      return null;
    }
  }

  const ctx = audioCtx;
  if (!ctx) return null;

  if (ctx.state === "suspended") {
    void ctx.resume().catch(() => {
      // Ignore autoplay blocks until user gesture unlocks audio
    });
  }

  return ctx;
}

/**
 * Call from a user gesture (pointerdown / keydown) to eagerly unlock Web Audio.
 */
export function unlockAudio(): void {
  const ctx = getAudioContext();
  if (ctx && ctx.state === "suspended") {
    void ctx.resume().catch(() => {});
  }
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
  }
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
      startTime + duration
    );
  }

  const scaledPeak = Math.max(0.0002, peakGain * currentVolume);
  gain.gain.setValueAtTime(0.0001, startTime);
  gain.gain.linearRampToValueAtTime(scaledPeak, startTime + Math.min(attack, duration * 0.4));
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
  const perfNow = typeof performance !== "undefined" ? performance.now() : Date.now();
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

function playAngry(ctx: AudioContext, now: number): void {
  // Throttle frustration boops so full-lift crowd rejections stay playful
  const perfNow = typeof performance !== "undefined" ? performance.now() : Date.now();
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
  const perfNow = typeof performance !== "undefined" ? performance.now() : Date.now();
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
