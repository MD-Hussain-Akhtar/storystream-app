// Synthesized Web Audio ringtone & outgoing dial-tone controller (no external audio assets required)

class CallToneController {
  private ctx: AudioContext | null = null;
  private timerId: number | null = null;

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;
    if (!this.ctx || this.ctx.state === 'closed') {
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private playNote(freq: number, durationSec: number, gainLevel: number, delaySec = 0): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    try {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const start = ctx.currentTime + delaySec;
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, start);

      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(gainLevel, start + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + durationSec);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + durationSec + 0.02);
    } catch {
      // Ignore audio autoplay blocks
    }
  }

  startIncomingRing(): void {
    this.stop();
    const trigger = () => {
      this.playNote(587.33, 0.22, 0.07, 0);
      this.playNote(880, 0.28, 0.06, 0.16);
      this.playNote(587.33, 0.22, 0.07, 0.55);
      this.playNote(880, 0.28, 0.06, 0.71);
    };
    trigger();
    this.timerId = window.setInterval(trigger, 2400);
  }

  startOutgoingDial(): void {
    this.stop();
    const trigger = () => {
      this.playNote(440, 0.45, 0.035, 0);
      this.playNote(480, 0.45, 0.03, 0);
    };
    trigger();
    this.timerId = window.setInterval(trigger, 2600);
  }

  stop(): void {
    if (this.timerId !== null) {
      window.clearInterval(this.timerId);
      this.timerId = null;
    }
  }
}

export const callTone = new CallToneController();
