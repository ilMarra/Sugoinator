/**
 * SUGOINATOR - UI Controller & Keyboard Router
 * Decoupled from Web Audio internals; interacts strictly via SugoinatorEngine API.
 */
(function (global) {
  "use strict";

  const { PRESETS, clonePatch } = global.SugoinatorPresets;
  const { SugoinatorEngine } = global.SugoinatorDSP;

  let currentPresetKey = "pluck";
  let currentPatch = clonePatch(currentPresetKey);
  const engine = new SugoinatorEngine(currentPatch);

  let baseOctave = 3; // C3 = MIDI 48
  const heldComputerKeys = new Set();

  // Two-octave QWERTY mapping (starting from baseOctave * 12 + 12)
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

  function getNestedValue(obj, path) {
    return path.split(".").reduce((acc, k) => (acc ? acc[k] : undefined), obj);
  }

  function formatValue(val, unit, step) {
    if (unit === "%") return `${Math.round(val * 100)}%`;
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

  function syncUIFromPatch() {
    // Sync all rotary knobs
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

    // Sync select dropdowns
    document.querySelectorAll("select[data-param]").forEach((sel) => {
      const val = getNestedValue(engine.patch, sel.dataset.param);
      if (val !== undefined) sel.value = String(val);
    });

    // Sync checkboxes
    document.querySelectorAll("input[type='checkbox'][data-param]").forEach((chk) => {
      const val = getNestedValue(engine.patch, chk.dataset.param);
      chk.checked = Boolean(val);
    });
  }

  function setupKnobs() {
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
        const sensitivity = e.shiftKey ? 450 : 160;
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
        startY = e.clientY;
        const curVal = getNestedValue(engine.patch, path);
        startNorm = valueToNorm(curVal, min, max, curve);
        el.classList.add("dragging");
        window.addEventListener("pointermove", onPointerMove);
        window.addEventListener("pointerup", onPointerUp);
      });

      el.addEventListener("wheel", (e) => {
        e.preventDefault();
        const curVal = getNestedValue(engine.patch, path);
        const curNorm = valueToNorm(curVal, min, max, curve);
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
      });
    });

    document.querySelectorAll("input[type='checkbox'][data-param]").forEach((chk) => {
      chk.addEventListener("change", () => {
        engine.setParameter(chk.dataset.param, chk.checked);
      });
    });
  }

  function setupPresetsAndModes() {
    const presetSelect = document.getElementById("presetSelect");
    Object.entries(PRESETS).forEach(([key, preset]) => {
      const opt = document.createElement("option");
      opt.value = key;
      opt.textContent = `${preset.category.toUpperCase()} — ${preset.name}`;
      presetSelect.appendChild(opt);
    });

    presetSelect.addEventListener("change", () => {
      currentPresetKey = presetSelect.value;
      engine.panic();
      engine.loadPatch(clonePatch(currentPresetKey));
      syncUIFromPatch();
    });

    const easyBtn = document.getElementById("modeEasyBtn");
    const advBtn = document.getElementById("modeAdvBtn");
    const easyPanel = document.getElementById("easyPanel");
    const advPanel = document.getElementById("advPanel");

    easyBtn.addEventListener("click", () => {
      easyBtn.classList.add("active");
      advBtn.classList.remove("active");
      easyPanel.classList.remove("hidden");
      advPanel.classList.add("hidden");
    });

    advBtn.addEventListener("click", () => {
      advBtn.classList.add("active");
      easyBtn.classList.remove("active");
      advPanel.classList.remove("hidden");
      easyPanel.classList.add("hidden");
    });

    document.getElementById("panicBtn").addEventListener("click", () => {
      engine.panic();
      document.querySelectorAll(".key-white, .key-black").forEach((k) => k.classList.remove("active"));
    });
  }

  function buildKeyboard() {
    const container = document.getElementById("pianoKeyboard");
    container.innerHTML = "";

    // 14 white keys (2 octaves: C to B x 2)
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

    let mouseDown = false;
    window.addEventListener("pointerup", () => { mouseDown = false; });

    const bindKeyEvents = (el, semi) => {
      const triggerOn = () => {
        const midi = (baseOctave + 1) * 12 + semi;
        el.dataset.activeMidi = String(midi);
        el.classList.add("active");
        engine.noteOn(midi, 0.88);
      };
      const triggerOff = () => {
        const midi = Number(el.dataset.activeMidi);
        el.classList.remove("active");
        if (!Number.isNaN(midi)) engine.noteOff(midi);
      };

      el.addEventListener("pointerdown", (e) => {
        e.preventDefault();
        mouseDown = true;
        triggerOn();
      });
      el.addEventListener("pointerenter", () => {
        if (mouseDown) triggerOn();
      });
      el.addEventListener("pointerleave", () => {
        if (mouseDown) triggerOff();
      });
      el.addEventListener("pointerup", triggerOff);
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
      octDisplay.textContent = `OCT ${baseOctave}`;
    };

    document.getElementById("octaveDownBtn").addEventListener("click", () => updateOctave(-1));
    document.getElementById("octaveUpBtn").addEventListener("click", () => updateOctave(1));

    window.addEventListener("keydown", (e) => {
      if (e.repeat || e.target.tagName === "SELECT" || e.target.tagName === "INPUT") return;

      if (e.code === "KeyZ") {
        updateOctave(-1);
        return;
      }
      if (e.code === "KeyX") {
        updateOctave(1);
        return;
      }

      if (e.code in KEY_TO_SEMITONE && !heldComputerKeys.has(e.code)) {
        heldComputerKeys.add(e.code);
        const semi = KEY_TO_SEMITONE[e.code];
        const midi = (baseOctave + 1) * 12 + semi;
        engine.noteOn(midi, 0.9);

        const domKey = document.querySelector(`[data-semi="${semi}"]`);
        if (domKey) domKey.classList.add("active");
      }
    });

    window.addEventListener("keyup", (e) => {
      if (e.code in KEY_TO_SEMITONE) {
        heldComputerKeys.delete(e.code);
        const semi = KEY_TO_SEMITONE[e.code];
        const midi = (baseOctave + 1) * 12 + semi;
        engine.noteOff(midi);

        const domKey = document.querySelector(`[data-semi="${semi}"]`);
        if (domKey) domKey.classList.remove("active");
      }
    });
  }

  function startVisualizerLoop() {
    const canvas = document.getElementById("scopeCanvas");
    const ctx2d = canvas.getContext("2d");
    const buffer = new Uint8Array(512);
    const voiceBadge = document.getElementById("voiceCountDisplay");
    const limiterBadge = document.getElementById("limiterLed");

    function render() {
      engine.getWaveformData(buffer);

      ctx2d.clearRect(0, 0, canvas.width, canvas.height);

      // Center zero-line
      ctx2d.strokeStyle = "rgba(0, 240, 255, 0.14)";
      ctx2d.lineWidth = 1;
      ctx2d.beginPath();
      ctx2d.moveTo(0, canvas.height / 2);
      ctx2d.lineTo(canvas.width, canvas.height / 2);
      ctx2d.stroke();

      // Neon waveform trace
      const grad = ctx2d.createLinearGradient(0, 0, canvas.width, 0);
      grad.addColorStop(0, "#ff2a85");
      grad.addColorStop(0.5, "#00f0ff");
      grad.addColorStop(1, "#b8ff00");

      ctx2d.strokeStyle = grad;
      ctx2d.lineWidth = 2.2;
      ctx2d.beginPath();

      const sliceWidth = canvas.width / buffer.length;
      let x = 0;
      for (let i = 0; i < buffer.length; i++) {
        const v = buffer[i] / 128.0;
        const y = (v * canvas.height) / 2;
        if (i === 0) ctx2d.moveTo(x, y);
        else ctx2d.lineTo(x, y);
        x += sliceWidth;
      }
      ctx2d.stroke();

      // Telemetry updates
      voiceBadge.textContent = `POLY: ${engine.getActiveVoiceCount()}/8`;
      const reduction = engine.getLimiterReduction();
      if (reduction < -0.5) {
        limiterBadge.classList.add("limiting");
        limiterBadge.textContent = `LIMIT: ${reduction.toFixed(1)}dB`;
      } else {
        limiterBadge.classList.remove("limiting");
        limiterBadge.textContent = "SAFE LIMIT: OK";
      }

      requestAnimationFrame(render);
    }

    requestAnimationFrame(render);
  }

  // Bootstrap
  setupPresetsAndModes();
  setupKnobs();
  buildKeyboard();
  setupComputerKeyboard();
  syncUIFromPatch();
  startVisualizerLoop();
})(window);
