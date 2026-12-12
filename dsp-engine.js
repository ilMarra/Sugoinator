/**
 * SUGOINATOR - Polyphonic Web Audio DSP Engine
 * Architecture mirrors C++ / JUCE (AudioProcessor + SynthesiserVoice + Safety Limiter).
 * Zero DOM dependencies.
 */
(function (global) {
  "use strict";

  const MAX_VOICES = 8;

  // Inline AudioWorklet source for authentic sample-and-hold + bit quantization
  const BITCRUSHER_WORKLET_CODE = `
    class SugoiBitcrusherProcessor extends AudioWorkletProcessor {
      static get parameterDescriptors() {
        return [
          { name: 'bits', defaultValue: 10, minValue: 2, maxValue: 16 },
          { name: 'rateReduce', defaultValue: 4, minValue: 1, maxValue: 32 },
          { name: 'mix', defaultValue: 0.2, minValue: 0, maxValue: 1 }
        ];
      }
      constructor() {
        super();
        this.phase = 0;
        this.lastLeft = 0;
        this.lastRight = 0;
      }
      process(inputs, outputs, parameters) {
        const input = inputs[0];
        const output = outputs[0];
        if (!input || !input.length) return true;

        const bits = parameters.bits[0];
        const rateReduce = Math.max(1, Math.floor(parameters.rateReduce[0]));
        const mix = parameters.mix[0];
        const step = Math.pow(0.5, bits - 1);

        for (let ch = 0; ch < output.length; ch++) {
          const inCh = input[ch] || input[0];
          const outCh = output[ch];
          let hold = ch === 0 ? this.lastLeft : this.lastRight;
          let ph = this.phase;

          for (let i = 0; i < outCh.length; i++) {
            ph++;
            if (ph >= rateReduce) {
              ph = 0;
              hold = step * Math.floor(inCh[i] / step + 0.5);
            }
            outCh[i] = inCh[i] * (1 - mix) + hold * mix;
          }

          if (ch === 0) {
            this.lastLeft = hold;
            this.phase = ph;
          } else {
            this.lastRight = hold;
          }
        }
        return true;
      }
    }
    registerProcessor('sugoi-bitcrusher', SugoiBitcrusherProcessor);
  `;

  function midiToFreq(midi) {
    return 440 * Math.pow(2, (midi - 69) / 12);
  }

  function makeDistortionCurve(amount, type) {
    const samples = 4096;
    const curve = new Float32Array(samples);
    const k = 1 + amount * 45;
    for (let i = 0; i < samples; i++) {
      const x = (i * 2) / samples - 1;
      if (type === "hard") {
        curve[i] = Math.max(-1, Math.min(1, x * (1 + amount * 14)));
      } else if (type === "fold") {
        curve[i] = Math.sin(x * (1 + amount * 8) * Math.PI * 0.5);
      } else {
        // Soft hyperbolic tangent saturation
        curve[i] = Math.tanh(x * k) / Math.tanh(k);
      }
    }
    return curve;
  }

  function createImpulseResponse(ctx, decaySeconds) {
    const rate = ctx.sampleRate;
    const length = Math.max(1, Math.floor(rate * decaySeconds));
    const impulse = ctx.createBuffer(2, length, rate);
    for (let ch = 0; ch < 2; ch++) {
      const data = impulse.getChannelData(ch);
      for (let i = 0; i < length; i++) {
        const env = Math.pow(1 - i / length, 2.6);
        data[i] = (Math.random() * 2 - 1) * env;
      }
    }
    return impulse;
  }

  class SugoinatorEngine {
    constructor(initialPatch) {
      this.ctx = null;
      this.patch = initialPatch;
      this.voices = [];
      this.lastFreq = null;
      this.workletReady = false;
      this.nodes = {};
    }

    async initAudio() {
      if (this.ctx) {
        if (this.ctx.state === "suspended") {
          await this.ctx.resume();
        }
        return;
      }

      const AudioCtx = global.AudioContext || global.webkitAudioContext;
      this.ctx = new AudioCtx();

      // 1. Voice Sum Bus
      const voiceBus = this.ctx.createGain();
      voiceBus.gain.value = 0.65;

      // 2. Bitcrusher (AudioWorklet with graceful WaveShaper fallback)
      let crusherNode = null;
      try {
        const blob = new Blob([BITCRUSHER_WORKLET_CODE], { type: "application/javascript" });
        const url = URL.createObjectURL(blob);
        await this.ctx.audioWorklet.addModule(url);
        URL.revokeObjectURL(url);
        crusherNode = new AudioWorkletNode(this.ctx, "sugoi-bitcrusher");
        this.workletReady = true;
      } catch (e) {
        // Fallback quantizer if local file:// policy restricts AudioWorklet
        crusherNode = this.ctx.createWaveShaper();
        this.workletReady = false;
      }

      // 3. Waveshaper Distortion (Parallel Dry/Wet)
      const driveDry = this.ctx.createGain();
      const driveWet = this.ctx.createGain();
      const shaper = this.ctx.createWaveShaper();
      shaper.oversample = "2x";

      // 4. Glitch / Stutter Chopper (Rhythmic pulse gate)
      const glitchDry = this.ctx.createGain();
      const glitchWet = this.ctx.createGain();
      const glitchGate = this.ctx.createGain();
      glitchGate.gain.value = 0.5;
      const glitchLfo = this.ctx.createOscillator();
      glitchLfo.type = "square";
      const glitchLfoDepth = this.ctx.createGain();
      glitchLfoDepth.gain.value = 0.5;
      glitchLfo.connect(glitchLfoDepth);
      glitchLfoDepth.connect(glitchGate.gain);
      glitchLfo.start();

      // 5. Space FX: Stereo Delay + Algorithmic Convolution Reverb
      const postFxBus = this.ctx.createGain();
      const delayNode = this.ctx.createDelay(1.5);
      const delayFeedback = this.ctx.createGain();
      const delayWet = this.ctx.createGain();

      delayNode.connect(delayFeedback);
      delayFeedback.connect(delayNode);
      delayNode.connect(delayWet);

      const convolver = this.ctx.createConvolver();
      convolver.buffer = createImpulseResponse(this.ctx, this.patch.fx.reverbDecay);
      const reverbWet = this.ctx.createGain();
      convolver.connect(reverbWet);

      // 6. HEARING PROTECTION MASTER CHAIN (Rule 4)
      // DC Blocker -> Soft Safety Clipper -> Brickwall Limiter -> Master Gain -> Analyser
      const dcBlocker = this.ctx.createBiquadFilter();
      dcBlocker.type = "highpass";
      dcBlocker.frequency.value = 22;
      dcBlocker.Q.value = 0.707;

      const safetyClipper = this.ctx.createWaveShaper();
      safetyClipper.curve = makeDistortionCurve(0.08, "soft");

      const masterLimiter = this.ctx.createDynamicsCompressor();
      masterLimiter.threshold.value = -3.0; // Brickwall ceiling at -3 dBFS
      masterLimiter.knee.value = 0.0;
      masterLimiter.ratio.value = 20.0;
      masterLimiter.attack.value = 0.001;
      masterLimiter.release.value = 0.08;

      const masterGain = this.ctx.createGain();
      const analyser = this.ctx.createAnalyser();
      analyser.fftSize = 1024;
      analyser.smoothingTimeConstant = 0.82;

      // Wire FX Routing
      voiceBus.connect(crusherNode);

      crusherNode.connect(driveDry);
      crusherNode.connect(shaper);
      shaper.connect(driveWet);

      const preGlitch = this.ctx.createGain();
      driveDry.connect(preGlitch);
      driveWet.connect(preGlitch);

      preGlitch.connect(glitchDry);
      preGlitch.connect(glitchGate);
      glitchGate.connect(glitchWet);

      glitchDry.connect(postFxBus);
      glitchWet.connect(postFxBus);

      postFxBus.connect(delayNode);
      postFxBus.connect(convolver);

      postFxBus.connect(dcBlocker);
      delayWet.connect(dcBlocker);
      reverbWet.connect(dcBlocker);

      dcBlocker.connect(safetyClipper);
      safetyClipper.connect(masterLimiter);
      masterLimiter.connect(masterGain);
      masterGain.connect(analyser);
      analyser.connect(this.ctx.destination);

      this.nodes = {
        voiceBus,
        crusherNode,
        driveDry,
        driveWet,
        shaper,
        glitchDry,
        glitchWet,
        glitchLfo,
        postFxBus,
        delayNode,
        delayFeedback,
        delayWet,
        convolver,
        reverbWet,
        masterLimiter,
        masterGain,
        analyser
      };

      this.applyAllParameters();
    }

    setParameter(path, value) {
      const parts = path.split(".");
      if (parts.length === 1) {
        this.patch[parts[0]] = value;
      } else if (parts.length === 2 && this.patch[parts[0]]) {
        this.patch[parts[0]][parts[1]] = value;
      }

      // Macro Morphing Matrix
      if (parts[0] === "macros") {
        this.applyMacro(parts[1], value);
      }

      if (this.ctx) {
        this.applyAllParameters();
      }
    }

    applyMacro(macroName, val) {
      const p = this.patch;
      if (macroName === "vibe") {
        p.osc.unisonDetune = Math.round(4 + val * 76);
        p.osc.stereoSpread = 0.15 + val * 0.85;
      } else if (macroName === "crush") {
        p.fx.crushBits = Math.round(14 - val * 10);
        p.fx.crushRate = Math.round(1 + val * 14);
        p.fx.crushMix = val * 0.65;
        p.fx.driveMix = val * 0.72;
      } else if (macroName === "filter") {
        // Exponential cutoff sweep 90 Hz -> 16500 Hz
        p.filter.cutoff = Math.round(90 * Math.pow(16500 / 90, val));
      } else if (macroName === "glide") {
        p.glide.time = Number((val * 0.35).toFixed(3));
      } else if (macroName === "space") {
        p.fx.delayMix = val * 0.55;
        p.fx.reverbMix = val * 0.68;
      }
    }

    loadPatch(newPatch) {
      this.patch = JSON.parse(JSON.stringify(newPatch));
      if (this.ctx) {
        this.nodes.convolver.buffer = createImpulseResponse(this.ctx, this.patch.fx.reverbDecay);
        this.applyAllParameters();
      }
    }

    applyAllParameters() {
      if (!this.ctx) return;
      const now = this.ctx.currentTime;
      const p = this.patch;
      const n = this.nodes;

      // Bitcrusher
      if (this.workletReady && n.crusherNode.parameters) {
        n.crusherNode.parameters.get("bits").setTargetAtTime(p.fx.crushBits, now, 0.01);
        n.crusherNode.parameters.get("rateReduce").setTargetAtTime(p.fx.crushRate, now, 0.01);
        n.crusherNode.parameters.get("mix").setTargetAtTime(p.fx.crushMix, now, 0.01);
      } else if (n.crusherNode) {
        n.crusherNode.curve = makeDistortionCurve(p.fx.crushMix * 0.6, "hard");
      }

      // Distortion
      n.shaper.curve = makeDistortionCurve(p.fx.driveAmount, p.fx.driveType);
      n.driveDry.gain.setTargetAtTime(1 - p.fx.driveMix * 0.65, now, 0.015);
      n.driveWet.gain.setTargetAtTime(p.fx.driveMix, now, 0.015);

      // Glitch Stutter
      n.glitchLfo.frequency.setTargetAtTime(p.fx.glitchRate, now, 0.01);
      n.glitchDry.gain.setTargetAtTime(1 - p.fx.glitchMix, now, 0.015);
      n.glitchWet.gain.setTargetAtTime(p.fx.glitchMix, now, 0.015);

      // Delay & Reverb
      n.delayNode.delayTime.setTargetAtTime(p.fx.delayTime, now, 0.02);
      n.delayFeedback.gain.setTargetAtTime(Math.min(0.82, p.fx.delayFeedback), now, 0.02);
      n.delayWet.gain.setTargetAtTime(p.fx.delayMix, now, 0.02);
      n.reverbWet.gain.setTargetAtTime(p.fx.reverbMix, now, 0.02);

      // Master Safe Volume
      const safeVol = Math.min(0.85, Math.max(0, p.master.volume));
      n.masterGain.gain.setTargetAtTime(safeVol, now, 0.015);

      // Update active voices in real-time
      for (const v of this.voices) {
        v.filter.type = p.filter.type;
        v.filter.Q.setTargetAtTime(p.filter.resonance, now, 0.02);
        v.filter.frequency.setTargetAtTime(p.filter.cutoff, now, 0.02);
        v.lfo.type = p.lfo.shape;
        v.lfo.frequency.setTargetAtTime(p.lfo.rate, now, 0.02);
        v.lfoFilterGain.gain.setTargetAtTime(p.lfo.filterDepth, now, 0.02);
        v.lfoPitchGain.gain.setTargetAtTime(p.lfo.pitchDepth, now, 0.02);
      }
    }

    async noteOn(midiNote, velocity = 0.85) {
      await this.initAudio();

      // Prevent duplicate re-trigger on held key
      const existingIdx = this.voices.findIndex((v) => v.midi === midiNote && !v.released);
      if (existingIdx !== -1) return;

      const p = this.patch;
      const now = this.ctx.currentTime;
      const targetFreq = midiToFreq(midiNote);
      const startFreq = this.lastFreq && p.glide.time > 0.001 ? this.lastFreq : targetFreq;
      this.lastFreq = targetFreq;

      // Mono mode or polyphony ceiling enforcement
      if (p.mono) {
        this.voices.forEach((v) => this._killVoiceImmediate(v));
        this.voices = [];
      } else if (this.voices.length >= MAX_VOICES) {
        const oldest = this.voices.shift();
        this._killVoiceImmediate(oldest);
      }

      // Per-voice Filter
      const filter = this.ctx.createBiquadFilter();
      filter.type = p.filter.type;
      filter.Q.value = p.filter.resonance;

      const baseCut = p.filter.cutoff;
      const peakCut = Math.min(19500, Math.max(25, baseCut + p.filterEnv.amount));
      const susCut = Math.min(
        19500,
        Math.max(25, baseCut + p.filterEnv.amount * p.filterEnv.sustain)
      );

      filter.frequency.setValueAtTime(baseCut, now);
      filter.frequency.linearRampToValueAtTime(peakCut, now + p.filterEnv.attack);
      filter.frequency.exponentialRampToValueAtTime(
        Math.max(25, susCut),
        now + p.filterEnv.attack + p.filterEnv.decay
      );

      // Per-voice Amp Envelope
      const amp = this.ctx.createGain();
      const peakGain = Math.min(0.65, (velocity * 0.55) / Math.sqrt(p.osc.unisonVoices));
      const susGain = Math.max(0.0001, peakGain * p.ampEnv.sustain);

      amp.gain.setValueAtTime(0.0001, now);
      amp.gain.linearRampToValueAtTime(peakGain, now + p.ampEnv.attack);
      amp.gain.exponentialRampToValueAtTime(
        susGain,
        now + p.ampEnv.attack + p.ampEnv.decay
      );

      // Per-voice LFO
      const lfo = this.ctx.createOscillator();
      lfo.type = p.lfo.shape;
      lfo.frequency.value = p.lfo.rate;

      const lfoFilterGain = this.ctx.createGain();
      lfoFilterGain.gain.value = p.lfo.filterDepth;
      lfo.connect(lfoFilterGain);
      lfoFilterGain.connect(filter.frequency);

      const lfoPitchGain = this.ctx.createGain();
      lfoPitchGain.gain.value = p.lfo.pitchDepth;
      lfo.connect(lfoPitchGain);
      lfo.start(now);

      // Unison Oscillator Bank
      const oscNodes = [];
      const count = Math.max(1, Math.min(5, Math.round(p.osc.unisonVoices)));
      for (let i = 0; i < count; i++) {
        const osc = this.ctx.createOscillator();
        osc.type = p.osc.waveform;

        const normPos = count === 1 ? 0 : (i / (count - 1)) * 2 - 1; // -1 .. +1
        osc.detune.value = normPos * p.osc.unisonDetune;

        // Pitch Envelope (Punchy Plucks & 808 Kicks)
        const pitchMult = Math.pow(2, p.osc.pitchEnvAmt / 12);
        osc.frequency.setValueAtTime(startFreq * pitchMult, now);
        if (Math.abs(p.osc.pitchEnvAmt) > 0.01) {
          osc.frequency.exponentialRampToValueAtTime(
            targetFreq,
            now + Math.max(0.005, p.osc.pitchEnvDecay)
          );
        } else if (p.glide.time > 0.001) {
          osc.frequency.exponentialRampToValueAtTime(targetFreq, now + p.glide.time);
        }

        lfoPitchGain.connect(osc.detune);

        const panner = this.ctx.createStereoPanner();
        panner.pan.value = normPos * p.osc.stereoSpread;

        osc.connect(panner);
        panner.connect(filter);
        osc.start(now);
        oscNodes.push(osc);
      }

      // Sub Oscillator
      let subOsc = null;
      if (p.osc.subLevel > 0.01) {
        subOsc = this.ctx.createOscillator();
        subOsc.type = p.osc.subWaveform;
        const subMult = Math.pow(2, p.osc.subOctave);
        const pitchMult = Math.pow(2, p.osc.pitchEnvAmt / 12);

        subOsc.frequency.setValueAtTime(startFreq * subMult * pitchMult, now);
        if (Math.abs(p.osc.pitchEnvAmt) > 0.01) {
          subOsc.frequency.exponentialRampToValueAtTime(
            targetFreq * subMult,
            now + Math.max(0.005, p.osc.pitchEnvDecay)
          );
        } else if (p.glide.time > 0.001) {
          subOsc.frequency.exponentialRampToValueAtTime(targetFreq * subMult, now + p.glide.time);
        }

        const subGain = this.ctx.createGain();
        subGain.gain.value = p.osc.subLevel * 0.75;
        subOsc.connect(subGain);
        subGain.connect(filter);
        subOsc.start(now);
        oscNodes.push(subOsc);
      }

      filter.connect(amp);
      amp.connect(this.nodes.voiceBus);

      this.voices.push({
        midi: midiNote,
        released: false,
        oscNodes,
        filter,
        amp,
        lfo,
        lfoFilterGain,
        lfoPitchGain
      });
    }

    noteOff(midiNote) {
      if (!this.ctx) return;
      const now = this.ctx.currentTime;
      const rel = Math.max(0.015, this.patch.ampEnv.release);

      for (const v of this.voices) {
        if (v.midi === midiNote && !v.released) {
          v.released = true;
          v.amp.gain.cancelScheduledValues(now);
          v.amp.gain.setValueAtTime(Math.max(0.0001, v.amp.gain.value), now);
          v.amp.gain.exponentialRampToValueAtTime(0.0001, now + rel);

          v.filter.frequency.cancelScheduledValues(now);
          v.filter.frequency.setValueAtTime(Math.max(25, v.filter.frequency.value), now);
          v.filter.frequency.exponentialRampToValueAtTime(
            Math.max(25, this.patch.filter.cutoff),
            now + this.patch.filterEnv.release
          );

          const stopAt = now + rel + 0.04;
          v.oscNodes.forEach((o) => {
            try { o.stop(stopAt); } catch (_) {}
          });
          try { v.lfo.stop(stopAt); } catch (_) {}

          setTimeout(() => {
            this.voices = this.voices.filter((item) => item !== v);
          }, (rel + 0.06) * 1000);
        }
      }
    }

    _killVoiceImmediate(v) {
      if (!this.ctx) return;
      const now = this.ctx.currentTime;
      try {
        v.amp.gain.cancelScheduledValues(now);
        v.amp.gain.setTargetAtTime(0.0001, now, 0.008);
        v.oscNodes.forEach((o) => o.stop(now + 0.03));
        v.lfo.stop(now + 0.03);
      } catch (_) {}
    }

    panic() {
      if (!this.ctx) return;
      this.voices.forEach((v) => this._killVoiceImmediate(v));
      this.voices = [];
    }

    getActiveVoiceCount() {
      return this.voices.length;
    }

    getLimiterReduction() {
      if (!this.nodes.masterLimiter) return 0;
      return this.nodes.masterLimiter.reduction || 0;
    }

    getWaveformData(targetArray) {
      if (!this.nodes.analyser) {
        targetArray.fill(128);
        return;
      }
      this.nodes.analyser.getByteTimeDomainData(targetArray);
    }
  }

  global.SugoinatorDSP = {
    SugoinatorEngine
  };
})(window);
