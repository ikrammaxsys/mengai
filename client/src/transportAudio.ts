export class TransportAudio {
  private context: AudioContext | null = null;
  private voice: { oscillator: OscillatorNode; gain: GainNode; pan: StereoPannerNode } | null = null;

  unlock(): void {
    try {
      if (!this.context) {
        const context = new AudioContext();
        const oscillator = context.createOscillator();
        const gain = context.createGain();
        const pan = context.createStereoPanner();
        oscillator.type = 'triangle';
        gain.gain.value = 0;
        oscillator.connect(gain).connect(pan).connect(context.destination);
        oscillator.start();
        this.context = context;
        this.voice = { oscillator, gain, pan };
      }
      if (this.context.state === 'suspended') void this.context.resume().catch(() => undefined);
    } catch {
      // A browser can disable Web Audio without affecting riding.
    }
  }

  update(sample: { horse: boolean; speed: number; distance: number; pan: number } | null): void {
    if (!this.context || !this.voice) return;
    const now = this.context.currentTime;
    const speed = Math.abs(sample?.speed ?? 0);
    const falloff = sample ? Math.max(0, 1 - sample.distance / 14) ** 2 : 0;
    const hoof = sample?.horse ? Math.max(0, Math.sin(now * (10 + speed * 4))) ** 8 : 1;
    const volume = document.hidden ? 0 : falloff * (sample?.horse ? (speed > 0.3 ? 0.018 * hoof : 0) : 0.012 + speed * 0.0014);
    this.voice.oscillator.frequency.setTargetAtTime(sample?.horse ? 58 : 40 + speed * 9, now, 0.07);
    this.voice.gain.gain.setTargetAtTime(volume, now, 0.04);
    this.voice.pan.pan.setTargetAtTime(sample?.pan ?? 0, now, 0.08);
  }
}
