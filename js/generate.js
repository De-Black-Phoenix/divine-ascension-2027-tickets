(function () {
  const registryApi = window.CosmicRegistry;
  const form = document.getElementById("ticketForm");
  const nameInput = document.getElementById("attendeeName");
  const categoryInput = document.getElementById("ticketCategory");
  const phoneInput = document.getElementById("phoneNumber");
  const statusLine = document.getElementById("statusLine");
  const preview = document.getElementById("ticketPreview");
  const previewName = document.getElementById("previewName");
  const previewCategory = document.getElementById("previewCategory");
  const previewReference = document.getElementById("previewReference");
  const previewQr = document.getElementById("previewQr");
  const downloadBtn = document.getElementById("downloadPdfBtn");
  const csvInput = document.getElementById("csvInput");
  const jsonInput = document.getElementById("jsonInput");
  const exportBtn = document.getElementById("exportBtn");
  const downloadAllBtn = document.getElementById("downloadAllBtn");
  const registryBody = document.getElementById("registryBody");
  const registryCount = document.getElementById("registryCount");
  const storageBanner = document.getElementById("storageBanner");

  let loaded = registryApi.loadRegistry("generator");
  let registry = loaded.registry;
  let storageBlocked = !loaded.ok;
  let lastTicket = null;
  let flyerImage = null;

  document.getElementById("eventDate").textContent = registryApi.EVENT.dateLabel;
  document.getElementById("eventVenue").textContent = registryApi.EVENT.venue;

  function setStatus(message, kind) {
    statusLine.textContent = message || "";
    statusLine.className = "status-line" + (kind ? " " + kind : "");
  }

  function setStorageBanner(message) {
    if (!storageBanner) return;
    storageBanner.textContent = message || "";
    storageBanner.classList.toggle("hidden", !message);
  }

  function persist(nextRegistry) {
    registry = registryApi.saveRegistry("generator", nextRegistry || registry);
    storageBlocked = false;
    setStorageBanner("");
    return registry;
  }

  function existingReferences(source) {
    return new Set(
      (source || registry).tickets.map(function (ticket) {
        return ticket.reference;
      })
    );
  }

  function confirmDuplicates(attendees) {
    const warnings = [];
    attendees.forEach(function (attendee, index) {
      const matches = registryApi.findDuplicateAttendees(registry, attendee);
      if (matches.length) {
        warnings.push(
          attendee.name +
            (attendee.phone ? " / " + attendee.phone : "") +
            " already has " +
            matches.length +
            " ticket(s): " +
            matches
              .map(function (ticket) {
                return ticket.reference;
              })
              .join(", ")
        );
      }
      attendees.slice(0, index).forEach(function (earlier) {
        const sameName =
          registryApi.cleanText(earlier.name, 120).toLowerCase() ===
          registryApi.cleanText(attendee.name, 120).toLowerCase();
        const earlierPhone = String(earlier.phone || "").replace(/[^\d+]/g, "");
        const currentPhone = String(attendee.phone || "").replace(/[^\d+]/g, "");
        const samePhone = earlierPhone && currentPhone && earlierPhone === currentPhone;
        if (sameName || samePhone) {
          warnings.push(
            attendee.name +
              " repeats " +
              earlier.name +
              " in this import" +
              (attendee.line ? " (CSV row " + attendee.line + ")" : "")
          );
        }
      });
    });
    if (!warnings.length) return true;
    return window.confirm(
      "Possible duplicate attendee ticket(s):\n\n" +
        warnings.join("\n") +
        "\n\nIssue another ticket anyway?"
    );
  }

  function issueTicket(targetRegistry, attendee) {
    const ticket = {
      reference: registryApi.generateReference(existingReferences(targetRegistry)),
      name: registryApi.cleanText(attendee.name, 120),
      phone: registryApi.cleanText(attendee.phone, 40),
      category: registryApi.normalizeCategory(attendee.category),
      issuedAt: new Date().toISOString(),
      checkedIn: false,
      checkedInAt: null,
      checkInHistory: [],
    };
    if (!ticket.name || !ticket.category) {
      throw new Error("Name and category are required.");
    }
    targetRegistry.tickets.push(ticket);
    return ticket;
  }

  function renderQr(container, reference) {
    container.innerHTML = "";
    return new QRCode(container, {
      text: reference,
      width: 256,
      height: 256,
      correctLevel: QRCode.CorrectLevel.M,
    });
  }

  function qrDataUrl(container) {
    const canvas = container.querySelector("canvas");
    if (canvas && canvas.width > 0) return canvas.toDataURL("image/png");
    const image = container.querySelector("img");
    if (image && image.src && image.src.indexOf("data:image") === 0) return image.src;
    return "";
  }

  function waitForQr(container) {
    return new Promise(function (resolve, reject) {
      let attempts = 0;
      function check() {
        const image = qrDataUrl(container);
        if (image) {
          resolve(image);
          return;
        }
        attempts += 1;
        if (attempts >= 12) {
          reject(new Error("The QR code could not be created."));
          return;
        }
        window.setTimeout(check, 50);
      }
      check();
    });
  }

  function showPreview(ticket) {
    lastTicket = ticket;
    previewName.textContent = ticket.name;
    previewCategory.textContent = ticket.category;
    previewReference.textContent = ticket.reference;
    renderQr(previewQr, ticket.reference);
    preview.classList.add("visible");
  }

  function loadFlyer() {
    if (flyerImage) return Promise.resolve(flyerImage);
    return new Promise(function (resolve, reject) {
      const image = new Image();
      image.onload = function () {
        flyerImage = image;
        resolve(image);
      };
      image.onerror = function () {
        reject(new Error("The ticket design could not be loaded."));
      };
      image.src = "assets/ticket-flyer.jpg";
    });
  }

  function roundRect(ctx, x, y, width, height, radius) {
    const r = Math.min(radius, width / 2, height / 2);
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + width, y, x + width, y + height, r);
    ctx.arcTo(x + width, y + height, x, y + height, r);
    ctx.arcTo(x, y + height, x, y, r);
    ctx.arcTo(x, y, x + width, y, r);
    ctx.closePath();
  }

  function fitText(ctx, text, maxWidth, startSize, minSize, weight) {
    let size = startSize;
    ctx.font = weight + " " + size + "px Georgia, serif";
    while (size > minSize && ctx.measureText(text).width > maxWidth) {
      size -= 1;
      ctx.font = weight + " " + size + "px Georgia, serif";
    }
    return size;
  }

  function composeTicket(ticket, qrImage, flyer) {
    const canvas = document.createElement("canvas");
    canvas.width = flyer.width;
    canvas.height = flyer.height;
    const ctx = canvas.getContext("2d");
    ctx.drawImage(flyer, 0, 0);

    ctx.fillStyle = "#f6efe4";
    ctx.fillRect(48, 364, 670, 24);
    ctx.fillStyle = "#7a0d16";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    fitText(ctx, ticket.name, 640, 20, 12, "bold");
    ctx.fillText(ticket.name, 383, 376);

    roundRect(ctx, 792, 224, 194, 50, 16);
    ctx.fillStyle = "#7a0d16";
    ctx.fill();
    ctx.fillStyle = "#fff8f0";
    fitText(ctx, ticket.category, 170, 26, 14, "bold");
    ctx.fillText(ticket.category, 889, 250);

    ctx.fillStyle = "#ffffff";
    ctx.fillRect(818, 280, 142, 126);
    return new Promise(function (resolve, reject) {
      const qr = new Image();
      qr.onload = function () {
        ctx.drawImage(qr, 826, 286, 126, 126);
        ctx.fillStyle = "#f6efe4";
        roundRect(ctx, 792, 426, 194, 46, 18);
        ctx.fill();
        ctx.strokeStyle = "#c4a574";
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.fillStyle = "#7a0d16";
        fitText(ctx, ticket.reference, 176, 18, 12, "bold");
        ctx.fillText(ticket.reference, 889, 450);
        resolve(canvas.toDataURL("image/jpeg", 0.93));
      };
      qr.onerror = function () {
        reject(new Error("The QR code could not be created."));
      };
      qr.src = qrImage;
    });
  }

  function renderRegistry() {
    registryCount.textContent =
      registry.tickets.length +
      (registry.tickets.length === 1 ? " ticket issued" : " tickets issued");
    registryBody.replaceChildren();

    if (!registry.tickets.length) {
      return;
    }

    registry.tickets
      .slice()
      .reverse()
      .forEach(function (ticket) {
        const row = document.createElement("tr");
        [ticket.name, ticket.category, ticket.phone || "—", ticket.reference].forEach(
          function (value) {
            const cell = document.createElement("td");
            cell.textContent = value;
            row.appendChild(cell);
          }
        );
        const action = document.createElement("td");
        const button = document.createElement("button");
        button.type = "button";
        button.className = "btn btn-secondary";
        button.textContent = "PDF";
        button.addEventListener("click", function () {
          downloadTicketPdf(ticket);
        });
        action.appendChild(button);
        row.appendChild(action);
        registryBody.appendChild(row);
      });
  }

  function buildPdf(ticketImage) {
    if (!ticketImage) {
      throw new Error("The ticket design could not be created.");
    }
    const jsPDF = window.jspdf.jsPDF;
    const doc = new jsPDF({ unit: "mm", format: [210, 105], orientation: "landscape" });
    doc.addImage(ticketImage, "JPEG", 0, 0, 210, 105);
    return doc;
  }

  function downloadTicketPdf(ticket) {
    const holder = document.createElement("div");
    holder.style.position = "fixed";
    holder.style.left = "-9999px";
    document.body.appendChild(holder);
    try {
      renderQr(holder, ticket.reference);
    } catch (err) {
      holder.remove();
      setStatus("The PDF could not be created because the QR code failed.", "error");
      return Promise.reject(err);
    }

    return waitForQr(holder)
      .then(function (image) {
        if (!image) throw new Error("The QR code could not be created.");
        return loadFlyer().then(function (flyer) {
          return composeTicket(ticket, image, flyer);
        });
      })
      .then(function (ticketImage) {
        const doc = buildPdf(ticketImage);
        doc.save(ticket.reference + ".pdf");
        setStatus("PDF downloaded for " + ticket.reference + ".", "ok");
      })
      .catch(function (err) {
        console.error(err);
        setStatus(err.message || "The PDF could not be created.", "error");
      })
      .finally(function () {
        holder.remove();
      });
  }

  form.addEventListener("submit", function (event) {
    event.preventDefault();
    if (storageBlocked) {
      setStatus("Recover the ticket registry before issuing more tickets.", "error");
      return;
    }
    const attendee = {
      name: nameInput.value,
      category: categoryInput.value,
      phone: phoneInput.value,
    };
    if (!confirmDuplicates([attendee])) {
      setStatus("Ticket generation cancelled.", "error");
      return;
    }
    const nextRegistry = {
      version: 1,
      event: registryApi.EVENT.name,
      tickets: registry.tickets.map(function (ticket) {
        return Object.assign({}, ticket);
      }),
    };
    try {
      const ticket = issueTicket(nextRegistry, attendee);
      persist(nextRegistry);
      showPreview(ticket);
      renderRegistry();
      downloadTicketPdf(ticket);
      form.reset();
      nameInput.focus();
      setStatus("Ticket " + ticket.reference + " generated.", "ok");
    } catch (err) {
      setStatus(err.message || "The ticket could not be generated.", "error");
    }
  });

  downloadBtn.addEventListener("click", function () {
    if (lastTicket) downloadTicketPdf(lastTicket);
  });

  csvInput.addEventListener("change", function () {
    const file = csvInput.files && csvInput.files[0];
    csvInput.value = "";
    if (!file) return;
    if (storageBlocked) {
      setStatus("Recover the ticket registry before importing CSV.", "error");
      return;
    }
    const reader = new FileReader();
    reader.onload = function () {
      try {
        const attendees = registryApi.parseCsv(String(reader.result || ""));
        if (!confirmDuplicates(attendees)) {
          setStatus("CSV import cancelled.", "error");
          return;
        }
        const nextRegistry = {
          version: 1,
          event: registryApi.EVENT.name,
          tickets: registry.tickets.map(function (ticket) {
            return Object.assign({}, ticket);
          }),
        };
        const created = attendees.map(function (attendee) {
          return issueTicket(nextRegistry, attendee);
        });
        persist(nextRegistry);
        renderRegistry();
        if (created.length) showPreview(created[created.length - 1]);
        setStatus(created.length + " tickets generated from CSV.", "ok");
      } catch (err) {
        setStatus(err.message || "The CSV file could not be imported.", "error");
      }
    };
    reader.onerror = function () {
      setStatus("The CSV file could not be read.", "error");
    };
    reader.readAsText(file);
  });

  jsonInput.addEventListener("change", function () {
    const file = jsonInput.files && jsonInput.files[0];
    jsonInput.value = "";
    if (!file) return;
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
        const message = storageBlocked
          ? "Stored generator data is corrupt. Restore tickets from this JSON file?"
          : registry.tickets.length
            ? "Import this registry and keep existing ticket references?"
            : "Restore previously issued tickets from this JSON file?";
        if (!window.confirm(message)) {
          setStatus("JSON import cancelled.", "error");
          return;
        }
        const nextRegistry = registry.tickets.length
          ? registryApi.mergeRegistries(registry, incoming)
          : incoming;
        persist(nextRegistry);
        renderRegistry();
        setStatus(registry.tickets.length + " tickets restored from JSON.", "ok");
      } catch (err) {
        setStatus(err.message || "The JSON registry could not be imported.", "error");
      }
    };
    reader.onerror = function () {
      setStatus("The JSON registry could not be read.", "error");
    };
    reader.readAsText(file);
  });

  exportBtn.addEventListener("click", function () {
    if (storageBlocked) {
      setStatus("Recover the ticket registry before exporting.", "error");
      return;
    }
    if (!registry.tickets.length) {
      setStatus("Generate at least one ticket before exporting.", "error");
      return;
    }
    try {
      registryApi.downloadJson(registry, "divine-ascension-ticket-registry.json");
      setStatus("Ticket registry download started.", "ok");
    } catch (err) {
      setStatus(err.message || "The ticket registry could not be exported.", "error");
    }
  });

  downloadAllBtn.addEventListener("click", function () {
    if (!registry.tickets.length) {
      setStatus("There are no tickets to download.", "error");
      return;
    }
    registry.tickets.forEach(function (ticket, index) {
      window.setTimeout(function () {
        downloadTicketPdf(ticket);
      }, index * 400);
    });
    setStatus("PDF downloads started.", "ok");
  });

  if (storageBlocked) {
    setStorageBanner(
      "Stored generator data is corrupt and was not overwritten. Import a previously exported JSON registry to recover issued tickets."
    );
  }

  renderRegistry();
})();
