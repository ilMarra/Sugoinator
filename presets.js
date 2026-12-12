/**
 * SUGOINATOR v2.0 — Factory Presets (Pure JSON State, Zero DOM/WebAudio)
 * 5 Digicore / Hyperpop / Kawaii factory patches calibrated for instant "apri e boom".
 */
(function (global) {
  "use strict";

  const PRESETS = {
    kawaiiPluck: {
      name: "KAWAII PLUCK",
      category: "Pluck",
      mono: false,
      macros: {
        vibe: 0.45,
        crush: 0.14,
        filter: 0.68,
        glide: 0.06,
        space: 0.46
      },
      osc: {
        waveform: "sawtooth",
        unisonVoices: 3,
        unisonDetune: 24,
        subLevel: 0.42,
        subOctave: 0,
        subWaveform: "triangle",
        pitchEnvAmt: 24,
        pitchEnvDecay: 0.025
      },
      glide: { time: 0.015 },
      ampEnv: { attack: 0.002, decay: 0.24, sustain: 0.06, release: 0.22 },
      filter: { type: "lowpass", cutoff: 2600, resonance: 4.4 },
      filterEnv: { amount: 6800, decay: 0.17 },
      lfo: { shape: "sine", rate: 5.0, filterDepth: 0, pitchDepth: 0 },
      fx: {
        crushBits: 12,
        crushMix: 0.12,
        driveAmount: 0.24,
        driveType: "soft",
        driveMix: 0.18,
        airBoost: 9.5,
        haasMs: 10,
        glitchRate: 16,
        glitchMix: 0.0,
        delayTime: 0.24,
        delayFeedback: 0.38,
        delayMix: 0.34
      },
      master: { volume: 0.78 }
    },

    hyperLead: {
      name: "HYPER LEAD",
      category: "Lead",
      mono: false,
      macros: {
        vibe: 0.78,
        crush: 0.42,
        filter: 0.84,
        glide: 0.28,
        space: 0.44
      },
      osc: {
        waveform: "sawtooth",
        unisonVoices: 4,
        unisonDetune: 46,
        subLevel: 0.40,
        subOctave: -1,
        subWaveform: "square",
        pitchEnvAmt: 4,
        pitchEnvDecay: 0.020
      },
      glide: { time: 0.085 },
      ampEnv: { attack: 0.008, decay: 0.32, sustain: 0.88, release: 0.28 },
      filter: { type: "lowpass", cutoff: 8400, resonance: 3.4 },
      filterEnv: { amount: 3600, decay: 0.24 },
      lfo: { shape: "sine", rate: 5.8, filterDepth: 140, pitchDepth: 9 },
      fx: {
        crushBits: 11,
        crushMix: 0.16,
        driveAmount: 0.58,
        driveType: "hard",
        driveMix: 0.44,
        airBoost: 7.5,
        haasMs: 10,
        glitchRate: 24,
        glitchMix: 0.0,
        delayTime: 0.27,
        delayFeedback: 0.36,
        delayMix: 0.30
      },
      master: { volume: 0.76 }
    },

    blown808: {
      name: "BLOWN 808",
      category: "808 Bass",
      mono: true,
      macros: {
        vibe: 0.10,
        crush: 0.72,
        filter: 0.34,
        glide: 0.32,
        space: 0.05
      },
      osc: {
        waveform: "sine",
        unisonVoices: 1,
        unisonDetune: 0,
        subLevel: 0.68,
        subOctave: -1,
        subWaveform: "triangle",
        pitchEnvAmt: 24,
        pitchEnvDecay: 0.052
      },
      glide: { time: 0.095 },
      ampEnv: { attack: 0.003, decay: 0.78, sustain: 0.68, release: 0.25 },
      filter: { type: "lowpass", cutoff: 580, resonance: 5.0 },
      filterEnv: { amount: 1500, decay: 0.20 },
      lfo: { shape: "sine", rate: 2.0, filterDepth: 0, pitchDepth: 0 },
      fx: {
        crushBits: 8,
        crushMix: 0.24,
        driveAmount: 0.85,
        driveType: "fold",
        driveMix: 0.70,
        airBoost: 2.5,
        haasMs: 0,
        glitchRate: 16,
        glitchMix: 0.0,
        delayTime: 0.18,
        delayFeedback: 0.12,
        delayMix: 0.04
      },
      master: { volume: 0.80 }
    },

    animeBell: {
      name: "ANIME BELL",
      category: "Bell",
      mono: false,
      macros: {
        vibe: 0.52,
        crush: 0.18,
        filter: 0.88,
        glide: 0.0,
        space: 0.68
      },
      osc: {
        waveform: "triangle",
        unisonVoices: 3,
        unisonDetune: 18,
        subLevel: 0.36,
        subOctave: 2,
        subWaveform: "sine",
        pitchEnvAmt: 12,
        pitchEnvDecay: 0.015
      },
      glide: { time: 0.0 },
      ampEnv: { attack: 0.002, decay: 0.95, sustain: 0.04, release: 1.15 },
      filter: { type: "lowpass", cutoff: 10500, resonance: 6.2 },
      filterEnv: { amount: 4800, decay: 0.36 },
      lfo: { shape: "sine", rate: 6.4, filterDepth: 260, pitchDepth: 7 },
      fx: {
        crushBits: 10,
        crushMix: 0.16,
        driveAmount: 0.20,
        driveType: "soft",
        driveMix: 0.14,
        airBoost: 10.5,
        haasMs: 10,
        glitchRate: 32,
        glitchMix: 0.0,
        delayTime: 0.28,
        delayFeedback: 0.48,
        delayMix: 0.44
      },
      master: { volume: 0.76 }
    },

    glitchPad: {
      name: "GLITCH PAD",
      category: "Pad",
      mono: false,
      macros: {
        vibe: 0.82,
        crush: 0.26,
        filter: 0.56,
        glide: 0.18,
        space: 0.76
      },
      osc: {
        waveform: "sawtooth",
        unisonVoices: 4,
        unisonDetune: 54,
        subLevel: 0.32,
        subOctave: 1,
        subWaveform: "triangle",
        pitchEnvAmt: 0,
        pitchEnvDecay: 0.040
      },
      glide: { time: 0.06 },
      ampEnv: { attack: 0.32, decay: 0.65, sustain: 0.85, release: 0.95 },
      filter: { type: "lowpass", cutoff: 2100, resonance: 4.8 },
      filterEnv: { amount: 2400, decay: 0.65 },
      lfo: { shape: "triangle", rate: 3.4, filterDepth: 1350, pitchDepth: 11 },
      fx: {
        crushBits: 9,
        crushMix: 0.22,
        driveAmount: 0.28,
        driveType: "soft",
        driveMix: 0.20,
        airBoost: 11.0,
        haasMs: 10,
        glitchRate: 16,
        glitchMix: 0.0,
        delayTime: 0.32,
        delayFeedback: 0.48,
        delayMix: 0.44
      },
      master: { volume: 0.75 }
    }
  };

  function clonePatch(key) {
    const src = PRESETS[key] || PRESETS.kawaiiPluck;
    return JSON.parse(JSON.stringify(src));
  }

  global.SugoinatorPresets = {
    PRESETS,
    clonePatch
  };
})(window);
