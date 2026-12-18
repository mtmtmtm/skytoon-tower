// An original, eight-bar miniature. Each bar carries a bass note and three
// upper voices in MIDI pitches. Mornings roll the chords, lunch swings the
// offbeats and evenings leave space between slower, sustained notes.
const CHORDS = [
  [41, 57, 60, 64], [40, 55, 60, 62], [38, 53, 57, 60], [43, 53, 57, 59],
  [36, 52, 55, 59], [45, 55, 59, 60], [38, 53, 57, 64], [43, 53, 59, 62],
] as const;

const PHRASES = {
  morning: { bpm: 84, melody: [69, 72, 76, 74, 72, 67, 69, 72, 76, 79, 76, 72, 69, 64, 67, 71] },
  day: { bpm: 108, melody: [76, 79, 74, 72, 69, 72, 71, 69, 67, 71, 72, 76, 74, 69, 71, 74] },
  evening: { bpm: 64, melody: [64, 69, 67, 62, 65, 69, 67, 65, 64, 62, 60, 64, 65, 64, 62, 59] },
};

export function musicPeriod(hour: number) {
  return hour < 6 || hour >= 18 ? "evening" : hour < 11 ? "morning" : "day";
}

export class TowerMusic {
  private readonly output: GainNode;
  private nextBeat: number;
  private beat = 0;
  private period: keyof typeof PHRASES;

  constructor(private readonly ctx: AudioContext, hour: number) {
    this.output = ctx.createGain();
    this.output.gain.setValueAtTime(0, ctx.currentTime);
    this.output.connect(ctx.destination);
    this.nextBeat = ctx.currentTime + 0.03;
    this.period = musicPeriod(hour);
  }

  stop() {
    // Disconnect queued notes as well. Each oscillator has a finite lifetime.
    this.output.disconnect();
  }

  update(hour: number, volume: number) {
    const now = this.ctx.currentTime;
    this.output.gain.setTargetAtTime(volume, now, 0.05);
    // The renderer polls at 4 Hz. Schedule ahead on the audio clock and skip
    // the backlog after a slow frame or a backgrounded tab.
    this.nextBeat = Math.max(this.nextBeat, now + 0.01);
    while (this.nextBeat < now + 0.65) {
      const beat = this.beat % 4;
      if (!beat) this.period = musicPeriod(hour);
      const phrase = PHRASES[this.period];
      const seconds = 60 / phrase.bpm;
      const bar = Math.floor(this.beat / 4) % CHORDS.length;
      const chord = CHORDS[bar];
      const time = this.nextBeat;
      const jazz = this.period === "day";
      const soft = this.period === "evening";
      if (beat === 0 || (jazz && beat === 2)) {
        this.note(chord[0] + (beat === 2 ? 7 : 0), time, seconds * (jazz ? 1.65 : 3.5), 0.088);
        for (let i = 1; i <= 3; i++) {
          const offset = jazz ? 0.63 : soft ? i * 0.035 : (i - 1) * 0.5;
          this.note(chord[i], time + seconds * offset, seconds * (jazz ? 1.1 : 3.2), 0.044);
        }
      }
      if (beat === 1 || (beat === 3 && (!soft || bar % 2 === 0))) {
        const pitch = phrase.melody[bar * 2 + (beat === 3 ? 1 : 0)];
        const start = time + (jazz && beat === 3 ? 0.63 * seconds : 0);
        this.note(pitch, start, seconds * (soft ? 3 : 1.9), 0.085);
        this.note(pitch + 12, start, seconds * 0.55, soft ? 0.005 : 0.017);
      }
      this.beat++;
      this.nextBeat += seconds;
    }
  }

  private note(midi: number, start: number, duration: number, level: number) {
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = midi < 48 ? "triangle" : "sine";
    osc.frequency.setValueAtTime(440 * 2 ** ((midi - 69) / 12), start);
    gain.gain.setValueAtTime(0, start);
    gain.gain.linearRampToValueAtTime(level, start + 0.014);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
    osc.connect(gain);
    gain.connect(this.output);
    osc.start(start);
    osc.stop(start + duration + 0.01);
  }
}
