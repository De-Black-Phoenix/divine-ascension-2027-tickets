(function () {
  const registryApi = window.CosmicRegistry;
  const importInput = document.getElementById("registryInput");
  const exportBtn = document.getElementById("exportCheckinBtn");
  const startBtn = document.getElementById("startScannerBtn");
  const stopBtn = document.getElementById("stopScannerBtn");
  const reverseBtn = document.getElementById("reverseCheckinBtn");
  const manualForm = document.getElementById("manualForm");
  const manualInput = document.getElementById("manualReference");
  const resultBox = document.getElementById("resultBox");
  const resultKicker = document.getElementById("resultKicker");
  const resultTitle = document.getElementById("resultTitle");
  const resultDetail = document.getElementById("resultDetail");
  const resultSub = document.getElementById("resultSub");
  const registryStatus = document.getElementById("registryStatus");
  const storageBanner = document.getElementById("storageBanner");
  const tabBanner = document.getElementById("tabBanner");

  const tabId = String(Date.now()) + "-" + Math.random().toString(16).slice(2);
  let loaded = registryApi.loadRegistry("verifier");
  let registry = loaded.registry;
  let storageBlocked = !loaded.ok;
  let tabBlocked = false;
  let scanner = null;
  let scannerRunning = false;
  let processing = false;
  let resumeTimer = 0;
  let lastUsedReference = "";
  let heartbeatTimer = 0;

  document.getElementById("eventDate").textContent = registryApi.EVENT.dateLabel;
  document.getElementById("eventVenue").textContent = registryApi.EVENT.venue;

  function verificationDisabled() {
    return storageBlocked || tabBlocked;
  }

  function setBanner(element, message) {
    if (!element) return;
    element.textContent = message || "";
    element.classList.toggle("hidden", !message);
  }

  function playFeedback(kind) {
    try {
      if (navigator.vibrate) {
        navigator.vibrate(kind === "valid" ? 80 : [60, 40, 60]);
      }
    } catch (err) {}
    try {
      const context = new (window.AudioContext || window.webkitAudioContext)();
      const oscillator = context.createOscillator();
      const gain = context.createGain();
      oscillator.type = "sine";
      oscillator.frequency.value = kind === "valid" ? 880 : 220;
      gain.gain.value = 0.05;
      oscillator.connect(gain);
      gain.connect(context.destination);
      oscillator.start();
      oscillator.stop(context.currentTime + 0.16);
    } catch (err) {}
  }

  function updateRegistryStatus() {
    if (storageBlocked) {
      registryStatus.textContent = "";
      return;
    }
    const count = registry.tickets.length;
    const checkedIn = registry.tickets.filter(function (ticket) {
      return ticket.checkedIn;
    }).length;
    if (!count) {
      registryStatus.textContent = "No ticket registry loaded.";
      return;
    }
    registryStatus.textContent =
      count + " tickets loaded · " + checkedIn + " checked in";
  }

  function showResult(kind, kicker, title, detail, sub) {
    resultBox.className = "result visible " + kind;
    resultKicker.textContent = kicker;
    resultTitle.textContent = title;
    resultDetail.textContent = detail || "";
    resultSub.textContent = sub || "";
    resultDetail.classList.toggle("hidden", !detail);
    resultSub.classList.toggle("hidden", !sub);
    reverseBtn.classList.toggle("hidden", kind !== "used");
    resultBox.scrollIntoView({ behavior: "smooth", block: "nearest" });
    if (kind === "valid" || kind === "used" || kind === "invalid") {
      playFeedback(kind);
    }
  }

  function refreshRegistry() {
    loaded = registryApi.loadRegistry("verifier");
    if (!loaded.ok) {
      storageBlocked = true;
      registry = registryApi.emptyRegistry();
      setBanner(
        storageBanner,
        "Stored check-in data is corrupt and was not overwritten. Verification is disabled. Previously recorded check-ins may be unrecoverable unless you restore a check-in backup."
      );
      updateRegistryStatus();
      return false;
    }
    storageBlocked = false;
    registry = loaded.registry;
    setBanner(storageBanner, "");
    updateRegistryStatus();
    return true;
  }

  function readTabLock() {
    try {
      return JSON.parse(localStorage.getItem(registryApi.STORAGE_KEYS.verifierTab) || "null");
    } catch (err) {
      return null;
    }
  }

  function claimTabLock() {
    const now = Date.now();
    const current = readTabLock();
    if (current && current.id !== tabId && now - current.at < 5000) {
      tabBlocked = true;
      setBanner(
        tabBanner,
        "Another verification tab is already open. Close the other tab before scanning. Multiple tabs can admit the same ticket twice."
      );
      return false;
    }
    try {
      localStorage.setItem(
        registryApi.STORAGE_KEYS.verifierTab,
        JSON.stringify({ id: tabId, at: now })
      );
    } catch (err) {
      tabBlocked = true;
      setBanner(tabBanner, "This browser could not reserve a single verification tab.");
      return false;
    }
    tabBlocked = false;
    setBanner(tabBanner, "");
    return true;
  }

  function startHeartbeat() {
    window.clearInterval(heartbeatTimer);
    heartbeatTimer = window.setInterval(function () {
      if (!tabBlocked) claimTabLock();
      else claimTabLock();
    }, 2000);
  }

  function pauseScanner() {
    window.clearTimeout(resumeTimer);
    if (scanner && scannerRunning && typeof scanner.pause === "function") {
      try {
        scanner.pause(true);
      } catch (err) {
        console.error(err);
      }
    }
  }

  function scheduleResume() {
    window.clearTimeout(resumeTimer);
    resumeTimer = window.setTimeout(function () {
      processing = false;
      if (scanner && scannerRunning && typeof scanner.resume === "function") {
        try {
          scanner.resume();
        } catch (err) {
          console.error(err);
          showResult(
            "scanner",
            "SCANNER ERROR",
            "TRY AGAIN",
            "",
            "Stop and start the camera if scanning does not resume."
          );
        }
      }
    }, 2500);
  }

  function verifyReference(rawReference) {
    lastUsedReference = "";
    reverseBtn.classList.add("hidden");

    if (!claimTabLock()) {
      showResult(
        "storage",
        "TAB ALREADY OPEN",
        "USE ONE TAB ONLY",
        "",
        "Close the other verification tab before checking tickets."
      );
      return;
    }

    if (!refreshRegistry()) {
      showResult(
        "storage",
        "STORAGE ERROR",
        "VERIFICATION DISABLED",
        "",
        "Restore a check-in backup. Do not import the original unused registry unless you accept losing check-in records."
      );
      return;
    }

    if (!registry.tickets.length) {
      showResult(
        "registry",
        "REGISTRY NOT LOADED",
        "IMPORT TICKET DATA",
        "",
        "Import the ticket registry JSON before scanning."
      );
      return;
    }

    const reference = registryApi.normalizeReference(rawReference);
    if (!reference) {
      showResult(
        "invalid",
        "INVALID TICKET",
        "DO NOT ALLOW ENTRY",
        "",
        "The ticket reference could not be read."
      );
      return;
    }

    const ticket = registryApi.findTicket(registry, reference);
    if (!ticket) {
      showResult(
        "invalid",
        "INVALID TICKET",
        "DO NOT ALLOW ENTRY",
        reference,
        "This reference is not in the loaded registry."
      );
      return;
    }

    if (ticket.checkedIn) {
      lastUsedReference = ticket.reference;
      showResult(
        "used",
        "ALREADY USED",
        "DO NOT ALLOW ENTRY",
        ticket.name,
        ticket.category + " · " + ticket.reference
      );
      return;
    }

    const nextRegistry = {
      version: 1,
      event: registryApi.EVENT.name,
      tickets: registry.tickets.map(function (item) {
        if (item.reference !== ticket.reference) return item;
        const checkedInAt = new Date().toISOString();
        return {
          reference: item.reference,
          name: item.name,
          phone: item.phone,
          category: item.category,
          issuedAt: item.issuedAt,
          checkedIn: true,
          checkedInAt: checkedInAt,
          checkInHistory: (item.checkInHistory || []).concat([
            { action: "check-in", at: checkedInAt, previousCheckedInAt: null },
          ]),
        };
      }),
    };

    try {
      registry = registryApi.saveRegistry("verifier", nextRegistry);
    } catch (err) {
      showResult(
        "storage",
        "STORAGE ERROR",
        "DO NOT ALLOW ENTRY",
        ticket.name,
        "Check-in could not be saved. Do not admit this guest until saving works."
      );
      return;
    }

    const saved = registryApi.findTicket(registry, ticket.reference);
    if (!saved || !saved.checkedIn) {
      showResult(
        "storage",
        "STORAGE ERROR",
        "DO NOT ALLOW ENTRY",
        ticket.name,
        "Check-in could not be confirmed after saving."
      );
      return;
    }

    updateRegistryStatus();
    showResult(
      "valid",
      "VALID TICKET",
      "ALLOW ENTRY",
      saved.name,
      saved.category + " · " + saved.reference
    );
  }

  function handleScan(decodedText) {
    if (processing) return;
    processing = true;
    pauseScanner();
    try {
      verifyReference(decodedText);
    } catch (err) {
      console.error(err);
      showResult(
        "storage",
        "STORAGE ERROR",
        "DO NOT ALLOW ENTRY",
        "",
        "Verification failed. Try again."
      );
    }
    scheduleResume();
  }

  function cameraErrorMessage(err) {
    const text = String((err && (err.message || err.name)) || err || "");
    if (/NotAllowed|Permission|denied/i.test(text)) {
      return "Camera permission was denied. Allow camera access, or use manual ticket entry.";
    }
    if (/NotFound|no camera|DevicesNotFound/i.test(text)) {
      return "No camera was found. Use manual ticket entry.";
    }
    if (/secure|https|localhost/i.test(text) || location.protocol === "file:") {
      return "Camera scanning needs localhost or HTTPS. Use manual ticket entry if needed.";
    }
    return "Camera access failed. Use manual ticket entry if needed.";
  }

  async function startScanner() {
    if (verificationDisabled()) {
      showResult(
        "storage",
        storageBlocked ? "STORAGE ERROR" : "TAB ALREADY OPEN",
        "VERIFICATION DISABLED",
        "",
        storageBlocked
          ? "Restore a check-in backup before scanning."
          : "Close the other verification tab first."
      );
      return;
    }

    const Scanner = window.Html5Qrcode ||
      (window.__Html5QrcodeLibrary__ && window.__Html5QrcodeLibrary__.Html5Qrcode);
    if (!Scanner) {
      showResult(
        "scanner",
        "SCANNER ERROR",
        "TRY AGAIN",
        "",
        "The QR scanner library did not load."
      );
      return;
    }

    const scanConfig = { fps: 8, qrbox: { width: 250, height: 250 } };

    async function startWithCamera(cameraConfig) {
      scanner = new Scanner("reader");
      await scanner.start(cameraConfig, scanConfig, handleScan, function () {});
    }

    try {
      await stopScanner();
      try {
        await startWithCamera({ facingMode: "environment" });
      } catch (rearErr) {
        await stopScanner();
        await startWithCamera({ facingMode: "user" });
      }
      scannerRunning = true;
      startBtn.classList.add("hidden");
      stopBtn.classList.remove("hidden");
    } catch (err) {
      console.error(err);
      scannerRunning = false;
      scanner = null;
      showResult("scanner", "SCANNER ERROR", "TRY AGAIN", "", cameraErrorMessage(err));
    }
  }

  async function stopScanner() {
    window.clearTimeout(resumeTimer);
    processing = false;
    if (scanner) {
      try {
        if (scannerRunning) await scanner.stop();
      } catch (err) {
        console.error(err);
      }
      try {
        scanner.clear();
      } catch (err) {
        console.error(err);
      }
    }
    scanner = null;
    scannerRunning = false;
    startBtn.classList.remove("hidden");
    stopBtn.classList.add("hidden");
  }

  importInput.addEventListener("change", function () {
    const file = importInput.files && importInput.files[0];
    importInput.value = "";
    if (!file) return;
    if (!claimTabLock()) {
      showResult(
        "storage",
        "TAB ALREADY OPEN",
        "USE ONE TAB ONLY",
        "",
        "Close the other verification tab before importing."
      );
      return;
    }
    const reader = new FileReader();
    reader.onload = function () {
      try {
        let parsed;
        try {
          parsed = JSON.parse(String(reader.result || ""));
        } catch (parseErr) {
          throw new Error("The ticket file is not valid JSON.");
        }
        const incoming = registryApi.validateRegistry(parsed, { requireEvent: true });
        const checkedInCount = incoming.tickets.filter(function (ticket) {
          return ticket.checkedIn;
        }).length;
        let message = "Import this registry for " + registryApi.EVENT.name + "?";
        if (storageBlocked) {
          message =
            "Stored check-in data is corrupt. Restore from this file? Previously recorded check-ins on this device may be unrecoverable unless this file is a check-in backup.";
        } else if (registry.tickets.length) {
          message =
            "Merge this registry with the tickets already on this device? Existing check-ins will be kept.";
        } else if (!checkedInCount) {
          message =
            "Import this original ticket registry? It has no check-in records.";
        }
        if (!window.confirm(message)) {
          showResult(
            "registry",
            "IMPORT CANCELLED",
            "NO CHANGES MADE",
            "",
            "The current registry was left unchanged."
          );
          return;
        }

        const nextRegistry =
          !storageBlocked && registry.tickets.length
            ? registryApi.mergeRegistries(registry, incoming)
            : incoming;
        registry = registryApi.saveRegistry("verifier", nextRegistry);
        storageBlocked = false;
        setBanner(storageBanner, "");
        updateRegistryStatus();
        showResult(
          "registry",
          "REGISTRY LOADED",
          "READY TO SCAN",
          registry.tickets.length + " tickets available",
          ""
        );
      } catch (err) {
        showResult(
          "registry",
          registry.tickets.length && !storageBlocked ? "IMPORT REJECTED" : "REGISTRY NOT LOADED",
          registry.tickets.length && !storageBlocked ? "EXISTING DATA KEPT" : "IMPORT TICKET DATA",
          "",
          err.message || "The ticket file could not be imported."
        );
      }
    };
    reader.onerror = function () {
      showResult(
        "registry",
        "IMPORT FAILED",
        "TRY AGAIN",
        "",
        "The ticket file could not be read."
      );
    };
    reader.readAsText(file);
  });

  exportBtn.addEventListener("click", function () {
    if (!refreshRegistry()) {
      showResult(
        "storage",
        "STORAGE ERROR",
        "EXPORT UNAVAILABLE",
        "",
        "The current check-in registry could not be read."
      );
      return;
    }
    if (!registry.tickets.length) {
      showResult(
        "registry",
        "REGISTRY NOT LOADED",
        "IMPORT TICKET DATA",
        "",
        "Load a registry before exporting check-in records."
      );
      return;
    }
    try {
      registryApi.downloadJson(registry, "divine-ascension-checkin-registry.json");
      showResult(
        "registry",
        "CHECK-IN BACKUP",
        "DOWNLOAD STARTED",
        registry.tickets.filter(function (ticket) {
          return ticket.checkedIn;
        }).length + " checked in",
        "Keep this file as the entrance-device backup."
      );
    } catch (err) {
      showResult(
        "storage",
        "STORAGE ERROR",
        "EXPORT FAILED",
        "",
        err.message || "The check-in registry could not be exported."
      );
    }
  });

  reverseBtn.addEventListener("click", function () {
    if (!lastUsedReference) return;
    if (!window.confirm("Reverse this accidental check-in? The original check-in will stay in the ticket history.")) {
      return;
    }
    if (!refreshRegistry()) return;
    const ticket = registryApi.findTicket(registry, lastUsedReference);
    if (!ticket || !ticket.checkedIn) return;

    const reversedAt = new Date().toISOString();
    const nextRegistry = {
      version: 1,
      event: registryApi.EVENT.name,
      tickets: registry.tickets.map(function (item) {
        if (item.reference !== ticket.reference) return item;
        return {
          reference: item.reference,
          name: item.name,
          phone: item.phone,
          category: item.category,
          issuedAt: item.issuedAt,
          checkedIn: false,
          checkedInAt: null,
          checkInHistory: (item.checkInHistory || []).concat([
            {
              action: "reversal",
              at: reversedAt,
              previousCheckedInAt: item.checkedInAt,
            },
          ]),
        };
      }),
    };

    try {
      registry = registryApi.saveRegistry("verifier", nextRegistry);
      updateRegistryStatus();
      lastUsedReference = "";
      showResult(
        "registry",
        "CHECK-IN REVERSED",
        "TICKET UNUSED AGAIN",
        ticket.name,
        "The original check-in remains in the ticket history."
      );
    } catch (err) {
      showResult(
        "storage",
        "STORAGE ERROR",
        "REVERSAL NOT SAVED",
        ticket.name,
        "The check-in was not reversed."
      );
    }
  });

  startBtn.addEventListener("click", startScanner);
  stopBtn.addEventListener("click", stopScanner);

  manualForm.addEventListener("submit", function (event) {
    event.preventDefault();
    verifyReference(manualInput.value);
    manualInput.select();
  });

  window.addEventListener("storage", function (event) {
    if (event.key === registryApi.STORAGE_KEYS.verifier) {
      refreshRegistry();
    }
    if (event.key === registryApi.STORAGE_KEYS.verifierTab) {
      claimTabLock();
    }
  });

  window.addEventListener("beforeunload", function () {
    const current = readTabLock();
    if (current && current.id === tabId) {
      localStorage.removeItem(registryApi.STORAGE_KEYS.verifierTab);
    }
  });

  claimTabLock();
  startHeartbeat();
  refreshRegistry();
})();
