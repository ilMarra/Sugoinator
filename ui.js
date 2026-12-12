/**
 * SUGOINATOR — UI Controller, Chord Engine, Auto-Arp & Zero-Stuck-Note Keyboard
 * - Collegato agli 8 preset Digicore/Hyperpop/Kawaii e alle macro principali (DESTROY, BRIGHT/FILTER, SPACE).
 * - Ignora e.repeat, traccia tutte le sorgenti note in Map/Set e rilascia tutto su blur/visibilitychange.
 * - Oscilloscopio eco a 30fps attivo solo quando ci sono voci che suonano.
 */
(function (global) {
  "use strict";

  const { PRESETS, clonePatch } = global.SugoinatorPresets;
  const { SugoinatorEngine } = global.SugoinatorDSP;

  const presetKeys = Object.keys(PRESETS);
  let currentPresetKey = presetKeys[0];
  const engine = new SugoinatorEngine(clonePatch(currentPresetKey));

  let baseOctave = 3; // C3 = MIDI 48
  let chordMode = "mono";
  let arpEnabled = false;
  let arpRate = "1/16";

  // Tracciamento sorgenti attive -> zero note incastrate
  const activeSources = new Map(); // sourceId -> number[] (MIDI notes)
  const noteRefCount = new Map();  // midiNote -> conteggio sorgenti attive
  const heldKeyCodes = new Set();

  // Stato Auto-Arp
  let arpTimer = null;
  let arpStep = 0;
  let currentArpMidi = null;

  const CHORD_INTERVALS = {
    mono: [0],
    kawaii_maj7: [0, 4, 7, 11],
    emo_min9: [0, 3, 7, 10, 14],
    power_5th: [0, 7, 12]
  };

  const ARP_INTERVAL_MS = {
    "1/8": 214,
    "1/16": 107,
    "1/32": 54
  };

  const KEY_TO_SEMITONE = {
    KeyA: 0,  // C
    KeyW: 1,  // C#
    KeyS: 2,  // D
    KeyE: 3,  // D#
    KeyD: 4,  // E
    KeyF: 5,  // F
    KeyT: 6,  // F#
    KeyG: 7,  // G
    KeyY: 8,  // G#
    KeyH: 9,  // A
    KeyU: 10, // A#
    KeyJ: 11, // B
    KeyK: 12, // C+1
    KeyO: 13, // C#+1
    KeyL: 14, // D+1
    KeyP: 15, // D#+1
    Semicolon: 16, // E+1
    Quote: 17      // F+1
  };

  /* ==================== NOTE & CHORD ENGINE ==================== */
  function expandChord(rootMidi) {
    if (engine.patch && engine.patch.mono) return [rootMidi];
    const intervals = CHORD_INTERVALS[chordMode] || [0];
    return intervals.map((iv) => Math.min(108, rootMidi + iv));
  }

  function incrementMidi(midi, chordSize = 1) {
    const prev = noteRefCount.get(midi) || 0;
    noteRefCount.set(midi, prev + 1);
    if (prev === 0) {
      const vel = chordSize > 1 ? 0.88 / Math.sqrt(chordSize) : 0.88;
      engine.noteOn(midi, vel);
    }
  }

  function decrementMidi(midi) {
    const prev = noteRefCount.get(midi) || 0;
    if (prev <= 1) {
      noteRefCount.delete(midi);
      engine.noteOff(midi);
    } else {
      noteRefCount.set(midi, prev - 1);
    }
  }

  function triggerSourceOn(sourceId, rootMidi) {
    if (activeSources.has(sourceId)) return;
    const notes = expandChord(rootMidi);
    activeSources.set(sourceId, notes);

    if (arpEnabled) {
      startOrUpdateArp();
    } else {
      for (const m of notes) incrementMidi(m, notes.length);
    }
    refreshKeyboardHighlights();
  }

  function triggerSourceOff(sourceId) {
    const notes = activeSources.get(sourceId);
    if (!notes) return;
    activeSources.delete(sourceId);

    if (arpEnabled) {
      if (activeSources.size === 0) {
        stopArp();
      }
    } else {
      for (const m of notes) decrementMidi(m);
    }
    refreshKeyboardHighlights();
  }

  function startOrUpdateArp() {
    if (arpTimer !== null) return;
    arpStep = 0;

    const tick = () => {
      if (!arpEnabled || activeSources.size === 0) {
        stopArp();
        return;
      }

      if (currentArpMidi !== null) {
        engine.noteOff(currentArpMidi);
        currentArpMidi = null;
      }

      const poolSet = new Set();
      for (const notes of activeSources.values()) {
        for (const n of notes) poolSet.add(n);
      }
      const pool = Array.from(poolSet).sort((a, b) => a - b);
      if (pool.length === 0) {
        stopArp();
        return;
      }

      const baseNote = pool[arpStep % pool.length];
      const octCycle = [0, 12, 0, 24, 12, 0, 12, 24];
      const chaosJump = octCycle[arpStep % octCycle.length];
      const nextMidi = Math.min(108, baseNote + chaosJump);

      currentArpMidi = nextMidi;
      engine.noteOn(nextMidi, 0.90);
      arpStep++;
      refreshKeyboardHighlights();
    };

    tick();
    arpTimer = setInterval(tick, ARP_INTERVAL_MS[arpRate] || 107);
  }

  function stopArp() {
    if (arpTimer !== null) {
      clearInterval(arpTimer);
      arpTimer = null;
    }
    if (currentArpMidi !== null) {
      engine.noteOff(currentArpMidi);
      currentArpMidi = null;
    }
    arpStep = 0;
  }

  function fullPanicReset() {
    stopArp();
    activeSources.clear();
    noteRefCount.clear();
    heldKeyCodes.clear();

    ["glitch", "nightcore", "laser"].forEach((pad) => {
      engine.setMomentaryPad(pad, false);
    });
    document.querySelectorAll(".arcade-pad").forEach((el) => el.classList.remove("active"));

    engine.panic();
    refreshKeyboardHighlights();
  }

  function refreshKeyboardHighlights() {
    const activeSemis = new Set();
    const baseMidi = (baseOctave + 1) * 12;

    for (const notes of activeSources.values()) {
      for (const m of notes) {
        const semi = m - baseMidi;
        if (semi >= 0 && semi < 24) activeSemis.add(semi);
      }
    }
    if (currentArpMidi !== null) {
      const semi = (currentArpMidi - baseMidi) % 24;
      if (semi >= 0) activeSemis.add(semi);
    }

    document.querySelectorAll("#pianoKeyboard [data-semi]").forEach((el) => {
      const semi = Number(el.dataset.semi);
      el.classList.toggle("active", activeSemis.has(semi));
    });
  }

  /* ==================== PARAMETER HELPERS & WAVEFORM PREVIEWS ==================== */
  function getNestedValue(obj, path) {
    return path.split(".").reduce((acc, k) => (acc ? acc[k] : undefined), obj);
  }

  function formatValue(val, unit, step) {
    if (unit === "%") return `${Math.round(val * 100)}%`;
    if (unit === "ms") return `${Math.round(val * 1000)}ms`;
    if (unit === "dB") return `${Number(val).toFixed(1)}dB`;
    if (unit === "Hz") {
      return val >= 1000 ? `${(val / 1000).toFixed(1)}k` : `${Math.round(val)}Hz`;
    }
    if (unit === "s") return `${Number(val).toFixed(val < 0.1 ? 3 : 2)}s`;
    if (step && Number(step) >= 1) return `${Math.round(val)}${unit || ""}`;
    return `${Number(val).toFixed(1)}${unit || ""}`;
  }

  function valueToNorm(val, min, max, curve) {
    const clamped = Math.max(min, Math.min(max, val));
    if (curve === "log" && min > 0) {
      return Math.log(clamped / min) / Math.log(max / min);
    }
    return (clamped - min) / (max - min);
  }

  function normToValue(norm, min, max, curve, step) {
    const n = Math.max(0, Math.min(1, norm));
    let raw = curve === "log" && min > 0
      ? min * Math.pow(max / min, n)
      : min + n * (max - min);
    if (step) {
      const s = Number(step);
      raw = Math.round(raw / s) * s;
    }
    return raw;
  }

  function evalWaveSample(type, phase01) {
    const p = ((phase01 % 1) + 1) % 1;
    if (type === "square") return p < 0.5 ? 0.85 : -0.85;
    if (type === "triangle") return p < 0.25 ? p * 4 : p < 0.75 ? 2 - p * 4 : p * 4 - 4;
    if (type === "sawtooth") return 2 * p - 1;
    return Math.sin(p * Math.PI * 2);
  }

  function renderWavePreviews() {
    const advPanel = document.getElementById("advPanel");
    if (!advPanel || advPanel.classList.contains("hidden")) return;

    const oscCanvas = document.getElementById("oscWaveCanvas");
    if (oscCanvas) {
      const ctx2d = oscCanvas.getContext("2d");
      const w = oscCanvas.width;
      const h = oscCanvas.height;
      const osc = engine.patch.osc;

      ctx2d.clearRect(0, 0, w, h);
      ctx2d.strokeStyle = "rgba(255,255,255,0.12)";
      ctx2d.lineWidth = 1;
      ctx2d.beginPath();
      ctx2d.moveTo(0, h / 2);
      ctx2d.lineTo(w, h / 2);
      ctx2d.stroke();

      const amp = (h / 2) - 5;
      if (osc.subLevel > 0.01) {
        ctx2d.strokeStyle = "#ff2a85";
        ctx2d.lineWidth = 1.4;
        ctx2d.beginPath();
        for (let x = 0; x <= w; x += 2) {
          const s = evalWaveSample(osc.subWaveform, x / w) * osc.subLevel;
          const y = h / 2 - s * amp;
          if (x === 0) ctx2d.moveTo(x, y);
          else ctx2d.lineTo(x, y);
        }
        ctx2d.stroke();
      }

      ctx2d.strokeStyle = "#00f0ff";
      ctx2d.lineWidth = 2;
      ctx2d.beginPath();
      for (let x = 0; x <= w; x += 2) {
        const s = evalWaveSample(osc.waveform, (x / w) * 2);
        const y = h / 2 - s * amp;
        if (x === 0) ctx2d.moveTo(x, y);
        else ctx2d.lineTo(x, y);
      }
      ctx2d.stroke();

      const oscLbl = document.getElementById("oscWaveLabel");
      const subLbl = document.getElementById("subWaveLabel");
      if (oscLbl) oscLbl.textContent = `OSC: ${osc.waveform.toUpperCase()} (${osc.unisonVoices}v)`;
      if (subLbl) subLbl.textContent = `SUB: ${osc.subWaveform.toUpperCase()} (${Math.round(osc.subLevel * 100)}%)`;
    }

    const lfoCanvas = document.getElementById("lfoWaveCanvas");
    if (lfoCanvas) {
      const ctx2d = lfoCanvas.getContext("2d");
      const w = lfoCanvas.width;
      const h = lfoCanvas.height;
      const lfo = engine.patch.lfo;

      ctx2d.clearRect(0, 0, w, h);
      ctx2d.strokeStyle = "#b8ff00";
      ctx2d.lineWidth = 2;
      ctx2d.beginPath();
      for (let x = 0; x <= w; x += 2) {
        const s = evalWaveSample(lfo.shape, (x / w) * 2);
        const y = h / 2 - s * ((h / 2) - 4);
        if (x === 0) ctx2d.moveTo(x, y);
        else ctx2d.lineTo(x, y);
      }
      ctx2d.stroke();

      const lfoLbl = document.getElementById("lfoWaveLabel");
      if (lfoLbl) lfoLbl.textContent = `LFO: ${lfo.shape.toUpperCase()} • ${Number(lfo.rate).toFixed(1)}Hz`;
    }
  }

  function syncUIFromPatch() {
    document.querySelectorAll(".knob-control[data-param]").forEach((el) => {
      const path = el.dataset.param;
      const min = Number(el.dataset.min);
      const max = Number(el.dataset.max);
      const curve = el.dataset.curve || "linear";
      const step = el.dataset.step;
      const unit = el.dataset.unit || "";

      const val = getNestedValue(engine.patch, path);
      if (val === undefined) return;

      const norm = valueToNorm(val, min, max, curve);
      const deg = -135 + norm * 270;
      const indicator = el.querySelector(".knob-indicator");
      const readout = el.querySelector(".knob-value");
      if (indicator) indicator.style.transform = `rotate(${deg}deg)`;
      if (readout) readout.textContent = formatValue(val, unit, step);
    });

    document.querySelectorAll("select[data-param]").forEach((sel) => {
      const val = getNestedValue(engine.patch, sel.dataset.param);
      if (val !== undefined) sel.value = String(val);
    });

    document.querySelectorAll("input[type='checkbox'][data-param]").forEach((chk) => {
      const val = getNestedValue(engine.patch, chk.dataset.param);
      chk.checked = Boolean(val);
    });

    renderWavePreviews();
  }

  /* ==================== CONTROLS SETUP ==================== */
  function setupKnobsAndControls() {
    document.querySelectorAll(".knob-control[data-param]").forEach((el) => {
      const path = el.dataset.param;
      const min = Number(el.dataset.min);
      const max = Number(el.dataset.max);
      const curve = el.dataset.curve || "linear";
      const step = el.dataset.step;
      const defVal = Number(el.dataset.default);

      let startY = 0;
      let startNorm = 0;

      const onPointerMove = (e) => {
        const sensitivity = e.shiftKey ? 420 : 150;
        const deltaNorm = (startY - e.clientY) / sensitivity;
        const newVal = normToValue(startNorm + deltaNorm, min, max, curve, step);
        engine.setParameter(path, newVal);
        syncUIFromPatch();
      };

      const onPointerUp = () => {
        el.classList.remove("dragging");
        window.removeEventListener("pointermove", onPointerMove);
        window.removeEventListener("pointerup", onPointerUp);
      };

      el.addEventListener("pointerdown", (e) => {
        e.preventDefault();
        if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
        startY = e.clientY;
        const curVal = getNestedValue(engine.patch, path);
        startNorm = valueToNorm(curVal !== undefined ? curVal : defVal, min, max, curve);
        el.classList.add("dragging");
        window.addEventListener("pointermove", onPointerMove);
        window.addEventListener("pointerup", onPointerUp);
      });

      el.addEventListener("wheel", (e) => {
        e.preventDefault();
        const curVal = getNestedValue(engine.patch, path);
        const curNorm = valueToNorm(curVal !== undefined ? curVal : defVal, min, max, curve);
        const delta = e.deltaY < 0 ? 0.035 : -0.035;
        const newVal = normToValue(curNorm + delta, min, max, curve, step);
        engine.setParameter(path, newVal);
        syncUIFromPatch();
      }, { passive: false });

      el.addEventListener("dblclick", () => {
        if (!Number.isNaN(defVal)) {
          engine.setParameter(path, defVal);
          syncUIFromPatch();
        }
      });
    });

    document.querySelectorAll("select[data-param]").forEach((sel) => {
      sel.addEventListener("change", () => {
        engine.setParameter(sel.dataset.param, sel.value);
        sel.blur();
        renderWavePreviews();
      });
    });

    document.querySelectorAll("input[type='checkbox'][data-param]").forEach((chk) => {
      chk.addEventListener("change", () => {
        engine.setParameter(chk.dataset.param, chk.checked);
        chk.blur();
      });
    });

    const oscCanvas = document.getElementById("oscWaveCanvas");
    if (oscCanvas) {
      const waves = ["sawtooth", "square", "triangle", "sine"];
      oscCanvas.addEventListener("click", () => {
        const next = waves[(waves.indexOf(engine.patch.osc.waveform) + 1) % waves.length];
        engine.setParameter("osc.waveform", next);
        syncUIFromPatch();
      });
    }

    const lfoCanvas = document.getElementById("lfoWaveCanvas");
    if (lfoCanvas) {
      const shapes = ["sine", "triangle", "square", "sawtooth"];
      lfoCanvas.addEventListener("click", () => {
        const next = shapes[(shapes.indexOf(engine.patch.lfo.shape) + 1) % shapes.length];
        engine.setParameter("lfo.shape", next);
        syncUIFromPatch();
      });
    }
  }

  function setupPresetsEasyAndPads() {
    const presetSelect = document.getElementById("presetSelect");
    if (presetSelect) {
      presetSelect.innerHTML = "";
      Object.entries(PRESETS).forEach(([key, preset]) => {
        const opt = document.createElement("option");
        opt.value = key;
        opt.textContent = preset.name;
        presetSelect.appendChild(opt);
      });
      presetSelect.value = currentPresetKey;

      presetSelect.addEventListener("change", () => {
        currentPresetKey = presetSelect.value;
        presetSelect.blur();
        fullPanicReset();
        engine.loadPatch(clonePatch(currentPresetKey));
        syncUIFromPatch();
      });
    }

    // Mode toggle (EASY <-> ADVANCED)
    const easyBtn = document.getElementById("modeEasyBtn");
    const advBtn = document.getElementById("modeAdvBtn");
    const easyPanel = document.getElementById("easyPanel");
    const advPanel = document.getElementById("advPanel");

    if (easyBtn && advBtn && easyPanel && advPanel) {
      easyBtn.addEventListener("click", () => {
        easyBtn.blur();
        easyBtn.classList.add("active");
        advBtn.classList.remove("active");
        easyPanel.classList.remove("hidden");
        advPanel.classList.add("hidden");
        syncUIFromPatch();
      });

      advBtn.addEventListener("click", () => {
        advBtn.blur();
        advBtn.classList.add("active");
        easyBtn.classList.remove("active");
        advPanel.classList.remove("hidden");
        easyPanel.classList.add("hidden");
        syncUIFromPatch();
      });
    }

    // PANIC button
    const panicBtn = document.getElementById("panicBtn");
    if (panicBtn) {
      panicBtn.addEventListener("click", () => {
        panicBtn.blur();
        fullPanicReset();
      });
    }

    // Chord Mode selector
    const chordSelect = document.getElementById("chordModeSelect");
    if (chordSelect) {
      chordSelect.addEventListener("change", () => {
        chordMode = chordSelect.value;
        chordSelect.blur();
      });
    }

    // Auto-Arp / Chaos toggle & rate
    const arpToggleBtn = document.getElementById("arpToggleBtn");
    const arpRateSelect = document.getElementById("arpRateSelect");

    if (arpToggleBtn && arpRateSelect) {
      arpToggleBtn.addEventListener("click", () => {
        arpToggleBtn.blur();
        arpEnabled = !arpEnabled;
        arpToggleBtn.classList.toggle("active", arpEnabled);
        arpToggleBtn.setAttribute("aria-pressed", String(arpEnabled));
        arpToggleBtn.textContent = arpEnabled ? "ON" : "OFF";

        stopArp();
        for (const m of noteRefCount.keys()) engine.noteOff(m);
        noteRefCount.clear();

        if (arpEnabled && activeSources.size > 0) {
          startOrUpdateArp();
        } else if (!arpEnabled && activeSources.size > 0) {
          for (const notes of activeSources.values()) {
            for (const m of notes) incrementMidi(m, notes.length);
          }
        }
      });

      arpRateSelect.addEventListener("change", () => {
        arpRate = arpRateSelect.value;
        arpRateSelect.blur();
        if (arpEnabled && arpTimer !== null) {
          stopArp();
          startOrUpdateArp();
        }
      });
    }

    // 3 Momentary Arcade Pads
    document.querySelectorAll(".arcade-pad[data-pad]").forEach((btn) => {
      const padName = btn.dataset.pad;

      const pressPad = (e) => {
        e.preventDefault();
        if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
        btn.classList.add("active");
        engine.initAudio();
        engine.setMomentaryPad(padName, true);
      };

      const releasePad = () => {
        if (!btn.classList.contains("active")) return;
        btn.classList.remove("active");
        engine.setMomentaryPad(padName, false);
      };

      btn.addEventListener("pointerdown", pressPad);
      btn.addEventListener("pointerup", releasePad);
      btn.addEventListener("pointerleave", releasePad);
      btn.addEventListener("pointercancel", releasePad);
    });
  }

  /* ==================== PLAYABLE PIANO KEYBOARD ==================== */
  function buildKeyboard() {
    const container = document.getElementById("pianoKeyboard");
    if (!container) return;
    container.innerHTML = "";

    const whiteSemitones = [0, 2, 4, 5, 7, 9, 11, 12, 14, 16, 17, 19, 21, 23];
    const blackDefs = [
      { semi: 1, leftPct: (1 / 14) * 100 },
      { semi: 3, leftPct: (2 / 14) * 100 },
      { semi: 6, leftPct: (4 / 14) * 100 },
      { semi: 8, leftPct: (5 / 14) * 100 },
      { semi: 10, leftPct: (6 / 14) * 100 },
      { semi: 13, leftPct: (8 / 14) * 100 },
      { semi: 15, leftPct: (9 / 14) * 100 },
      { semi: 18, leftPct: (11 / 14) * 100 },
      { semi: 20, leftPct: (12 / 14) * 100 },
      { semi: 22, leftPct: (13 / 14) * 100 }
    ];

    const keyLabels = {
      0: "A", 1: "W", 2: "S", 3: "E", 4: "D", 5: "F", 6: "T",
      7: "G", 8: "Y", 9: "H", 10: "U", 11: "J", 12: "K", 13: "O",
      14: "L", 15: "P", 16: ";", 17: "'"
    };

    let isPointerDown = false;
    const releaseAllMouseKeys = () => {
      isPointerDown = false;
      for (const sourceId of Array.from(activeSources.keys())) {
        if (sourceId.startsWith("mouse:")) {
          triggerSourceOff(sourceId);
        }
      }
    };

    window.addEventListener("pointerup", releaseAllMouseKeys);
    window.addEventListener("pointercancel", releaseAllMouseKeys);

    const bindKeyEvents = (el, semi) => {
      const sourceId = `mouse:${semi}`;

      const onEnterOrDown = () => {
        const midi = (baseOctave + 1) * 12 + semi;
        triggerSourceOn(sourceId, midi);
      };

      const onLeaveOrUp = () => {
        triggerSourceOff(sourceId);
      };

      el.addEventListener("pointerdown", (e) => {
        e.preventDefault();
        if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
        if (el.hasPointerCapture && el.hasPointerCapture(e.pointerId)) {
          el.releasePointerCapture(e.pointerId);
        }
        isPointerDown = true;
        onEnterOrDown();
      });

      el.addEventListener("pointerenter", () => {
        if (isPointerDown) onEnterOrDown();
      });

      el.addEventListener("pointerleave", onLeaveOrUp);
      el.addEventListener("pointerup", onLeaveOrUp);
      el.addEventListener("pointercancel", onLeaveOrUp);
    };

    whiteSemitones.forEach((semi) => {
      const key = document.createElement("div");
      key.className = "key-white";
      key.dataset.semi = String(semi);
      key.textContent = keyLabels[semi] || "";
      bindKeyEvents(key, semi);
      container.appendChild(key);
    });

    blackDefs.forEach((b) => {
      const key = document.createElement("div");
      key.className = "key-black";
      key.dataset.semi = String(b.semi);
      key.style.left = `${b.leftPct}%`;
      key.textContent = keyLabels[b.semi] || "";
      bindKeyEvents(key, b.semi);
      container.appendChild(key);
    });
  }

  function setupComputerKeyboard() {
    const octDisplay = document.getElementById("octaveDisplay");
    const updateOctave = (delta) => {
      baseOctave = Math.max(1, Math.min(6, baseOctave + delta));
      if (octDisplay) octDisplay.textContent = `OCT ${baseOctave}`;
      refreshKeyboardHighlights();
    };

    const downBtn = document.getElementById("octaveDownBtn");
    const upBtn = document.getElementById("octaveUpBtn");
    if (downBtn) downBtn.addEventListener("click", () => { downBtn.blur(); updateOctave(-1); });
    if (upBtn) upBtn.addEventListener("click", () => { upBtn.blur(); updateOctave(1); });

    window.addEventListener("blur", fullPanicReset);
    document.addEventListener("visibilitychange", () => {
      if (document.hidden) fullPanicReset();
    });

    const PAD_SHORTCUTS = {
      Digit1: { id: "padGlitch", name: "glitch" },
      Digit2: { id: "padNightcore", name: "nightcore" },
      Digit3: { id: "padLaser", name: "laser" }
    };

    window.addEventListener("keydown", (e) => {
      if (e.repeat) return;
      const isTextInput =
        e.target.tagName === "TEXTAREA" ||
        (e.target.tagName === "INPUT" && e.target.type !== "checkbox");
      if (isTextInput) return;

      if (e.code === "KeyZ") {
        e.preventDefault();
        updateOctave(-1);
        return;
      }
      if (e.code === "KeyX") {
        e.preventDefault();
        updateOctave(1);
        return;
      }

      if (e.code in PAD_SHORTCUTS && !heldKeyCodes.has(e.code)) {
        e.preventDefault();
        heldKeyCodes.add(e.code);
        const padInfo = PAD_SHORTCUTS[e.code];
        const btn = document.getElementById(padInfo.id);
        if (btn) btn.classList.add("active");
        engine.initAudio();
        engine.setMomentaryPad(padInfo.name, true);
        return;
      }

      if (e.code in KEY_TO_SEMITONE && !heldKeyCodes.has(e.code)) {
        e.preventDefault();
        heldKeyCodes.add(e.code);
        const semi = KEY_TO_SEMITONE[e.code];
        const midi = (baseOctave + 1) * 12 + semi;
        triggerSourceOn(`key:${e.code}`, midi);
      }
    });

    window.addEventListener("keyup", (e) => {
      heldKeyCodes.delete(e.code);

      if (e.code in PAD_SHORTCUTS) {
        const padInfo = PAD_SHORTCUTS[e.code];
        const btn = document.getElementById(padInfo.id);
        if (btn) btn.classList.remove("active");
        engine.setMomentaryPad(padInfo.name, false);
        return;
      }

      if (e.code in KEY_TO_SEMITONE) {
        triggerSourceOff(`key:${e.code}`);
      }
    });
  }

  /* ==================== ECO 30FPS OSCILLOSCOPE (ACTIVE-ONLY) ==================== */
  function startEcoVisualizer() {
    const canvas = document.getElementById("scopeCanvas");
    if (!canvas) return;
    const ctx2d = canvas.getContext("2d");
    const buffer = new Uint8Array(256);
    const voiceBadge = document.getElementById("voiceCountDisplay");
    const limiterBadge = document.getElementById("limiterLed");

    const FPS_INTERVAL = 1000 / 30;
    let lastRenderTime = 0;
    let wasIdleDrawn = false;
    let lastVoiceCount = -1;
    let lastLimiting = false;

    function drawFlatIdleLine() {
      ctx2d.clearRect(0, 0, canvas.width, canvas.height);
      ctx2d.strokeStyle = "rgba(0, 240, 255, 0.25)";
      ctx2d.lineWidth = 1.5;
      ctx2d.beginPath();
      ctx2d.moveTo(0, canvas.height / 2);
      ctx2d.lineTo(canvas.width, canvas.height / 2);
      ctx2d.stroke();
    }

    drawFlatIdleLine();

    function loop(now) {
      requestAnimationFrame(loop);
      if (now - lastRenderTime < FPS_INTERVAL) return;
      lastRenderTime = now;

      const activeCount = engine.getActiveVoiceCount();
      if (voiceBadge && activeCount !== lastVoiceCount) {
        lastVoiceCount = activeCount;
        voiceBadge.textContent = `POLY: ${activeCount}/6`;
      }

      const isLimiting = engine.getLimiterReduction() < -0.5;
      if (limiterBadge && isLimiting !== lastLimiting) {
        lastLimiting = isLimiting;
        limiterBadge.classList.toggle("limiting", isLimiting);
        limiterBadge.textContent = isLimiting ? "LIMITER: ACTIVE" : "LIMITER: SAFE";
      }

      if (activeCount === 0) {
        if (!wasIdleDrawn) {
          drawFlatIdleLine();
          wasIdleDrawn = true;
        }
        return;
      }

      wasIdleDrawn = false;
      engine.getWaveformData(buffer);

      ctx2d.clearRect(0, 0, canvas.width, canvas.height);
      ctx2d.strokeStyle = "#00f0ff";
      ctx2d.lineWidth = 2;
      ctx2d.beginPath();

      const sliceWidth = canvas.width / buffer.length;
      let x = 0;
      for (let i = 0; i < buffer.length; i++) {
        const y = ((buffer[i] / 128.0) * canvas.height) / 2;
        if (i === 0) ctx2d.moveTo(x, y);
        else ctx2d.lineTo(x, y);
        x += sliceWidth;
      }
      ctx2d.stroke();
    }

    requestAnimationFrame(loop);
  }

  // Bootstrap
  setupPresetsEasyAndPads();
  setupKnobsAndControls();
  buildKeyboard();
  setupComputerKeyboard();
  syncUIFromPatch();
  startEcoVisualizer();
})(window);
