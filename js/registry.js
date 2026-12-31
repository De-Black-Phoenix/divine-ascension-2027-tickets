(function (global) {
  const EVENT = {
    name: "THE NIGHT OF DIVINE ASCENSION 2027",
    dateLabel: "Thu, 31 Dec 2026 – Fri, 1 Jan 2027",
    dateNeedsConfirmation: false,
    venue: "6:00 PM – 1:00 AM · Venue to be announced",
  };

  const STORAGE_KEYS = {
    generator: "cosmicReset.generator.registry",
    verifier: "cosmicReset.verifier.registry",
    verifierTab: "cosmicReset.verifier.tabLock",
  };

  const REF_ALPHABET = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";
  const REF_PATTERN = /^CR-[2-9A-HJ-NP-Z]{4}-[2-9A-HJ-NP-Z]{4}-[2-9A-HJ-NP-Z]{4}$/;
  const MAX_TICKETS = 5000;
  const MAX_NAME = 120;
  const MAX_CATEGORY = 60;
  const MAX_PHONE = 40;
  const MAX_HISTORY = 40;

  function emptyRegistry() {
    return {
      version: 1,
      event: EVENT.name,
      tickets: [],
    };
  }

  function loadRegistry(role) {
    let raw;
    try {
      raw = localStorage.getItem(STORAGE_KEYS[role]);
    } catch (err) {
      return {
        ok: false,
        corrupt: true,
        registry: emptyRegistry(),
        error: "Browser storage could not be read.",
      };
    }

    if (!raw) {
      return { ok: true, corrupt: false, registry: emptyRegistry() };
    }

    try {
      return {
        ok: true,
        corrupt: false,
        registry: validateRegistry(JSON.parse(raw), { requireEvent: false }),
      };
    } catch (err) {
      console.error("Stored registry could not be read:", err);
      return {
        ok: false,
        corrupt: true,
        registry: emptyRegistry(),
        error: err.message || "Stored ticket data is corrupt.",
      };
    }
  }

  function saveRegistry(role, registry) {
    const clean = validateRegistry(registry, { requireEvent: false });
    const payload = JSON.stringify(clean);
    try {
      localStorage.setItem(STORAGE_KEYS[role], payload);
    } catch (err) {
      throw new Error("Ticket data could not be saved to this browser.");
    }

    let stored;
    try {
      stored = localStorage.getItem(STORAGE_KEYS[role]);
    } catch (err) {
      throw new Error("Ticket data could not be confirmed after saving.");
    }

    if (stored !== payload) {
      throw new Error("Ticket data could not be confirmed after saving.");
    }
    return clean;
  }

  function normalizeReference(value) {
    const text = String(value || "")
      .trim()
      .toUpperCase()
      .replace(/\s+/g, "");
    const match = text.match(/CR-?[2-9A-HJ-NP-Z]{4}-?[2-9A-HJ-NP-Z]{4}-?[2-9A-HJ-NP-Z]{4}/);
    if (!match) return "";
    const compact = match[0].replace(/-/g, "");
    if (compact.length !== 14 || !compact.startsWith("CR")) return "";
    return "CR-" + compact.slice(2, 6) + "-" + compact.slice(6, 10) + "-" + compact.slice(10, 14);
  }

  function generateReference(existing) {
    const used = existing instanceof Set ? existing : new Set(existing || []);
    for (let attempt = 0; attempt < 25; attempt += 1) {
      const bytes = new Uint8Array(12);
      crypto.getRandomValues(bytes);
      let body = "";
      for (let i = 0; i < bytes.length; i += 1) {
        body += REF_ALPHABET[bytes[i] % REF_ALPHABET.length];
      }
      const reference =
        "CR-" + body.slice(0, 4) + "-" + body.slice(4, 8) + "-" + body.slice(8, 12);
      if (!used.has(reference)) return reference;
    }
    throw new Error("Could not generate a unique ticket reference.");
  }

  function cleanText(value, max) {
    return String(value || "")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, max);
  }

  function normalizeCategory(value) {
    return cleanText(value, MAX_CATEGORY).toUpperCase();
  }

  function normalizePhone(value) {
    return cleanText(value, MAX_PHONE);
  }

  function phoneKey(value) {
    return String(value || "").replace(/[^\d+]/g, "");
  }

  function nameKey(value) {
    return cleanText(value, MAX_NAME).toLowerCase();
  }

  function isIsoDate(value) {
    if (typeof value !== "string" || !value) return false;
    const time = Date.parse(value);
    return Number.isFinite(time);
  }

  function normalizeHistory(rawHistory) {
    if (!Array.isArray(rawHistory)) return [];
    return rawHistory.slice(-MAX_HISTORY).map(function (entry) {
      if (!entry || typeof entry !== "object") {
        throw new Error("A check-in history entry is invalid.");
      }
      const action = String(entry.action || "").trim();
      if (action !== "check-in" && action !== "reversal") {
        throw new Error("A check-in history action is invalid.");
      }
      if (!isIsoDate(entry.at)) {
        throw new Error("A check-in history timestamp is invalid.");
      }
      return {
        action: action,
        at: new Date(entry.at).toISOString(),
        previousCheckedInAt: isIsoDate(entry.previousCheckedInAt)
          ? new Date(entry.previousCheckedInAt).toISOString()
          : null,
      };
    });
  }

  function normalizeTicket(raw) {
    if (!raw || typeof raw !== "object") {
      throw new Error("Each ticket must be an object.");
    }

    const reference = normalizeReference(raw.reference);
    const name = cleanText(raw.name, MAX_NAME);
    const category = normalizeCategory(raw.category);
    const phone = normalizePhone(raw.phone);
    const issuedAt = isIsoDate(raw.issuedAt) ? new Date(raw.issuedAt).toISOString() : "";
    const checkedIn = raw.checkedIn === true;
    const checkedInAt =
      checkedIn && isIsoDate(raw.checkedInAt)
        ? new Date(raw.checkedInAt).toISOString()
        : checkedIn
          ? new Date().toISOString()
          : null;
    const checkInHistory = normalizeHistory(raw.checkInHistory);

    if (!REF_PATTERN.test(reference)) {
      throw new Error("A ticket reference is missing or invalid.");
    }
    if (!name) throw new Error("A ticket is missing an attendee name.");
    if (!category) throw new Error("A ticket is missing a category.");
    if (!issuedAt) throw new Error("A ticket is missing a valid issuance timestamp.");

    return {
      reference,
      name,
      phone,
      category,
      issuedAt,
      checkedIn,
      checkedInAt,
      checkInHistory,
    };
  }

  function eventMatches(value) {
    return cleanText(value, 120).toUpperCase() === EVENT.name;
  }

  function validateRegistry(raw, options) {
    const requireEvent = !options || options.requireEvent !== false;
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
      throw new Error("The ticket file must be a JSON object.");
    }
    if (requireEvent && !eventMatches(raw.event)) {
      throw new Error(
        "This registry does not belong to " + EVENT.name + "."
      );
    }
    if (!Array.isArray(raw.tickets)) {
      throw new Error("The ticket file must contain a tickets list.");
    }
    if (raw.tickets.length > MAX_TICKETS) {
      throw new Error("The ticket file contains too many records.");
    }

    const tickets = [];
    const seen = new Set();
    raw.tickets.forEach(function (item, index) {
      let ticket;
      try {
        ticket = normalizeTicket(item);
      } catch (err) {
        throw new Error("Ticket " + (index + 1) + ": " + err.message);
      }
      if (seen.has(ticket.reference)) {
        throw new Error("Duplicate ticket reference: " + ticket.reference);
      }
      seen.add(ticket.reference);
      tickets.push(ticket);
    });

    return {
      version: 1,
      event: EVENT.name,
      exportedAt: isIsoDate(raw.exportedAt) ? raw.exportedAt : undefined,
      tickets: tickets,
    };
  }

  function mergeHistory(left, right) {
    const combined = []
      .concat(Array.isArray(left) ? left : [])
      .concat(Array.isArray(right) ? right : []);
    const seen = new Set();
    return combined
      .filter(function (entry) {
        const key = entry.action + "|" + entry.at + "|" + (entry.previousCheckedInAt || "");
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      })
      .sort(function (a, b) {
        return Date.parse(a.at) - Date.parse(b.at);
      })
      .slice(-MAX_HISTORY);
  }

  function mergeRegistries(current, incoming) {
    const byRef = new Map();
    current.tickets.forEach(function (ticket) {
      byRef.set(ticket.reference, ticket);
    });
    incoming.tickets.forEach(function (ticket) {
      const existing = byRef.get(ticket.reference);
      if (!existing) {
        byRef.set(ticket.reference, ticket);
        return;
      }

      const history = mergeHistory(existing.checkInHistory, ticket.checkInHistory);
      let checkedIn = existing.checkedIn;
      let checkedInAt = existing.checkedInAt;

      if (!existing.checkedIn && ticket.checkedIn) {
        const lastLocal = history.length ? history[history.length - 1] : null;
        const localReversal =
          lastLocal &&
          lastLocal.action === "reversal" &&
          existing.checkInHistory &&
          existing.checkInHistory.length;
        if (!localReversal) {
          checkedIn = true;
          checkedInAt = ticket.checkedInAt;
        }
      }

      byRef.set(ticket.reference, {
        reference: existing.reference,
        name: ticket.name || existing.name,
        phone: ticket.phone || existing.phone,
        category: ticket.category || existing.category,
        issuedAt: existing.issuedAt,
        checkedIn: checkedIn,
        checkedInAt: checkedIn ? checkedInAt : null,
        checkInHistory: history,
      });
    });
    return {
      version: 1,
      event: EVENT.name,
      tickets: Array.from(byRef.values()),
    };
  }

  function findTicket(registry, reference) {
    const normalized = normalizeReference(reference);
    if (!normalized) return null;
    return (
      registry.tickets.find(function (ticket) {
        return ticket.reference === normalized;
      }) || null
    );
  }

  function findDuplicateAttendees(registry, attendee) {
    const matches = [];
    const wantedName = nameKey(attendee.name);
    const wantedPhone = phoneKey(attendee.phone);
    registry.tickets.forEach(function (ticket) {
      const sameName = wantedName && nameKey(ticket.name) === wantedName;
      const samePhone =
        wantedPhone && phoneKey(ticket.phone) && phoneKey(ticket.phone) === wantedPhone;
      if (sameName || samePhone) {
        matches.push(ticket);
      }
    });
    return matches;
  }

  function downloadJson(registry, filename) {
    const clean = validateRegistry(registry, { requireEvent: false });
    const payload = {
      version: 1,
      event: EVENT.name,
      exportedAt: new Date().toISOString(),
      tickets: clean.tickets,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(function () {
      URL.revokeObjectURL(url);
    }, 1500);
    return payload;
  }

  function detectDelimiter(text) {
    const firstLine = String(text || "").split(/\r?\n/).find(function (line) {
      return line.trim();
    }) || "";
    const commas = (firstLine.match(/,/g) || []).length;
    const semis = (firstLine.match(/;/g) || []).length;
    return semis > commas ? ";" : ",";
  }

  function parseCsv(text) {
    const source = String(text || "").replace(/^\uFEFF/, "");
    const delimiter = detectDelimiter(source);
    const rows = [];
    let row = [];
    let cell = "";
    let inQuotes = false;
    let lineNumber = 1;
    let rowStartLine = 1;

    function pushRow() {
      row.push(cell);
      rows.push({ line: rowStartLine, cells: row });
      row = [];
      cell = "";
    }

    for (let i = 0; i < source.length; i += 1) {
      const char = source[i];
      const next = source[i + 1];
      if (inQuotes) {
        if (char === '"' && next === '"') {
          cell += '"';
          i += 1;
        } else if (char === '"') {
          inQuotes = false;
        } else {
          if (char === "\n") lineNumber += 1;
          cell += char;
        }
      } else if (char === '"') {
        inQuotes = true;
      } else if (char === delimiter) {
        row.push(cell);
        cell = "";
      } else if (char === "\n") {
        pushRow();
        lineNumber += 1;
        rowStartLine = lineNumber;
      } else if (char !== "\r") {
        cell += char;
      }
    }
    if (cell.length || row.length) pushRow();

    const usable = rows.filter(function (item) {
      return item.cells.some(function (value) {
        return String(value).trim();
      });
    });
    if (!usable.length) throw new Error("The CSV file is empty.");

    const header = usable[0].cells.map(function (value) {
      return String(value).trim().toLowerCase();
    });
    const hasHeader =
      header.includes("name") ||
      header.includes("full name") ||
      header.includes("category");

    if (hasHeader && header.indexOf("name") < 0 && header.indexOf("full name") < 0) {
      throw new Error("CSV header row " + usable[0].line + " must include a name column.");
    }
    if (hasHeader && header.indexOf("category") < 0) {
      throw new Error("CSV header row " + usable[0].line + " must include a category column.");
    }

    const nameIndex = hasHeader
      ? header.indexOf("name") >= 0
        ? header.indexOf("name")
        : header.indexOf("full name")
      : 0;
    const categoryIndex = hasHeader ? header.indexOf("category") : 1;
    const phoneIndex = hasHeader
      ? header.indexOf("phone") >= 0
        ? header.indexOf("phone")
        : header.indexOf("phone number")
      : 2;

    const attendees = [];
    usable.slice(hasHeader ? 1 : 0).forEach(function (item) {
      const name = cleanText(item.cells[nameIndex], MAX_NAME);
      const category = normalizeCategory(item.cells[categoryIndex]);
      const phone = phoneIndex >= 0 ? normalizePhone(item.cells[phoneIndex]) : "";
      if (!name && !category && !phone) return;
      if (!name || !category) {
        throw new Error("CSV row " + item.line + " needs a name and category.");
      }
      attendees.push({ name: name, category: category, phone: phone, line: item.line });
    });

    if (!attendees.length) throw new Error("No attendee rows were found in the CSV.");
    return attendees;
  }

  global.CosmicRegistry = {
    EVENT: EVENT,
    STORAGE_KEYS: STORAGE_KEYS,
    emptyRegistry: emptyRegistry,
    loadRegistry: loadRegistry,
    saveRegistry: saveRegistry,
    normalizeReference: normalizeReference,
    generateReference: generateReference,
    validateRegistry: validateRegistry,
    mergeRegistries: mergeRegistries,
    findTicket: findTicket,
    findDuplicateAttendees: findDuplicateAttendees,
    downloadJson: downloadJson,
    parseCsv: parseCsv,
    cleanText: cleanText,
    normalizeCategory: normalizeCategory,
    eventMatches: eventMatches,
  };
})(window);
