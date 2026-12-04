// Kestrel — Deep Survey: all sound is synthesized with WebAudio, no files.
// The context starts on the first user gesture; until then every call is a
// no-op, so the title screen stays silent until the player presses a key.

export function createAudio() {
  let ctx = null;
  let master = null;
  let muted = false;
  let thrustNodes = null;

  function ensure() {
    if (ctx) return true;
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return false;
      ctx = new AC();
      master = ctx.createGain();
      master.gain.value = 0.5;
      master.connect(ctx.destination);
    } catch {
      return false;
    }
    return true;
  }

  function tone(freq, dur, type, vol, slideTo) {
    if (muted || !ensure()) return;
    const t0 = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
    gain.gain.setValueAtTime(vol, t0);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(gain);
    gain.connect(master);
    osc.start(t0);
    osc.stop(t0 + dur + 0.02);
  }

  function setThrust(on) {
    if (muted || !ensure()) {
      if (thrustNodes) {
        try { thrustNodes.gain.gain.setTargetAtTime(0, ctx.currentTime, 0.05); } catch { /* off */ }
      }
      return;
    }
    if (on && !thrustNodes) {
      const osc = ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.value = 52;
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 320;
      const gain = ctx.createGain();
      gain.gain.value = 0;
      gain.gain.setTargetAtTime(0.06, ctx.currentTime, 0.1);
      osc.connect(filter);
      filter.connect(gain);
      gain.connect(master);
      osc.start();
      thrustNodes = { osc, gain };
    } else if (!on && thrustNodes) {
      const nodes = thrustNodes;
      thrustNodes = null;
      nodes.gain.gain.setTargetAtTime(0, ctx.currentTime, 0.08);
      window.setTimeout(() => {
        try { nodes.osc.stop(); } catch { /* already stopped */ }
      }, 400);
    }
  }

  return {
    unlock() {
      ensure();
    },
    toggleMute() {
      muted = !muted;
      if (muted) setThrust(false);
      return muted;
    },
    isMuted() {
      return muted;
    },
    setThrust,
    blip() {
      tone(880, 0.07, 'sine', 0.12);
    },
    scanPing(progress) {
      tone(520 + progress * 420, 0.12, 'sine', 0.1);
    },
    scanDone() {
      tone(660, 0.1, 'sine', 0.14);
      window.setTimeout(() => tone(990, 0.16, 'sine', 0.14), 90);
    },
    mine() {
      tone(1320, 0.05, 'square', 0.05, 980);
    },
    hit() {
      tone(140, 0.25, 'sawtooth', 0.2, 60);
    },
    jump() {
      tone(220, 0.5, 'sine', 0.16, 1760);
    },
    dock() {
      tone(523, 0.12, 'sine', 0.14);
      window.setTimeout(() => tone(784, 0.2, 'sine', 0.14), 110);
    },
    buy() {
      tone(1046, 0.09, 'sine', 0.12);
    },
    denied() {
      tone(180, 0.14, 'square', 0.08, 140);
    },
    win() {
      [523, 659, 784, 1046].forEach((f, i) => window.setTimeout(() => tone(f, 0.3, 'sine', 0.14), i * 140));
    },
  };
}
