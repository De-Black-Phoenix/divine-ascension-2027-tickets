# The Night of Divine Ascension 2027 — Ticket Utility

A small standalone tool for issuing tickets to guests who paid the organizer directly, then checking those tickets at one entrance device.

This is not a ticketing platform. It does not use Google Apps Script, Google Forms, Google Sheets, payments, or user accounts.

## Event details

- **Event:** THE NIGHT OF DIVINE ASCENSION 2027
- **Date:** Thursday, 31 December 2026 – Friday, 1 January 2027, 6:00 PM – 1:00 AM
- **Venue:** To be announced

## What this includes

1. **Ticket generator** (`generate.html`) — internal use on the organizer computer.
2. **Entrance verification** (`index.html`) — one-page QR scanner for gate staff.

Tickets are stored in the browser on the machine that created them. The official handoff to the entrance device is a JSON export.

## Project structure

```
index.html              Entrance verification page
generate.html           Internal ticket generator
css/app.css             Shared styling
assets/                 Flyer artwork used for tickets and portal branding
js/registry.js          Ticket records, validation, import/export helpers
js/generate.js          Ticket issuing and PDF download
js/verify.js            QR scan, manual check-in, registry import
vendor/                 QRCode.js, html5-qrcode, jsPDF
favicon.svg
```

## Live site

Use these HTTPS addresses for event operations:

- Generator: https://de-black-phoenix.github.io/divine-ascension-2027-tickets/generate.html
- Verification: https://de-black-phoenix.github.io/divine-ascension-2027-tickets/

Keep the generator and entrance devices on these exact addresses for the whole event. Ticket data is stored in the browser for that website only.

## Run locally

Camera scanning needs a local web server and a secure context. From this folder:

```
python -m http.server 8080
```

Then open these exact addresses:

- Generator: http://localhost:8080/generate.html
- Verification: http://localhost:8080/index.html

Use the same browser and the same origin for the whole event. `localhost` and `127.0.0.1` are different storage locations. A phone opening a plain `http://192.168...` address often cannot use the camera.

## Event-day procedure

### 1. Generate tickets

1. Open https://de-black-phoenix.github.io/divine-ascension-2027-tickets/generate.html on the organizer computer.
2. Enter full name, category, and optional phone number.
3. Click **Generate ticket**. If the same name or phone already has a ticket, confirm before issuing another one.
4. For several guests, import a CSV with columns `name,category,phone`. Comma-separated and semicolon-separated files are accepted.
5. Download PDFs as needed. A PDF is created only when the QR image is ready.

Each PDF contains the event name, attendee name, category, unique reference, QR code, date, and venue. The QR code contains only the ticket reference.

If generator storage is damaged, use **Restore JSON registry** and import the last good export. Do not continue issuing tickets until recovery succeeds.

### 2. Export the original ticket registry

On the generator computer, click **Export JSON registry**. Confirm the status line says the download started. Copy `divine-ascension-ticket-registry.json` and keep it as the unused master list.

### 3. Transfer the registry to the entrance device

Move the JSON file by USB, AirDrop, or another offline transfer. Do not rely on browser storage to sync between devices.

### 4. Import the registry

1. Open https://de-black-phoenix.github.io/divine-ascension-2027-tickets/ in **one tab only** on the dedicated scanning device.
2. Choose the JSON file under **Import ticket registry**.
3. Confirm the import.
4. Check the loaded ticket count.

A file for another event is rejected. A malformed file is rejected and does not replace current data. A later re-import of the original unused registry keeps tickets that are already checked in.

### 5. Start the scanner

1. Click **Start scanner** and allow camera access.
2. Scan the attendee QR code.
3. Read the result:

- **VALID TICKET — ALLOW ENTRY.**
- **ALREADY USED — DO NOT ALLOW ENTRY.**
- **INVALID TICKET — DO NOT ALLOW ENTRY.**
- **REGISTRY NOT LOADED — IMPORT TICKET DATA.**
- **SCANNER ERROR — TRY AGAIN.**
- **STORAGE ERROR — DO NOT ALLOW ENTRY.**

If the camera is unavailable, type the ticket reference and click **Verify reference**.

A successful check-in is saved before **ALLOW ENTRY** is shown. After a scan, the camera pauses briefly so the same QR code is not processed twice.

### 6. Export check-in records

During and after the event, click **Export check-in registry**. This file includes check-in status, timestamps, and reversal history. Keep it separate from the original unused registry.

### 7. Back up the entrance device

- Export the check-in registry at the start of doors, mid-event, and at close.
- Do not clear browser data.
- Do not switch browsers.
- Keep using `https://de-black-phoenix.github.io/divine-ascension-2027-tickets/` or the same HTTPS origin used at the start.

### 8. Recover from storage errors

If the entrance page shows **STORAGE ERROR**:

1. Stop scanning.
2. Do **not** import the original unused registry unless you accept losing check-in records.
3. Import the latest **check-in registry** backup and confirm the restore.
4. Resume scanning only after the loaded count and checked-in count look right.

Previously recorded check-ins may be unrecoverable without a check-in backup.

### 9. Avoid multiple browser tabs

Use one verification tab only. A second tab is blocked because two tabs can admit the same ticket twice.

### 10. Reverse an accidental check-in

After an **ALREADY USED** result, **Reverse this check-in** can mark the ticket unused again. The original check-in stays in the ticket history. Anyone with access to the entrance device can do this. There is no staff login.

## Limitations

- Data lives in browser `localStorage`. It does not sync across devices.
- Anyone with access to the generator computer or entrance device can inspect or alter local storage.
- Clearing browser data, changing browser, or changing website origin can hide or lose the registry.
- Camera scanning requires HTTPS or localhost, plus camera permission.
- There is no shared live backend. A second entrance device would not see check-ins from the first.
- Event name, date, and venue are hardcoded in `js/registry.js`.

## Security notes

Ticket references are generated with `crypto.getRandomValues` and checked for duplicates before saving. Imported JSON is validated before it is stored. Attendee names are rendered as text, not HTML. Check-in reversals are recorded instead of silently deleting the original check-in.
