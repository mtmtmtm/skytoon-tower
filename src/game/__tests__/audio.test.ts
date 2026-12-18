import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  getAudioMix,
  playSound,
  resetAudioState,
  setAmbientAudio,
  setAudioLevel,
  stopDiegeticSoundscape,
  unlockAudio,
  updateDiegeticSoundscape,
  updateLiftMotorAudio,
} from "../audio";
import type { SoundscapeContext } from "../types";

const BUSY_SOUNDSCAPE: SoundscapeContext = {
  camDist: 36,
  focusFloor: 0,
  cutawayEnabled: true,
  weather: "sunny",
  hour: 12,
  mallFootfall: 60,
  hasActiveStage: true,
  nearMetro: false,
  hasCafe: true,
  hasOffice: true,
  hasHotel: true,
  walkDensity: 0.7,
  indoorCrowd: 0.8,
};

interface MockAudioParam {
  value: number;
  setValueAtTime: ReturnType<typeof vi.fn>;
  linearRampToValueAtTime: ReturnType<typeof vi.fn>;
  exponentialRampToValueAtTime: ReturnType<typeof vi.fn>;
  setTargetAtTime: ReturnType<typeof vi.fn>;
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
    setTargetAtTime: vi.fn((v: number) => {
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

  it("allows a music-only mix and disconnects queued notes on mute", () => {
    installMockAudioContext();
    setAudioLevel("ambience", 0);
    setAudioLevel("effects", 0);
    setAudioLevel("music", 0.5);
    playSound("click", false);
    setAmbientAudio(true, false, 1);
    updateLiftMotorAudio(1, 1, false, 1);
    expect(activeCtx).toBeNull();
    updateDiegeticSoundscape(BUSY_SOUNDSCAPE, false, false, 1, true);
    const ctx = activeCtx!;
    expect(ctx.oscillators.length).toBeGreaterThan(0);
    expect(ctx.bufferSources).toHaveLength(0);
    expect(ctx.gains[0].gain.value).toBe(0.5);
    updateDiegeticSoundscape(BUSY_SOUNDSCAPE, false, true, 1, true);
    expect(ctx.gains[0].disconnect).toHaveBeenCalledTimes(1);
    updateDiegeticSoundscape(BUSY_SOUNDSCAPE, false, false, 1, true);
    const resumed = ctx.oscillators.length;
    stopDiegeticSoundscape();
    updateDiegeticSoundscape(BUSY_SOUNDSCAPE, false, false, 1, true);
    expect(ctx.oscillators.length).toBeGreaterThan(resumed);
    const initial = ctx.oscillators.length;
    setAudioLevel("music", 0);
    updateDiegeticSoundscape(BUSY_SOUNDSCAPE, true, false, 1, true);
    expect(ctx.oscillators).toHaveLength(initial);
  });

  it("persists the channel levels without trusting invalid storage values", () => {
    const saved = new Map<string, string>();
    vi.stubGlobal("window", { localStorage: {
      getItem: (key: string) => saved.get(key),
      setItem: (key: string, value: string) => saved.set(key, value),
    } });
    setAudioLevel("effects", 0.32);
    setAudioLevel("music", -1);
    resetAudioState();
    expect(getAudioMix()).toMatchObject({ effects: 0.32, music: 0 });
    saved.set("skytoon:audioMix", '{"effects":10,"ambience":-1,"music":"incorrect"}');
    resetAudioState();
    expect(getAudioMix()).toMatchObject({ effects: 1, ambience: 0 });
    expect(getAudioMix().music).toBeGreaterThan(0);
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

    // First lift_ding: F#6 bell + 2.0x / 2.76x partials + door-latch click
    playSound("lift_ding", false, 0.8);
    const afterFirstDing = activeCtx!.oscillators.length;
    expect(afterFirstDing).toBe(4);

    // Immediate second lift_ding is throttled
    playSound("lift_ding", false, 0.8);
    expect(activeCtx!.oscillators.length).toBe(afterFirstDing);

    // Advance past 1200ms cooldown -> plays again
    vi.advanceTimersByTime(1300);
    playSound("lift_ding", false, 0.8);
    expect(activeCtx!.oscillators.length).toBe(afterFirstDing * 2);

    // First lift_full plays a soft low double-knock (2 short clicks)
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

  it("starts diegetic beds and stage notes when atmosphere is enabled", () => {
    installMockAudioContext();

    updateDiegeticSoundscape(BUSY_SOUNDSCAPE, true, false, 0.9);
    expect(activeCtx).not.toBeNull();
    // wind/crowd/voice/foot/type/rain buffer loops + metro + foot/type LFOs
    expect(activeCtx!.bufferSources.length).toBeGreaterThanOrEqual(5);
    expect(activeCtx!.oscillators.length).toBeGreaterThanOrEqual(3);
    expect(activeCtx!.bufferSources.every((s) => s.start.mock.calls.length === 1)).toBe(true);

    const beforePlucks = activeCtx!.oscillators.length;
    vi.advanceTimersByTime(2000);
    updateDiegeticSoundscape(BUSY_SOUNDSCAPE, true, false, 0.9);
    // Stage piano shimmer adds fundamental + octave tones
    expect(activeCtx!.oscillators.length).toBeGreaterThan(beforePlucks);

    stopDiegeticSoundscape();
    updateDiegeticSoundscape(BUSY_SOUNDSCAPE, false, false, 0.9);
    // Disabled path must not recreate the graph
    const afterStopBufs = activeCtx!.bufferSources.length;
    updateDiegeticSoundscape(BUSY_SOUNDSCAPE, false, true, 0.9);
    expect(activeCtx!.bufferSources.length).toBe(afterStopBufs);
  });

  it("runs a classic ElevatorMove-style whir while cars move and door blips on start/stop", () => {
    installMockAudioContext();

    updateLiftMotorAudio(2, 0.8, true, 0.85);
    updateLiftMotorAudio(1, 0.4, false, 0);
    expect(activeCtx).toBeNull();

    updateLiftMotorAudio(1, 0.4, false, 0.85);
    expect(activeCtx).not.toBeNull();
    // Door blip (sine+triangle) + continuous sine/triangle whir + tremolo LFO
    expect(activeCtx!.oscillators.length).toBeGreaterThanOrEqual(4);
    expect(activeCtx!.oscillators.some((o) => o.type === "sine")).toBe(true);
    expect(activeCtx!.oscillators.some((o) => o.type === "triangle")).toBe(true);
    expect(activeCtx!.oscillators.every((o) => o.type !== "sawtooth")).toBe(true);
    expect(activeCtx!.bufferSources.length).toBeGreaterThanOrEqual(1);

    const motorOscCount = activeCtx!.oscillators.length;
    const motorBufCount = activeCtx!.bufferSources.length;
    // Speed / car-count updates keep the same ElevatorMove graph alive
    updateLiftMotorAudio(2, 0.95, false, 0.85);
    updateLiftMotorAudio(3, 0.2, false, 0.85);
    expect(activeCtx!.oscillators.length).toBe(motorOscCount);
    expect(activeCtx!.bufferSources.length).toBe(motorBufCount);

    updateLiftMotorAudio(0, 0, false, 0.85);
    // Stop door blip adds one-shots; motor nodes tear down after fade
    expect(activeCtx!.oscillators.length).toBeGreaterThan(motorOscCount);
    vi.advanceTimersByTime(250);
    const continuous = activeCtx!.oscillators.filter((o) => o.start.mock.calls.length === 1 && o.stop.mock.calls.length >= 1);
    expect(continuous.length).toBeGreaterThan(0);
  });

  it("plays all 5 classic SimTower SFX cleanly and handles missing createBuffer in extinguish", () => {
    installMockAudioContext();

    // 1) fire_alarm: 3 filtered klaxon pulses (880Hz -> 660Hz -> 880Hz)
    playSound("fire_alarm", false, 0.85);
    expect(activeCtx!.oscillators.length).toBe(3);
    expect(activeCtx!.filters.length).toBe(3);
    expect(activeCtx!.oscillators.every((o) => o.start.mock.calls.length === 1)).toBe(true);

    // 2) extinguish: filtered white-noise water spray + relief chime (C5 -> G5 + shimmer)
    const beforeExtinguishOscs = activeCtx!.oscillators.length;
    const beforeExtinguishBufs = activeCtx!.bufferSources.length;
    playSound("extinguish", false, 0.85);
    expect(activeCtx!.bufferSources.length).toBe(beforeExtinguishBufs + 1);
    expect(activeCtx!.bufferSources[0].start).toHaveBeenCalledTimes(1);
    expect(activeCtx!.oscillators.length).toBe(beforeExtinguishOscs + 3);

    // 3) clean: 4-note sparkling shimmer arpeggio (C6 -> E6 -> G6 -> C7)
    const beforeClean = activeCtx!.oscillators.length;
    playSound("clean", false, 0.85);
    expect(activeCtx!.oscillators.length).toBe(beforeClean + 4);

    // 4) metro_arrive: subway rumble + two-tone Japanese/metro station chime (E5 -> A5)
    const beforeMetro = activeCtx!.oscillators.length;
    playSound("metro_arrive", false, 0.85);
    expect(activeCtx!.oscillators.length).toBe(beforeMetro + 6);

    // 5) wedding_bells: resonant Cathedral 4-bell carillon with overtones & harmony bed
    const beforeWedding = activeCtx!.oscillators.length;
    playSound("wedding_bells", false, 0.85);
    expect(activeCtx!.oscillators.length).toBe(beforeWedding + 13);
    expect(activeCtx!.oscillators.every((o) => o.start.mock.calls.length === 1)).toBe(true);

    // Verify extinguish gracefully handles minimal AudioContext without createBuffer
    resetAudioState();
    let minimalCtx: MinimalAudioContext | null = null;
    class MinimalAudioContext {
      state: AudioContextState = "running";
      currentTime = 2.0;
      destination = {};
      oscillators: Array<{ start: ReturnType<typeof vi.fn>; stop: ReturnType<typeof vi.fn> }> = [];
      constructor() {
        minimalCtx = this;
      }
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
        return { gain: createMockParam(1), connect: vi.fn(), disconnect: vi.fn() };
      }
      createBiquadFilter() {
        return {
          type: "lowpass" as BiquadFilterType,
          frequency: createMockParam(1000),
          Q: createMockParam(1),
          connect: vi.fn(),
          disconnect: vi.fn(),
        };
      }
    }
    vi.stubGlobal("AudioContext", MinimalAudioContext);
    expect(() => playSound("extinguish", false, 0.8)).not.toThrow();
    expect(minimalCtx).not.toBeNull();
    expect(minimalCtx!.oscillators.length).toBe(3);
  });

  it("enforces cooldowns and mute/volume rules on SimTower SFX (fire_alarm, clean, metro_arrive)", () => {
    installMockAudioContext();

    // Muted or near-zero volume blocks all new SimTower SFX
    playSound("fire_alarm", true, 0.9);
    playSound("extinguish", true, 0.9);
    playSound("clean", true, 0.9);
    playSound("metro_arrive", true, 0.9);
    playSound("wedding_bells", false, 0.005);
    expect(activeCtx).toBeNull();

    // fire_alarm cooldown (1800ms)
    playSound("fire_alarm", false, 0.8);
    const afterFire1 = activeCtx!.oscillators.length;
    expect(afterFire1).toBe(3);
    playSound("fire_alarm", false, 0.8);
    expect(activeCtx!.oscillators.length).toBe(afterFire1);
    vi.advanceTimersByTime(1900);
    playSound("fire_alarm", false, 0.8);
    expect(activeCtx!.oscillators.length).toBe(afterFire1 + 3);

    // clean cooldown (900ms)
    const beforeClean = activeCtx!.oscillators.length;
    playSound("clean", false, 0.8);
    expect(activeCtx!.oscillators.length).toBe(beforeClean + 4);
    playSound("clean", false, 0.8);
    expect(activeCtx!.oscillators.length).toBe(beforeClean + 4);
    vi.advanceTimersByTime(950);
    playSound("clean", false, 0.8);
    expect(activeCtx!.oscillators.length).toBe(beforeClean + 8);

    // metro_arrive cooldown (2500ms)
    const beforeMetro = activeCtx!.oscillators.length;
    playSound("metro_arrive", false, 0.8);
    expect(activeCtx!.oscillators.length).toBe(beforeMetro + 6);
    playSound("metro_arrive", false, 0.8);
    expect(activeCtx!.oscillators.length).toBe(beforeMetro + 6);
    vi.advanceTimersByTime(2600);
    playSound("metro_arrive", false, 0.8);
    expect(activeCtx!.oscillators.length).toBe(beforeMetro + 12);
  });

  it("gracefully no-ops when AudioContext is absent (SSR / headless)", () => {
    vi.stubGlobal("AudioContext", undefined);
    vi.stubGlobal("webkitAudioContext", undefined);

    expect(() => unlockAudio()).not.toThrow();
    expect(() => playSound("build", false, 0.85)).not.toThrow();
    expect(() => playSound("vip", false, 0.85)).not.toThrow();
    expect(() => playSound("fire_alarm", false, 0.85)).not.toThrow();
    expect(() => playSound("extinguish", false, 0.85)).not.toThrow();
    expect(() => playSound("clean", false, 0.85)).not.toThrow();
    expect(() => playSound("metro_arrive", false, 0.85)).not.toThrow();
    expect(() => playSound("wedding_bells", false, 0.85)).not.toThrow();
    expect(() => playSound("quarter_report", false, 0.85)).not.toThrow();
    expect(() => playSound("treasure", false, 0.85)).not.toThrow();
    expect(() => playSound("santa_bells", false, 0.85)).not.toThrow();
    expect(() => playSound("camera_shutter", false, 0.85)).not.toThrow();
    expect(() => playSound("shop_open", false, 0.85)).not.toThrow();
    expect(() => playSound("land_expand", false, 0.85)).not.toThrow();
    expect(() => setAmbientAudio(true, false, 0.6)).not.toThrow();
    expect(() => setAmbientAudio(false, true, 0)).not.toThrow();
    expect(() => updateLiftMotorAudio(2, 0.8, false, 0.85)).not.toThrow();
    expect(() => updateLiftMotorAudio(0, 0, true, 0)).not.toThrow();
  });

  it("plays the classic SimTower F#6 elevator bell and a door latch 40ms later", () => {
    installMockAudioContext();

    playSound("lift_ding", false, 1);
    expect(activeCtx).not.toBeNull();
    const freqs = activeCtx!.oscillators.map(
      (osc) => osc.frequency.setValueAtTime.mock.calls[0][0] as number,
    );
    expect(freqs[0]).toBe(1480);
    expect(freqs[1]).toBe(2960);
    expect(freqs[2]).toBeCloseTo(1480 * 2.76, 5);
    expect(activeCtx!.oscillators[0].start.mock.calls[0][0]).toBe(1);
    expect(activeCtx!.oscillators[0].stop.mock.calls[0][0]).toBeCloseTo(1.67, 5);
    const attackTime = activeCtx!.gains[0].gain.linearRampToValueAtTime.mock.calls[0][1] as number;
    expect(attackTime).toBeCloseTo(1.002, 5);
    expect(activeCtx!.oscillators[3].start.mock.calls[0][0]).toBeCloseTo(1.04, 5);
    expect(activeCtx!.bufferSources.length).toBe(1);
    expect(activeCtx!.bufferSources[0].start.mock.calls[0][0]).toBeCloseTo(1.04, 5);
    expect(activeCtx!.bufferSources[0].loop).toBe(false);
  });

  it("plays quarter_report, treasure, and santa_bells with mute, volume, cooldown, and reset", () => {
    installMockAudioContext();

    playSound("quarter_report", true, 0.9);
    playSound("treasure", true, 0.9);
    playSound("santa_bells", true, 0.9);
    playSound("quarter_report", false, 0.005);
    playSound("treasure", false, 0);
    playSound("santa_bells", false, 0.01);
    expect(activeCtx).toBeNull();

    // Quarterly report: 3 brass saws + 3 marimba triangles
    playSound("quarter_report", false, 1);
    expect(activeCtx).not.toBeNull();
    expect(activeCtx!.oscillators.length).toBe(6);
    expect(activeCtx!.filters.length).toBe(3);
    expect(activeCtx!.oscillators.every((o) => o.start.mock.calls.length === 1)).toBe(true);
    const fullVolPeak = activeCtx!.gains[0].gain.linearRampToValueAtTime.mock
      .calls[0][0] as number;

    // Second report is not throttled, and peak gain scales with master volume
    playSound("quarter_report", false, 0.5);
    expect(activeCtx!.oscillators.length).toBe(12);
    const halfVolPeak = activeCtx!.gains[6].gain.linearRampToValueAtTime.mock
      .calls[0][0] as number;
    expect(fullVolPeak).toBeGreaterThan(0);
    expect(halfVolPeak).toBeCloseTo(fullVolPeak * 0.5, 5);

    // Treasure: 4-note ascending coin arpeggio + 2 shimmer partials
    const beforeTreasure = activeCtx!.oscillators.length;
    playSound("treasure", false, 0.85);
    expect(activeCtx!.oscillators.length).toBe(beforeTreasure + 6);
    playSound("treasure", false, 0.85);
    expect(activeCtx!.oscillators.length).toBe(beforeTreasure + 12);

    // Santa bells: 4 high jingle bells × fundamental + octave partial, then a 2000ms cooldown
    const beforeSanta = activeCtx!.oscillators.length;
    playSound("santa_bells", false, 0.85);
    expect(activeCtx!.oscillators.length).toBe(beforeSanta + 8);
    playSound("santa_bells", false, 0.85);
    expect(activeCtx!.oscillators.length).toBe(beforeSanta + 8);

    vi.advanceTimersByTime(2100);
    playSound("santa_bells", false, 0.85);
    expect(activeCtx!.oscillators.length).toBe(beforeSanta + 16);

    // Immediate replay is throttled again until resetAudioState clears the cooldown
    playSound("santa_bells", false, 0.85);
    expect(activeCtx!.oscillators.length).toBe(beforeSanta + 16);

    resetAudioState();
    playSound("santa_bells", false, 0.8);
    expect(activeCtx).not.toBeNull();
    expect(activeCtx!.oscillators.length).toBe(8);
    expect(activeCtx!.oscillators.every((o) => o.start.mock.calls.length === 1)).toBe(true);
  });

  it("plays camera_shutter, shop_open, and land_expand with mute, volume, and no AudioContext", () => {
    installMockAudioContext();

    playSound("camera_shutter", true, 0.9);
    playSound("shop_open", true, 0.9);
    playSound("land_expand", true, 0.9);
    playSound("camera_shutter", false, 0.005);
    playSound("shop_open", false, 0);
    playSound("land_expand", false, 0.01);
    expect(activeCtx).toBeNull();

    // DSLR shutter: noise click + slap transient + body snap
    playSound("camera_shutter", false, 1);
    expect(activeCtx).not.toBeNull();
    expect(activeCtx!.bufferSources.length).toBe(1);
    expect(activeCtx!.bufferSources[0].start).toHaveBeenCalledTimes(1);
    expect(activeCtx!.oscillators.length).toBe(2);
    const fullVolPeak = activeCtx!.gains[0].gain.linearRampToValueAtTime.mock
      .calls[0][0] as number;

    // Not throttled — a second postcard export clicks again, scaled by volume
    playSound("camera_shutter", false, 0.5);
    expect(activeCtx!.bufferSources.length).toBe(2);
    expect(activeCtx!.oscillators.length).toBe(4);
    const halfVolPeak = activeCtx!.gains[3].gain.linearRampToValueAtTime.mock
      .calls[0][0] as number;
    expect(fullVolPeak).toBeGreaterThan(0);
    expect(halfVolPeak).toBeCloseTo(fullVolPeak * 0.5, 5);

    // Storefront bell (fundamental + partial) + bright major triad
    const beforeShop = activeCtx!.oscillators.length;
    playSound("shop_open", false, 0.85);
    expect(activeCtx!.oscillators.length).toBe(beforeShop + 5);
    expect(
      activeCtx!.oscillators.slice(beforeShop).every((o) => o.start.mock.calls.length === 1),
    ).toBe(true);

    // Low-to-high expansion chord: each voice ramps upward
    const beforeLand = activeCtx!.oscillators.length;
    playSound("land_expand", false, 0.85);
    expect(activeCtx!.oscillators.length).toBe(beforeLand + 4);
    const landVoices = activeCtx!.oscillators.slice(beforeLand);
    expect(landVoices.length).toBe(4);
    for (const voice of landVoices) {
      const startFreq = voice.frequency.setValueAtTime.mock.calls[0][0] as number;
      const endFreq = voice.frequency.exponentialRampToValueAtTime.mock.calls[0][0] as number;
      expect(endFreq).toBeGreaterThan(startFreq);
      expect(voice.start).toHaveBeenCalledTimes(1);
    }

    // Missing createBuffer still snaps the shutter tones and does not throw
    resetAudioState();
    let minimalCtx: {
      oscillators: Array<{ start: ReturnType<typeof vi.fn> }>;
    } | null = null;
    class MinimalAudioContext {
      state: AudioContextState = "running";
      currentTime = 3;
      destination = {};
      oscillators: Array<{ start: ReturnType<typeof vi.fn> }> = [];
      constructor() {
        minimalCtx = this;
      }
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
        return { gain: createMockParam(1), connect: vi.fn(), disconnect: vi.fn() };
      }
      createBiquadFilter() {
        return {
          type: "lowpass" as BiquadFilterType,
          frequency: createMockParam(1000),
          Q: createMockParam(1),
          connect: vi.fn(),
          disconnect: vi.fn(),
        };
      }
    }
    vi.stubGlobal("AudioContext", MinimalAudioContext);
    expect(() => playSound("camera_shutter", false, 0.8)).not.toThrow();
    expect(() => playSound("shop_open", false, 0.8)).not.toThrow();
    expect(() => playSound("land_expand", false, 0.8)).not.toThrow();
    expect(minimalCtx).not.toBeNull();
    expect(minimalCtx!.oscillators.length).toBe(2 + 5 + 4);
  });
});
