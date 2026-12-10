"use strict";
(() => {
  if (window.top !== window.self) {
    return;
  }

  const shield = {
    buckets: Object.create(null),
    risk: 0,
    hardBotFlag: false,
    humanVerified: false,
    curvedHumanFrames: 0,
    mode: "normal", // "normal" | "aperture" | "decoy"
    interacted: false,
    focusY: typeof window.innerHeight === "number" ? window.innerHeight * 0.45 : 360,
    lastMoveT: 0,
    lastMoveX: -1,
    lastMoveY: -1,
    recentMoves: [],
    teleportClicks: 0,
    collinearHits: 0,
    wheelSamples: [],
    uniformWheelHits: 0,
    listeners: []
  };

  function recomputeRisk() {
    let sum = 0;
    const keys = Object.keys(shield.buckets);
    for (let i = 0; i < keys.length; i++) {
      sum += shield.buckets[keys[i]] || 0;
    }
    shield.risk = Math.max(0, Math.min(100, sum));
    evaluateMode();
  }

  function addBucketRisk(name, delta, maxCap) {
    const cur = shield.buckets[name] || 0;
    const next = Math.max(0, Math.min(maxCap, cur + delta));
    if (next !== cur) {
      shield.buckets[name] = next;
      recomputeRisk();
    }
  }

  function evaluateMode() {
    let next = "normal";
    if (shield.risk >= 70) {
      next = "decoy";
    } else if (shield.risk >= 35 && !shield.humanVerified) {
      next = "aperture";
    }
    if (next !== shield.mode) {
      shield.mode = next;
      document.documentElement.setAttribute("data-shield", next);
      if (next === "aperture") {
        updateApertureUnits();
      } else {
        document.querySelectorAll(".pz-unit.pz-outside").forEach((n) => n.classList.remove("pz-outside"));
      }
      shield.listeners.forEach((fn) => {
        try { fn(next, shield.risk); } catch (_e) {}
      });
    }
  }

  // 1. Passive environment checks (strictly separated into hard automation vs soft container weights)
  function runEnvChecks() {
    const nav = window.navigator || {};
    const ua = String(nav.userAgent || "");
    if (nav.webdriver === true) {
      shield.hardBotFlag = true;
      addBucketRisk("webdriver", 55, 55);
    }
    if (/HeadlessChrome|PhantomJS|SlimerJS|Playwright|Puppeteer/i.test(ua)) {
      shield.hardBotFlag = true;
      addBucketRisk("ua", 75, 75);
    }
    if (
      window.__playwright__binding__ ||
      window.__pwInitScripts ||
      window.callPhantom ||
      window._phantom ||
      window.domAutomation ||
      window.domAutomationController
    ) {
      shield.hardBotFlag = true;
      addBucketRisk("globals", 75, 75);
    }
    const docKeys = Object.keys(document);
    for (let i = 0; i < docKeys.length; i++) {
      if (docKeys[i].indexOf("$cdc_") === 0 || docKeys[i].indexOf("$wdc_") === 0) {
        shield.hardBotFlag = true;
        addBucketRisk("cdc", 70, 70);
        break;
      }
    }
    if (!nav.languages || nav.languages.length === 0) addBucketRisk("nolang", 20, 20);
    if (window.outerWidth === 0 && window.outerHeight === 0) addBucketRisk("zerowin", 25, 25);

    // Soft weight for CPU software rasterizers (SwiftShader / llvmpipe in headless containers)
    try {
      const cv = document.createElement("canvas");
      const gl = cv.getContext("webgl") || cv.getContext("experimental-webgl");
      if (gl) {
        const ext = gl.getExtension("WEBGL_debug_renderer_info");
        if (ext) {
          const renderer = String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) || "");
          if (/SwiftShader|llvmpipe|Software Rasterizer|Mesa OffScreen/i.test(renderer)) {
            addBucketRisk("swgl", 25, 25);
          }
        }
      }
    } catch (_e) {}
  }

  // 2. Class B Set-of-Mark (SoM) bounding-box detector (ignores single-container extensions like 1Password/DarkReader)
  function observeSoMOverlays() {
    if (typeof MutationObserver !== "function") return;
    const scanSmallOverlayBoxes = () => {
      const shell = document.getElementById("app-shell");
      const candidates = document.body ? document.body.children : [];
      let somBoxes = 0;
      for (let i = 0; i < candidates.length; i++) {
        const root = candidates[i];
        if (!root || root === shell || root.id === "pz-shield-layer" || root.tagName === "SCRIPT") continue;
        try {
          const cs = window.getComputedStyle(root);
          const z = parseInt(cs.zIndex || "0", 10);
          if ((cs.position === "fixed" || cs.position === "absolute") && z >= 9999) {
            const rect = root.getBoundingClientRect();
            if (rect.width >= 8 && rect.width <= 260 && rect.height >= 8 && rect.height <= 110) {
              somBoxes += 1;
            } else if (root.children && root.children.length >= 18) {
              let childTags = 0;
              const maxCheck = Math.min(root.children.length, 40);
              for (let k = 0; k < maxCheck; k++) {
                const r2 = root.children[k].getBoundingClientRect();
                if (r2.width >= 8 && r2.width <= 260 && r2.height >= 8 && r2.height <= 110) {
                  childTags += 1;
                }
              }
              if (childTags >= 18) somBoxes += childTags;
            }
          }
        } catch (_e) {}
      }
      return somBoxes;
    };

    const obs = new MutationObserver(() => {
      const count = scanSmallOverlayBoxes();
      if (count >= 18) {
        addBucketRisk("som", 50, 50);
        obs.disconnect();
      }
    });
    obs.observe(document.documentElement, { childList: true, subtree: true });
  }

  // 3. Class C GUI Computer-Use kinematics (capped buckets + curved human-motion verification)
  function setupKinematics() {
    let rafPending = false;
    const scheduleAperture = () => {
      if (shield.mode === "aperture" && !rafPending) {
        rafPending = true;
        window.requestAnimationFrame(() => {
          rafPending = false;
          updateApertureUnits();
        });
      }
    };

    const markInteracted = () => {
      if (!shield.interacted) {
        shield.interacted = true;
        shield.listeners.forEach((fn) => {
          try { fn(shield.mode, shield.risk); } catch (_e) {}
        });
      }
    };

    window.addEventListener("pointermove", (e) => {
      markInteracted();
      shield.focusY = e.clientY;
      scheduleAperture();
      if (e.pointerType !== "mouse") return;

      const now = performance.now();
      if (shield.lastMoveT > 0) {
        const dt = now - shield.lastMoveT;
        const dx = e.clientX - shield.lastMoveX;
        const dy = e.clientY - shield.lastMoveY;
        const dist = Math.hypot(dx, dy);

        if (dist > 1.5) {
          shield.recentMoves.push({ x: e.clientX, y: e.clientY, dx, dy, dist, dt, t: now });
          if (shield.recentMoves.length > 12) shield.recentMoves.shift();

          const mLen = shield.recentMoves.length;
          if (mLen >= 3) {
            const a = shield.recentMoves[mLen - 2];
            const b = shield.recentMoves[mLen - 1];
            const denom = a.dist * b.dist;
            if (denom > 4) {
              const sinTheta = Math.abs(a.dx * b.dy - a.dy * b.dx) / denom;
              // Natural curved human wrist/trackpad arc
              if (sinTheta > 0.035 && sinTheta < 0.96 && b.dist >= 6 && b.dist <= 160 && b.dt >= 4 && b.dt <= 80) {
                shield.curvedHumanFrames += 1;
                if (shield.curvedHumanFrames >= 12 && !shield.hardBotFlag) {
                  shield.humanVerified = true;
                  addBucketRisk("teleport", -20, 45);
                  addBucketRisk("collinear", -15, 25);
                }
              } else if (sinTheta < 0.008 && a.dist > 190 && b.dist > 190 && a.dt < 20 && b.dt < 20) {
                // True 3-point collinear high-speed coordinate interpolation
                shield.collinearHits += 1;
                if (shield.collinearHits >= 3 && !shield.humanVerified) {
                  addBucketRisk("collinear", 25, 25);
                }
              }
            }
          }
        }
      }
      shield.lastMoveT = now;
      shield.lastMoveX = e.clientX;
      shield.lastMoveY = e.clientY;
    }, { passive: true });

    window.addEventListener("pointerdown", (e) => {
      markInteracted();
      shield.focusY = e.clientY;
      if (e.pointerType !== "mouse" || shield.humanVerified) return;

      const now = performance.now();
      const idleBeforeClick = shield.lastMoveT > 0 ? (now - shield.lastMoveT) : 9999;
      const jumpDist = shield.lastMoveX >= 0 ? Math.hypot(e.clientX - shield.lastMoveX, e.clientY - shield.lastMoveY) : 0;
      let approachFrames = 0;
      for (let i = 0; i < shield.recentMoves.length; i++) {
        if (now - shield.recentMoves[i].t <= 160) approachFrames += 1;
      }

      // Require a genuine >240px coordinate teleport with zero approach frames (stationary clicks jumpDist === 0 NEVER fire!)
      if (jumpDist > 240 && approachFrames === 0 && idleBeforeClick >= 1200) {
        shield.teleportClicks += 1;
        if (shield.teleportClicks >= 2) {
          addBucketRisk("teleport", 22, 45);
        }
      }
      shield.lastMoveT = now;
      shield.lastMoveX = e.clientX;
      shield.lastMoveY = e.clientY;
    }, { passive: true });

    window.addEventListener("wheel", (e) => {
      markInteracted();
      const now = performance.now();
      if (now - shield.lastMoveT > 350) {
        shield.focusY = (window.innerHeight || 720) * 0.45;
      }
      const prev = shield.wheelSamples.length ? shield.wheelSamples[shield.wheelSamples.length - 1] : null;
      const absDy = Math.abs(Number(e.deltaY || 0));
      if (prev && absDy > 0 && !shield.humanVerified) {
        const gap = now - prev.t;
        // Capped at max 15 points so desktop notched mouse wheels NEVER trigger aperture (35) or decoy (70) alone
        if (gap >= 1400 && gap <= 6000 && Math.abs(absDy - prev.absDy) < 0.01 && Number.isInteger(absDy)) {
          shield.uniformWheelHits += 1;
          if (shield.uniformWheelHits >= 4) addBucketRisk("wheel", 15, 15);
        }
      }
      shield.wheelSamples.push({ t: now, absDy });
      if (shield.wheelSamples.length > 8) shield.wheelSamples.shift();
      scheduleAperture();
    }, { passive: true });

    window.addEventListener("scroll", () => {
      markInteracted();
      if (performance.now() - shield.lastMoveT > 350) {
        shield.focusY = (window.innerHeight || 720) * 0.45;
      }
      scheduleAperture();
    }, { passive: true });

    // Support assistive tech (`click` synthesized by VoiceOver / Switch Access) + touch + keyboard
    window.addEventListener("click", markInteracted, { passive: true });
    window.addEventListener("touchstart", () => {
      shield.humanVerified = !shield.hardBotFlag;
      markInteracted();
    }, { passive: true });
    window.addEventListener("keydown", () => {
      if (performance.now() - shield.lastMoveT > 350) {
        shield.focusY = (window.innerHeight || 720) * 0.45;
      }
      markInteracted();
      scheduleAperture();
    }, { passive: true });

    // Re-cloak on background tab (never punishes dual-monitor window.blur)
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "hidden") {
        document.documentElement.setAttribute("data-tab-hidden", "1");
      } else {
        document.documentElement.removeAttribute("data-tab-hidden");
      }
    });
  }

  function updateApertureUnits() {
    if (shield.mode !== "aperture") return;
    const vh = window.innerHeight || 720;
    const halfBand = vh * 0.275; // 55vh clear reading aperture
    const center = shield.focusY > 0 ? shield.focusY : vh * 0.45;
    const units = document.querySelectorAll(".pz-unit");
    for (let i = 0; i < units.length; i++) {
      const rect = units[i].getBoundingClientRect();
      const mid = (rect.top + rect.bottom) * 0.5;
      const outside = Math.abs(mid - center) > halfBand;
      units[i].classList.toggle("pz-outside", outside);
    }
  }

  // 4. Option A copy guard: allow single-element `.pz-copyable` (including triple-click end boundary), block cross-span prose
  function isSelectionInsideSingleCopyable() {
    const sel = window.getSelection ? window.getSelection() : null;
    if (!sel || sel.rangeCount === 0) return false;
    const range = sel.getRangeAt(0);
    const sNode = range.startContainer;
    const eNode = range.endContainer;
    const sEl = sNode && sNode.nodeType === 1 ? sNode : (sNode ? sNode.parentElement : null);
    let eEl = eNode && eNode.nodeType === 1 ? eNode : (eNode ? eNode.parentElement : null);
    if (!sEl || !eEl) return false;

    const cStart = sEl.closest(".pz-copyable");
    if (!cStart) return false;
    let cEnd = eEl.closest(".pz-copyable");

    // Chromium/WebKit triple-click on last line of <pre> sets endContainer at offset 0 of next sibling
    if (!cEnd && range.endOffset === 0) {
      const picked = (sel.toString() || "").replace(/\s+/g, " ").trim();
      const avail = (cStart.textContent || "").replace(/\s+/g, " ").trim();
      if (picked && avail.indexOf(picked) !== -1) {
        cEnd = cStart;
      }
    }
    return Boolean(cStart && cEnd && cStart === cEnd);
  }

  function setupCopyGuard() {
    document.addEventListener("copy", (e) => {
      if (isSelectionInsideSingleCopyable()) return;
      if (e.clipboardData) {
        e.clipboardData.setData("text/plain", "鲸盏役峭碳袖庙 · 乱码保护已启用 (Code blocks remain copyable)");
        e.preventDefault();
      }
    });
    document.addEventListener("cut", (e) => {
      if (!isSelectionInsideSingleCopyable()) e.preventDefault();
    });
    document.addEventListener("dragstart", (e) => {
      const t = e.target;
      if (t && t.closest && t.closest(".pz-copyable")) return;
      e.preventDefault();
    });
  }

  // 5. Seamless Full-Screen Anti-Capture Curtain (100% unobstructed view when focused;
  //    instant 0ms curtain on focus loss, PrintScreen, or Alt/Win/Ctrl capture shortcut prefix)
  function setupCaptureCurtain() {
    const KEY_HOLD_MS = 320;

    const curtainState = {
      layerEl: null,
      curtainEl: null,
      pillEl: null,
      holdUntil: 0,
      restoreTimer: 0,
      modifierDown: false,
      isTouch: false
    };

    function mountShieldDOM() {
      if (!document.body) return;
      if (curtainState.layerEl && curtainState.layerEl.isConnected) return;

      const layer = document.createElement("div");
      layer.id = "pz-shield-layer";
      layer.className = "pz-shield-layer";
      layer.setAttribute("aria-hidden", "true");

      const curtain = document.createElement("div");
      curtain.className = "pz-blackout-curtain";
      const pill = document.createElement("div");
      pill.className = "pz-lock-pill";
      pill.textContent = "PRIVACY SHIELD // FOCUS WINDOW TO VIEW";
      const sub = document.createElement("div");
      sub.className = "pz-lock-sub";
      sub.textContent = "Protected view automatically resumes as soon as this window is focused";
      curtain.appendChild(pill);
      curtain.appendChild(sub);

      layer.appendChild(curtain);
      document.body.appendChild(layer);

      curtainState.layerEl = layer;
      curtainState.curtainEl = curtain;
      curtainState.pillEl = pill;
    }

    function engageBlackout(label, holdMs) {
      mountShieldDOM();
      if (curtainState.restoreTimer) {
        window.clearTimeout(curtainState.restoreTimer);
        curtainState.restoreTimer = 0;
      }
      if (holdMs > 0) {
        curtainState.holdUntil = Math.max(curtainState.holdUntil, performance.now() + holdMs);
      }
      if (curtainState.pillEl && label) {
        curtainState.pillEl.textContent = label;
      }
      document.documentElement.setAttribute("data-blackout", "1");
      if (curtainState.curtainEl) {
        void curtainState.curtainEl.offsetHeight;
      }
    }

    function tryRestoreView() {
      if (document.visibilityState !== "visible") return;
      if (!curtainState.isTouch && typeof document.hasFocus === "function" && !document.hasFocus()) return;
      if (curtainState.modifierDown) return;
      const now = performance.now();
      if (now < curtainState.holdUntil) {
        if (!curtainState.restoreTimer) {
          curtainState.restoreTimer = window.setTimeout(() => {
            curtainState.restoreTimer = 0;
            tryRestoreView();
          }, Math.ceil(curtainState.holdUntil - now) + 16);
        }
        return;
      }
      document.documentElement.removeAttribute("data-blackout");
    }

    if (document.body) {
      mountShieldDOM();
    } else {
      document.addEventListener("DOMContentLoaded", mountShieldDOM);
    }

    // Start 100% clear if window is already focused; cloak only if opened unfocused in background
    if (typeof document.hasFocus === "function" && !document.hasFocus()) {
      engageBlackout("PRIVACY SHIELD // CLICK WINDOW TO VIEW", 0);
    }

    // Pre-emptive 0ms blackout on Alt / Win(Meta) / Ctrl / PrintScreen (fires 50-200ms before 2nd key of Alt+A / Win+Shift+S)
    window.addEventListener("keydown", (e) => {
      const k = String(e.key || "");
      const c = String(e.code || "");
      if (
        e.altKey ||
        e.ctrlKey ||
        e.metaKey ||
        k === "Alt" ||
        k === "Control" ||
        k === "Meta" ||
        k === "OS" ||
        k === "PrintScreen" ||
        c === "PrintScreen"
      ) {
        curtainState.modifierDown = Boolean(e.altKey || e.ctrlKey || e.metaKey || k === "Alt" || k === "Control" || k === "Meta" || k === "OS");
        engageBlackout("CAPTURE SHIELD // RELEASE KEY TO RESUME", KEY_HOLD_MS);
      }
    }, { capture: true });

    window.addEventListener("keyup", (e) => {
      const k = String(e.key || "");
      const c = String(e.code || "");
      curtainState.modifierDown = Boolean(e.altKey || e.ctrlKey || e.metaKey);
      if (k === "PrintScreen" || c === "PrintScreen") {
        engageBlackout("CAPTURE BLOCKED // SHIELD ACTIVE", 1200);
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText("SHIELD LOCKED").catch(() => {});
        }
        tryRestoreView();
        return;
      }
      if (!curtainState.modifierDown) {
        tryRestoreView();
      }
    }, { capture: true });

    // Instant curtain when switching to external screenshot app (WeChat / Snipping Tool / taskbar)
    window.addEventListener("blur", () => {
      curtainState.modifierDown = false;
      engageBlackout("PRIVACY SHIELD // FOCUS WINDOW TO VIEW", 150);
    }, { capture: true });

    window.addEventListener("focus", () => {
      curtainState.modifierDown = false;
      tryRestoreView();
    }, { capture: true });

    // Block right-click -> Edge Web Capture outside copyable code blocks
    window.addEventListener("contextmenu", (e) => {
      const t = e.target;
      if (t && t.closest && t.closest(".pz-copyable")) return;
      e.preventDefault();
    }, { capture: true });

    // Clear stuck modifier flags automatically if an OS overlay swallowed keyup (e.g. after cancelling Alt+A)
    const syncLivePointer = (e) => {
      if (e.pointerType === "touch") curtainState.isTouch = true;
      if (!e.altKey && !e.ctrlKey && !e.metaKey) {
        curtainState.modifierDown = false;
        tryRestoreView();
      }
    };
    window.addEventListener("pointermove", syncLivePointer, { passive: true });
    window.addEventListener("pointerdown", syncLivePointer, { passive: true });
    window.addEventListener("wheel", syncLivePointer, { passive: true });
    window.addEventListener("touchstart", () => {
      curtainState.isTouch = true;
      curtainState.modifierDown = false;
      tryRestoreView();
    }, { passive: true });

    // Lightweight DOM integrity + silent focus-loss watchdog (150ms)
    window.setInterval(() => {
      if (document.body && (!curtainState.layerEl || !curtainState.layerEl.isConnected)) {
        addBucketRisk("tamper", 80, 80);
        mountShieldDOM();
        engageBlackout("INTEGRITY GUARD // SHIELD RESTORED", 600);
      }
      if (
        !curtainState.isTouch &&
        !document.documentElement.hasAttribute("data-blackout") &&
        typeof document.hasFocus === "function" &&
        !document.hasFocus()
      ) {
        engageBlackout("PRIVACY SHIELD // FOCUS WINDOW TO VIEW", 0);
      }
    }, 150);
  }

  runEnvChecks();
  observeSoMOverlays();
  setupKinematics();
  setupCopyGuard();
  setupCaptureCurtain();
  evaluateMode();

  window.__LEIZZI_SHIELD__ = Object.freeze({
    getMode: () => shield.mode,
    getRisk: () => shield.risk,
    isHumanVerified: () => shield.humanVerified,
    hasInteracted: () => shield.interacted,
    onChange: (fn) => {
      if (typeof fn === "function") shield.listeners.push(fn);
    },
    refreshAperture: updateApertureUnits
  });
})();
