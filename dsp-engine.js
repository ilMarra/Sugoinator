/**
 * SUGOINATOR v2.0 LITE — Ultra-Optimized Polyphonic Web Audio DSP Engine
 * - Shared single master FX chain (zero per-voice filters/LFOs/effects).
 * - Pre-computed WaveShaper lookup tables for Bitcrush & Distortion (zero JS audio loops).
 * - Strict 6-voice polyphony with 5ms clean fade-out voice-stealing & immediate node disconnect.
 * - Pitch Envelope (-24..+24st, 5..200ms), 7kHz High-Shelf AIR, 10ms Haas Stereo, Ping-Pong Delay, Brickwall Limiter.
 */
(function (global) {
  "use strict";

  const MAX_VOICES = 6;
  const CURVE_SAMPLES = 2048;

  function midiToFreq(midi) {
    return 440 * Math.pow(2, (midi - 69) / 12);
  }

  function buildNormalizedDriveCurve(type) {
    const curve = new Float32Array(CURVE_SAMPLES);
    for (let i = 0; i < CURVE_SAMPLES; i++) {
      const x = (i * 2) / CURVE_SAMPLES - 1;
      if (type === "hard") {
        curve[i] = Math.max(-0.95, Math.min(0.95, x * 2.4));
      } else if (type === "fold") {
        curve[i] = Math.sin(x * Math.PI * 1.65);
      } else {
        curve[i] = Math.tanh(x * 2.2) / Math.tanh(2.2);
      }
    }
    return curve;
  }

  function buildBitcrushCurve(bits) {
    const curve = new Float32Array(CURVE_SAMPLES);
    const levels = Math.pow(2, Math.max(2, Math.min(16, bits)) - 1);
    for (let i = 0; i < CURVE_SAMPLES; i++) {
      const x = (i * 2) / CURVE_SAMPLES - 1;
      curve[i] = Math.round(x * levels) / levels;
    }
    return curve;
  }

  function buildSafetyTanhCurve() {
    const curve = new Float32Array(CURVE_SAMPLES);
    for (let i = 0; i < CURVE_SAMPLES; i++) {
      const x = ((i * 2) / CURVE_SAMPLES - 1) * 1.25;
      curve[i] = Math.tanh(x);
    }
    return curve;
  }

  class SugoinatorEngine {
    constructor(initialPatch) {
      this.ctx = null;
      this.patch = initialPatch;
      this.voices = [];
      this.lastFreq = null;
      this.nodes = {};

      // Momentary Arcade Pad states
      this.pads = {
        glitch: false,
        nightcore: false,
        laser: false
      };

      // Pre-computed WaveShaper curves (allocated once at startup)
      this.curves = {
        drive: {
          soft: buildNormalizedDriveCurve("soft"),
          hard: buildNormalizedDriveCurve("hard"),
          fold: buildNormalizedDriveCurve("fold")
        },
        crush: {},
        safety: buildSafetyTanhCurve()
      };
      for (let b = 2; b <= 16; b++) {
        this.curves.crush[b] = buildBitcrushCurve(b);
      }
    }

    initAudio() {
      if (this.ctx) {
        if (this.ctx.state === "suspended") {
          this.ctx.resume();
        }
        return;
      }

      const AudioCtx = global.AudioContext || global.webkitAudioContext;
      const ctx = new AudioCtx();
      this.ctx = ctx;

      // 1. Voice Summing Bus
      const voiceBus = ctx.createGain();
      voiceBus.gain.value = 0.58;

      // 2. Shared Master Multimode Filter + Shared LFO
      const masterFilter = ctx.createBiquadFilter();
      masterFilter.type = this.patch.filter.type;
      masterFilter.frequency.value = this.patch.filter.cutoff;
      masterFilter.Q.value = this.patch.filter.resonance;

      const masterLfo = ctx.createOscillator();
      masterLfo.type = this.patch.lfo.shape;
      masterLfo.frequency.value = this.patch.lfo.rate;

      const lfoFilterGain = ctx.createGain();
      lfoFilterGain.gain.value = this.patch.lfo.filterDepth;
      masterLfo.connect(lfoFilterGain);
      lfoFilterGain.connect(masterFilter.frequency);

      const lfoPitchGain = ctx.createGain();
      lfoPitchGain.gain.value = this.patch.lfo.pitchDepth;
      masterLfo.connect(lfoPitchGain);
      masterLfo.start();

      // 3. Bitcrusher (Pre-computed WaveShaper Dry/Wet)
      const crushDry = ctx.createGain();
      const crushWet = ctx.createGain();
      const crushShaper = ctx.createWaveShaper();
      crushShaper.curve = this.curves.crush[12];
      const crushSum = ctx.createGain();

      // 4. Distortion (Pre-gain + Pre-computed WaveShaper Dry/Wet)
      const driveDry = ctx.createGain();
      const drivePreGain = ctx.createGain();
      const driveShaper = ctx.createWaveShaper();
      driveShaper.oversample = "2x";
      driveShaper.curve = this.curves.drive.soft;
      const driveWet = ctx.createGain();
      const driveSum = ctx.createGain();

      // 5. High-Shelf Boost @ 7kHz ("AIR")
      const airFilter = ctx.createBiquadFilter();
      airFilter.type = "highshelf";
      airFilter.frequency.value = 7000;
      airFilter.gain.value = this.patch.fx.airBoost;

      // 6. Glitch / Stutter Chopper Gate
      const glitchGate = ctx.createGain();
      glitchGate.gain.value = 1.0;

      const glitchLfo = ctx.createOscillator();
      glitchLfo.type = "square";
      glitchLfo.frequency.value = this.patch.fx.glitchRate;

      const glitchLfoDepth = ctx.createGain();
      glitchLfoDepth.gain.value = 0.0;
      glitchLfo.connect(glitchLfoDepth);
      glitchLfoDepth.connect(glitchGate.gain);
      glitchLfo.start();

      // 7. Haas Stereo Widener (0ms Left, ~10ms Right) + Ping-Pong Stereo Delay
      const haasDelayR = ctx.createDelay(0.05);
      haasDelayR.delayTime.value = 0.010;

      const delayL = ctx.createDelay(1.0);
      const delayR = ctx.createDelay(1.0);
      const delayFeedback = ctx.createGain();
      const delayWetL = ctx.createGain();
      const delayWetR = ctx.createGain();

      delayL.connect(delayR);
      delayR.connect(delayFeedback);
      delayFeedback.connect(delayL);
      delayL.connect(delayWetL);
      delayR.connect(delayWetR);

      const stereoMerger = ctx.createChannelMerger(2);

      // 8. Hearing Protection Master Chain:
      // DC Blocker -> Safety Soft Clipper -> Brickwall Limiter -> Master Gain -> Analyser
      const dcBlocker = ctx.createBiquadFilter();
      dcBlocker.type = "highpass";
      dcBlocker.frequency.value = 24;
      dcBlocker.Q.value = 0.707;

      const safetyClipper = ctx.createWaveShaper();
      safetyClipper.curve = this.curves.safety;

      const masterLimiter = ctx.createDynamicsCompressor();
      masterLimiter.threshold.value = -2.5;
      masterLimiter.knee.value = 0.0;
      masterLimiter.ratio.value = 20.0;
      masterLimiter.attack.value = 0.001;
      masterLimiter.release.value = 0.06;

      const masterGain = ctx.createGain();
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 512;
      analyser.smoothingTimeConstant = 0.78;

      // Wire Shared Master Chain
      voiceBus.connect(masterFilter);

      masterFilter.connect(crushDry);
      masterFilter.connect(crushShaper);
      crushShaper.connect(crushWet);
      crushDry.connect(crushSum);
      crushWet.connect(crushSum);

      crushSum.connect(driveDry);
      crushSum.connect(drivePreGain);
      drivePreGain.connect(driveShaper);
      driveShaper.connect(driveWet);
      driveDry.connect(driveSum);
      driveWet.connect(driveSum);

      driveSum.connect(airFilter);
      airFilter.connect(glitchGate);

      // Stereo Split: Left direct, Right via Haas 10ms delay
      glitchGate.connect(stereoMerger, 0, 0);
      glitchGate.connect(haasDelayR);
      haasDelayR.connect(stereoMerger, 0, 1);

      // Ping-Pong Delay Send & Return
      glitchGate.connect(delayL);
      delayWetL.connect(stereoMerger, 0, 0);
      delayWetR.connect(stereoMerger, 0, 1);

      // Master Safety Limiter Chain
      stereoMerger.connect(dcBlocker);
      dcBlocker.connect(safetyClipper);
      safetyClipper.connect(masterLimiter);
      masterLimiter.connect(masterGain);
      masterGain.connect(analyser);
      analyser.connect(ctx.destination);

      this.nodes = {
        voiceBus,
        masterFilter,
        masterLfo,
        lfoFilterGain,
        lfoPitchGain,
        crushDry,
        crushWet,
        crushShaper,
        driveDry,
        drivePreGain,
        driveShaper,
        driveWet,
        airFilter,
        glitchGate,
        glitchLfo,
        glitchLfoDepth,
        haasDelayR,
        delayL,
        delayR,
        delayFeedback,
        delayWetL,
        delayWetR,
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
        p.osc.unisonDetune = Math.round(4 + val * 68);
        p.fx.haasMs = Number((val * 12).toFixed(1));
      } else if (macroName === "crush") {
        p.fx.crushBits = Math.round(14 - val * 10);
        p.fx.crushMix = val * 0.65;
        p.fx.driveAmount = Math.min(1, 0.15 + val * 0.85);
        p.fx.driveMix = val * 0.72;
      } else if (macroName === "filter") {
        p.filter.cutoff = Math.round(95 * Math.pow(16500 / 95, val));
      } else if (macroName === "glide") {
        p.glide.time = Number((val * 0.30).toFixed(3));
      } else if (macroName === "space") {
        p.fx.delayMix = val * 0.58;
        p.fx.airBoost = Number((val * 14).toFixed(1));
      }
    }

    loadPatch(newPatch) {
      this.patch = JSON.parse(JSON.stringify(newPatch));
      if (this.ctx) {
        this.applyAllParameters();
      }
    }

    applyAllParameters() {
      if (!this.ctx) return;
      const now = this.ctx.currentTime;
      const p = this.patch;
      const n = this.nodes;

      // Shared Master Filter & LFO
      n.masterFilter.type = p.filter.type;
      n.masterFilter.Q.setTargetAtTime(Math.min(16, Math.max(0.5, p.filter.resonance)), now, 0.015);
      n.masterFilter.frequency.setTargetAtTime(Math.min(18000, Math.max(30, p.filter.cutoff)), now, 0.015);

      n.masterLfo.type = p.lfo.shape;
      n.masterLfo.frequency.setTargetAtTime(p.lfo.rate, now, 0.015);
      n.lfoFilterGain.gain.setTargetAtTime(p.lfo.filterDepth, now, 0.015);
      n.lfoPitchGain.gain.setTargetAtTime(p.lfo.pitchDepth, now, 0.015);

      // Bitcrusher (Pre-computed curve swap)
      const bits = Math.round(Math.max(2, Math.min(16, p.fx.crushBits)));
      n.crushShaper.curve = this.curves.crush[bits];
      n.crushDry.gain.setTargetAtTime(1 - p.fx.crushMix * 0.75, now, 0.012);
      n.crushWet.gain.setTargetAtTime(p.fx.crushMix * 0.85, now, 0.012);

      // Distortion (Pre-computed curve + real-time Pre-Gain)
      n.driveShaper.curve = this.curves.drive[p.fx.driveType] || this.curves.drive.soft;
      n.drivePreGain.gain.setTargetAtTime(1 + p.fx.driveAmount * 5.5, now, 0.012);
      n.driveDry.gain.setTargetAtTime(1 - p.fx.driveMix * 0.65, now, 0.012);
      n.driveWet.gain.setTargetAtTime(p.fx.driveMix * 0.75, now, 0.012);

      // High-Shelf 7kHz AIR Boost
      n.airFilter.gain.setTargetAtTime(p.fx.airBoost, now, 0.015);

      // Haas Stereo Right Delay
      const haasSec = Math.max(0, Math.min(0.025, (p.fx.haasMs || 0) / 1000));
      n.haasDelayR.delayTime.setTargetAtTime(haasSec, now, 0.015);

      // Glitch Stutter Gate (Momentary GLITCH 1/32 pad overrides patch glitch)
      const activeGlitchRate = this.pads.glitch ? 37.33 : p.fx.glitchRate;
      const activeGlitchMix = this.pads.glitch ? 1.0 : p.fx.glitchMix;
      n.glitchLfo.frequency.setTargetAtTime(activeGlitchRate, now, 0.008);
      n.glitchGate.gain.setTargetAtTime(1.0 - activeGlitchMix * 0.5, now, 0.008);
      n.glitchLfoDepth.gain.setTargetAtTime(activeGlitchMix * 0.5, now, 0.008);

      // Ping-Pong Stereo Delay
      n.delayL.delayTime.setTargetAtTime(p.fx.delayTime, now, 0.02);
      n.delayR.delayTime.setTargetAtTime(p.fx.delayTime, now, 0.02);
      n.delayFeedback.gain.setTargetAtTime(Math.min(0.80, p.fx.delayFeedback), now, 0.02);
      n.delayWetL.gain.setTargetAtTime(p.fx.delayMix, now, 0.02);
      n.delayWetR.gain.setTargetAtTime(p.fx.delayMix, now, 0.02);

      // Safe Master Volume (hard ceiling 0.85)
      const safeVol = Math.min(0.85, Math.max(0, p.master.volume));
      n.masterGain.gain.setTargetAtTime(safeVol, now, 0.015);
    }

    /**
     * Controls the 3 momentary arcade pads: 'glitch', 'nightcore', 'laser'
     */
    setMomentaryPad(padName, isActive) {
      if (!(padName in this.pads)) return;
      if (this.pads[padName] === isActive) return;
      this.pads[padName] = isActive;

      if (!this.ctx) return;
      const now = this.ctx.currentTime;

      if (padName === "glitch") {
        this.applyAllParameters();
      } else if (padName === "nightcore" || padName === "laser") {
        const shiftCents = this.pads.nightcore ? 1200 : 0;
        for (const v of this.voices) {
          for (const item of v.oscItems) {
            item.osc.detune.cancelScheduledValues(now);
            if (this.pads.laser) {
              item.osc.detune.setValueAtTime(item.baseDetune + shiftCents, now);
              item.osc.detune.linearRampToValueAtTime(item.baseDetune + shiftCents - 2400, now + 0.16);
            } else {
              item.osc.detune.setTargetAtTime(item.baseDetune + shiftCents, now, 0.012);
            }
          }
        }
      }
    }

    _triggerMasterFilterEnv(now) {
      const p = this.patch;
      const filter = this.nodes.masterFilter;
      if (!filter || Math.abs(p.filterEnv.amount) < 10) return;

      const baseCut = Math.min(17500, Math.max(35, p.filter.cutoff));
      const peakCut = Math.min(18500, Math.max(35, baseCut + p.filterEnv.amount));
      const atk = Math.max(0.002, p.ampEnv.attack);
      const dec = Math.max(0.015, p.filterEnv.decay);

      filter.frequency.cancelScheduledValues(now);
      filter.frequency.setValueAtTime(baseCut, now);
      filter.frequency.linearRampToValueAtTime(peakCut, now + atk);
      filter.frequency.setTargetAtTime(baseCut, now + atk, dec * 0.35);
    }

    noteOn(midiNote, velocity = 0.88) {
      this.initAudio();
      const ctx = this.ctx;
      const now = ctx.currentTime;
      const p = this.patch;

      // Re-trigger same note cleanly if already active
      this.noteOff(midiNote, true);

      // Mono mode or strict 6-voice ceiling with 5ms clean fade-out voice stealing
      if (p.mono) {
        while (this.voices.length > 0) {
          this._stealVoice(this.voices.shift(), now);
        }
      } else if (this.voices.length >= MAX_VOICES) {
        this._stealVoice(this.voices.shift(), now);
      }

      const targetFreq = midiToFreq(midiNote);
      const startFreq = (this.lastFreq && p.glide.time > 0.002) ? this.lastFreq : targetFreq;
      this.lastFreq = targetFreq;

      // Trigger shared master filter envelope
      this._triggerMasterFilterEnv(now);

      // Single Amp Envelope GainNode per voice
      const count = Math.max(1, Math.min(4, Math.round(p.osc.unisonVoices)));
      const hasSub = p.osc.subLevel > 0.01;
      const totalSources = count + (hasSub ? 1 : 0);
      const peakGain = Math.min(0.65, (velocity * 0.55) / Math.sqrt(totalSources));
      const susGain = Math.max(0.0001, peakGain * p.ampEnv.sustain);
      const atk = Math.max(0.002, p.ampEnv.attack);
      const dec = Math.max(0.015, p.ampEnv.decay);

      const ampEnv = ctx.createGain();
      ampEnv.gain.setValueAtTime(0.0001, now);
      ampEnv.gain.linearRampToValueAtTime(peakGain, now + atk);
      ampEnv.gain.setTargetAtTime(susGain, now + atk, dec * 0.35);
      ampEnv.connect(this.nodes.voiceBus);

      const oscItems = [];
      const pitchAmt = p.osc.pitchEnvAmt || 0;
      const pitchDecay = Math.max(0.005, Math.min(0.200, p.osc.pitchEnvDecay || 0.025));
      const pitchMult = Math.pow(2, pitchAmt / 12);
      const shiftCents = this.pads.nightcore ? 1200 : 0;

      const configurePitch = (osc, mult) => {
        const fStart = Math.max(20, startFreq * mult);
        const fTarget = Math.max(20, targetFreq * mult);

        if (Math.abs(pitchAmt) > 0.1) {
          osc.frequency.setValueAtTime(Math.max(20, fStart * pitchMult), now);
          osc.frequency.exponentialRampToValueAtTime(fTarget, now + pitchDecay);
          if (p.glide.time > pitchDecay && fStart !== fTarget) {
            osc.frequency.exponentialRampToValueAtTime(fTarget, now + p.glide.time);
          }
        } else if (p.glide.time > 0.002 && fStart !== fTarget) {
          osc.frequency.setValueAtTime(fStart, now);
          osc.frequency.exponentialRampToValueAtTime(fTarget, now + p.glide.time);
        } else {
          osc.frequency.setValueAtTime(fTarget, now);
        }
      };

      // Primary Oscillator(s)
      for (let i = 0; i < count; i++) {
        const osc = ctx.createOscillator();
        osc.type = p.osc.waveform;
        const normPos = count === 1 ? 0 : (i / (count - 1)) * 2 - 1;
        const baseDetune = normPos * p.osc.unisonDetune;

        osc.detune.setValueAtTime(baseDetune + shiftCents, now);
        if (this.pads.laser) {
          osc.detune.linearRampToValueAtTime(baseDetune + shiftCents - 2400, now + 0.16);
        }

        configurePitch(osc, 1);
        this.nodes.lfoPitchGain.connect(osc.detune);
        osc.connect(ampEnv);
        osc.start(now);
        oscItems.push({ osc, baseDetune });
      }

      // Optional Sub / Harmonic Oscillator
      if (hasSub) {
        const subOsc = ctx.createOscillator();
        subOsc.type = p.osc.subWaveform;
        const subMult = Math.pow(2, p.osc.subOctave || -1);

        subOsc.detune.setValueAtTime(shiftCents, now);
        if (this.pads.laser) {
          subOsc.detune.linearRampToValueAtTime(shiftCents - 2400, now + 0.16);
        }

        configurePitch(subOsc, subMult);

        const subGain = ctx.createGain();
        subGain.gain.value = p.osc.subLevel * 0.85;
        subOsc.connect(subGain);
        subGain.connect(ampEnv);
        subOsc.start(now);
        oscItems.push({ osc: subOsc, baseDetune: 0, extraGain: subGain });
      }

      const voice = {
        midi: midiNote,
        released: false,
        ampEnv,
        oscItems
      };

      // Automatic node disconnection & cleanup as soon as primary oscillator stops
      oscItems[0].osc.onended = () => {
        this._disconnectVoiceNodes(voice);
        const idx = this.voices.indexOf(voice);
        if (idx !== -1) this.voices.splice(idx, 1);
      };

      this.voices.push(voice);
    }

    noteOff(midiNote, immediate = false) {
      if (!this.ctx) return;
      const now = this.ctx.currentTime;
      const rel = immediate ? 0.008 : Math.max(0.015, this.patch.ampEnv.release);

      for (let i = this.voices.length - 1; i >= 0; i--) {
        const v = this.voices[i];
        if (v.midi === midiNote && !v.released) {
          v.released = true;
          v.ampEnv.gain.cancelScheduledValues(now);
          v.ampEnv.gain.setValueAtTime(Math.max(0.0001, v.ampEnv.gain.value), now);
          v.ampEnv.gain.exponentialRampToValueAtTime(0.00001, now + rel);

          const stopTime = now + rel + 0.01;
          for (const item of v.oscItems) {
            try { item.osc.stop(stopTime); } catch (_) {}
          }
        }
      }
    }

    _stealVoice(voice, now) {
      if (!voice || !this.ctx) return;
      voice.released = true;
      try {
        voice.ampEnv.gain.cancelScheduledValues(now);
        voice.ampEnv.gain.setValueAtTime(Math.max(0.0001, voice.ampEnv.gain.value), now);
        voice.ampEnv.gain.linearRampToValueAtTime(0.00001, now + 0.005);
        for (const item of voice.oscItems) {
          item.osc.stop(now + 0.006);
        }
      } catch (_) {
        this._disconnectVoiceNodes(voice);
      }
    }

    _disconnectVoiceNodes(voice) {
      if (!voice) return;
      for (const item of voice.oscItems) {
        try { item.osc.disconnect(); } catch (_) {}
        if (item.extraGain) {
          try { item.extraGain.disconnect(); } catch (_) {}
        }
      }
      try { voice.ampEnv.disconnect(); } catch (_) {}
    }

    panic() {
      if (!this.ctx) return;
      const now = this.ctx.currentTime;
      while (this.voices.length > 0) {
        this._stealVoice(this.voices.pop(), now);
      }
      this.lastFreq = null;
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
