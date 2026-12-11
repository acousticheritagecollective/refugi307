// Web Audio engine: everything heard in the shelter passes through a ConvolverNode loaded with the
// stereo impulse response recorded in Tunnel 03 of Refugi 307 (Marx & Klenner, 2021).
// A stereo IR (not B-format) is available, so a ConvolverNode gives the most faithful result;
// an ambisonic decoder would add nothing without a B-format IR.

export class ShelterAudio {
  constructor() {
    this.ctx = null;
    this.ready = false;
    this.voice = { buffer: null, src: null, gain: null, offset: 0, startedAt: 0, playing: false };
    this.steps = { buffer: null, slices: [], last: -1, side: 1 };
    this.onVoiceEnd = () => {};
  }

  async init(data, lang = 'en') {
    const AC = window.AudioContext || window.webkitAudioContext;
    const ctx = (this.ctx = new AC({ latencyHint: 'interactive' }));
    this.master = ctx.createGain(); this.master.gain.value = 0.9;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -10; comp.ratio.value = 3; comp.attack.value = 0.005; comp.release.value = 0.2;
    this.master.connect(comp).connect(ctx.destination);

    const [ir, steps, voiceEn, voiceCa] = await Promise.all([
      this.decode(data.ir), this.decode(data.steps), this.decode(data.voices.en), this.decode(data.voices.ca),
    ]);
    this.voices = { en: voiceEn, ca: voiceCa };
    this.convolver = ctx.createConvolver();
    this.convolver.normalize = true;
    this.convolver.buffer = ir;
    this.wet = ctx.createGain(); this.wet.gain.value = 1.0;
    this.convolver.connect(this.wet).connect(this.master);

    this.steps.buffer = steps;
    this.steps.slices = data.stepsMeta;
    this.voice.buffer = this.voices[lang] || voiceEn;

    // voice bus: mostly convolved, a little dry for intelligibility
    this.voiceBus = ctx.createGain(); this.voiceBus.gain.value = 1;
    const vDry = ctx.createGain(); vDry.gain.value = 0.22;
    const vSend = ctx.createGain(); vSend.gain.value = 1.0;
    this.voiceBus.connect(vDry).connect(this.master);
    this.voiceBus.connect(vSend).connect(this.convolver);

    // footsteps bus
    this.stepBus = ctx.createGain(); this.stepBus.gain.value = 0.75;
    const sDry = ctx.createGain(); sDry.gain.value = 0.3;
    const sSend = ctx.createGain(); sSend.gain.value = 1.0;
    this.stepBus.connect(sDry).connect(this.master);
    this.stepBus.connect(sSend).connect(this.convolver);
    this.ready = true;
  }

  async decode(src) {
    let buf;
    if (src instanceof ArrayBuffer) buf = src;
    else buf = await (await fetch(src)).arrayBuffer();
    return await new Promise((res, rej) => this.ctx.decodeAudioData(buf.slice(0), res, rej));
  }

  resume() { if (this.ctx && this.ctx.state !== 'running') return this.ctx.resume(); }

  // ---- footsteps ----
  step(intensity = 1) {
    if (!this.ready) return;
    const ctx = this.ctx, S = this.steps;
    let k;
    do { k = (Math.random() * S.slices.length) | 0; } while (S.slices.length > 1 && k === S.last);
    S.last = k;
    const [off, dur] = S.slices[k];
    const src = ctx.createBufferSource();
    src.buffer = S.buffer;
    src.playbackRate.value = 0.94 + Math.random() * 0.12;
    const g = ctx.createGain();
    g.gain.value = (0.7 + Math.random() * 0.3) * intensity;
    const pan = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
    S.side = -S.side;
    if (pan) { pan.pan.value = 0.1 * S.side; src.connect(g).connect(pan).connect(this.stepBus); }
    else src.connect(g).connect(this.stepBus);
    src.start(ctx.currentTime + 0.005, off, dur);
  }

  // ---- narration (Listen / Mute) ----
  setLanguage(lang) {
    if (!this.voices?.[lang]) return;
    this.mute();
    this.voice.buffer = this.voices[lang];
    this.voice.offset = 0; // the two readings have different timings: start from the beginning
  }

  get voicePosition() {
    const V = this.voice;
    if (!V.playing) return V.offset;
    return V.offset + (this.ctx.currentTime - V.startedAt);
  }

  listen() {
    if (!this.ready || this.voice.playing) return;
    const ctx = this.ctx, V = this.voice;
    if (V.offset >= V.buffer.duration - 0.05) V.offset = 0;
    const src = ctx.createBufferSource(); src.buffer = V.buffer;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, ctx.currentTime);
    g.gain.linearRampToValueAtTime(1, ctx.currentTime + 0.25);
    src.connect(g).connect(this.voiceBus);
    src.start(ctx.currentTime, V.offset);
    V.src = src; V.gain = g; V.startedAt = ctx.currentTime; V.playing = true;
    src.onended = () => {
      if (V.src !== src) return;
      V.playing = false; V.src = null; V.offset = 0;
      this.onVoiceEnd();
    };
  }

  mute() {
    const V = this.voice;
    if (!V.playing) return;
    const ctx = this.ctx, src = V.src, g = V.gain;
    V.offset = Math.min(V.buffer.duration, V.offset + (ctx.currentTime - V.startedAt));
    V.playing = false; V.src = null;
    g.gain.cancelScheduledValues(ctx.currentTime);
    g.gain.setValueAtTime(g.gain.value, ctx.currentTime);
    g.gain.linearRampToValueAtTime(0, ctx.currentTime + 0.2);
    src.stop(ctx.currentTime + 0.22);
  }
}
