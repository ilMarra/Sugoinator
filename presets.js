/**
 * SUGOINATOR - Digicore / Hyperpop / Kawaii Signature Presets (Pure JSON State)
 * 8 preset "apri e suona" bilanciati nel gain e scolpiti per produzione immediata.
 */
(function (global) {
  "use strict";

  const PRESETS = {
    kawaiiBubble: {
      name: "Kawaii Bubble",
      category: "Pluck",
      mono: false,
      macros: {
        vibe: 0.44,
        crush: 0.12,
        filter: 0.68,
        glide: 0.05,
        space: 0.48
      },
      osc: {
        waveform: "sawtooth",
        unisonVoices: 3,
        unisonDetune: 22,
        subLevel: 0.44,
        subOctave: 0,
        subWaveform: "triangle",
        pitchEnvAmt: 24,
        pitchEnvDecay: 0.020
      },
      glide: { time: 0.012 },
      ampEnv: { attack: 0.002, decay: 0.23, sustain: 0.05, release: 0.21 },
      filter: { type: "lowpass", cutoff: 2200, resonance: 4.8 },
      filterEnv: { amount: 7200, decay: 0.16 },
      lfo: { shape: "sine", rate: 5.0, filterDepth: 0, pitchDepth: 0 },
      fx: {
        crushBits: 13,
        crushMix: 0.10,
        driveAmount: 0.22,
        driveType: "soft",
        driveMix: 0.16,
        airBoost: 10.0,
        haasMs: 10,
        glitchRate: 16,
        glitchMix: 0.0,
        delayTime: 0.24,
        delayFeedback: 0.36,
        delayMix: 0.32
      },
      master: { volume: 0.78 }
    },

    crystalToy: {
      name: "Crystal Toy",
      category: "Bell Pluck",
      mono: false,
      macros: {
        vibe: 0.48,
        crush: 0.18,
        filter: 0.82,
        glide: 0.0,
        space: 0.52
      },
      osc: {
        waveform: "triangle",
        unisonVoices: 3,
        unisonDetune: 18,
        subLevel: 0.38,
        subOctave: 2,
        subWaveform: "sine",
        pitchEnvAmt: 12,
        pitchEnvDecay: 0.012
      },
      glide: { time: 0.0 },
      ampEnv: { attack: 0.002, decay: 0.34, sustain: 0.0, release: 0.38 },
      filter: { type: "lowpass", cutoff: 6800, resonance: 6.4 },
      filterEnv: { amount: 5200, decay: 0.14 },
      lfo: { shape: "sine", rate: 6.0, filterDepth: 120, pitchDepth: 4 },
      fx: {
        crushBits: 12,
        crushMix: 0.16,
        driveAmount: 0.18,
        driveType: "soft",
        driveMix: 0.14,
        airBoost: 12.0,
        haasMs: 10,
        glitchRate: 32,
        glitchMix: 0.0,
        delayTime: 0.22,
        delayFeedback: 0.40,
        delayMix: 0.36
      },
      master: { volume: 0.78 }
    },

    futuristicSaw: {
      name: "Futuristic Saw",
      category: "Lead",
      mono: false,
      macros: {
        vibe: 0.76,
        crush: 0.25,
        filter: 0.85,
        glide: 0.26,
        space: 0.46
      },
      osc: {
        waveform: "sawtooth",
        unisonVoices: 4,
        unisonDetune: 42,
        subLevel: 0.38,
        subOctave: -1,
        subWaveform: "square",
        pitchEnvAmt: 3,
        pitchEnvDecay: 0.018
      },
      glide: { time: 0.075 },
      ampEnv: { attack: 0.006, decay: 0.30, sustain: 0.88, release: 0.26 },
      filter: { type: "lowpass", cutoff: 8800, resonance: 3.2 },
      filterEnv: { amount: 3200, decay: 0.22 },
      lfo: { shape: "sine", rate: 5.6, filterDepth: 110, pitchDepth: 8 },
      fx: {
        crushBits: 12,
        crushMix: 0.12,
        driveAmount: 0.42,
        driveType: "soft",
        driveMix: 0.34,
        airBoost: 8.5,
        haasMs: 11,
        glitchRate: 24,
        glitchMix: 0.0,
        delayTime: 0.26,
        delayFeedback: 0.34,
        delayMix: 0.28
      },
      master: { volume: 0.75 }
    },

    bitCrushedGameboy: {
      name: "Bit-Crushed Gameboy",
      category: "Chiptune Lead",
      mono: false,
      macros: {
        vibe: 0.32,
        crush: 0.68,
        filter: 0.64,
        glide: 0.14,
        space: 0.34
      },
      osc: {
        waveform: "square",
        unisonVoices: 2,
        unisonDetune: 14,
        subLevel: 0.34,
        subOctave: 1,
        subWaveform: "square",
        pitchEnvAmt: 12,
        pitchEnvDecay: 0.014
      },
      glide: { time: 0.035 },
      ampEnv: { attack: 0.002, decay: 0.28, sustain: 0.76, release: 0.18 },
      filter: { type: "lowpass", cutoff: 3800, resonance: 7.8 },
      filterEnv: { amount: 4600, decay: 0.20 },
      lfo: { shape: "square", rate: 12.0, filterDepth: 0, pitchDepth: 14 },
      fx: {
        crushBits: 6,
        crushMix: 0.62,
        driveAmount: 0.54,
        driveType: "hard",
        driveMix: 0.42,
        airBoost: 6.5,
        haasMs: 8,
        glitchRate: 32,
        glitchMix: 0.0,
        delayTime: 0.18,
        delayFeedback: 0.30,
        delayMix: 0.24
      },
      master: { volume: 0.74 }
    },

    blown808: {
      name: "Blown 808",
      category: "808 Bass",
      mono: true,
      macros: {
        vibe: 0.05,
        crush: 0.76,
        filter: 0.34,
        glide: 0.30,
        space: 0.04
      },
      osc: {
        waveform: "sine",
        unisonVoices: 1,
        unisonDetune: 0,
        subLevel: 0.66,
        subOctave: -1,
        subWaveform: "triangle",
        pitchEnvAmt: 24,
        pitchEnvDecay: 0.048
      },
      glide: { time: 0.090 },
      ampEnv: { attack: 0.003, decay: 0.76, sustain: 0.68, release: 0.24 },
      filter: { type: "lowpass", cutoff: 540, resonance: 5.2 },
      filterEnv: { amount: 1600, decay: 0.18 },
      lfo: { shape: "sine", rate: 2.0, filterDepth: 0, pitchDepth: 0 },
      fx: {
        crushBits: 8,
        crushMix: 0.22,
        driveAmount: 0.86,
        driveType: "fold",
        driveMix: 0.72,
        airBoost: 2.0,
        haasMs: 0,
        glitchRate: 16,
        glitchMix: 0.0,
        delayTime: 0.18,
        delayFeedback: 0.10,
        delayMix: 0.02
      },
      master: { volume: 0.80 }
    },

    cyberReese: {
      name: "Cyber Reese",
      category: "Reese Bass",
      mono: true,
      macros: {
        vibe: 0.84,
        crush: 0.44,
        filter: 0.48,
        glide: 0.28,
        space: 0.32
      },
      osc: {
        waveform: "sawtooth",
        unisonVoices: 4,
        unisonDetune: 52,
        subLevel: 0.55,
        subOctave: -1,
        subWaveform: "sine",
        pitchEnvAmt: 0,
        pitchEnvDecay: 0.030
      },
      glide: { time: 0.085 },
      ampEnv: { attack: 0.010, decay: 0.45, sustain: 0.90, release: 0.25 },
      filter: { type: "lowpass", cutoff: 1150, resonance: 6.2 },
      filterEnv: { amount: 1400, decay: 0.35 },
      lfo: { shape: "triangle", rate: 2.4, filterDepth: 780, pitchDepth: 5 },
      fx: {
        crushBits: 10,
        crushMix: 0.18,
        driveAmount: 0.56,
        driveType: "hard",
        driveMix: 0.48,
        airBoost: 5.5,
        haasMs: 9.5,
        glitchRate: 16,
        glitchMix: 0.0,
        delayTime: 0.22,
        delayFeedback: 0.22,
        delayMix: 0.14
      },
      master: { volume: 0.76 }
    },

    animeMaj7Cloud: {
      name: "Anime Maj7 Cloud",
      category: "Pad / Chord",
      mono: false,
      macros: {
        vibe: 0.82,
        crush: 0.16,
        filter: 0.58,
        glide: 0.16,
        space: 0.80
      },
      osc: {
        waveform: "sawtooth",
        unisonVoices: 4,
        unisonDetune: 48,
        subLevel: 0.30,
        subOctave: 1,
        subWaveform: "triangle",
        pitchEnvAmt: 0,
        pitchEnvDecay: 0.040
      },
      glide: { time: 0.050 },
      ampEnv: { attack: 0.22, decay: 0.60, sustain: 0.86, release: 0.90 },
      filter: { type: "lowpass", cutoff: 2400, resonance: 3.6 },
      filterEnv: { amount: 2200, decay: 0.65 },
      lfo: { shape: "sine", rate: 1.8, filterDepth: 520, pitchDepth: 9 },
      fx: {
        crushBits: 11,
        crushMix: 0.14,
        driveAmount: 0.24,
        driveType: "soft",
        driveMix: 0.18,
        airBoost: 11.5,
        haasMs: 11.5,
        glitchRate: 16,
        glitchMix: 0.0,
        delayTime: 0.33,
        delayFeedback: 0.48,
        delayMix: 0.46
      },
      master: { volume: 0.74 }
    },

    nostalgiaBell: {
      name: "Nostalgia Bell",
      category: "Bell",
      mono: false,
      macros: {
        vibe: 0.52,
        crush: 0.22,
        filter: 0.84,
        glide: 0.0,
        space: 0.74
      },
      osc: {
        waveform: "triangle",
        unisonVoices: 3,
        unisonDetune: 20,
        subLevel: 0.34,
        subOctave: 2,
        subWaveform: "sine",
        pitchEnvAmt: 12,
        pitchEnvDecay: 0.015
      },
      glide: { time: 0.0 },
      ampEnv: { attack: 0.002, decay: 0.88, sustain: 0.05, release: 1.25 },
      filter: { type: "lowpass", cutoff: 9600, resonance: 5.8 },
      filterEnv: { amount: 4400, decay: 0.35 },
      lfo: { shape: "sine", rate: 6.2, filterDepth: 220, pitchDepth: 7 },
      fx: {
        crushBits: 10,
        crushMix: 0.18,
        driveAmount: 0.20,
        driveType: "soft",
        driveMix: 0.15,
        airBoost: 11.0,
        haasMs: 10.5,
        glitchRate: 32,
        glitchMix: 0.0,
        delayTime: 0.29,
        delayFeedback: 0.50,
        delayMix: 0.46
      },
      master: { volume: 0.76 }
    }
  };

  function clonePatch(key) {
    const firstKey = Object.keys(PRESETS)[0];
    const src = PRESETS[key] || PRESETS[firstKey];
    return JSON.parse(JSON.stringify(src));
  }

  global.SugoinatorPresets = {
    PRESETS,
    clonePatch
  };
})(window);
