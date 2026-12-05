import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  playSound,
  resetAudioState,
  setAmbientAudio,
  unlockAudio,
  updateLiftMotorAudio,
} from "../audio";

interface MockAudioParam {
  value: number;
  setValueAtTime: ReturnType<typeof vi.fn>;
  linearRampToValueAtTime: ReturnType<typeof vi.fn>;
  exponentialRampToValueAtTime: ReturnType<typeof vi.fn>;
  cancelScheduledValues: ReturnType<typeof vi.fn>;
}

function createMockParam(initial = 0): MockAudioParam {
  const param: MockAudioParam = {
    value: initial,
    setValueAtTime: vi.fn((v: number) => {
      param.value = v;
    }),
    linearRampToValueAtTime: vi.fn((v: number) => {
      param.value = v;
    }),
    exponentialRampToValueAtTime: vi.fn((v: number) => {
      param.value = v;
    }),
    cancelScheduledValues: vi.fn(),
  };
  return param;
}

class MockAudioContext {
  state: AudioContextState = "running";
  currentTime = 1.0;
  sampleRate = 44100;
  destination = {};

  oscillators: Array<{
    type: OscillatorType;
    frequency: MockAudioParam;
    connect: ReturnType<typeof vi.fn>;
    disconnect: ReturnType<typeof vi.fn>;
    start: ReturnType<typeof vi.fn>;
    stop: ReturnType<typeof vi.fn>;
  }> = [];

  gains: Array<{
    gain: MockAudioParam;
    connect: ReturnType<typeof vi.fn>;
    disconnect: ReturnType<typeof vi.fn>;
  }> = [];

  filters: Array<{
    type: BiquadFilterType;
    frequency: MockAudioParam;
    Q: MockAudioParam;
    connect: ReturnType<typeof vi.fn>;
    disconnect: ReturnType<typeof vi.fn>;
  }> = [];

  bufferSources: Array<{
    buffer: unknown;
    loop: boolean;
    connect: ReturnType<typeof vi.fn>;
    disconnect: ReturnType<typeof vi.fn>;
    start: ReturnType<typeof vi.fn>;
    stop: ReturnType<typeof vi.fn>;
  }> = [];

  resume = vi.fn(async () => {
    this.state = "running";
  });

  createOscillator() {
    const osc = {
      type: "sine" as OscillatorType,
      frequency: createMockParam(440),
      connect: vi.fn(),
      disconnect: vi.fn(),
      start: vi.fn(),
      stop: vi.fn(),
    };
    this.oscillators.push(osc);
    return osc;
  }

  createGain() {
    const node = {
      gain: createMockParam(1),
      connect: vi.fn(),
      disconnect: vi.fn(),
    };
    this.gains.push(node);
    return node;
  }

  createBiquadFilter() {
    const filter = {
      type: "lowpass" as BiquadFilterType,
      frequency: createMockParam(1000),
      Q: createMockParam(1),
      connect: vi.fn(),
      disconnect: vi.fn(),
    };
    this.filters.push(filter);
    return filter;
  }

  createBuffer(_channels: number, length: number) {
    const data = new Float32Array(length);
    return {
      getChannelData: () => data,
    };
  }

  createBufferSource() {
    const src = {
      buffer: null as unknown,
      loop: false,
      connect: vi.fn(),
      disconnect: vi.fn(),
      start: vi.fn(),
      stop: vi.fn(),
    };
    this.bufferSources.push(src);
    return src;
  }
}

describe("Procedural Web Audio Engine (src/game/audio.ts)", () => {
  let activeCtx: MockAudioContext | null = null;

  function installMockAudioContext() {
    activeCtx = null;
    class TrackedAudioContext extends MockAudioContext {
      constructor() {
        super();
        activeCtx = this;
      }
    }
    vi.stubGlobal("AudioContext", TrackedAudioContext);
  }

  beforeEach(() => {
    vi.useFakeTimers();
    resetAudioState();
  });

  afterEach(() => {
    resetAudioState();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("silences output when muted or volume is near zero", () => {
    installMockAudioContext();

    playSound("build", true, 0.9);
    expect(activeCtx).toBeNull();

    playSound("build", false, 0.005);
    expect(activeCtx).toBeNull();

    // Unmuted call with positive volume creates tones
    playSound("click", false, 0.8);
    expect(activeCtx).not.toBeNull();
    expect(activeCtx!.oscillators.length).toBe(1);

    // Muted call after initialization still creates no new oscillators
    playSound("star_up", true, 0.9);
    expect(activeCtx!.oscillators.length).toBe(1);
  });

  it("scales peak gain linearly with the master volume argument", () => {
    installMockAudioContext();

    playSound("click", false, 1.0);
    const fullVolPeak =
      activeCtx!.gains[0].gain.linearRampToValueAtTime.mock.calls[0][0] as number;

    playSound("click", false, 0.25);
    const quarterVolPeak =
      activeCtx!.gains[1].gain.linearRampToValueAtTime.mock.calls[0][0] as number;

    expect(fullVolPeak).toBeGreaterThan(0);
    expect(quarterVolPeak).toBeCloseTo(fullVolPeak * 0.25, 5);
  });

  it("throttles lift_ding and lift_full with cooldown windows", () => {
    installMockAudioContext();

    // First lift_ding plays (3 harmonic oscillators)
    playSound("lift_ding", false, 0.8);
    const afterFirstDing = activeCtx!.oscillators.length;
    expect(afterFirstDing).toBe(3);

    // Immediate second lift_ding is throttled
    playSound("lift_ding", false, 0.8);
    expect(activeCtx!.oscillators.length).toBe(afterFirstDing);

    // Advance past 1200ms cooldown -> plays again
    vi.advanceTimersByTime(1300);
    playSound("lift_ding", false, 0.8);
    expect(activeCtx!.oscillators.length).toBe(afterFirstDing * 2);

    // First lift_full plays (2 square-wave beeps)
    const beforeFull = activeCtx!.oscillators.length;
    playSound("lift_full", false, 0.8);
    expect(activeCtx!.oscillators.length).toBe(beforeFull + 2);

    // Immediate second lift_full is throttled
    playSound("lift_full", false, 0.8);
    expect(activeCtx!.oscillators.length).toBe(beforeFull + 2);

    // Advance past 1800ms cooldown -> plays again
    vi.advanceTimersByTime(1900);
    playSound("lift_full", false, 0.8);
    expect(activeCtx!.oscillators.length).toBe(beforeFull + 4);
  });

  it("plays regal VIP fanfare and 3-note contract chord", () => {
    installMockAudioContext();

    playSound("vip", false, 0.85);
    const vipOscCount = activeCtx!.oscillators.length;
    // 3 brass + 3 chime overtones + 1 crown sparkle = 7 tones
    expect(vipOscCount).toBeGreaterThanOrEqual(6);
    expect(activeCtx!.oscillators.every((o) => o.start.mock.calls.length === 1)).toBe(
      true,
    );

    playSound("contract", false, 0.85);
    expect(activeCtx!.oscillators.length).toBe(vipOscCount + 3);
  });

  it("starts and cleanly stops ambient tower hum via setAmbientAudio", () => {
    installMockAudioContext();

    setAmbientAudio(true, false, 0.7);
    expect(activeCtx).not.toBeNull();
    // 2 warm drones + 1 LFO = 3 oscillators, plus low-pass filter
    expect(activeCtx!.oscillators.length).toBe(3);
    expect(activeCtx!.filters.length).toBe(1);
    expect(activeCtx!.filters[0].type).toBe("lowpass");

    const startedOscs = [...activeCtx!.oscillators];
    setAmbientAudio(false, false, 0.7);
    vi.advanceTimersByTime(200);

    for (const osc of startedOscs) {
      expect(osc.stop).toHaveBeenCalledTimes(1);
      expect(osc.disconnect).toHaveBeenCalledTimes(1);
    }
  });

  it("drives mechanical lift motor sound when moving and stops cleanly when idle", () => {
    installMockAudioContext();

    updateLiftMotorAudio(1, 0.4, false, 0.85);
    expect(activeCtx).not.toBeNull();
    // Relay click + motor sawtooth + gear triangle + pulley LFO
    expect(activeCtx!.oscillators.length).toBeGreaterThanOrEqual(3);
    expect(activeCtx!.bufferSources.length).toBe(1);

    // Modulating speed while moving reuses existing nodes without spawning duplicates
    const countAfterStart = activeCtx!.oscillators.length;
    updateLiftMotorAudio(2, 0.95, false, 0.85);
    expect(activeCtx!.oscillators.length).toBe(countAfterStart);

    // Stopping all lifts cleanly fades out and stops motor oscillators
    const motorOscs = activeCtx!.oscillators.slice(-3);
    updateLiftMotorAudio(0, 0, false, 0.85);
    vi.advanceTimersByTime(200);
    for (const osc of motorOscs) {
      expect(osc.stop).toHaveBeenCalledTimes(1);
      expect(osc.disconnect).toHaveBeenCalledTimes(1);
    }
  });

  it("gracefully no-ops when AudioContext is absent (SSR / headless)", () => {
    vi.stubGlobal("AudioContext", undefined);
    vi.stubGlobal("webkitAudioContext", undefined);

    expect(() => unlockAudio()).not.toThrow();
    expect(() => playSound("build", false, 0.85)).not.toThrow();
    expect(() => playSound("vip", false, 0.85)).not.toThrow();
    expect(() => setAmbientAudio(true, false, 0.6)).not.toThrow();
    expect(() => setAmbientAudio(false, true, 0)).not.toThrow();
    expect(() => updateLiftMotorAudio(2, 0.8, false, 0.85)).not.toThrow();
    expect(() => updateLiftMotorAudio(0, 0, true, 0)).not.toThrow();
  });
});
