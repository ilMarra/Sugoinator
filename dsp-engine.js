/**
 * SUGOINATOR — Ultra-Lightweight Digicore / Hyperpop Web Audio DSP Engine ("Tostapane-Proof")
 * - Polifonia massima 6 voci con voice-stealing pulito (fade-out 5ms) e disconnessione immediata dei nodi.
 * - Catena FX unica condivisa sul master:
 *   Voci -> Master Filter -> WaveShaper (Bitcrush + Clip/Foldback pre-calcolati) -> High-Shelf 7kHz (airBoost)
 *   -> Glitch Gate -> Stereo Haas (~10ms R) -> Stereo Delay -> Master Safety Limiter.
 * - Pitch Envelope per voce (-24..+24st, 5..200ms), 3 Macro principali (DESTROY, BRIGHT/FILTER, SPACE)
 *   e modalità accordi a un dito (Mono, Kawaii Maj7, Emo Min9, Power 5th).
 */
(function (global) {
  "use strict";

  const MAX_VOICES = 6;
  const CURVE_SAMPLES = 2048;

  const CHORD_INTERVALS = {
    mono: [0],
    kawaii_maj7: [0, 4, 7, 11],
    emo_min9: [0, 3, 7, 10, 14],
    power_5th: [0, 7, 12]
  };

  function midiToFreq(midi) {
    return 440 * Math.pow(2, (midi - 69) / 12);
  }

  function buildNormalizedDriveCurve(type) {
    const curve = new Float32Array(CURVE_SAMPLES);
    for (let i = 0; i < CURVE_SAMPLES; i++) {
      const x = (i * 2) / CURVE_SAMPLES - 1;
      if (type === "hard") {
        curve[i] = Math.max(-0.95, Math.min(0.95, x * 2.5));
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
      this.activeChords = new Map();
      this.chordMode = "mono";
      this.lastFreq = null;
      this.nodes = {};

      // Stati Pad momentanei arcade
      this.pads = {
        glitch: false,
        nightcore: false,
        laser: false
      };

      // Lookup tables WaveShaper pre-calcolate una sola volta all'avvio (zero CPU durante il play)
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

      // Protezione anti-note incastrate su cambio finestra / perdita focus
      this._bindSafetyWindowEvents();
    }

    _bindSafetyWindowEvents() {
      if (typeof global.addEventListener !== "function") return;
      global.addEventListener("blur", () => this.panic());
      if (typeof document !== "undefined" && document.addEventListener) {
        document.addEventListener("visibilitychange", () => {
          if (document.hidden) this.panic();
        });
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

      // 1. Sommatore Voci (Headroom calibrato per accordi fino a 6 voci)
      const voiceBus = ctx.createGain();
      voiceBus.gain.value = 0.56;

      // 2. Master Filter + Shared LFO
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

      // 3. WaveShaper Stage: Bitcrush + Clip/Foldback (100% curve pre-calcolate)
      const crushDry = ctx.createGain();
      const crushWet = ctx.createGain();
      const crushShaper = ctx.createWaveShaper();
      crushShaper.curve = this.curves.crush[12];
      const crushSum = ctx.createGain();

      const driveDry = ctx.createGain();
      const drivePreGain = ctx.createGain();
      const driveShaper = ctx.createWaveShaper();
      driveShaper.oversample = "2x";
      driveShaper.curve = this.curves.drive.soft;
      const driveWet = ctx.createGain();
      const driveSum = ctx.createGain();

      // 4. High-Shelf Filter @ 7kHz ("airBoost")
      const airFilter = ctx.createBiquadFilter();
      airFilter.type = "highshelf";
      airFilter.frequency.value = 7000;
      airFilter.gain.value = this.patch.fx.airBoost || 0;

      // 5. Glitch Chopper Gate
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

      // 6. Stereo Haas (0ms Left, ~10ms Right) + Stereo Ping-Pong Delay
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

      // 7. Master Safety Limiter Chain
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

      // Cablaggio Catena FX Unica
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

      // Haas Stereo Split
      glitchGate.connect(stereoMerger, 0, 0);
      glitchGate.connect(haasDelayR);
      haasDelayR.connect(stereoMerger, 0, 1);

      // Delay Send & Stereo Return
      glitchGate.connect(delayL);
      delayWetL.connect(stereoMerger, 0, 0);
      delayWetR.connect(stereoMerger, 0, 1);

      // Limiter Master di sicurezza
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

    setChordMode(mode) {
      if (mode in CHORD_INTERVALS) {
        this.chordMode = mode;
      } else {
        this.chordMode = "mono";
      }
    }

    setParameter(path, value) {
      if (path === "chordMode") {
        this.setChordMode(value);
        return;
      }

      const parts = path.split(".");
      if (parts.length === 1) {
        this.patch[parts[0]] = value;
      } else if (parts.length === 2 && this.patch[parts[0]]) {
        this.patch[parts[0]][parts[1]] = value;
        if (parts[0] === "osc" && parts[1] === "pitchEnvAmount") {
          this.patch.osc.pitchEnvAmt = value;
        } else if (parts[0] === "osc" && parts[1] === "pitchEnvAmt") {
          this.patch.osc.pitchEnvAmount = value;
        }
      }

      if (parts[0] === "macros") {
        this.applyMacro(parts[1], value);
      }

      if (this.ctx) {
        this.applyAllParameters();
      }
    }

    /**
     * Gestione delle 3 Macro principali + Vibe/Glide:
     * 1) crush / destroy -> DESTROY (drive, foldback/clip e bitcrush)
     * 2) filter / bright -> BRIGHT / FILTER (cutoff + airBoost 7kHz)
     * 3) space           -> SPACE (apertura stereo Haas + mix delay)
     */
    applyMacro(macroName, val) {
      const p = this.patch;
      const v = Math.max(0, Math.min(1, val));

      if (macroName === "crush" || macroName === "destroy") {
        p.macros.crush = v;
        p.fx.crushBits = Math.round(15 - v * 11);
        p.fx.crushMix = Number((v * 0.68).toFixed(3));
        p.fx.driveAmount = Number((0.12 + v * 0.88).toFixed(3));
        p.fx.driveMix = Number((0.08 + v * 0.70).toFixed(3));
      } else if (macroName === "filter" || macroName === "bright") {
        p.macros.filter = v;
        p.filter.cutoff = Math.round(110 * Math.pow(16500 / 110, v));
        p.fx.airBoost = Number((v * 13.5).toFixed(1));
      } else if (macroName === "space") {
        p.macros.space = v;
        p.fx.haasMs = Number((v * 12.0).toFixed(1));
        p.fx.delayMix = Number((v * 0.56).toFixed(3));
        p.fx.delayFeedback = Number((0.18 + v * 0.36).toFixed(3));
      } else if (macroName === "vibe") {
        p.macros.vibe = v;
        p.osc.unisonDetune = Math.round(4 + v * 64);
      } else if (macroName === "glide") {
        p.macros.glide = v;
        p.glide.time = Number((v * 0.30).toFixed(3));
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

      // Master Filter & LFO
      n.masterFilter.type = p.filter.type;
      n.masterFilter.Q.setTargetAtTime(Math.min(16, Math.max(0.5, p.filter.resonance)), now, 0.015);
      n.masterFilter.frequency.setTargetAtTime(Math.min(18000, Math.max(30, p.filter.cutoff)), now, 0.015);

      n.masterLfo.type = p.lfo.shape;
      n.masterLfo.frequency.setTargetAtTime(p.lfo.rate, now, 0.015);
      n.lfoFilterGain.gain.setTargetAtTime(p.lfo.filterDepth, now, 0.015);
      n.lfoPitchGain.gain.setTargetAtTime(p.lfo.pitchDepth, now, 0.015);

      // Bitcrusher (swap istantaneo curva pre-calcolata)
      const bits = Math.round(Math.max(2, Math.min(16, p.fx.crushBits)));
      n.crushShaper.curve = this.curves.crush[bits];
      n.crushDry.gain.setTargetAtTime(1 - p.fx.crushMix * 0.75, now, 0.012);
      n.crushWet.gain.setTargetAtTime(p.fx.crushMix * 0.85, now, 0.012);

      // WaveShaper Clip / Foldback
      n.driveShaper.curve = this.curves.drive[p.fx.driveType] || this.curves.drive.soft;
      n.drivePreGain.gain.setTargetAtTime(1 + p.fx.driveAmount * 5.5, now, 0.012);
      n.driveDry.gain.setTargetAtTime(1 - p.fx.driveMix * 0.65, now, 0.012);
      n.driveWet.gain.setTargetAtTime(p.fx.driveMix * 0.75, now, 0.012);

      // High-Shelf 7kHz airBoost
      n.airFilter.gain.setTargetAtTime(p.fx.airBoost || 0, now, 0.015);

      // Stereo Haas (~10ms su canale destro)
      const haasSec = Math.max(0, Math.min(0.025, (p.fx.haasMs || 0) / 1000));
      n.haasDelayR.delayTime.setTargetAtTime(haasSec, now, 0.015);

      // Glitch Gate
      const activeGlitchRate = this.pads.glitch ? 37.33 : p.fx.glitchRate;
      const activeGlitchMix = this.pads.glitch ? 1.0 : p.fx.glitchMix;
      n.glitchLfo.frequency.setTargetAtTime(activeGlitchRate, now, 0.008);
      n.glitchGate.gain.setTargetAtTime(1.0 - activeGlitchMix * 0.5, now, 0.008);
      n.glitchLfoDepth.gain.setTargetAtTime(activeGlitchMix * 0.5, now, 0.008);

      // Stereo Ping-Pong Delay
      n.delayL.delayTime.setTargetAtTime(p.fx.delayTime, now, 0.02);
      n.delayR.delayTime.setTargetAtTime(p.fx.delayTime, now, 0.02);
      n.delayFeedback.gain.setTargetAtTime(Math.min(0.80, p.fx.delayFeedback), now, 0.02);
      n.delayWetL.gain.setTargetAtTime(p.fx.delayMix, now, 0.02);
      n.delayWetR.gain.setTargetAtTime(p.fx.delayMix, now, 0.02);

      // Master Volume con tetto di sicurezza
      const safeVol = Math.min(0.85, Math.max(0, p.master.volume));
      n.masterGain.gain.setTargetAtTime(safeVol, now, 0.015);
    }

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

      // Se la nota era già attiva, rilascia prima per evitare stack/note incastrate
      if (this.activeChords.has(midiNote)) {
        this.noteOff(midiNote, true);
      }

      const intervals = this.patch.mono
        ? [0]
        : (CHORD_INTERVALS[this.chordMode] || [0]);
      const notesToTrigger = intervals.map((semi) => midiNote + semi);
      this.activeChords.set(midiNote, notesToTrigger);

      const chordScale = notesToTrigger.length > 1
        ? 1 / Math.sqrt(notesToTrigger.length)
        : 1.0;

      for (const note of notesToTrigger) {
        this._triggerSingleVoice(note, velocity * chordScale);
      }
    }

    _triggerSingleVoice(midiNote, velocity) {
      const ctx = this.ctx;
      const now = ctx.currentTime;
      const p = this.patch;

      // Chiude eventuale voce residua sulla stessa nota MIDI
      this._releaseSingleMidi(midiNote, true);

      // Voice-stealing pulito a 6 voci max (fade-out 5ms sulla voce più vecchia)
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

      this._triggerMasterFilterEnv(now);

      const count = Math.max(1, Math.min(4, Math.round(p.osc.unisonVoices)));
      const hasSub = p.osc.subLevel > 0.01;
      const totalSources = count + (hasSub ? 1 : 0);
      const peakGain = Math.min(0.62, (velocity * 0.54) / Math.sqrt(totalSources));
      const susGain = Math.max(0.0001, peakGain * p.ampEnv.sustain);
      const atk = Math.max(0.002, p.ampEnv.attack);
      const dec = Math.max(0.015, p.ampEnv.decay);

      const ampEnv = ctx.createGain();
      ampEnv.gain.setValueAtTime(0.0001, now);
      ampEnv.gain.linearRampToValueAtTime(peakGain, now + atk);
      ampEnv.gain.setTargetAtTime(susGain, now + atk, dec * 0.35);
      ampEnv.connect(this.nodes.voiceBus);

      const oscItems = [];
      const rawPitchAmt = p.osc.pitchEnvAmt !== undefined ? p.osc.pitchEnvAmt : (p.osc.pitchEnvAmount || 0);
      const pitchAmt = Math.max(-24, Math.min(24, rawPitchAmt));
      const pitchDecay = Math.max(0.005, Math.min(0.200, p.osc.pitchEnvDecay || 0.025));
      const pitchMult = Math.pow(2, pitchAmt / 12);
      const shiftCents = this.pads.nightcore ? 1200 : 0;

      const configurePitch = (osc, mult) => {
        const fStart = Math.max(20, startFreq * mult);
        const fTarget = Math.max(20, targetFreq * mult);

        if (Math.abs(pitchAmt) > 0.05) {
          const fEnvStart = Math.max(20, Math.min(20000, fStart * pitchMult));
          osc.frequency.setValueAtTime(fEnvStart, now);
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

      // Oscillatori principali Unison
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
        oscItems.push({ osc, baseDetune, hasPitchLfo: true });
      }

      // Oscillatore Sub / Armonico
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
        oscItems.push({ osc: subOsc, baseDetune: 0, extraGain: subGain, hasPitchLfo: false });
      }

      const voice = {
        midi: midiNote,
        released: false,
        ampEnv,
        oscItems
      };

      // Disconnessione immediata di tutti i nodi al termine della voce
      oscItems[0].osc.onended = () => {
        this._disconnectVoiceNodes(voice);
        const idx = this.voices.indexOf(voice);
        if (idx !== -1) this.voices.splice(idx, 1);
      };

      this.voices.push(voice);
    }

    noteOff(midiNote, immediate = false) {
      if (!this.ctx) return;

      const notes = this.activeChords.get(midiNote);
      if (notes) {
        this.activeChords.delete(midiNote);
        for (const n of notes) {
          this._releaseSingleMidi(n, immediate);
        }
      } else {
        this._releaseSingleMidi(midiNote, immediate);
      }
    }

    _releaseSingleMidi(midiNote, immediate = false) {
      if (!this.ctx) return;
      const now = this.ctx.currentTime;
      const rel = immediate ? 0.006 : Math.max(0.015, this.patch.ampEnv.release);

      for (let i = this.voices.length - 1; i >= 0; i--) {
        const v = this.voices[i];
        if (v.midi === midiNote && !v.released) {
          v.released = true;
          v.ampEnv.gain.cancelScheduledValues(now);
          v.ampEnv.gain.setValueAtTime(Math.max(0.0001, v.ampEnv.gain.value), now);
          v.ampEnv.gain.exponentialRampToValueAtTime(0.00001, now + rel);

          const stopTime = now + rel + 0.008;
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
        if (item.hasPitchLfo && this.nodes.lfoPitchGain) {
          try { this.nodes.lfoPitchGain.disconnect(item.osc.detune); } catch (_) {}
        }
        try { item.osc.disconnect(); } catch (_) {}
        if (item.extraGain) {
          try { item.extraGain.disconnect(); } catch (_) {}
        }
      }
      try { voice.ampEnv.disconnect(); } catch (_) {}
    }

    panic() {
      this.activeChords.clear();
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
