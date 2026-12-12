/**
 * SUGOINATOR - Patch & Preset Bank (Pure JSON-serializable state)
 * Zero DOM or Web Audio dependencies for seamless C++ / JUCE StateTree mapping.
 */
(function (global) {
  "use strict";

  const PRESETS = {
    pluck: {
      name: "Hyper Pluck",
      category: "Pluck",
      mono: false,
      macros: {
        vibe: 0.45,
        crush: 0.20,
        filter: 0.65,
        glide: 0.08,
        space: 0.40
      },
      osc: {
        waveform: "sawtooth",
        unisonVoices: 3,
        unisonDetune: 28,
        stereoSpread: 0.75,
        subLevel: 0.35,
        subOctave: -1,
        subWaveform: "sine",
        pitchEnvAmt: 12,
        pitchEnvDecay: 0.04
      },
      glide: { time: 0.025 },
      ampEnv: { attack: 0.003, decay: 0.26, sustain: 0.08, release: 0.22 },
      filter: { type: "lowpass", cutoff: 2600, resonance: 4.5 },
      filterEnv: { amount: 6200, attack: 0.002, decay: 0.19, sustain: 0.05, release: 0.20 },
      lfo: { shape: "sine", rate: 5.0, filterDepth: 0, pitchDepth: 0 },
      fx: {
        crushBits: 10,
        crushRate: 4,
        crushMix: 0.18,
        driveAmount: 0.25,
        driveType: "soft",
        driveMix: 0.20,
        glitchRate: 16,
        glitchMix: 0.0,
        delayTime: 0.24,
        delayFeedback: 0.38,
        delayMix: 0.30,
        reverbDecay: 1.7,
        reverbMix: 0.24
      },
      master: { volume: 0.78 }
    },

    lead: {
      name: "Kawaii Supersaw Lead",
      category: "Lead",
      mono: false,
      macros: {
        vibe: 0.72,
        crush: 0.18,
        filter: 0.82,
        glide: 0.28,
        space: 0.48
      },
      osc: {
        waveform: "sawtooth",
        unisonVoices: 5,
        unisonDetune: 48,
        stereoSpread: 0.90,
        subLevel: 0.45,
        subOctave: -1,
        subWaveform: "square",
        pitchEnvAmt: 2,
        pitchEnvDecay: 0.03
      },
      glide: { time: 0.09 },
      ampEnv: { attack: 0.012, decay: 0.35, sustain: 0.85, release: 0.30 },
      filter: { type: "lowpass", cutoff: 7800, resonance: 3.2 },
      filterEnv: { amount: 3400, attack: 0.015, decay: 0.28, sustain: 0.45, release: 0.30 },
      lfo: { shape: "sine", rate: 5.5, filterDepth: 120, pitchDepth: 8 },
      fx: {
        crushBits: 12,
        crushRate: 2,
        crushMix: 0.12,
        driveAmount: 0.35,
        driveType: "soft",
        driveMix: 0.28,
        glitchRate: 24,
        glitchMix: 0.0,
        delayTime: 0.27,
        delayFeedback: 0.35,
        delayMix: 0.28,
        reverbDecay: 2.1,
        reverbMix: 0.32
      },
      master: { volume: 0.76 }
    },

    bass808: {
      name: "808 Sub Nuker",
      category: "Sub/808 Bass",
      mono: true,
      macros: {
        vibe: 0.15,
        crush: 0.58,
        filter: 0.34,
        glide: 0.35,
        space: 0.08
      },
      osc: {
        waveform: "sine",
        unisonVoices: 1,
        unisonDetune: 8,
        stereoSpread: 0.15,
        subLevel: 0.65,
        subOctave: -1,
        subWaveform: "triangle",
        pitchEnvAmt: 24,
        pitchEnvDecay: 0.065
      },
      glide: { time: 0.11 },
      ampEnv: { attack: 0.004, decay: 0.75, sustain: 0.65, release: 0.28 },
      filter: { type: "lowpass", cutoff: 620, resonance: 5.2 },
      filterEnv: { amount: 1400, attack: 0.005, decay: 0.22, sustain: 0.15, release: 0.20 },
      lfo: { shape: "sine", rate: 2.0, filterDepth: 0, pitchDepth: 0 },
      fx: {
        crushBits: 7,
        crushRate: 6,
        crushMix: 0.26,
        driveAmount: 0.78,
        driveType: "fold",
        driveMix: 0.65,
        glitchRate: 16,
        glitchMix: 0.0,
        delayTime: 0.18,
        delayFeedback: 0.15,
        delayMix: 0.04,
        reverbDecay: 0.9,
        reverbMix: 0.06
      },
      master: { volume: 0.80 }
    },

    glitchPad: {
      name: "Digicore Glitch Pad",
      category: "Glitch Pad",
      mono: false,
      macros: {
        vibe: 0.85,
        crush: 0.35,
        filter: 0.55,
        glide: 0.20,
        space: 0.78
      },
      osc: {
        waveform: "sawtooth",
        unisonVoices: 5,
        unisonDetune: 58,
        stereoSpread: 1.0,
        subLevel: 0.30,
        subOctave: -1,
        subWaveform: "sine",
        pitchEnvAmt: 0,
        pitchEnvDecay: 0.05
      },
      glide: { time: 0.07 },
      ampEnv: { attack: 0.38, decay: 0.65, sustain: 0.82, release: 0.95 },
      filter: { type: "lowpass", cutoff: 2100, resonance: 4.8 },
      filterEnv: { amount: 2600, attack: 0.45, decay: 0.70, sustain: 0.40, release: 0.80 },
      lfo: { shape: "triangle", rate: 3.2, filterDepth: 950, pitchDepth: 12 },
      fx: {
        crushBits: 8,
        crushRate: 7,
        crushMix: 0.28,
        driveAmount: 0.30,
        driveType: "soft",
        driveMix: 0.22,
        glitchRate: 18,
        glitchMix: 0.55,
        delayTime: 0.33,
        delayFeedback: 0.48,
        delayMix: 0.42,
        reverbDecay: 3.6,
        reverbMix: 0.56
      },
      master: { volume: 0.75 }
    },

    bell: {
      name: "Y2K Crystal Bell",
      category: "Bell",
      mono: false,
      macros: {
        vibe: 0.50,
        crush: 0.25,
        filter: 0.86,
        glide: 0.0,
        space: 0.65
      },
      osc: {
        waveform: "triangle",
        unisonVoices: 3,
        unisonDetune: 22,
        stereoSpread: 0.85,
        subLevel: 0.20,
        subOctave: -2,
        subWaveform: "square",
        pitchEnvAmt: 7,
        pitchEnvDecay: 0.018
      },
      glide: { time: 0.0 },
      ampEnv: { attack: 0.002, decay: 0.85, sustain: 0.05, release: 0.75 },
      filter: { type: "lowpass", cutoff: 9500, resonance: 6.5 },
      filterEnv: { amount: 4500, attack: 0.001, decay: 0.40, sustain: 0.10, release: 0.50 },
      lfo: { shape: "sine", rate: 6.5, filterDepth: 280, pitchDepth: 6 },
      fx: {
        crushBits: 9,
        crushRate: 5,
        crushMix: 0.22,
        driveAmount: 0.18,
        driveType: "soft",
        driveMix: 0.15,
        glitchRate: 32,
        glitchMix: 0.0,
        delayTime: 0.29,
        delayFeedback: 0.45,
        delayMix: 0.40,
        reverbDecay: 2.9,
        reverbMix: 0.46
      },
      master: { volume: 0.76 }
    }
  };

  function clonePatch(key) {
    const src = PRESETS[key] || PRESETS.pluck;
    return JSON.parse(JSON.stringify(src));
  }

  global.SugoinatorPresets = {
    PRESETS,
    clonePatch
  };
})(window);
