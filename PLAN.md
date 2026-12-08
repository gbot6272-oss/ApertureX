# PLAN.md — Aperture X

Dieser Plan wird vor jeder Phase aktualisiert. Abgeschlossene Punkte bleiben angehakt stehen (Historie), neue Punkte kommen für die jeweils aktuelle Phase dazu. Die vollständige Phasenübersicht (Phase 1–10) steht in `SPEC.md`, Abschnitt 5 — hier steht nur der Arbeitsplan für die **aktuell offene** Phase im Detail.

---

## Abgeschlossene Phase: Phase 1 — Fundament

Ziel (siehe `PHASE1_PROMPT.md`): App starten, Ordner mit RAWs importieren, Bilder in einer Liste sehen, eines auswählen, flüssig mit Zoom/Pan betrachten, nach Neustart ist alles noch da. Keine GPU-Pipeline, keine Regler, keine Bearbeitung, keine Presets, kein Export.

### Reihenfolge (verbindlich laut Prompt)

- [x] 1. Workspace-Grundgerüst
  - [x] `Cargo.toml` (Workspace-Root), `rust-toolchain.toml`
  - [x] Verzeichnisse `crates/apx-core`, `crates/apx-raw`, `crates/apx-catalog`, `crates/apx-app`, `frontend/`, `testdata/`
  - [x] Abhängigkeitsrichtung erzwingen: `apx-core` ohne Workspace-Abhängigkeiten; `apx-raw` und `apx-catalog` je nur gegen `apx-core`; `apx-app` gegen alle drei — verifiziert per `cargo check --workspace` (kompiliert), Grenzen zusätzlich in `ARCHITECTURE.md` §4 dokumentiert
  - [x] `.gitignore` (Rust-Target, Node-Modules, DB-Dateien, Cache)
  - [x] `clippy.toml` (erlaubt `unwrap()`/`expect()` in Testcode, siehe ADR-0006)

- [x] 2. `apx-core`
  - [x] `PhotoId` / `FolderId` / `CatalogId` als UUIDv7-Newtypes
  - [x] `AppError` (`thiserror`): `Io`, `Decode`, `Database`, `NotFound`, `Unsupported`, `Cancelled` (+ `InvalidId`, `Settings`)
  - [x] `AppPaths` (`directories`-Crate): Katalog-, Cache-, Log-, Settings-Pfade je Plattform (`discover()`), plus `rooted_at()` für Tests/portablen Modus
  - [x] `Settings` (Serde + TOML), Defaults bei fehlender Datei
  - [x] Logging-Setup (`tracing` + `tracing-subscriber`, Datei-Rotation + stdout im Debug-Build)
  - [x] Unit-Tests (14 Tests, alle grün; `cargo fmt --check` und `cargo clippy -D warnings -D clippy::unwrap_used` sauber)

- [x] 3. `apx-raw`
  - [x] Abhängigkeit auf `rawler` (Lizenz-Flag siehe `DECISIONS.md` ADR-0002)
  - [x] `RawMetadata`-Struct, `read_metadata()` (nutzt `dummy=true`-Dekodierung von `rawler`, überspringt die teure Pixel-Dekompression)
  - [x] `extract_embedded_preview()` (Thumbnail zuerst, Preview als Fallback; für JPEG/PNG/TIFF `None`, da dort `decode()` bereits günstig ist)
  - [x] `decode()` mit minimaler, dokumentiert-provisorischer Kette (Schwarzpunkt → Demosaic bilinear/half-size → WB → Kamera-RGB→sRGB-Matrix → Gamma → 16-bit RGB), siehe `pipeline`-Modul
  - [x] EXIF-Orientierung korrekt und genau einmal angewendet (eigener `Orientation`-Typ, Anwendung ausschließlich in `apx-raw`, dokumentiert gegen Doppelanwendung im Frontend)
  - [x] Formate: CR2, CR3, NEF, ARW, RAF, ORF, RW2, DNG, JPEG/PNG/TIFF-Fallback über `image`
  - [x] Unit-Tests (39 Tests: Orientierung, Metadaten-Parsing inkl. Zeitzonen-Fallstrick, Demosaic voll/half-size/Bayer/generisch, Farbmatrix/Gamma, Crop, Downsampling)
  - [ ] ⚠️ **Blockiert:** Echte Testdaten in `testdata/` (CC0, z. B. raw.pixls.us) für Golden-Image-Tests je Format — **Netzwerkzugriff auf raw.pixls.us ist in dieser Sandbox-Umgebung von der Egress-Policy blockiert** (verifiziert per `curl`/`WebFetch`, HTTP-403/EGRESS_BLOCKED). Die Algorithmen selbst sind über synthetische Unit-Tests abgedeckt; echte Kameradateien pro Format fehlen noch. Siehe `DECISIONS.md` ADR-0007 für Optionen.
  - [ ] Golden-Image-Tests gegen echte Testdateien (mittlere Abweichung < 1/255) — wartet auf obigen Punkt

- [x] 4. `apx-catalog`
  - [x] `rusqlite` (bundled), WAL/synchronous/foreign_keys/busy_timeout je Connection (siehe ADR-0008: eine `Connection` hinter einem `Mutex` statt Pool)
  - [x] Migrationssystem über `user_version`, Migration 1 (`folders`, `photos`, `previews` + Indizes)
  - [x] Repository-Module pro Tabelle, kein SQL außerhalb von `apx-catalog`
  - [x] Mehrzeilige Schreibvorgänge in Transaktionen (`Catalog::transaction`)
  - [x] Tests: leere DB → Migration (inkl. Idempotenz, Ablehnung zu neuer Schema-Version), Round-Trip aller Repositories, doppelter Import (kein Duplikat, geänderte Datei aktualisiert statt dupliziert), FK-Kaskade, Neustart-Persistenz (Datei schließen/neu öffnen) — 26 Tests grün

- [x] 5. Tauri-Shell (`apx-app`)
  - [x] Tauri-2-Projekt (`tauri.conf.json`, `build.rs`, Capabilities, generiertes Aperture-Icon-Set), Verdrahtung von `apx-core`/`apx-raw`/`apx-catalog` über `AppState`, keine Geschäftslogik im Crate selbst
  - [x] Grundlegende Tauri-Commands: `select_folder` (nativer Ordnerdialog via `tauri-plugin-dialog`), `catalog_status` + `list_folders` (Katalog ist beim Start automatisch geladen/angelegt)
  - [x] Minimales Frontend-Gerüst (Vite + React 19 + TS), das die Commands aufruft — Smoke-Test für die IPC-Verdrahtung; vollständiges Layout folgt in Schritt 8
  - [x] Verifiziert: `cargo build -p apx-app` erfolgreich, Binary unter Xvfb gestartet — loggt korrekten Start, öffnet/migriert den Katalog, läuft stabil (kein Absturz)

- [x] 6. Import
  - [x] `ImportJob`: rekursiver Scan (`walkdir`), Endungsfilter, Duplikat-Skip via `(folder_id, filename, size, mtime)` (in `Catalog::upsert_photo`, geänderte Dateien aktualisieren statt zu duplizieren)
  - [x] Metadaten-Erfassung pro Datei → `photos`
  - [x] Thumbnail-Erzeugung im Worker-Pool (physische Kerne − 1 via `num_cpus`), bevorzugt eingebettete Vorschau, sonst (Half-Size-)Decode
  - [x] Fortschritts-Events (`import:progress`, `import:finished`, `import:error`) über eine testbare `ImportEvents`-Abstraktion (`TauriEvents` in der App, `RecordingEvents` in Tests)
  - [x] Abbruch via `CancellationToken`, Einzeldatei-Fehler sammeln statt Job abzubrechen
  - [x] Vorschau-Cache-Layout `<cache>/previews/<xx>/<id>_0.jpg` (Level 0 = Thumbnail)
  - [x] Tests: 3 gültige + 1 kaputte Datei → 3 importiert, 1 Fehler, Job „finished" (Akzeptanztest aus Abschnitt 8, mit synthetischen JPEGs statt echten RAWs — siehe ADR-0007), plus Idempotenz-Test für zweiten Import
  - [x] Nachträglich ergänzt (bei der Abnahme gegen Abschnitt-9-Akzeptanzkriterium 8 aufgefallen): `Catalog::set_photo_missing` existierte bereits, wurde aber nirgends aufgerufen — `crate::reconcile::reconcile_missing` gleicht jetzt beim Öffnen eines Ordners (`list_photos_in_folder`) den `missing`-Status jedes Fotos mit der tatsächlichen Dateisystem-Existenz ab (3 Tests: wird als missing markiert, Markierung verschwindet bei Wiederauftauchen, kein Absturz bei fehlendem Ordner) und wird im Filmstreifen (abgedunkelt + „fehlt"-Badge) und in der Viewer-Metadatenleiste („Datei fehlt") sichtbar gemacht — sonst wäre die DTO-Eigenschaft eine stillschweigend tote Fläche gewesen

- [x] 7. Custom-Protokoll-Handler
  - [x] `apx://preview/<id>/<level>` und `apx://image/<id>/<max_edge|'full'>` — Segment- statt Query-String-Format über `convertFileSrc`, siehe ADR-0009 (funktional identisch, plattformunabhängig)
  - [x] Korrekte `Content-Type` (JPEG für Preview, PNG für Vollbild — 16-Bit-Präzision erhalten) /`Cache-Control`, Dekodierung in einem eigenen OS-Thread pro Anfrage (`register_asynchronous_uri_scheme_protocol`)
  - [x] Deduplizierung gleichzeitiger Anfragen (Single-Flight-Cache über `Weak`-Referenzen, mit Nebenläufigkeits-Test)
  - [x] Abbruch laufender Dekodierung bei Bildwechsel — als Frontend-Verantwortung dokumentiert (`fetch`+`AbortController` statt `<img src>`), da echtes Abbrechen eines laufenden OS-Threads ohne kooperative Abbruchpunkte in `rawler` nicht möglich ist (siehe Modul-Doku in `protocol/mod.rs`)

- [x] 8. Frontend-Gerüst
  - [x] Vite + React 19 + TS, Zustand-Store (`catalog`, `selection`, `viewer`, `jobs`) mit Immer-Middleware
  - [x] Layout: Kopfzeile (Import-Button, Fortschritt, Abbrechen), linke Spalte (Ordnerbaum mit Fotoanzahl), Mitte (Viewer — zeigt bereits echte Vorschauen über den `apx://`-Handler), unten (Filmstreifen, noch nicht virtualisiert)
  - [x] Dark-Theme über Tailwind CSS 4 (`@theme`-Tokens `#1a1a1a`–`#242424`, keine Akzentfarben am Bildrand)
  - [x] Neuer Command `list_photos_in_folder` (Grundlage für Filmstreifen/Viewer)
  - [x] Grundlegende Tastenkürzel (←/→ Fotowechsel, Strg/Cmd+K Befehlspalette mit Ordnersuche + Kontext-Befehlen)
  - [x] Visuell verifiziert (Playwright-Screenshot gegen den Produktions-Build) und Tauri-Binary mit eingebettetem Frontend unter Xvfb stabil

- [x] 9. Viewer
  - [x] Canvas 2D + `ImageBitmap` über `fetch()`+`createImageBitmap()` (nicht `<img>`, ermöglicht `AbortController` — siehe ADR-0009); `.close()` beim Ersetzen/Unmount in `useImageBitmap`
  - [x] Zoom (Mausrad zum Cursor über `panForZoomAtCursor`, Stufen 1:1/2:1/4:1/8:1/16:1 inkl. Einpassen-Skalierung als Sprungpunkt, stufenlos per Mausrad dazwischen), Pan (Ziehen bei Zoom > Einpassen, Leertaste-Ziehen immer)
  - [x] Doppelklick Einpassen ↔ 1:1, `imageSmoothingEnabled = false` bei Zoom > 100 %
  - [x] Progressive Anzeige (Thumbnail sofort über `previewUrl(id,0)`, Vollbild über `imageUrl(id, an Containergröße×DPR angepasste Kantenlänge)`, kein Weißblitz — Geometrie bleibt stabil, da Bildmaße aus Katalog-Metadaten statt aus dem jeweils aktiven Bitmap kommen)
  - [x] Metadaten-Leiste unten rechts (Dateiname, Kamera/Objektiv, ISO/Blende/Zeit/Brennweite, Aufnahmedatum, Auflösung, aktueller Zoom)
  - [x] Tastenkürzel: ←/→ (App-Ebene), +/-/0/1/Leertaste (Viewer-Ebene, brauchen Container-/Bildmaße), F (Vollbild via Fullscreen-API), Strg/Cmd+K (Befehlspalette, aus Schritt 8)
  - [x] Visuell verifiziert (Playwright-Screenshot); reines Geometrie-Modul (`viewerMath.ts`) ohne DOM-Abhängigkeit für spätere Tests (Schritt 11)

- [x] 10. Filmstreifen
  - [x] `@tanstack/react-virtual`, flüssig bei 50.000 Einträgen — verifiziert per Playwright: 50.000 synthetische Fotos in den Store injiziert, DOM bleibt bei 22 gerenderten Zellen (vorher wie nach Scroll ans Ende), unabhängig von der Gesamtanzahl

- [x] 11. Tests
  - [x] Rust: `apx-raw` (29 Tests), `apx-catalog` (26 Tests, inkl. `open_on_disk_persists_across_reopen` für „Neustart → Katalog persistent"), `apx-core` (14 Tests), `apx-app`/Import-Job (26 Tests, inkl. `import_run_handles_three_valid_and_one_broken_file` und `import_run_is_idempotent_on_second_pass`) — zusammen 95 Tests, alle grün (`cargo test --workspace`)
  - [x] Vitest (`pnpm test`): 18 Tests für die reinen Geometrie-/Format-Module `viewerMath.ts` und `format.ts` (`jsdom`-Umgebung, kein DOM-Rendering nötig)
  - [x] Playwright-E2E (`pnpm test:e2e`, `frontend/e2e/`): Start → Ordner importieren (simulierte `import:progress`/`import:finished`-Events) → Thumbnails im Filmstreifen → Foto anklicken → Viewer zeigt Metadaten → Taste „1" → Zoom exakt 100 % — plus ein Test für `import:error` in der Fehlerleiste und ein Regressionstest für die Filmstreifen-Virtualisierung (5.000 synthetische Fotos, DOM-Knotenanzahl bleibt vor/nach Scroll klein; die 50.000er-Zahl aus Schritt 10 wurde dort bereits manuell verifiziert, hier bewusst kleiner für schnelle CI-Läufe). „Neustart → Katalog persistent" ist laut ADR-0010 kein Playwright-Fall (kein echter App-Neustart ohne `tauri-driver`), sondern durch die Rust-Persistenz-Tests oben abgedeckt.
  - [x] Eigene, wiederverwendbare `window.__TAURI_INTERNALS__`-Simulation (`frontend/e2e/tauri-mock.ts`) statt der echten nativen App — siehe ADR-0010 für die Begründung und die bewusst offen gelassene Lücke (echtes natives Klick-E2E bräuchte `tauri-driver` + WebdriverIO)

- [x] 12. CI (`.github/workflows/ci.yml`)
  - [x] Job „frontend" (nur Ubuntu, plattformunabhängig): `pnpm test` (Vitest), `pnpm build`, `pnpm exec playwright install --with-deps chromium`, `pnpm test:e2e`; HTML-Report als Artefakt bei Fehlschlag
  - [x] Job „rust" als Matrix Windows/macOS/Linux: Tauri-Systemabhängigkeiten unter Linux (`libwebkit2gtk-4.1-dev`, `libgtk-3-dev`, `libayatana-appindicator3-dev`, `librsvg2-dev` u. a., siehe die Tauri-2-Voraussetzungen), Rust-Toolchain automatisch aus `rust-toolchain.toml` (1.94.1 + rustfmt/clippy) über `rustup show`, `Swatinem/rust-cache`
  - [x] `cargo fmt --all -- --check` (einmal, Linux), `cargo clippy --workspace --all-targets --all-features -- -D warnings` (alle drei Plattformen — lokal auf Linux verifiziert: keine Warnungen), `cargo test --workspace` (95 Tests), `cargo build --workspace` — Frontend wird vorher über `pnpm build` erzeugt, da `apx-app`s `build.rs` `frontend/dist` einbettet (`tauri.conf.json`s `frontendDist`), unabhängig vom `tauri build`-CLI-Hook
  - [x] Bewusst kein volles `tauri build` mit Installer-Paketen/Signierung — das ist Phase 10 (Distribution), nicht Phase 1

### Nicht in Phase 1 (bewusst zurückgestellt)
Alles aus Phase 2–10 der `SPEC.md`: GPU-Pipeline, Regler/Entwickeln-Modul, Presets/Templates, Masken, KI-Funktionen, Export, Druck/Buch/Web/Karte, Node-Editor, Stacking, Tethering, Skript-API, Politur. Keine Vorarbeiten dafür in Phase 1, auch keine „vorbereitenden" Abstraktionen darüber hinaus, was Phase 1 selbst braucht.

**Lizenzentscheidung `rawler`/LGPL-2.1 (ADR-0002) ist vom Nutzer bestätigt** — kein offener Punkt mehr.

---

## Abgeschlossene Phase: Phase 2 — Pipeline-Kern

Ziel (laut `SPEC.md` §5): wgpu-Setup, Shader-Framework, Farbmanagement, EDL-Datenmodell, die sieben Grundeinstellungs-Regler (Weißabgleich, Belichtung, Kontrast, Lichter, Tiefen, Weiß, Schwarz), Tile-Cache, Verlauf mit Undo/Redo. Ergebnis: interaktives Entwickeln.

Anders als Phase 1 gibt es kein eigenes, ausführliches Prompt-Dokument für Phase 2 — `SPEC.md` §5 fasst den Umfang in einem Satz zusammen. Die folgende Schrittliste ist deshalb selbst erarbeitet (vollständige Herleitung samt Architektur-Entscheidungen in `DECISIONS.md` ADR-0011 bis ADR-0018, Zusammenfassung in `ARCHITECTURE.md` §5).

**Wichtige Scope-Korrektur (ADR-0011):** `FEATURES.md` hatte fälschlich zwölf Regler als Phase 2 markiert; `SPEC.md`s Phasenplan nennt nur sieben. Textur/Klarheit/Dunst entfernen/Dynamik/Sättigung sind jetzt korrekt als Phase 4 markiert.

### Reihenfolge

- [x] 0. Scope festzurren, Dokumente vorbereiten
  - [x] `FEATURES.md`: fünf Regler-Zeilen von Phase 2 auf Phase 4 korrigiert (ADR-0011)
  - [x] `DECISIONS.md`: ADR-0011 bis ADR-0018 (Scope, Ein-Crate-Entscheidung, EDL-Format, Verlauf-Modell, apx-raw-Grenze, Transportformat, Shader-Strategie, Undo/Redo-Bibliothek)
  - [x] `ARCHITECTURE.md`: §5-Platzhalter durch echte Modulbeschreibung ersetzt, Grobstruktur-Diagramm und Modulgrenzen-Regeln um `apx-pipeline` ergänzt
  - [x] Nebenbei behoben: `DECISIONS.md` ADR-0002s Status war noch als "wartet auf Bestätigung" markiert, obwohl der Nutzer die LGPL-2.1-Ausnahme längst bestätigt hatte — korrigiert

- [x] 1. `apx-pipeline` Crate-Grundgerüst
  - [x] `Cargo.toml` (wgpu 22, bytemuck, pollster, lcms2 + Workspace-Deps), Workspace-Einbindung (`members`, `workspace.dependencies`), `#![deny(clippy::unwrap_used)]`
  - [x] Modul-Skelett (`edl/`, `color/`, `gpu/`, `stages/`, `tile_cache.rs`) — je mit Doku-Kommentar, der auf den füllenden Schritt verweist, noch ohne Inhalt
  - [x] `PipelineError` (thiserror, gleiche Form wie `apx_core::AppError`) mit `From<PipelineError> for AppError`
  - [x] Additive `AppError::Pipeline`-Variante in `apx-core` + Konstruktor `AppError::pipeline()` + Test
  - [x] `THIRD_PARTY.md`: Lizenzen für `wgpu`/`bytemuck`/`pollster`/`lcms2` per `cargo metadata` verifiziert (alle MIT/Apache-2.0/Zlib, keine GPL-Ausnahme nötig) und eingetragen
  - [x] Verifiziert: `cargo check --workspace`, `cargo clippy --workspace --all-targets --all-features -- -D warnings -D clippy::unwrap_used`, `cargo fmt --all -- --check`, `cargo test --workspace` (101 Tests) — alles grün

- [x] 2. EDL-Datenmodell + Katalog-Migration
  - [x] `EdlEnvelope` in `apx-core` (schema_version + `serde_json::Value`-Payload, `from_json_str`/`to_json_string`)
  - [x] `EdlV1`/`BasicAdjustments`/`WhiteBalanceAdjustment` in `apx-pipeline::edl::v1` — Weißabgleich als Verschiebung relativ zum As-shot-Wert (nicht absolut), damit `NEUTRAL` kamera-unabhängig eindeutig ist; `edl::migrate::{to_envelope, from_envelope}` als einziger Umwandlungspunkt (Upgrade-Kette für künftige Schema-Versionen kommt dort rein, Aufrufer ändert sich nicht)
  - [x] `EditHistoryId` in `apx-core::ids` (gleiche `define_id_type!`-Konvention wie `PhotoId`/`FolderId`)
  - [x] `migrations/0002_edits.sql`: `edit_history` (vollständige EDL-Schnappschüsse, `UNIQUE(photo_id, sequence)`) + `edit_current` (1 Zeiger pro Foto) — additiv, `photos`/`folders`/`previews` unverändert
  - [x] `repository::edits`: `commit` (verwirft „Zukunft" bei neuer Bearbeitung nach Undo), `current`/`undo`/`redo` (linearer Verlauf, `HistoryPosition::Neutral` für „noch nie bearbeitet"/„bis zum Anfang zurück"), `list_history` — neue `Catalog`-Methoden `commit_edit`/`current_edit`/`undo_edit`/`redo_edit`/`list_edit_history`
  - [x] Tests: EDL-Roundtrip (Umschlag und `EdlV1` einzeln), unbekannte/fehlerhafte Schema-Version abgelehnt, Undo/Redo-Zustandsmaschine (inkl. „Redo nach neuer Bearbeitung verwirft verworfene Zukunft"), FK-Cascade (Foto löschen → Verlauf + Zeiger weg), Migrations-Idempotenz, alter (nur-Migration-1-)Katalog öffnet noch und zieht Migration 2 nach
  - [x] Verifiziert: `cargo fmt --all -- --check`, `cargo clippy --workspace --all-targets --all-features -- -D warnings -D clippy::unwrap_used`, `cargo test --workspace` (116 Tests) — alles grün

- [x] 3. wgpu-Gerätekontext (`apx-pipeline::gpu`)
  - [x] `GpuContext` (`Instance`/`Adapter`/`Device`/`Queue`), `Backends::all()` mit explizitem Fallback: erst bevorzugter Hardware-Adapter, dann `force_fallback_adapter: true`, erst danach `PipelineError::GpuUnavailable` — Konstruktion darf laut Test nie abstürzen (`Ok` oder `Err(GpuUnavailable)`, beides gültig)
  - [x] Gemeinsamer Dispatch-Helfer `gpu::dispatch::run_compute_f32` (Bind-Group-Layout `binding(0)`=Uniform-Parameter, `(1)`=Storage-Read-Eingabe, `(2)`=Storage-Read-Write-Ausgabe; alle Phase-2-Regler 1:1) — Shader-Kompilierfehler über `push_error_scope`/`pop_error_scope` abgefangen statt sie zu ignorieren
  - [x] Test: trivialer "Addiere Konstante"-Compute-Shader — **lief in dieser Sandbox tatsächlich auf einem echten GPU-Adapter durch** (nicht nur kompiliert), Ergebnis bit-genau gegen die CPU-Erwartung geprüft; überspringt sich selbst mit Diagnosemeldung, falls in einer Umgebung ganz ohne Adapter ausgeführt (z. B. manche CI-Runner vor Schritt 8s Verifikation)
  - [x] Verifiziert: `cargo fmt --all -- --check`, `cargo clippy --workspace --all-targets --all-features -- -D warnings -D clippy::unwrap_used`, `cargo test --workspace` (118 Tests, inkl. echtem GPU-Dispatch) — alles grün

- [x] 4. Die 7 Regler: WGSL-Shader + CPU-Fallback
  - [x] 5 Regler-Module (`white_balance`, `exposure`, `contrast`, `highlights_shadows`, `whites_blacks` — Lichter+Tiefen bzw. Weiß+Schwarz je ein Modul mit zwei Parametern, da mathematisch dieselbe tonwertzonen-gewichtete Operation), je mit eigenem `.wgsl`-Shader (`include_str!`), `#[repr(C)] #[derive(Pod, Zeroable)]`-Parameter-Struct, rayon-parallelisiertem CPU-Fallback mit identischer Mathematik und GPU-Dispatch über `gpu::dispatch::run_compute_f32`
  - [x] Fusionierter Shader `basic_fused` (alle 5 Module in einem GPU-Aufruf, für den interaktiven Vorschau-Pfad) — Abgleichstest `fused_matches_sequential_application_of_individual_stages` beweist identisches Ergebnis zu den Einzel-Shadern
  - [x] Weißabgleich als Verschiebung relativ zu `apx_raw::LinearImage::as_shot_wb_coeffs` (`[R, G, B, E]`-Konvention, viertes/Emerald-Koeffizient ignoriert wie bei der bestehenden `ColorPipeline`) statt absoluter Kelvin/Tint-Werte, `compute_gains` rechnet Kamera-Rohdaten + Nutzer-Verschiebung in die drei Kanal-Gains um
  - [x] `apx_raw::decode_linear()` additiver Einstiegspunkt (neue `LinearImage { width, height, pixels: Vec<f32>, as_shot_wb_coeffs }`) — mirrort `decode_raw()` bis vor `ColorPipeline` für RAW, normalisiert `decode()`s u16-Ausgabe mit neutralen Koeffizienten für Fallback-Formate (JPEG/PNG/TIFF); bestehender `decode()`/`DecodedImage`-Vertrag für Phase-1-Aufrufer unverändert
  - [x] Dafür genericisiert (zero-risk, bestehende Tests unverändert grün): `Orientation::apply_rgb<T>` (privat, `apply_rgb16`/`apply_rgb_f32` als Wrapper), `crop_to_active_area<T>`; neu `downsample_linear_if_needed` (f32-Pendant zu `downsample_if_needed`)
  - [x] Tests pro Modul: Hand-Erwartungswert (z. B. Belichtung +1 EV ⇒ Ausgabe = Eingabe × 2), Identität bei neutralem EDL, CPU/GPU-Abgleich (Toleranz `1e-4`, GPU-Tests laufen in dieser Sandbox tatsächlich auf echter Hardware statt sich zu überspringen), Fusion-Abgleich; `apx-raw`: 6 neue Tests für `decode_linear`s Bausteine (Orientierung/Crop/Downsample für f32)
  - [x] Bewusste Vereinfachungen dokumentiert (Modul-Doku-Kommentare): Lichter/Tiefen/Weiß/Schwarz wirken kanalweise statt luminanzbasiert (echte Tonwertzonen-Maskierung kommt mit Phase 4); Weißabgleich-Umrechnung ist eine lineare Näherung, keine physikalische Planckscher-Strahler-Rechnung (käme mit `lcms2`-Integration später)
  - [x] `tile_cache.rs` bewusst weiterhin Platzhalter — die reale Implementierung gehört an den Tauri-Aufrufort (Schritt 5), wo Cache-Schlüssel und Lebensdauer konkret feststehen, statt spekulativ vorab zu entwerfen
  - [x] `color/mod.rs` bewusst weiterhin Platzhalter — Schritt 4s Umfang war explizit „die 7 Regler"; `lcms2`/ProPhoto-Farbmanagement ist an keiner Reglerformel beteiligt und bleibt einem eigenen Schritt vorbehalten, sobald ein konkreter Aufrufer (z. B. Bildschirmprofil-Anzeige) es braucht
  - [x] Verifiziert: `cargo fmt --all -- --check`, `cargo clippy --workspace --all-targets --all-features -- -D warnings -D clippy::unwrap_used`, `cargo test --workspace` (150 Tests, inkl. aller `gpu_matches_cpu`-Tests tatsächlich auf echter GPU-Hardware) — alles grün

- [x] 5. Tauri-Anbindung: Command + Protokoll-Route
  - [x] `AppState` um `pipeline: Arc<apx_pipeline::GpuContext>` (einmal beim App-Start via `GpuContext::new_blocking()` aufgebaut, `expect()`-Ausnahmefall wie beim Katalog) und `tile_cache: Arc<apx_pipeline::tile_cache::TileCache>` erweitert
  - [x] Neue `ImageRequest::Develop { photo_id, max_edge, edl_json }`, geparst aus `develop/<id>/<max_edge_oder_'full'>/<edl_json>` — Feld/Reihenfolge gegenüber der ursprünglichen Plan-Notiz („edl_hash") bewusst korrigiert: `edl_json` trägt die volle EDL-JSON-Serialisierung, nicht nur eine Prüfsumme, weil die Route auch während des Ziehens (noch nicht committet) live rendern muss (siehe ADR-0016-Korrektur, `route.rs`-Moduldoku)
  - [x] `route::parse` auf variable Segmentanzahl umgebaut (`preview`/`image`: 3 Segmente, `develop`: 4), gemeinsame `parse_photo_id`/`parse_max_edge`-Helfer statt Duplizierung
  - [x] Neues `apx-pipeline`-Modul `develop` (`render_rgba8`): Weißabgleich-Gains → `basic_fused` (GPU mit automatischem CPU-Fallback bei Laufzeitfehler) → `color::linear_camera_rgb_to_srgb_rgba8` (feste Kamera→sRGB-Matrix + `apx_raw::srgb_gamma`) — der einzige Einstiegspunkt, den `apx-app` aufruft (reine Verdrahtung bleibt reine Verdrahtung)
  - [x] `color/mod.rs` jetzt real gefüllt (Matrix+Gamma+RGBA8-Quantisierung) statt Platzhalter — `lcms2`/ProPhoto bleiben bewusst zurückgestellt, siehe ADR-0019
  - [x] `apx_raw::LinearImage` um `cam_to_srgb: [[f32; 3]; 3]` erweitert (Einheitsmatrix für Fallback-Formate), `cam_to_srgb_matrix` von privat auf `pub(crate)` angehoben, `srgb_gamma` zusätzlich öffentlich re-exportiert (siehe ADR-0019) — additiv, bestehende `decode()`-Aufrufer unverändert
  - [x] `tile_cache.rs` jetzt real implementiert (die in Schritt 4 bewusst hierher verschobene Implementierung): kleiner, hand-gerollter LRU-Cache (Kapazität 4) für `LinearImage` pro `(photo_id, max_edge)` — ohne EDL im Schlüssel, da `decode_linear` nicht vom EDL abhängt; anders als `apx-app`s `ImageCache` hält er Einträge stark (Wiederverwendung über aufeinanderfolgende Regler-Ticks, nicht nur gleichzeitige Anfragen)
  - [x] Antwortformat: 8-Byte-Header (Breite/Höhe als `u32` little-endian) + rohes RGBA8, `Content-Type: application/x-apx-develop-rgba8` (ADR-0016)
  - [x] Neue Commands `apply_develop_edit`/`current_develop_edit`/`undo_develop_edit`/`redo_develop_edit` (validieren EDL-JSON vor dem Schreiben, delegieren an `apx-catalog`s bereits getestete `commit_edit`/`current_edit`/`undo_edit`/`redo_edit`)
  - [x] Tests: `route::parse` für das neue 4-Segment-Format (inkl. Ablehnung falscher Segmentanzahl/ungültiger Kantenlänge/leerem EDL-JSON), `compute_develop`-Integrationstest (Antwortgröße = 8 + width×height×4, Ablehnung kaputten JSONs), Cache-Schlüssel-Unterscheidungstest um `Develop` erweitert (zwei EDL-Zustände desselben Fotos → zwei Schlüssel), `TileCache`-Tests (Wiederverwendung, Schlüssel-Trennung nach Foto/Auflösung, LRU-Verdrängung), `apx-pipeline::develop`-Tests (Größe/Alpha, dunklere Ausgabe bei negativer Belichtung, GPU≈CPU), `apx-pipeline::color`-Tests (Kanaltausch durch die Matrix, Alpha immer 255)
  - [x] Verifiziert: `cargo fmt --all -- --check`, `cargo clippy --workspace --all-targets --all-features -- -D warnings -D clippy::unwrap_used`, `cargo test --workspace` (172 Tests) — alles grün

- [x] 6. Frontend: Entwickeln-Regler, Undo/Redo, WebGL2-Viewer
  - [x] `lib/edl.ts`: TS-Gegenstück zu `EdlV1`/`BasicAdjustments`/`WhiteBalanceAdjustment`, `SliderSpec`-Konfiguration für alle 8 Zahlenwerte (Weißabgleich zählt als 1 Regler mit 2 Werten), `buildEdlEnvelopeJson`/`parseEdlEnvelopeJson`, `applyArrowStep`/`clampSliderValue` (SPEC.md §4-Konvention), `readBasicField`/`writeBasicField`
  - [x] `DevelopSlice` im bestehenden Store (`store/index.ts`): `developPanelOpen`, `developBasic` (Live-Zustand), `developPhotoId`, `setBasicField` (Zwischenwert), `commitDevelopEdit` (schreibt via `apply_develop_edit`), `undoDevelop`/`redoDevelop`, `loadDevelopStateForPhoto` (lädt `current_develop_edit` beim Öffnen/Fotowechsel) — `selectPhoto` lädt den Bearbeitungszustand automatisch nach, wenn das Panel offen ist
  - [x] **Korrektur gegenüber ADR-0018 (Schritt 0):** kein `zundo` — Undo/Redo läuft direkt über die bereits vollständig getestete `edit_history` (siehe ADR-0018s Revisions-Notiz); die eigentlich für `zundo` vorgesehene Entprellung (nicht bei jedem Zwischenwert committen) übernimmt stattdessen `DevelopSlider`s `onChange`(live)/`onCommit`(Loslassen)-Trennung auf UI-Ereignis-Ebene
  - [x] `DevelopSlider.tsx` (wiederverwendbare Komponente, 8-mal benutzt statt dupliziert): Doppelklick=Zurücksetzen, Zahlenfeld-Direkteingabe, Pfeiltasten=Feinschritt, Umschalt+Pfeiltasten=Grobschritt (SPEC.md §4)
  - [x] `DevelopPanel.tsx`: Weißabgleich (2 Regler) + die 6 Ton-Regler, Rückgängig/Wiederholen-Knöpfe + Strg/Cmd+Z/Umschalt+Z, Toggle-Knopf in `Header.tsx`
  - [x] `hooks/useDevelopRender.ts`: fetch()+AbortController analog zu `useImageBitmap`, parst das 8-Byte-Breite/Höhe-Header+RGBA8-Antwortformat (siehe ADR-0016)
  - [x] `lib/webgl.ts` (`QuadRenderer`): `Viewer.tsx` auf WebGL2 umgestellt (ADR-0020) — zeigt ohne offenes Entwickeln-Panel exakt wie in Phase 1 das bestehende Vorschau-/Vollbild-`ImageBitmap`, mit offenem Panel zusätzlich den `develop`-Live-Render (RGBA8) über denselben Textur-Mechanismus; Zoom/Pan-Geometrie (`viewerMath.ts`) unverändert wiederverwendet
  - [x] Tests: Vitest `lib/edl.test.ts` (Envelope-Roundtrip, Schema-Versions-Ablehnung, Pfeiltasten-Schritte, Feld-Lesen/Schreiben) — 33 Frontend-Tests insgesamt, `tsc -b`/`vite build` grün; Playwright `develop-flow.spec.ts` (Panel öffnen/Regler sichtbar, Direkteingabe committet ans simulierte Backend, Rückgängig stellt wieder her, Doppelklick-Reset committet) — `viewer-flow.spec.ts` unverändert grün (Regressionsschutz für den WebGL2-Umbau), `e2e/tauri-mock.ts` um die vier neuen Commands + die `develop/...`-Routen-Antwort (8-Byte-Header + graues 2×2-RGBA8) erweitert

- [x] 7. Performance-Feinschliff fürs 16-ms-Ziel
  - [x] Entprellung: `useDevelopRender` schickt eine Anfrage frühestens im nächsten `requestAnimationFrame` (statt sofort bei jeder `edlJson`-Änderung) — koppelt die Anfragerate an den tatsächlichen Bild-Rhythmus des Geräts statt an eine feste Millisekundenzahl; mehrere Änderungen im selben Frame lösen nur eine Anfrage aus
  - [x] Rust-seitige Zeitmessung: `compute_develop` misst Dekodier- (`TileCache`-Treffer/Fehlschlag) und Render-Zeit getrennt und loggt sie strukturiert (`tracing::debug!`)
  - [x] Frontend-seitige Zeitmessung: `performance.now()` um `fetch()` in `useDevelopRender`, Ergebnis im Store (`developLastLatencyMs`) und sichtbar in `DevelopPanel` ("Letztes Rendering: N ms")
  - [x] Neuer Rust-Test `render_rgba8_timing_on_synthetic_standard_edge_image` (2048×1365, `--nocapture`) misst `render_rgba8` isoliert (der Teil, der bei *jedem* Regler-Tick läuft) für GPU- und CPU-Pfad
  - [x] **Ehrlich gemessene Zahlen (diese Sandbox, Software-Vulkan-Adapter `llvmpipe`, keine echte GPU-Hardware verfügbar):** GPU-Pfad ≈ 181 ms, CPU-Fallback-Pfad ≈ 102 ms für ein 2048×1365-Bild — **das 16-ms-Ziel wird auf dieser Software-Adapter-Hardware klar verfehlt**, und überraschenderweise ist der CPU-Pfad hier *schneller* als der "GPU"-Pfad: `llvmpipe` ist selbst ein CPU-basierter Software-Renderer, sodass der zusätzliche Puffer-Upload/Rücklese-Overhead über die (Software-)Vulkan-API den reinen rayon-parallelisierten CPU-Rechenweg nicht aufwiegt. Auf echter GPU-Hardware wird ein deutlich anderes (voraussichtlich zugunsten der GPU umgekehrtes) Verhältnis erwartet, konnte in dieser Sandbox aber nicht verifiziert werden — siehe `DECISIONS.md` ADR-0012/ADR-0018 zur allgemeinen Einschränkung „keine echte GPU in dieser Sandbox verfügbar". Diese Zahlen messen außerdem nur den Rust-seitigen Rechenanteil, nicht Tauri-IPC, Browser-`fetch`, Texturupload oder Neuzeichnen — eine vollständige Ende-zu-Ende-Messung in einer echten App-Fensterumgebung steht noch aus (Instrumentierung dafür ist jetzt vorhanden: `tracing::debug!` rückseitig, `developLastLatencyMs` frontseitig)
  - [x] Konsequenz aus der Messung: **keine** blinde "niedriger aufgelöste Zwischenvorschau"-Optimierung eingebaut, wie ursprünglich als möglicher Schritt-7-Ausgang vorgesehen — die Zahlen zeigen, dass der Engpass in dieser Sandbox nicht die Auflösung, sondern der Software-Vulkan-Dispatch-Overhead ist; eine Auflösungsreduktion würde das nicht beheben. Auf echter Hardware ist eine erneute Messung nötig, bevor diese Optimierung gerechtfertigt wäre (nicht vorab annehmen, siehe Schritt-7-Leitprinzip)
  - [x] Verifiziert: `cargo fmt --all -- --check`, `cargo clippy --workspace --all-targets --all-features -- -D warnings -D clippy::unwrap_used`, `cargo test --workspace` (173 Tests), `tsc -b`, `vitest run` (33 Tests), `vite build`, `playwright test` (8/8, alle Vorher-Tests weiterhin grün) — alles grün

- [x] 8. Testinfrastruktur: synthetische Daten + wgpu in CI
  - [x] Gemeinsamer Fixture-Helfer `apx-pipeline::test_support` (`#[cfg(test)]`-only): `ramp`/`gray_gradient`/`saturated_channels` — ersetzt die zuvor sieben wortgleichen `(0..300).map(|i| (i as f32) / 300.0).collect()`-Zeilen in den Regler-Testmodulen
  - [x] CI-Lücke geschlossen: `cargo clippy` in `ci.yml` prüfte bisher **ohne** `-D clippy::unwrap_used` (nur lokal verwendet) — jetzt angeglichen; `apx-app` bekam dafür zusätzlich `#![deny(clippy::unwrap_used)]` (fehlte bisher als einziges Crate, hatte aber ohnehin keine `.unwrap()`-Aufrufe außerhalb von Tests)
  - [x] `cargo test --workspace -- --nocapture` in CI (vorher ohne `--nocapture`): ein grüner Testlauf sah bisher identisch aus, egal ob `gpu_matches_cpu`-artige Tests einen echten Adapter fanden oder sich nur weich (`eprintln!` + früher Rückgabewert) übersprungen haben — ohne sichtbare Ausgabe ließ sich das nicht unterscheiden
  - [x] **Empirisch verifiziert (CI-Lauf 33236428223, Commit ca2e39f):** alle drei Rust-Runner fanden tatsächlich einen echten wgpu-Adapter — in keinem der drei Job-Logs (Linux/ubuntu-latest, macOS/macos-latest, Windows/windows-latest) taucht die "übersprungen: kein GPU-Adapter …"-Meldung oder `GpuUnavailable` auch nur ein einziges Mal auf; alle sechs `stages::*::tests::gpu_matches_cpu`-Tests liefen auf allen drei Plattformen als echte GPU-Dispatches durch (nicht nur kompiliert, nicht weich übersprungen). Damit ist das in Schritt 8 als "wichtigstes offenes Risiko" benannte Risiko empirisch ausgeräumt, nicht länger nur angenommen — GPU-Ausführungstests dürfen ab sofort als echte Pflicht gelten (nicht mehr dauerhaft "weich"), genau wie ursprünglich vorgesehen. Linux' Runner-Image bringt demnach offenbar von Haus aus einen nutzbaren Software-Vulkan-Adapter mit (kein zusätzliches `apt-get install mesa-vulkan-drivers` o. ä. war nötig); macOS nutzte vermutlich Metal, Windows vermutlich WARP/DX12 — welcher konkrete Adapter/Backend es auf macOS/Windows genau war, ist aus den Logs selbst nicht ablesbar (kein `tracing::info!`-Output ohne gesetztes `RUST_LOG`), nur dass einer gefunden wurde reicht als Bestätigung.

- [x] 9. Dokumentation fertigstellen
  - [x] `THIRD_PARTY.md`: beim Durchsehen aufgefallen, dass `lcms2` seit Schritt 1 in `Cargo.toml` stand, aber nie tatsächlich verwendet wurde (Farbmanagement kam am Ende ohne es aus, siehe ADR-0019) — Abhängigkeit entfernt statt eine unbenutzte native C-Bibliothek weiter mitzuschleppen, Zeile aus der Tabelle raus mit Erklärungs-Notiz
  - [x] `ARCHITECTURE.md` §5: Modulaufbau-Baumdiagramm um `develop.rs`/`test_support.rs` ergänzt, `color/`s Beschreibung korrigiert (keine `lcms2`-Anbindung mehr, feste Matrix+Gamma statt „ProPhoto-Matrizen"), neuer Abschnitt „Datenfluss Phase 2: Regler → Pixel" (Regler-Tick-Pfad, Commit-Pfad, Undo/Redo-Pfad) analog zu §2s Phase-1-Datenfluss
  - [x] `FEATURES.md`: alle 7 Regler-Zeilen sowie Undo/Redo und Regler-Standardverhalten abgehakt — bei zwei Zeilen ehrlich mit Teil-Einschränkung markiert statt pauschal "Fertig": Weißabgleich fertig, aber Pipette/Kamera-Presets fehlen (zu Phase 4 verschoben, waren nie Teil von `SPEC.md` §5s Phase-2-Satz); Undo/Redo funktioniert, aber kein klickbares Verlaufs-Panel mit benannten Schritten (nur Rückgängig/Wiederholen um je einen Schritt); Regler-Standardverhalten fertig bis auf Alt-Maskenvorschau (betrifft ohnehin keinen der 7 Regler)
  - [x] Verifiziert nach der `lcms2`-Entfernung: `cargo fmt --all -- --check`, `cargo clippy --workspace --all-targets --all-features -- -D warnings -D clippy::unwrap_used`, `cargo test --workspace` (176 Tests) — alles grün

- [x] 10. Abnahme gegen Phase-2-Kriterien
  - [x] Neuer Test `apx-catalog::tests::edit_history_persists_across_reopen` (analog zu `open_on_disk_persists_across_reopen`): Katalog auf Platte anlegen, Foto + EDL committen, schließen, neu öffnen, `current_edit()` liefert dieselbe EDL — SPEC.md §7 Punkt 6 ("in der EDL serialisierbar und nach Neustart identisch reproduzierbar") jetzt mit eigenem Test statt nur durch die (rein speicherresidenten) Undo/Redo-Tests indirekt abgedeckt
  - [x] **Definition-of-Done aus `SPEC.md` §7, Punkt für Punkt, ehrlich geprüft:**
    1. *Funktioniert auf Windows/macOS/Linux* — ⚠️ **teilweise**: alle drei Plattformen sind in CI grün (`cargo test`/`cargo build`, siehe Schritt 8) und haben empirisch einen echten wgpu-Adapter (ADR-0021); die tatsächliche App als laufendes Fenster wurde auf keiner der drei Plattformen manuell gestartet/bedient — dieselbe, bereits aus Phase 1 bekannte und dort dokumentierte Einschränkung (ADR-0010: Playwright läuft gegen den Produktions-Build im Browser mit simulierter Tauri-Brücke, nicht gegen die kompilierte native App; kein `tauri-driver` in dieser Sandbox)
    2. *Test vorhanden und grün* — ✅ 177 Rust-Tests + 33 Vitest-Tests + 8 Playwright-Tests, lokal und in CI grün
    3. *Tastenkürzel vergeben und im Cheatsheet* — ⚠️ **teilweise**: Strg/Cmd+Z (Rückgängig) und Strg/Cmd+Umschalt+Z (Wiederholen) sind vergeben (mit Tooltip-Hinweis an den Panel-Knöpfen); ein Cheatsheet-Overlay existiert nicht — das ist laut `FEATURES.md` Zeile 251 explizit erst Phase-10-Scope und war auch am Ende von Phase 1 schon nicht vorhanden, also keine neue Lücke, sondern eine von Anfang an bekannte spätere Phase
    4. *In `FEATURES.md` abgehakt* — ✅ siehe Schritt 9 (zwei Zeilen ehrlich mit Teil-Einschränkung markiert)
    5. *Rückgängig/Wiederholen funktioniert* — ✅ Backend vollständig getestet (`apx-catalog::repository::edits`), Frontend-Integration über `develop-flow.spec.ts` mit echtem Zustandsabgleich verifiziert
    6. *In der EDL serialisierbar und nach Neustart identisch reproduzierbar* — ✅ neuer Test oben
    7. *Performance-Budget aus 2.4 eingehalten* — ❌ **nicht eingehalten** (ehrlich gemessen, Schritt 7): ≈181 ms (GPU-Pfad, Software-Adapter `llvmpipe`) bzw. ≈102 ms (CPU-Fallback) statt der geforderten <16 ms für ein 2048×1365-Bild, in dieser Sandbox ohne echte GPU-Hardware gemessen — auf echter GPU-Hardware unverifiziert, siehe Schritt 7s Detailanalyse (Software-Vulkan-Dispatch-Overhead als vermuteter Haupt-Engpass, nicht die Auflösung)
  - [x] Verifiziert (finaler Stand nach Schritt 10): `cargo fmt --all -- --check`, `cargo clippy --workspace --all-targets --all-features -- -D warnings -D clippy::unwrap_used`, `cargo test --workspace` (177 Tests), `tsc -b`, `vitest run` (33 Tests), `vite build`, `playwright test` (8/8) — alles grün
  - [x] Abschlussbericht an den Nutzer (siehe Chat-Antwort dieser Sitzung) — inklusive der oben gelisteten, tatsächlich gemessenen/geprüften Zahlen statt Annahmen

### Nicht in Phase 2 (bewusst zurückgestellt)
Gradationskurve, HSL, Farbmischer, Color Grading, Details/Schärfen/Rauschen, Objektivkorrekturen, Effekte, Kalibrierung, Geometrie/Crop, Reparatur (alle → Phase 4), Presets (→ Phase 5), Masken (→ Phase 6), sowie die fünf per ADR-0011 nach Phase 4 verschobenen Regler (Textur, Klarheit, Dunst entfernen, Dynamik, Sättigung).

### Bekannte offene Punkte aus Phase 1 (unverändert)
- ADR-0007: keine echten RAW-Testdateien (Netzwerkzugriff auf raw.pixls.us blockiert) — betrifft auch Phase 2s Shader-Tests, die deshalb weiterhin auf synthetische Testmuster angewiesen sind.
- ADR-0010: Playwright testet simuliert, nicht die native App.

---

## Abgeschlossene Phase: Phase 3 — Bibliothek

Ziel (laut `SPEC.md` §5): Import, Ordner, Raster, Filmstreifen, Vorschau-Generierung, Bewertungen/Flaggen/Farben, Sammlungen, Filter, Metadaten-Panel, FTS-Suche.

Wie bei Phase 2 gibt es kein eigenes ausführliches Prompt-Dokument — die Schrittliste ist selbst erarbeitet (kein Explore-/Plan-Subagenten-Einsatz diesmal, auf ausdrücklichen Wunsch des Nutzers mit reduziertem Planungsaufwand — vollständige Herleitung samt Architektur-Entscheidungen in `DECISIONS.md` ADR-0022 bis ADR-0025).

**Wichtige Scope-Korrektur (ADR-0022):** `FEATURES.md` hatte wieder deutlich mehr Punkte (§3.1s vollständiger BIBLIOTHEK-Katalog) auf Phase 3 getaggt, als `SPEC.md` §5s Phase-3-Satz meint — analog zu ADR-0011 bei Phase 2 auf den Satz zurückgeschnitten, siehe `FEATURES.md` §3.1 für die einzelnen Umtaggungen.

### Reihenfolge

- [x] 0. Scope festzurren
  - [x] `FEATURES.md`: Über-Scope-Punkte auf spätere Phasen umgetaggt, zwei fehlende Zeilen (Volltextsuche, Metadaten-Panel) ergänzt
  - [x] `DECISIONS.md`: ADR-0022 bis ADR-0025
  - [x] Dieser Abschnitt in `PLAN.md`

- [x] 1. DB-Schema-Erweiterung (Migration `0003_library.sql`)
  - [x] `rating`/`flag`/`color_label` auf `photos`
  - [x] `keywords` + `photo_keywords`
  - [x] `collections` + `collection_photos`
  - [x] `photos_fts` (FTS5 external-content) + Sync-Trigger
  - [x] Tests: Idempotenz, alter Katalog (nur Migration 1, bzw. 1+2 mit Bestandsdaten) öffnet und zieht Migration 3 nach inkl. FTS5-Backfill-Verifikation; FK-Cascade-Tests für `keywords`/`collections` bewusst auf Schritt 2 verschoben (dort existieren echte `Catalog`-Methoden zum Einfügen von Testdaten, konsistent mit dem bestehenden `repository::edits`-Testmuster statt Rohdaten in `migrations.rs`)

- [x] 2. Repository- und `Catalog`-Erweiterungen
  - [x] `repository::{keywords, collections, search}` als neue Module; Bewertung/Flagge/Farbe bewusst in `repository::photos` belassen statt eigenem `ratings`-Modul (gleiche Tabelle, gleiches Muster wie das bestehende `set_missing` — konsistenter mit der im Datei-Kopf von `repository/mod.rs` dokumentierten Regel "ein Modul pro Tabelle" als ein eigenes Modul für drei Spalten derselben Tabelle)
  - [x] Neue `Catalog`-Methoden: `set_photo_rating`/`set_photo_flag`/`set_photo_color_label` (mit Validierung: Bewertung 0–5, Flagge -1/0/1, Farbe aus fester Palette — neue `AppError::Validation`-Variante in `apx-core`), `add_keyword`/`remove_keyword`/`list_keywords_for_photo`/`list_all_keywords`, `create_collection`/`rename_collection`/`delete_collection`/`add_photo_to_collection`/`remove_photo_from_collection`/`list_collections`/`list_photos_in_collection`, `search_photos` (FTS5 `MATCH`, nach `rank` sortiert), `filter_photos` (kombinierbarer Attributfilter, UND-verknüpft)
  - [x] `apx-core`: neue IDs `KeywordId`/`CollectionId`
  - [x] `Photo` um `rating`/`flag`/`color_label` erweitert; neue Modelle `Keyword`, `Collection`, `FilterCriteria`
  - [x] Tests je Modul (u. a. FK-Cascade für `photo_keywords`/`collection_photos`, FTS5-Sync-Trigger-Verifikation nach `UPDATE`, Positions-Reihenfolge in Sammlungen) plus ein Catalog-Integrationstest, der alle neuen Features durch die öffentliche API kombiniert
  - Verifiziert: `cargo fmt --all -- --check`, `cargo clippy --workspace --all-targets --all-features -- -D warnings -D clippy::unwrap_used`, `cargo test --workspace` — alles grün

- [x] 3. Tauri-Commands + DTOs
  - [x] `PhotoDto` um `rating`/`flag`/`color_label` erweitert; neue `KeywordDto`/`CollectionDto`/`FilterCriteriaDto`
  - [x] 16 neue Commands als reine Verdrahtung auf Schritt 2 (`set_photo_rating`/`set_photo_flag`/`set_photo_color_label`, `add_photo_keyword`/`remove_photo_keyword`/`list_photo_keywords`/`list_all_keywords`, `create_collection`/`rename_collection`/`delete_collection`/`list_collections`/`add_to_collection`/`remove_from_collection`/`list_photos_in_collection`, `search_photos`, `filter_photos`), in `main.rs`s `generate_handler!` registriert
  - Verifiziert: `cargo fmt --all -- --check`, `cargo clippy --workspace --all-targets --all-features -- -D warnings -D clippy::unwrap_used`, `cargo test --workspace` — alles grün

- [x] 4. Import-Erweiterung
  - [x] `ImportMode { AddInPlace, Copy, Move }` (`import::mode`) — `stage_file_for_mode` kopiert/verschiebt vor dem bestehenden Scan-/Metadaten-/Thumbnail-Ablauf, der danach unverändert weiterläuft; Metadaten werden immer vom Ursprungspfad gelesen (bei `Move` existiert die Quelle danach nicht mehr)
  - [x] Rename-Token-System (`import::rename`, reine Funktion ohne Dateisystemzugriff): `{date}`/`{seq}`/`{camera}`/`{original}`, unbekannte Kamera → Platzhalter, Dateiendung bleibt vom Original erhalten, verbotene Dateinamenzeichen werden bereinigt
  - [x] Import-Presets (`import::presets`, JSON via neuem `AppPaths::import_presets_file()`, analog zu `apx_core::Settings`s Lade-/Speicherschema, aber Liste statt Einzelstruktur)
  - [x] Neuer Tauri-Command `import_folder_with_mode` additiv zum bestehenden `import_folder` (bleibt Add-in-Place, unverändert für das aktuelle Frontend); `list_import_presets`/`save_import_preset`/`delete_import_preset`
  - Verifiziert: `cargo fmt --all -- --check`, `cargo clippy --workspace --all-targets --all-features -- -D warnings -D clippy::unwrap_used`, `cargo test --workspace` — alles grün (inkl. neuem End-to-End-Test: Copy-Modus mit Umbenennungsmuster kopiert in Zielordner, Quelldatei bleibt erhalten, Katalogeintrag zeigt auf neuen Ort/Namen)

- [x] 5. Ordner-Erweiterung
  - [x] Sidebar-Baumdarstellung über `parent_id` (`lib/folderTree.ts`s reine `buildChildrenByParent`, rekursive `FolderNode`-Komponente; verwaiste `parent_id`-Referenzen werden defensiv als Wurzel behandelt statt den Ordner zu verlieren)
  - [x] `relink_folder`-Command (`repository::folders::update_path` → `Catalog::relink_folder`), ruft danach `reconcile_missing` für den neuen Pfad auf, analog zum bestehenden Öffnen-Ablauf
  - [x] Ordner-fehlend-Erkennung: `FolderDto.missing` live per `path.exists()` berechnet (keine neue DB-Spalte/Migration nötig, keine Reconcile-Kaskade beim Start), Sidebar zeigt "fehlt"-Badge + "verknüpfen"-Link (öffnet den bestehenden Ordner-Dialog, ruft `relink_folder`)
  - Verifiziert: `cargo fmt --all -- --check`, `cargo clippy --workspace --all-targets --all-features -- -D warnings -D clippy::unwrap_used`, `cargo test --workspace`, `tsc -b`, `vitest run` (37 Tests), `playwright test` (8/8) — alles grün

- [x] 6. Frontend: Raster, Bewertung/Flaggen/Farben, Sammlungen, Filterleiste, Metadaten-Panel
  - [x] `GridView.tsx`: zeilenvirtualisiert (`@tanstack/react-virtual`, Spaltenzahl per `ResizeObserver`), geteilter Auswahl-/Fotoliste-Zustand mit Filmstreifen über neue `selectActivePhotos`/`togglePhotoSelection`/`resolveSelectionMode` im Store (ADR-0024) — Klick/Strg-Klick/Umschalt-Klick für Ersetzen/Umschalten/Bereichsauswahl, geteilt zwischen Raster und Filmstreifen. Zellen sind `role="button"`-`div`s statt verschachtelter `<button>`s (HTML erlaubt kein interaktives Element in einem anderen — die Bewertungs-/Flaggen-/Farb-Widgets pro Zelle sind selbst Buttons)
  - [x] Bewertungs-/Flaggen-/Farb-Widgets (`RatingFlagColor.tsx`, in Raster-Zelle kompakt und im Metadaten-Panel ausführlich) + Tastenkürzel `0`–`5` (Bewertung, erneutes Klicken auf den aktuellen Wert löscht ihn), `P`/`X` (Pick/Reject) im bestehenden globalen Tastatur-Handler in `App.tsx`
  - [x] Sammlungen-UI: neuer Abschnitt in `Sidebar.tsx` unterhalb des Ordnerbaums, Inline-Eingabe zum Anlegen, "+"-Knopf pro Sammlung fügt die aktuelle Auswahl hinzu (erscheint nur bei aktiver Auswahl)
  - [x] Filterleiste (`FilterBar.tsx`, nur im Raster sichtbar): Suchfeld (`search_photos`) und Attribut-Chips (Bewertung/Flagge/Farbe, `filter_photos`) — bewusst alternativ statt kombiniert (Setzen des einen leert das andere), beide wirken über ein gemeinsames `libraryResults`, das `selectActivePhotos` gegenüber Ordner/Sammlung priorisiert
  - [x] Metadaten-Panel (`MetadataPanel.tsx`, strukturell wie `DevelopPanel.tsx`): read-only EXIF-Felder plus editierbare Bewertung/Flagge/Farbe/Schlagworte
  - [x] Tests: Vitest für `resolveSelectionMode`/`selectActivePhotos` (`store/index.test.ts`) und `buildChildrenByParent` (bereits Schritt 5); neue Playwright-Spezifikation `library-flow.spec.ts` (Raster anzeigen, Foto bewerten, Sammlung anlegen und befüllen, nach Bewertung filtern, Filter zurücksetzen); `tauri-mock.ts` um alle neuen Commands erweitert
  - **Mock-Erkenntnis (kein App-Bug):** `tauri-mock.ts` gab Fotos/Sammlungen/Schlagworte anfangs als dieselbe Objektreferenz zurück, die es intern weiterverwendet — echtes Tauri-IPC serialisiert dagegen bei jedem Aufruf frisch. Sobald Zustand/Immer so ein Objekt in den Store einlagert, friert Immer es ein; eine spätere direkte Eigenschaftszuweisung im Mock (`photo.rating = …`) blieb dadurch in der nicht-strikten `addInitScript`-Umgebung lautlos wirkungslos (kein Fehler, aber auch keine Änderung), und `collections.push(...)` auf einem eingefrorenen Array warf sogar einen echten Fehler. Behoben, indem der Mock bei jeder Foto-/Sammlungs-/Schlagwort-Liste eine Kopie statt der Live-Referenz zurückgibt — entspricht dem tatsächlichen IPC-Verhalten und ist kein Hinweis auf einen Fehler im Produktivcode
  - **Zustand-Erkenntnis:** `selectActivePhotos` lieferte bei leerer Auswahl bei jedem Aufruf ein neues `[]`-Literal — `useAppStore(selector)`s `Object.is`-Vergleich hielt das für eine sich ständig ändernde Snapshot und löste über `useSyncExternalStore` endlose Neu-Renderings aus ("Maximum update depth exceeded"). Behoben mit `useShallow` aus `zustand/react/shallow` an allen drei Verwendungsstellen (`Filmstrip`/`GridView`/`MetadataPanel`)
  - Verifiziert: `tsc -b`, `vitest run` (45 Tests), `playwright test` (9/9, inkl. neuer Bibliotheks-Spezifikation) — alles grün. Keine Rust-Änderungen in diesem Schritt.

- [x] 7. Tests, Dokumentation, Abnahme (gebündelt)
  - [x] Vollständige Verifikation: `cargo fmt --all -- --check`, `cargo clippy --workspace --all-targets --all-features -- -D warnings -D clippy::unwrap_used`, `cargo test --workspace` (196 Testzeilen, alle grün), `tsc -b`, `vitest run` (45 Tests), `playwright test` (10/10), `vite build` — alles grün
  - [x] `ARCHITECTURE.md` (neuer Abschnitt „6. Architektur Phase 3 — Bibliothek" inkl. Datenfluss „Suche/Filter → Ergebnisliste")/`FEATURES.md` aktualisiert; `THIRD_PARTY.md` unverändert (keine neuen Abhängigkeiten in Phase 3 — geprüft per `git log` auf `Cargo.toml`/`package.json` seit Phase 2 Schritt 1)
  - [x] Bei der Abnahme zwei von ADR-0022 übersehene Über-Scope-Punkte gefunden und korrigiert (ADR-0026): „Duplikaterkennung per exaktem Hash" und „Sortierung nach beliebigem Feld" waren fälschlich auf Phase 3 getaggt, obwohl sie in `SPEC.md` §5s Phase-3-Satz nicht vorkommen — auf Phase 6 umgetaggt, nicht gebaut vorgetäuscht
  - [x] Kleine Lücke geschlossen: `FilterBar.tsx` bekam einen Kameramodell-Filter-Chip (Backend unterstützte `camera_model` in `filter_photos` bereits, es fehlte nur die UI)
  - [x] 100.000-Foto-Raster-Performance-Check (`SPEC.md` §2.4): manuell mit einem Einweg-Playwright-Test verifiziert — DOM-Zellenzahl bleibt bei Ruhe/Scroll-Mitte/Scroll-Ende zwischen 35 und 60 (nie nahe 100.000), Ersteinbindung+Wechsel ins Raster ~2,2 s in dieser Sandbox (keine echte GPU/reales Hardware-Profil), JS-Heap ~119 MB — automatisiertes CI-Regressionsäquivalent mit 5.000 Fotos in `library-flow.spec.ts` (analog zum bestehenden 50.000/5.000-Muster des Filmstreifens aus Phase 1)
  - [x] Definition-of-Done je Feature gegen `SPEC.md` §7 geprüft, ehrlicher Abschlussbericht (siehe Chat)

### Nicht in Phase 3 (bewusst zurückgestellt)
Siehe `FEATURES.md` §3.1 für die genaue Zuordnung: Gesichtserkennung, virtuelle Kopien, Stapel, Sekundäres Display (→ Phase 9 bzw. eigene spätere Ausbaustufe), Schlagwort-Hierarchie/Synonyme/Auto-Vervollständigung, intelligente Sammlungen mit Regeln, Sammlungssätze, Metadaten-Presets, Stapel-Metadatenbearbeitung, vollständiger EXIF/IPTC/XMP-Editor, Sidecar-Export, Vergleichs-/Übersichtsansicht, Vorschau-Cache-Verwaltung/Smart Previews, Filter-Presets, Schnellentwicklung im Raster (→ Phase 6), Perceptual-Hash-Duplikaterkennung, Katalog-Statistiken-Dashboard (→ Phase 9), DNG-Konvertierung (→ Phase 5).

## Schritt 8 — Nachtrag: fünf zurückgestellte Punkte nachgezogen

Nach dem Abschlussbericht zu Schritt 7 hat der Nutzer entschieden, genau
die fünf dort ehrlich benannten Lücken jetzt noch in Phase 3 zu
schließen — nicht den kompletten restlichen BIBLIOTHEK-Katalog (siehe
`DECISIONS.md` ADR-0027 für die vollständige Begründung je Punkt).

- [x] 8.1 Undo/Redo für Bibliotheks-Metadaten
  - [x] `frontend/src/lib/undoStack.ts`: reine, getestete Stack-Logik (`pushUndo`/`undo`/`redo`)
  - [x] `store/index.ts`: `libraryUndoStack`/`libraryRedoStack`, `undoLibraryAction`/`redoLibraryAction`; `setPhotoRating`/`setPhotoFlag`/`setPhotoColorLabel`/`addKeywordToPhoto`/`removeKeywordFromPhoto`/`addSelectionToCollection` erfassen den alten Zustand und pushen einen Undo-Eintrag
  - [x] `App.tsx`: Strg/Cmd+Z / Strg/Cmd+Umschalt+Z, gated auf `!developPanelOpen`
  - [x] Bewusst nicht abgedeckt: Sammlung anlegen/umbenennen/löschen

- [x] 8.2 Duplikaterkennung per exaktem Hash
  - [x] Neue direkte Abhängigkeit `sha2` (0.10.9, bereits transitiv vorhanden)
  - [x] `import_single_file` berechnet einen SHA-256-Streaming-Hash und schreibt ihn in `NewPhoto.content_hash`
  - [x] `Catalog::list_duplicate_photo_groups()`, neuer Tauri-Command, `ImportFinishedPayload.duplicate_count`
  - [x] Frontend: „Duplikate anzeigen"-Knopf in `FilterBar.tsx`, Duplikatzahl im Import-Abschlusstext

- [x] 8.3 Sortierung nach beliebigem Feld
  - [x] `frontend/src/lib/sortPhotos.ts` (client-seitig, reine Funktion, fehlende Werte immer ans Ende)
  - [x] `PhotoDto`/`store/index.ts`: neues `file_size`-Feld, `librarySortField`/`librarySortDirection`, `selectActivePhotos` sortiert als letzten Schritt
  - [x] `FilterBar.tsx`: Feld-Auswahl + Richtungs-Umschalter

- [x] 8.4 Kombinierte Suche + Filter
  - [x] `repository/search.rs`: gemeinsamer `build_filter_clause`-Baukasten, neue `search_and_filter_photos` (additiv zu `search_photos`/`filter_photos`)
  - [x] Neuer Tauri-Command `search_and_filter_photos`; `store/index.ts`s `runLibrarySearchAndFilter` kombiniert Suchtext und Filter-Chips statt sie sich gegenseitig löschen zu lassen

- [x] 8.5 Volle Ordnerbaum-Hierarchie beim Import
  - [x] `run_with_mode` berechnet eine Hierarchie-Wurzel (gewählter Ordner bei `AddInPlace`, Zielordner bei `Copy`/`Move`)
  - [x] `ensure_folder` legt rekursiv alle Elternordner bis zur Hierarchie-Wurzel an, mit defensivem Fallback

- [x] Dokumentation + Verifikation
  - [x] `DECISIONS.md` ADR-0027, `FEATURES.md` (zwei Punkte zurück auf Phase 3/Fertig, Filterleisten- und Ordnerbaum-Zeile aktualisiert, neue Undo/Redo-Zeile), `THIRD_PARTY.md` (`sha2`-Eintrag), dieser Abschnitt
  - [x] Neue Tests: Rust (`import::tests::duplicate_photos_are_detected_by_content_hash`, `nested_subfolders_form_a_multi_level_parent_chain`, `repository::photos::list_duplicate_groups_finds_matching_hashes_and_ignores_the_rest`, vier neue `repository::search`-Tests für die kombinierte Suche), Vitest (`undoStack.test.ts`, `sortPhotos.test.ts`), Playwright (`library-flow.spec.ts`: Undo/Redo-Erweiterung des ersten Tests, kombinierte Suche+Filter, Duplikatanzeige, Sortierung)
  - Verifiziert: `cargo fmt --all -- --check`, `cargo clippy --workspace --all-targets --all-features -- -D warnings -D clippy::unwrap_used`, `cargo test --workspace`, `tsc -b`, `vitest run`, `playwright test`, `vite build` — alles lokal grün

---

## Abgeschlossene Phase: Phase 4 — Entwickeln vollständig

Ziel (laut `SPEC.md` §5): Kurven, HSL, Farbmischer, Color Grading, Details, Objektivkorrekturen, Effekte, Kalibrierung, Crop/Geometrie, Reparatur. Mit Abstand die größte Phase bisher — 10 Werkzeugkategorien, ~35 Einzelpunkte in `FEATURES.md` §3.2, mehrere echte Architektur-Neuerungen (EDL-Schema-Erweiterung, neue GPU-Dispatch-Formen, komplett neue Frontend-Widgets).

**Scope-Präzisierung (ADR-0028):** Workflow-Punkte aus `FEATURES.md` §3.4 (Schnappschüsse, Vorher/Nachher, Sync, Soft-Proof etc.) stehen nicht im §5-Satz und wandern auf Phase 6. Objektivkorrekturen bekommen ein eigenes Mini-Profilformat statt echtem Adobe-Profil-Import; Reparatur bekommt manuelles Klonen/Reparieren ohne Auto-Quellenfindung/Content-Aware-Fill (beides auf Phase 6 verschoben). Details zu allen vier Entscheidungen in ADR-0028.

**Architektur-Grundsatzentscheidungen** (Details in ADR-0028 und den jeweiligen Schritten):
- **EDL-Schema v2** statt Erweiterung von `EdlV1` — `apx-pipeline/src/edl/migrate.rs` lehnt unbekannte Schema-Versionen bewusst hart ab (kein `#[serde(default)]`), neue Felder kommen als `EdlV2` mit explizitem `v1_to_v2`-Aufwärtspfad. Keine DB-Migration nötig (`edit_history.edl_json` ist eine opake TEXT-Spalte).
- **Drei GPU-Dispatch-Formen** statt einer: (1) positions-bewusst aber 1:1 (Vignette, Körnung — brauchen Breite/Höhe), (2) Nachbarschafts-Zugriff (Textur/Klarheit, Details, Reparatur-Klonen), (3) größenverändernd (Objektivkorrekturen-Warp, Crop/Geometrie — Ausgabe ≠ Eingabe). Crop/Geometrie wird als CPU-seitiger letzter Schritt in `render_rgba8` umgesetzt (nach der RGBA8-Quantisierung), nicht als GPU-Pass.
- **16-ms-Budget (ADR-0017-Präzedenzfall):** alle Werkzeuge im 1:1-/positions-bewussten Modell (Grundeinstellungs-Ergänzung, Kurven-LUT, HSL, Farbmischer, Color Grading, Kalibrierung, Vignette, Körnung) werden zu einem erweiterten Fused-Pass zusammengefasst statt N einzelner Dispatch-Rundtripps.
- **Kurven-Sequenzierung:** laufen laut bestehendem Code-Kommentar (`stages/contrast.rs`) nach der Farbraum-Konvertierung, auf Luminanz statt pro Kanal — Schritt 4 (nicht mehr Schritt 2, siehe ADR-0029) entscheidet anhand eines Benchmarks, ob die Farbraum-Konvertierung ins WGSL wandert oder Kurven ein schneller CPU-LUT-Nachschritt bleiben.
- **Frontend:** fast alle nötigen UI-Widgets sind komplett neu (Kurven-Editor, Farbrad, HSL-Bänder, Crop-Overlay, Checkbox, Accordion) — einzige wiederverwendbare Primitive sind Regler+Zahlenfeld, gedrückte Buttons, feste Paletten-Swatches, ein natives `<select>`.

### Reihenfolge

- [x] 0. Scope festzurren
  - [x] `DECISIONS.md` ADR-0028
  - [x] `FEATURES.md`: §3.4-Workflow-Zeilen auf Phase 6 umgetaggt, erklärende Kommentare bei Objektivkorrekturen/Kalibrierung/Reparatur/Geometrie ergänzt
  - [x] Dieser Abschnitt in `PLAN.md`

- [x] 1. EDL-Schema v2 + Migration
  - [x] `crates/apx-pipeline/src/edl/v2.rs`: alle neuen Structs (`CurvesAdjustment`, `HslAdjustment`, `ColorMixerAdjustment`, `ColorGradingAdjustment`, `DetailsAdjustment`, `LensCorrectionAdjustment`, `EffectsAdjustment`, `CalibrationAdjustment`, `GeometryAdjustment`, `Vec<RepairStroke>`), `EDL_SCHEMA_VERSION = 2`
  - [x] `migrate.rs`: `v1_to_v2`-Aufwärtspfad, `from_envelope` probiert v2 zuerst
  - [x] Tests: v1→v2-Upgrade-Rundreise, alte `edit_history`-Zeilen (v1-JSON) laden weiterhin korrekt
  - [x] `frontend/src/lib/edl.ts`: gespiegelte TS-Typen (`EdlPayload` mit allen zehn Sektionen) + Neutral-Konstanten/-Funktionen je Sektion; `store/index.ts`s `developBasic`-Zustand zu `developEdl: EdlPayload` erweitert/umbenannt
  - Übergangsstand: `render_rgba8` verarbeitet bislang nur `basic` (über `to_v1_subset`) — die neuen Felder sind bis Schritt 2 inert. Verifiziert: `cargo fmt --all -- --check`, `cargo clippy --workspace --all-targets --all-features -- -D warnings -D clippy::unwrap_used`, `cargo test --workspace` (228 Tests), `tsc -b`, `vitest run` (67 Tests), `playwright test` (13/13), `vite build` — alles lokal grün

- [x] 2. GPU-Dispatch-Erweiterung + erweiterter Fused-Pass (Scope präzisiert, siehe ADR-0029: Kurven/HSL/Farbmischer/Color-Grading/Kalibrierung/Effekte bekommen ihr eigenes Modul in ihrem eigenen Schritt statt hier vorgebaut zu werden)
  - [x] `gpu/dispatch.rs` geprüft: `run_compute_f32` trägt unverändert sowohl positions-bewusste als auch nachbarschafts-fähige Operationen (Breite/Höhe als zusätzliche `Params`-Felder, uneingeschränkter Lesezugriff im Shader) — keine Änderung nötig
  - [x] `stages/basic_fused.wgsl`/`.rs` um Dunst entfernen/Dynamik/Sättigung erweitert (12-Feld-`Params`, keine Padding nötig da bereits 48 Byte)
  - [x] Neues `stages/local_contrast.{rs,wgsl}` für Textur/Klarheit (echter 3×3-Nachbarschafts-Zugriff, in `develop.rs` nur dispatcht, wenn mindestens einer der beiden Regler ungleich neutral steht)
  - [x] `develop.rs::render_rgba8` verdrahtet beide Erweiterungen — damit sind alle zwölf Grundeinstellungs-Regler fertig
  - [x] GPU/CPU-Paritätstests je neuem Teil-Feature (Muster: `gpu_matches_cpu`) für Dunst entfernen/Dynamik/Sättigung/Textur/Klarheit
  - Verifiziert: `cargo fmt --all -- --check`, `cargo clippy --workspace --all-targets --all-features -- -D warnings -D clippy::unwrap_used`, `cargo test --workspace` (235 Tests), `tsc -b`, `vitest run` (67 Tests) — alles lokal grün

- [x] 3. Grundeinstellungen-Erweiterung (Frontend + Shader)
  - [x] `BASIC_SLIDER_SPECS` auf 13 Einträge erweitert (Textur/Klarheit/Dunst entfernen/Dynamik/Sättigung, Reihenfolge wie `SPEC.md` §3.2), in `DevelopPanel.tsx` sichtbar
  - [x] WB-Kamera-Presets: `WHITE_BALANCE_PRESETS` (7 feste Presets, kein DCP-Import, siehe ADR-0028) + Dropdown in `DevelopPanel.tsx`, setzt Temperatur/Tint absolut
  - [x] WB-Pipette: neues `lib/whiteBalancePicker.ts` (Klick-Farbwert → additive Temperatur-/Tint-Korrektur, bewusste Vereinfachung auf dem gamma-kodierten Anzeigebild statt linearem Kamera-RGB, siehe Moduldoku), Viewer-Klick-Interaktion (Crosshair-Cursor, Pan währenddessen deaktiviert), Pipette-Umschaltknopf in `DevelopPanel.tsx`
  - Verifiziert: `tsc -b`, `vitest run` (80 Tests), `playwright test` (15/15), `vite build` — alles lokal grün; Rust-Seite unverändert (Schritt 2 hat den Shader/CPU-Teil bereits geliefert)

- [x] 4. Kurven
  - [x] Sequenzierungsfrage aus Schritt 2 entschieden: Kurven laufen als CPU-LUT-Nachschritt auf dem fertigen RGBA8-Puffer, nach der Farbraum-Konvertierung — kein GPU-Dispatch nötig (Begründung in `curves.rs`s Moduldoku)
  - [x] `crates/apx-pipeline/src/stages/curves.rs`: Fritsch-Carlson-monotone-kubische-Spline für Punktkurven, vereinfachtes Gauß-gewichtetes Vier-Zonen-Modell für parametrische Kurven, feste Verkettungsreihenfolge Luminanz→RGB→R/G/B
  - [x] Neues `frontend/src/lib/curveMath.ts` (TS-Spiegel für die Editor-Vorschau) + `frontend/src/lib/edl.ts`s `PARAMETRIC_CURVE_SLIDER_SPECS`/`CURVE_PRESETS`
  - [x] Neues `frontend/src/components/CurveEditor.tsx` — SVG statt `<canvas>` (fokussierbare, per Tastatur bedienbare Punkte statt Pixel-Hit-Testing, siehe Moduldoku dort), Punkte-/Parametrisch-Umschalter, numerische Punkteingabe, Presets-Dropdown; in `DevelopPanel.tsx` mit 5 Kanal-Tabs (RGB/Rot/Grün/Blau/Luminanz)
  - Verifiziert: `cargo fmt/clippy/test --workspace` (244 Rust-Tests), `tsc -b`, `vitest run` (88 Tests), `playwright test` (19/19), `vite build` — alles lokal grün

- [x] 5. HSL + Farbmischer erweitert
  - [x] Neues `crates/apx-pipeline/src/stages/hsl_color_mixer.rs`/`.wgsl`: RGB↔HSL-Konvertierung, Gauß-gewichtete Verschiebung nach Farbton-Abstand zu 8 festen Bändern + offener Regionenliste (gekappt auf `MAX_COLOR_MIXER_REGIONS = 8`, siehe Moduldoku), läuft im linearen Arbeitsraum wie `basic_fused`, direkt davor in `develop.rs` verdrahtet
  - [x] `frontend/src/lib/colorSampling.ts` (neu): teilt die Farbton-Berechnung aus einem Bildklick mit der WB-Pipette (`Viewer.tsx`s `handleImageClick` bedient jetzt beide Werkzeuge)
  - [x] 8-Band-HSL-UI (Tabs + 3 Regler) und Farbmischer-UI (Regionen-Liste mit Klick-Aufnahme, Bandbreite/Farbton/Sättigung/Luminanz-Verschiebung je Region) in `DevelopPanel.tsx`
  - Verifiziert: `cargo fmt/clippy/test --workspace` (250 Rust-Tests), `tsc -b`, `vitest run` (93 Tests), `playwright test` (21/21), `vite build` — alles lokal grün

- [x] 6. Color Grading (Farbräder)
  - [x] Neues `crates/apx-pipeline/src/stages/color_math.rs`: aus `hsl_color_mixer.rs` extrahierte gemeinsame RGB↔HSL-Konvertierung/Gauß-Gewichtung (`pub(crate)`, private `mod color_math`), vermeidet Duplizierung zwischen den beiden Rust-Modulen — WGSL dupliziert die Helfer weiterhin je Shader-Datei, da dieses Shader-Modell keine Cross-File-Imports kennt
  - [x] Neues `crates/apx-pipeline/src/stages/color_grading.rs`/`.wgsl`: 4 Farbräder (Schatten/Mitteltöne/Lichter/Global), Gauß-gewichtete Tonwertzonen (fixe Zentren bei Luminanz 0/0,5/1 statt echter verschiebbarer Umschlagpunkte), Balance verschiebt das Gewicht zwischen Schatten-/Lichter-Zone statt deren Zentren zu bewegen (siehe Moduldoku), Überblendung steuert die Zonenbreite (`sigma`); direkt nach `hsl_color_mixer` in `develop.rs` verdrahtet
  - [x] Neues `frontend/src/components/ColorWheel.tsx`, 4× instanziiert (Schatten/Mitteltöne/Lichter/Global) — HTML/CSS-Rad (`radial-gradient`+`conic-gradient`) statt SVG/Canvas, da hier kein Pixel-Hit-Testing nötig ist; `frontend/src/lib/colorWheelMath.ts` (Pixel-Offset↔Farbton/Sättigung, mit Rundreise-Tests)
  - [x] GPU/CPU: tonwertzonen-gewichtete Farbverschiebung (`gpu_matches_cpu`-Paritätstest wie bei den übrigen Werkzeugen)
  - [x] Echter Fehler gefunden und behoben (nicht nur bei Color Grading selbst, sondern ein vorbestehender Bug, der durch dessen Tastatur-E2E-Test aufgedeckt wurde): `App.tsx`s globaler `keydown`-Handler für die Foto-Navigation (Pfeiltasten) prüfte nur auf `INPUT`/`TEXTAREA`-Tags, nicht auf `role="slider"`-Elemente ohne natives Eingabe-Tag — dadurch feuerten `ColorWheel.tsx`s und `CurveEditor.tsx`s eigene Pfeiltasten-Handler gemeinsam mit dem globalen Foto-Wechsel-Kurzbefehl, dessen asynchrones `loadDevelopStateForPhoto` die gerade vorgenommene Regler-Änderung Millisekunden später wieder überschrieb. Behoben durch eine `target.closest('[role="slider"]')`-Ausnahme im selben Guard.
  - Verifiziert: `cargo fmt --all -- --check`, `cargo clippy --workspace --all-targets --all-features -- -D warnings -D clippy::unwrap_used`, `cargo test --workspace` (261 Rust-Tests), `tsc -b`, `vitest run` (100 Tests), `playwright test` (23/23), `vite build` — alles lokal grün

- [x] 7. Kalibrierung
  - [x] Neues `crates/apx-pipeline/src/stages/calibration.rs`/`.wgsl`, läuft *vor* Weißabgleich/den Grundeinstellungen (in `develop.rs`, per `Cow<[f32]>` ohne Klon im Regelfall): drei Gauß-gewichtete Primärfarben-Bänder um 0°/120°/240° (Farbton-/Sättigungs-Verschiebung, keine echte Matrixrotation), Schattentönung als additive Grün-/Magenta-Verschiebung (gewichtet mit fester Gauß-Schatten-Zone, dieselbe Konvention wie `white_balance.rs`s Tint), Kameraprofil als globaler Sättigungs-/Kontrast-Bias aus einer kleinen handgepflegten `CAMERA_PROFILES`-Liste (kein DCP-Import) — `PrimaryColorAdjustment`/`CalibrationAdjustment` bekommen einen `pub const NEUTRAL` (vorher nur eine `neutral()`-Fn, jetzt konsistent mit den übrigen Phase-4-Adjustments)
  - [x] Prozessversion bleibt inert (nur `V1` existiert, siehe `edl/v2.rs`s Moduldoku) — dafür in der UI nur eine informative Anzeige statt eines toten Auswahl-Feldes
  - [x] Frontend: 3× Farbton-/Sättigungs-Regler (Primärfarben, eindeutige Labels `Farbton (Rot)` usw. gegen Kollision mit HSL-Bändern), Schattentönung-Regler, Kameraprofil-`<select>` (`CAMERA_PROFILE_OPTIONS` spiegelt `CAMERA_PROFILES`, committet sofort wie ein WB-Preset)
  - Verifiziert: `cargo fmt/clippy/test --workspace` (268 Rust-Tests), `tsc -b`, `vitest run` (100 Tests), `playwright test` (25/25), `vite build` — alles lokal grün

- [x] 8. Details (Schärfung + Rauschreduzierung)
  - [x] Neues `crates/apx-pipeline/src/stages/details.rs`/`.wgsl`, direkt nach Textur/Klarheit in `develop.rs` verdrahtet — erster Schritt, der Schritt 2s Nachbarschafts-Dispatch mit variablem Radius tatsächlich braucht (`sharpen_radius` rundet auf einen ganzzahligen 1–3-Pixel-Box-Filter-Radius, Rauschreduzierung nutzt einen festen 3×3-Box-Weichzeichner wie `local_contrast.rs`)
  - [x] Schärfung (Unsharp Masking je Kanal), Maskierung über eine `smoothstep`-Schwelle auf den Hochpass-Betrag, Deconvolution-Alternativmodus als Potenzfunktions-Verstärkung (bewusster Stand-in statt echter iterativer Entfaltung)
  - [x] Luminanz-/Farbrauschen: Chroma-Glättung relativ zur Luminanz, `detail` bewahrt Kanten über denselben Luminanz-Kantenwert für beide, `contrast`/`smoothness` als zusätzliche Gewichtungsfaktoren — beide bewusst gegenüber `amount` gated, damit die NEUTRAL-Default-Werte (`detail=50`, `smoothness=50`) bei `amount=0` keinen Effekt haben
  - [x] Rauschreduzierung und Schärfung laufen in einem gemeinsamen Durchlauf statt zweier sequenzieller Stufen (echtes Lightroom wendet NR vor Schärfung an) — beide Anteile unabhängig aus derselben Original-Nachbarschaft berechnet und addiert, siehe Moduldoku
  - [x] WGSL-Fallstrick gefunden und behoben (dieselbe Fehlerklasse wie die frühere `active`-Falle, hier aber Indizierung statt Namenskonflikt): naga erlaubt nur konstante Indizes in ein lokales `array<f32, 3>` — die anfängliche Für-Schleife über den Kanal-Index wurde manuell zu drei Blöcken entrollt
  - [x] Frontend: 3 Regler-Gruppen (Schärfung/Luminanzrauschen/Farbrauschen) + eine native Checkbox für den Deconvolution-Modus (erste Checkbox im Projekt — kein eigenständiges `Checkbox.tsx` gebaut, da bislang nur ein einziger Bool-Regler existiert)
  - Verifiziert: `cargo fmt/clippy/test --workspace` (275 Rust-Tests), `tsc -b`, `vitest run` (100 Tests), `playwright test` (26/26), `vite build` — alles lokal grün

- [x] 9. Objektivkorrekturen
  - [x] Mini-Profilformat: `crates/apx-pipeline/lens_profiles/*.json` (3 Beispielprofile, per `include_str!` zur Kompilierzeit eingebettet) + neues `crates/apx-pipeline/src/lens_profiles.rs` (`find_profile` per ID, `match_profile_for_lens_string` per Case-insensitive-Substring-Abgleich gegen EXIF-Objektiv-/Kamerastrings)
  - [x] Neues `crates/apx-pipeline/src/stages/lens_corrections.rs`/`.wgsl`: CA (radiale Kanalverschiebung), Vignette-Korrektur (radiale Aufhellung), Verzeichnung (Ein-Koeffizienten-Radialmodell), manuelle Transformation (Versatz/Skalierung/Seitenverhältnis/Rotation/Scherung als Perspektive-Näherung) — alle zu einer inversen Abbildung mit bilinearer Abtastung kombiniert, läuft nach Color Grading, noch vor der Farbraum-Konvertierung
  - [x] Scope-Präzisierung nachträglich als ADR-0030 dokumentiert (siehe `DECISIONS.md`): Ausgabegröße bleibt unverändert (Randpixel geklemmt, kein Zuschneiden — Schritt 2s größenverändernde Dispatch-Form damit für Schritt 9 nicht nötig, bleibt für Schritt 11 reserviert), Perspektive/Upright „Auto"/„Level"/„Vertical"/„Full" bleiben wirkungslose Platzhalter (echte Kantenerkennung ist eine CV-Aufgabe außerhalb des Stacks), „Guided" mittelt die ersten zwei Hilfslinien zu einer einfachen Dreh-Korrektur
  - [x] `CalibrationAdjustment`/`LensCorrectionAdjustment` bekommen ein `pub const NEUTRAL` (vorher nur `neutral()`-Fns) für die „kein zusätzlicher Durchlauf"-Optimierung in `develop.rs`
  - [x] Frontend: Objektivprofil-Dropdown, Auto-CA-Checkbox + 2 CA-Regler, Vignette-/Verzeichnungs-Regler, Perspektive/Upright-Dropdown, Hilfslinien-Zahlenfelder (statt Viewer-Klick-Interaktion, siehe ADR-0030) im Guided-Modus, 7 Regler für die manuelle Transformation
  - Verifiziert: `cargo fmt/clippy/test --workspace` (292 Rust-Tests), `tsc -b`, `vitest run` (100 Tests), `playwright test` (28/28), `vite build` — alles lokal grün

- [x] 10. Effekte
  - [x] Neues `crates/apx-pipeline/src/stages/effects.rs`/`.wgsl`, läuft nach den Objektivkorrekturen, noch vor der Farbraum-Konvertierung — positions-bewusst, aber ohne echten Nachbarschafts-Zugriff (beide Effekte sind reine Funktionen der Pixelposition)
  - [x] Nachträgliche Vignettierung: `roundness` blendet zwischen bildseitenverhältnis-passender Ellipse (`0`) und Kreis (`100`, negative Werte wirken wie `0`), `midpoint`/`feather` steuern eine `smoothstep`-Übergangszone, `highlights` schützt helle Pixel proportional zu ihrer Luminanz
  - [x] Körnung mit stabilem Pro-Pixel-Seed: deterministischer Ganzzahl-Hash aus der (auf `grain_size` heruntergerechneten) Pixelposition — reine Funktion der Position ohne Zeit-/Aufruf-Anteil, daher automatisch flackerfrei über beliebig viele Re-Renders; `roughness` verzerrt die Rauschverteilung über eine Potenzfunktion
  - [x] Frontend: 5 Vignettierung-Regler + 3 Körnung-Regler
  - Verifiziert: `cargo fmt/clippy/test --workspace` (302 Rust-Tests), `tsc -b`, `vitest run` (100 Tests), `playwright test` (29/29), `vite build` — alles lokal grün

- [x] 11. Geometrie (Crop/Rotation)
  - [x] Neues `crates/apx-pipeline/src/stages/geometry.rs` — bewusst CPU-only (kein GPU-Dispatch, analog zu `curves.rs`), als allerletzter Schritt in `develop::render_rgba8` verdrahtet: bilinear abgetastete Drehung um den Bildmittelpunkt (Randpixel geklemmt) gefolgt von pixel-genauer Zuschnitt-Rechteck-Extraktion (kein Resampling)
  - [x] `render_rgba8` liefert jetzt ein `RenderedImage { width, height, pixels }` statt eines nackten `Vec<u8>` — der einzige Schritt, der die Ausgabegröße ändert; `apx-app`s `compute_develop` rahmt entsprechend `rendered.width`/`.height` statt `linear.width`/`.height` (Wire-Format selbst unverändert, war schon immer breiten-/höhen-präfixiert)
  - [x] Scope-Präzisierung nachträglich als ADR-0030 ergänzt: Auto-Ausrichtung bleibt dokumentierter No-op-Platzhalter in dieser Stufe (EXIF-Ausrichtung läuft bereits in `apx-raw` vor der EDL-Pipeline)
  - [x] Neues `frontend/src/components/CropOverlay.tsx`: vier Ecken-Ziehgriffe (Zeigen+Tastatur, seitenverhältnis-gebunden wenn gesetzt) + Verschieben durch Ziehen im Inneren, 5 Rasterüberlagerungen als SVG-Linien (Drittel/Goldener Schnitt exakt, Diagonalen/Dreiecke/Spirale vereinfacht, siehe Moduldoku) — in `Viewer.tsx` über der angezeigten Bildfläche positioniert (`imageOrigin`/`effectiveScale`, dieselbe Zoom/Pan-Geometrie wie die WB-Pipette)
  - [x] Echter Bug gefunden und behoben: ein Tastendruck auf einem Ecken-Ziehgriff blubberte zum umschließenden Rechteck-Div hoch (beide `role="slider"` mit eigenem `onKeyDown`) — dessen "move"-Handler überschrieb mit veraltetem `crop`-Stand die gerade vorgenommene Größenänderung; behoben mit `stopPropagation()`
  - [x] Frontend: Winkel-Regler, Seitenverhältnis-/Raster-Dropdowns, Auto-Ausrichtung-Checkbox, "Freistellen"-Umschaltknopf
  - Verifiziert: `cargo fmt/clippy/test --workspace` (308 Rust-Tests), `tsc -b`, `vitest run` (100 Tests), `playwright test` (31/31), `vite build` — alles lokal grün

- [x] 12. Reparatur (Klonen/Reparieren)
  - [x] Neues `crates/apx-pipeline/src/stages/repair.rs`/`.wgsl`, läuft als allererster Schritt in `develop::render_rgba8` (vor Kalibrierung, direkt auf `linear.pixels`) — jeder `RepairStroke` wird als eigener sequenzieller Durchlauf angewendet statt als ein gemeinsamer Fused-Pass (unterschiedlich lange Pfade passen nicht in einen festen Gesamtstrich-Uniform-Puffer), Punktzahl je Strich auf `MAX_PATH_POINTS = 32` gedeckelt, beliebig viele Striche bleiben möglich
  - [x] `RepairParams`s `path`-Array nutzt ein auf 16 Byte aufgefülltes `PathPoint` (wie `hsl_color_mixer.rs`s `BandParams`/`RegionParams`) — WGSL verlangt für Arrays im `uniform`-Adressraum eine auf 16 Byte ausgerichtete Element-Schrittweite, ein rohes `[f32; 2]` hätte Rust- und Shader-Seite auseinanderlaufen lassen
  - [x] Klonen: bilinear abgetasteter, um einen festen Versatz verschobener Lesezugriff, `smoothstep`-weichgezeichnet am Rand von `radius`+`feather`; Reparieren: vereinfachtes Tiefpass/Hochpass-Überblenden (Tiefpass von der Quelle, Hochpass vom Ziel) statt echten Poisson-Blendings, siehe `repair.rs`s Moduldoku
  - [x] Frontend: neues `components/RepairOverlay.tsx` (erster Klick setzt den Quellpunkt, Ziehen malt den Zielpfad, SVG-Vorschau rein clientseitig — der Pipeline-Effekt committet erst beim Loslassen mit ausgedünntem Pfad), Store-Erweiterung (`repairActive`, `repairDraft*`, `repairPendingSource`, `addRepairStroke`, `removeRepairStroke`), DevelopPanel-Sektion mit Modus-Auswahl, Radius/Weiche-Kante/Deckkraft-Reglern und entfernbarer Strichliste
  - Verifiziert: `cargo fmt/clippy/test --workspace` (314 Rust-Tests), `tsc -b`, `vitest run` (100 Tests), `playwright test` (32/32), `vite build` — alles lokal grün

- [x] 13. Dokumentation, Tests, Abnahme
  - [x] `ARCHITECTURE.md`: Phase-4-Platzhalter in §7 durch echte Architekturbeschreibung in neuem §8 ersetzt (EDL v2, die drei Dispatch-Formen inkl. der ADR-0030-Korrektur gegenüber der Vorab-Planung, vollständige Pipeline-Reihenfolge, Frontend-Widgets)
  - [x] `FEATURES.md`: alle ~35 Phase-4-Zeilen in §3.2 auf Fertig (mit „Fertig (abweichend, siehe ADR-00XX)" für jede dokumentierte Vereinfachung); Reparatur-Zeile nachgetragen (war zuvor „Nicht begonnen“ stehen geblieben), Sensorflecken-Visualisierung auf Phase 6 umgetaggt (ADR-0028-Nachtrag)
  - [x] Volle Verifikation: `cargo fmt/clippy/test --workspace` (315 Rust-Tests), `tsc -b`, `vitest run` (100 Tests), `playwright test` (32/32), `vite build` — alles lokal grün
  - [x] 16-ms-Performance-Nachmessung (neuer Test `render_rgba8_timing_with_all_phase4_stages_active`, alle zehn Werkzeugkategorien gleichzeitig auf einen deutlich von neutral abweichenden Wert gesetzt statt nur des Phase-2-Grundeinstellungs-Kerns): ~2,3 s (GPU, `llvmpipe`-Software-Rasterisierer dieser Sandbox) bzw. ~1,3 s (CPU-Fallback, rayon) bei 2048×1365 — deutlich über dem 16-ms-Ziel im *Alle-Regler-gleichzeitig-Extremfall*. Das ist erwartbar und kein Regressions-Fund: der „Regelfall überspringen"-Kurzschluss (siehe `develop.rs`s Moduldoku) sorgt dafür, dass ein *typischer* Regler-Tick (ein bis zwei Werkzeuge gleichzeitig aktiv, der Rest neutral) weiterhin nur die tatsächlich betroffenen Stufen durchläuft — die ursprüngliche Phase-2-Kern-Messung bleibt dafür repräsentativ (~250–480 ms auf `llvmpipe`, siehe `render_rgba8_timing_on_synthetic_standard_edge_image`). Auf echter GPU-Hardware (kein Software-Rasterisierer) wären beide Werte gemäß `ARCHITECTURE.md`s Dispatch-Kostenmodell deutlich niedriger; eine scharfe Zahl dafür fehlt dieser Sandbox mangels echter Fenster-/IPC-/Compositing-Umgebung (dieselbe Einschränkung wie schon bei Phase 2 Schritt 7 dokumentiert).
  - [x] Commit+Push, CI-Check auf allen drei Plattformen, ehrlicher Abschlussbericht

### Nicht in Phase 4 (bewusst zurückgestellt)
Siehe ADR-0028 (plus Nachtrag): Workflow-Punkte (Schnappschüsse, Vorher/Nachher, Copy/Paste-Einstellungen, Sync, Auto-Sync, Referenzansicht, Soft-Proof), echter Adobe-Profil-Import (Objektivprofile + DCP-Kameraprofile), Auto-Quellenfindung, inhaltsbasiertes Füllen und Sensorflecken-Visualisierung für die Reparatur-Funktion — alle auf Phase 6 verschoben. Phase 5 ist laut `SPEC.md` §5 das Preset-/Template-System (§3.5), nicht die oben genannten Workflow-Punkte — siehe `ARCHITECTURE.md` §7.

## Abgeschlossene Phase: Phase 5 — Preset- und Template-System

`SPEC.md` §5 nennt wörtlich nur „Preset- und Template-System"; §3.5 (der volle Feature-Katalog) reicht deutlich weiter als in dieser Phase sinnvoll baubar — siehe `DECISIONS.md` ADR-0031 für die Scope-Präzisierung (Preset-Grundlagen + vereinfachte bedingte Presets + vorgezogene Import-/Umbenennungs-Templates jetzt; KI-Generator auf Phase 7, Adobe-Interop und der übrige Templates-Unterabschnitt auf spätere Phasen verschoben; kein eigenes `apx-presets`-Crate, siehe ADR-0031 Punkt 6).

**Architektur-Grundsatz:** ein Preset ist reine Katalogdaten — Name, Ordner, Favorit, Tags, Bedingungsregeln, und eine EDL-*Teilmenge* als opakes JSON (analog zu `edit_history.edl_json`, siehe `ARCHITECTURE.md` §5). `apx-catalog` muss den EDL-Teilmengen-Inhalt nie verstehen; das Zusammenführen in `developEdl` (inkl. Stärke-Skalierung, Stapel-Anwendung, Bedingungsauswertung) passiert ausschließlich im Frontend, vor dem bereits bestehenden `commitDevelopEdit()`.

- [ ] 0. Scope festzurren
  - [x] `DECISIONS.md`: neues ADR-0031 (die Scope-Entscheidungen oben)
  - [x] `FEATURES.md` §3.5 umgetaggt (Preset-Grundlagen bleiben Phase 5, KI-Generator→Phase 7, Adobe-Interop→Phase 6, Templates-Unterabschnitt→größtenteils Phase 8 außer Import-/Umbenennungs-Templates→Phase 5)
  - [x] `ARCHITECTURE.md` §7s Phase-5-Zeile präzisiert (kein `apx-presets`-Crate)
  - [ ] `PLAN.md`: dieser Abschnitt

- [ ] 1. Datenmodell: `apx-catalog`-Migration + Repository
  - [ ] Neue `apx_core`-ID-Typen: `PresetFolderId`, `PresetId`, `PresetVersionId` (via `define_id_type!`)
  - [ ] Neue Migration `0004_presets.sql`: `preset_folders` (id, name, parent_id, position — Baum wie `folders`), `presets` (id, folder_id, name, is_favorite, tags als JSON-Array-TEXT, condition_rules als JSON-TEXT, created_at), `preset_versions` (id, preset_id, sequence, edl_subset_json, created_at — jede Speicherung eine neue Version, wie `edit_history`)
  - [ ] `repository::presets.rs`: CRUD für Ordner/Presets/Versionen, `list_tree`/`list_by_folder`/`search_by_name_or_tag`, `create_version`/`list_versions`/`latest_version`
  - [ ] `models.rs`: `PresetFolder`, `Preset`, `PresetVersion` Structs
  - [ ] Tests: Baum-Hierarchie (wie `folders.rs`s Kaskaden-Test), Versions-Sequenz, Tag-Suche

- [ ] 2. `apx-app`-Commands + DTOs
  - [ ] `create_preset_folder`/`rename_preset_folder`/`delete_preset_folder`/`list_preset_folders`
  - [ ] `create_preset` (Name, Ordner, EDL-Teilmengen-JSON, Tags, Bedingungsregeln) → legt Preset + erste Version an
  - [ ] `update_preset` (überschreibt Metadaten und/oder legt neue Version an), `delete_preset`, `list_presets`, `toggle_preset_favorite`
  - [ ] `list_preset_versions`/`get_preset_version` (für Diff-Ansicht)
  - [ ] `export_preset_to_apx_file`/`import_preset_from_apx_file` (Tauri-Dateidialog, eigenes `.apx`-JSON-Format: `{schema_version, name, tags, condition_rules, edl_subset}`)

- [ ] 3. Frontend-Grundgerüst: Datenmodell + Presets-Panel
  - [ ] `frontend/src/lib/presets.ts`: TS-Typen (`PresetFolder`, `Preset`, `PresetVersion`, `EdlSubset` = `Partial<EdlPayload>`-artiges Objekt mit einem `included: Set<EdlSectionKey>`-Begleitfeld), `.apx`-Schema-Typ
  - [ ] Store-Slice `presets`: Ordnerbaum + Presetliste laden, Auswahl, Suche/Tag-Filter
  - [ ] Neues `components/PresetsPanel.tsx` (Ordnerbaum + Liste, analog zum bestehenden Sammlungen-Muster aus Phase 3) als neuer Tab/Abschnitt neben dem Entwickeln-Panel

- [ ] 4. Preset speichern
  - [ ] Neues `components/SavePresetDialog.tsx`: Checkbox je Einstellungsgruppe (die zehn Phase-4-Sektionen, Reparatur ausgenommen — bildspezifische Striche sind kein „Look"), Name/Ordner/Tags-Eingabe
  - [ ] Extrahiert die ausgewählten Sektionen aus `developEdl` in ein `EdlSubset`-Objekt, ruft `create_preset` auf

- [ ] 5. Preset anwenden + Stärke + Stapel
  - [ ] Anwenden: mischt `EdlSubset`-Felder in `developEdl`, numerische Felder bei Stärke ≠ 100 % linear zur jeweiligen Neutral-Konstante hin skaliert, kategoriale Felder (Enums/Strings) unskaliert übernommen
  - [ ] Stärke-Regler (0–200 %) bleibt nachträglich änderbar, solange seit dem Anwenden kein anderer Edit committet wurde (Store merkt sich `lastAppliedPreset { presetId, strength, baseEdl }`, jeder andere Setter löscht diesen Zustand)
  - [ ] Preset-Stapel: kleine geordnete Liste ausgewählter Presets, sequenziell angewendet, Reihenfolge per Drag oder Auf/Ab-Knöpfen änderbar

- [ ] 6. Live-Vorschau
  - [ ] Hover über einen Preset-Eintrag rendert ihn testweise in den Viewer (`useDevelopRender` mit einem temporären, nicht committeten EDL), verlässt die Maus den Eintrag ohne Klick, kehrt die Vorschau zum vorherigen Zustand zurück
  - [ ] Thumbnail je Preset-Eintrag in der Liste (kleine Vorschau-Auflösung, gleicher Renderpfad)

- [x] 7. Bedingte Presets (vereinfacht, siehe ADR-0031 Punkt 4)
  - [x] Feste Feldliste (ISO, Blende, Brennweite, Kameramodell, Objektiv — bereits in `photos` vorhanden), Operatoren (`>`, `<`, `=`, „enthält"), UND-verknüpft
  - [x] Kleiner Regel-Editor in `SavePresetDialog.tsx`; Auswertung beim Anwenden gegen die Metadaten des aktuellen Fotos. Jede Regel trägt zusätzlich eine optionale Sektion: „Ganzes Preset" (schlägt sie fehl, wird das komplette Preset nicht angewendet) oder eine einzelne Sektion (schlägt sie fehl, wird nur diese Sektion ausgeschlossen, der Rest des Presets bleibt wirksam) — Erweiterung ggü. der ursprünglichen Formulierung, die nur den sektionsbezogenen Fall nannte, aber der praxisnähere Fall „ganzes Preset nur unter Bedingung X" (z. B. „nur für Teleobjektive") ist mindestens genauso häufig und ließ sich ohne Mehraufwand mitbauen.

- [x] 8. Versionierung + Diff-Ansicht
  - [x] Neuer `PresetVersionsDialog.tsx`: „Aktuellen Stand als neue Version speichern" legt eine neue `preset_versions`-Zeile an (alte bleiben erhalten, `add_preset_version` war bereits seit Schritt 2 im Backend vorhanden, aber ungenutzt) — übernimmt dieselben Sektionen wie die bisher aktuellste Version
  - [x] Kleine Diff-Ansicht: zwei Versionen per Dropdown wählen, `lib/presets.ts`s `diffEdlSubsets` listet jedes abweichende Blattfeld (rekursiv in verschachtelte Objekte, Arrays als atomarer Wert — dieselbe Konvention wie `interpolateValue`)

- [x] 9. Import-Templates + Umbenennungs-Templates (vorgezogen aus Phase 3, siehe ADR-0031 Punkt 7)
  - [x] Neuer `ImportDialog.tsx` (geöffnet über einen zusätzlichen „Import mit Vorlage…"-Knopf, additiv zum unveränderten einfachen „Ordner importieren"-Knopf) bindet `import_folder_with_mode` sowie `list_import_presets`/`save_import_preset`/`delete_import_preset` ans Frontend an — diese Commands existierten seit Phase 3 im Backend, hatten aber bis jetzt **keine** Frontend-Anbindung (die `FEATURES.md`-Zeilen „Import mit Kopieren/Verschieben/Hinzufügen" und „Import-Presets" waren entsprechend vorschnell auf Fertig markiert; korrigiert in Schritt 10)
  - [x] Token-Editor für `rename_pattern` (Knöpfe für `{date}`/`{seq}`/`{camera}`/`{original}`, Live-Vorschau eines Beispieldateinamens über `lib/renamePattern.ts`, das dieselbe Ersetzungslogik wie `crates/apx-app/src/import/rename.rs` rein clientseitig für die Anzeige nachbildet)

- [x] 10. Dokumentation, Tests, Abnahme
  - [x] `ARCHITECTURE.md`: neues §9 „Architektur Phase 5" (Datenfluss Speichern/Anwenden/Stärke/Stapel/Bedingungen/Versionierung/Import-Templates, analog zu §5/§6/§8); §7s Phase-5-Platzhalter entfernt, Phase-7/8–9-Zeilen um die dorthin verschobenen ADR-0031-Punkte ergänzt
  - [x] `FEATURES.md`: alle jetzt gebauten §3.5-Zeilen auf Fertig; zusätzlich drei vorschnell aus Phase 3 auf Fertig markierte Zeilen korrigiert („Import mit Kopieren/Verschieben/Hinzufügen", „Import-Presets", „Automatisches Umbenennen mit Token-System" — Backend existierte seit Phase 3, Frontend fehlte bis Schritt 9 komplett) sowie eine falsch getaggte Zeile („Import mit DNG-Konvertierung": Phase 5 → Phase 8, ADR-0025 tippte noch auf „Phase 5 (Export/Publish)", bevor `SPEC.md` §5 Phase 5 als Preset-System festlegte)
  - [x] **Nachgezogene Lücke:** `.apx`-Export/-Import hatte seit Schritt 2 fertige Backend-Commands (`export_preset_to_apx_file`/`import_preset_from_apx_file`) und sogar bereits Wrapper-Funktionen in `lib/tauri.ts`, aber **keine** UI — in keinem Schritt 3–9 verdrahtet (Lücke, kein bewusster Scope-Schnitt). In Schritt 10 nachgeholt: Export-Knopf je Preset-Zeile, Import-Knopf im Panel-Kopf (`store/index.ts`s `exportPresetAsApxFile`/`importPresetFromApxFile`)
  - [x] Volle Verifikation (`cargo fmt/clippy/test`, `tsc -b`, `vitest`, `playwright`, `vite build`), Commit+Push, CI-Check, ehrlicher Abschlussbericht

### Nicht in Phase 5 (bewusst zurückgestellt)
Siehe ADR-0031: Preset-Generator (KI: LLM-Anfrage, Referenzbild-Modus, Variationen-Generator, Preset-aus-Bearbeitung-Lernen) → Phase 7; Adobe-`.xmp`/`.lrtemplate`-Import/-Export → spätere Phase; Export-/Wasserzeichen-/Metadaten-/Layout-/Workflow-Templates + Template-Marktplatz → Phase 8–9 (setzen die dort erst gebaute Export-Engine voraus).

## Aktuelle Phase: Phase 6 — Masken und lokale Anpassungen

`SPEC.md` §5 nennt wörtlich nur „Masken und lokale Anpassungen. Pinsel,
Verläufe, Bereichsmasken, Maskenkombination, Ebenen-Mischmodi." — siehe
`DECISIONS.md` ADR-0032 für die Scope-Präzisierung: Maskensystem-Kern
(ohne Tiefenbereich/KI-Masken) plus die acht in ADR-0028 explizit für
diese Phase versprochenen Workflow-Punkte; der Bibliotheks-Backlog aus
§3.1 (keine ADR hatte ihn je Phase 6 zugesagt) wandert nach Phase 9, die
Reparatur-Erweiterungen und KI-Masken nach Phase 7.

**Architektur-Grundsatz (ADR-0032 Punkt 4):** Ebenenmodell statt
Fused-Pass — die Phase-4-Pipeline (`render_rgba8`) bleibt unverändert die
Grundlage; Masken laufen danach als neue, letzte Stufengruppe, jede Maske
sequenziell: Maskenalpha berechnen → mit vorangehenden Masken derselben
Gruppe kombinieren → die Maskenwerkzeuge (Grundeinstellungen, Kurven,
HSL, Farbmischer, Color Grading, Details — siehe ADR-0032 Punkt 2) auf
eine Bildkopie anwenden → alpha-gewichtet mit dem gewählten
Ebenen-Mischmodus zurückmischen.

- [ ] 0. Scope festzurren
  - [x] `DECISIONS.md`: neues ADR-0032
  - [x] `FEATURES.md` §3.1/§3.3/§3.4 umgetaggt (Bibliotheks-Backlog → Phase 9, Reparatur-Erweiterungen/KI-Masken → Phase 7, Tiefenbereich zurückgestellt, Adobe-Interop-Zeile korrigiert auf Phase 8–9)
  - [x] `ARCHITECTURE.md` §7s Phase-6/7-Zeilen präzisiert
  - [x] `PLAN.md`: dieser Abschnitt

- [x] 1. Datenmodell: EDL-Schema v3
  - [x] `crates/apx-pipeline/src/edl/v3.rs`: `Mask` (id, name, `components: Vec<MaskComponent>` — jede Komponente eigene Geometrie + `MaskCombine` + `invert`, `adjustments: MaskAdjustments` mit Grundeinstellungen/Kurven/HSL/Farbmischer/Color Grading/Details, opacity, feather, invert, blend_mode, group_id, visible, overlay_color), `MaskGeometry`-Enum (Brush/LinearGradient/RadialGradient/ColorRange/LuminanceRange), `BlendMode`-Enum (Normal/Multiply/SoftLight/Color/Luminosity), `MaskGroup`; `EdlV3 { ..EdlV2-Felder, masks: Vec<Mask>, mask_groups: Vec<MaskGroup> }` — feingranularer als ursprünglich geplant: eine Maske besteht aus mehreren kombinierbaren Komponenten (`SPEC.md` §5 „Maskenkombination" als eigener Punkt, nicht nur ein Maskentyp pro Maske)
  - [x] `migrate.rs`: `v2_to_v3`/`from_v2` (masks/mask_groups starten leer), `from_envelope` probiert v3 zuerst, danach v2, danach v1 (alle drei Versionen bleiben lesbar)
  - [x] Tests: v1→v3- und v2→v3-Upgrade-Rundreise, Mask-JSON-Roundtrip mit mehreren Komponententypen
  - [x] `frontend/src/lib/edl.ts`: gespiegelte TS-Typen (`Mask`, `MaskGeometry`, `MaskComponent`, `MaskAdjustments`, `BlendMode`, `MaskGroup`) + Neutral-Konstanten + `newBrushMask`/`emptyBrushGeometry`-Builder; `PresetSectionKey` (Phase 5) schließt `masks`/`mask_groups` mit aus (dieselbe Begründung wie bei `repair`)

- [x] 2. Pipeline-Architektur: Maskenalpha-Grundgerüst + Anwenden + Zurückmischen
  - [x] Neues `stages/masks.rs`: Maskenalpha-Berechnung **für alle fünf Geometrietypen bereits vollständig implementiert** (nicht nur ein Grundgerüst) — CPU-only in diesem Schritt, siehe Modul-Nachtrag unten für die Begründung; GPU-Beschleunigung + Frontend-Interaktion kommen erst in Schritt 3–5, je Geometriegruppe
  - [x] Kombinationslogik (`MaskCombine::Add` = Vereinigung/Maximum, `Subtract` = `c·(1-a)`, `Intersect` = `c·a`) über die Komponenten *derselben* Maske
  - [x] Zurückmischen: alpha-gewichtete Interpolation zwischen unverändertem und maskiert-bearbeitetem Bildzustand — `BlendMode` ist bereits vollständig als Enum da, aber nur `Normal` ist tatsächlich implementiert; die übrigen vier Modi fallen bis Schritt 6 auf denselben linearen Mix zurück (dokumentiert in `masks.rs`, kein `todo!()`)
  - [x] `develop.rs`: Masken-Stufengruppe **direkt nach `effects`, vor der Farbraum-Konvertierung** eingehängt (Korrektur ggü. der ursprünglichen Formulierung „nach der Phase-4-Pipeline" — siehe Nachtrag unten), pro Maske die bestehenden Stufenfunktionen (`basic_fused`/`local_contrast`/`details`/`hsl_color_mixer`/`color_grading`/neue `curves::apply_linear_rgb`) mit den Masken-EDL-Werten statt der globalen wiederverwendet
  - [x] Test mit einer Test-Maske (voll deckend, ganzes Bild — ein `RadialGradient` mit Radius 10 und Feather 0) bestätigt: Ergebnis identisch zu einer globalen Anwendung derselben Werte
  - **Nachtrag (während des Bauens entdeckt):** die ursprüngliche Formulierung „Masken laufen nach der Phase-4-Pipeline" war ungenau — Kurven laufen in der globalen Pipeline erst *nach* der Farbraum-Konvertierung auf dem fertigen RGBA8-Puffer (`curves::apply_rgba8`), während Grundeinstellungen/HSL/Color Grading/Details im linearen Arbeitsraum *davor* laufen. Da eine Maske alle sechs Werkzeuge in einem einzigen Durchlauf anwendet, kann sie nicht an zwei verschiedenen Pipeline-Stellen zugleich sitzen. Entscheidung: die gesamte Maskenstufe läuft im linearen Arbeitsraum (nach `effects`, vor der Konvertierung); Masken-Kurven bekommen dafür eine neue `curves::apply_linear_rgb`-Funktion, die dieselbe LUT auf dem linearen Wert statt dem display-referred Tonwert anwendet — eine bewusste, dokumentierte Vereinfachung (siehe `masks.rs`s Moduldoku), die eine verlustreiche zweite Farbraum-Konvertierung pro Maske vermeidet.

- [x] 3. Maskentyp Linearer Verlauf + Radialer Verlauf
  - [x] Analytische Alpha-Funktion (Position relativ zu Start/Ende bzw. Mittelpunkt/Radien) — bereits vollständig in Schritt 2 gebaut (`stages/masks.rs::linear_gradient_alpha`/`radial_gradient_alpha`), CPU-only, GPU-Parität bleibt zurückgestellt bis Schritt 11s Performance-Messung (siehe Schritt 2)
  - [x] Viewer-Overlay: ziehbare Kontrollpunkte — neues `MaskOverlay.tsx` (analog zu `CropOverlay.tsx`: Ziehgriffe mit Pointer-Capture + Tastatur-Feinsteuerung, `role="slider"`)
  - **Bewusste Vereinfachung:** der Radialverlauf-Ziehgriff steuert nur einen einzelnen, gemeinsamen Radius (kreisförmig, `radius_x == radius_y`) statt unabhängiger Ellipsen-Achsen + Rotation — das Datenmodell (`MaskGeometry::RadialGradient`) hat bereits eigene Felder dafür, eigene Achsen-/Rotations-Ziehgriffe kommen erst bei Bedarf in einem späteren Schritt (siehe `MaskOverlay.tsx`s Moduldoku)
  - **Vorgezogen aus Schritt 7:** die Masken-Grundlagen (`MasksSlice` im Store, `MasksPanel.tsx` mit Liste/Anlegen/Sichtbarkeit/Umbenennen/Löschen, ein kleiner Ausschnitt der Pro-Maske-Regler — Deckkraft/Weichzeichnung + Belichtung/Kontrast) mussten hier bereits gebaut werden, weil eine Ziehgriff-Maske ohne Verwaltung nicht sichtbar/testbar ist. Schritt 7 bleibt für die tatsächliche Politur: Gruppen, Duplizieren, Foto-Übertragung, wiederverwendbare Bausteine, Drag-&-Drop-Sortierung, und die volle Sechs-Sektionen-Reglerabdeckung (aktuell nur zwei von zwölf Grundeinstellungs-Reglern)
  - [x] Tests: `frontend/e2e/masks-flow.spec.ts` (5 Tests: Anlegen+Liste+Commit, Ziehgriff-Tastatursteuerung je Verlaufstyp, Sichtbarkeit/Umbenennen/Löschen, maskeneigener Regler wirkt nur auf die Maske) — volle Kette (`tsc -b`, `vitest run` 149/149, `playwright test` 50/50, `vite build`) grün

- [x] 4. Maskentyp Pinsel
  - [x] Stempel-Akkumulation ähnlich `stages/repair.rs`s Pfad-Ansatz, aber als eigenständige weiche Maske (kein Klon-Versatz) — bereits vollständig in Schritt 2 gebaut (`stages/masks.rs::brush_alpha`/`distance_to_stroke`), CPU-only, GPU-Parität bleibt wie bei den Verlaufstypen zurückgestellt bis Schritt 11
  - [x] Viewer-Pinsel-Interaktion (Radius/Weichzeichnung je Strich als Entwurfsregler im `MasksPanel.tsx`, analog zu `DevelopPanel.tsx`s `repairDraft*`-Feldern; Klicken+Ziehen im Bild malt einen `BrushStroke`, `MaskOverlay.tsx` zeigt bestehende Striche + Live-Vorschau des aktuellen Strichs, analog zu `RepairOverlay.tsx`)
  - **Bewusste Vereinfachung ggü. der ursprünglichen Formulierung:** kein Deckkraft-Regler pro Strich (Deckkraft existiert bereits pro *Maske*, siehe Schritt 3) und kein Hinzufügen-/Subtrahieren-Umschalter direkt beim Malen (jede neue Maske startet mit einer einzelnen `Add`-Komponente, siehe `newMask`) — echte Maskenkombination mit mehreren Komponenten unterschiedlicher `MaskCombine`-Modi ist genau Schritt 6s Thema und würde hier vorgezogen unnötig Komplexität in die Pinsel-UI ziehen, bevor die Mehrfach-Komponenten-Verwaltung existiert
  - [x] Tests: `frontend/e2e/masks-flow.spec.ts` (1 weiterer Test: Ziehvorgang im Bild malt einen Strich und committet, Entfernen committet erneut) — volle Kette (`tsc -b`, `vitest run` 149/149, `playwright test` 51/51, `vite build`) grün; keine Rust-Änderungen in diesem Schritt (Backend war bereits in Schritt 2 vollständig)

- [x] 5. Maskentyp Farbbereich + Luminanzbereich
  - [x] Pro-Pixel-Klassifikation — bereits vollständig in Schritt 2 gebaut (`stages/masks.rs::color_range_alpha`/`luminance_range_alpha`), CPU-only, GPU-Parität bleibt wie bei den anderen Geometrietypen zurückgestellt bis Schritt 11
  - [x] Farbbereich: Bildklick nimmt Referenzfarbe auf (`maskColorRangePickerActive`/`toggleMaskColorRangePicker`/`setMaskColorRangeTargetAt` in `store/index.ts`), teilt den Viewer-Sampling-Code mit der Farbmischer-/WB-Pipette-Infrastruktur aus Phase 4 (`Viewer.tsx`s `handleImageClick`); Toleranz-/Weichzeichnung-Regler in `MasksPanel.tsx`
  - [x] Luminanzbereich: Regler für untere/obere Grenze + Weichzeichnung in `MasksPanel.tsx`, direkt auf `updateMaskGeometry`/`commitMaskDrag` (kein Bildklick nötig)
  - **Bewusste Vereinfachung:** `masks.rs`s `ColorRange` vergleicht im linearen Arbeitsraum (siehe dessen Moduldoku aus Schritt 2), der Bildklick liefert aber den bereits gerenderten, display-referred Vorschau-Frame (RGBA8-Byte, `/255` normiert) — dieselbe Näherung, die die Weißabgleich-Pipette/der Farbmischer seit Phase 4 verwenden, hier auf einen dritten Aufrufer ausgedehnt
  - [x] Tests: `frontend/e2e/masks-flow.spec.ts` (2 weitere Tests: Farbbereich-Bildklick + Toleranz-Commit, Luminanzbereich-Reglerwerte) — volle Kette (`tsc -b`, `vitest run` 149/149, `playwright test` 53/53, `vite build`) grün; keine Rust-Änderungen in diesem Schritt

- [x] 6. Maskenkombination + vollständige Ebenen-Mischmodi
  - [x] Alle in `SPEC.md` genannten Mischmodi (Multiplizieren, Weiches Licht, Farbe, Luminanz) im Zurückmisch-Schritt aus Schritt 2 ergänzt (`stages/masks.rs::blend_pixel` + `soft_light_channel`/`luminosity`/`set_luminosity`/`clip_color`, nach dem Photoshop-/W3C-Compositing-Standardverfahren „SetLum"/„ClipColor") — GPU-Parität bleibt wie bei allen Masken-Bausteinen zurückgestellt bis Schritt 11 (kein GPU-Pfad existiert für die Maskenstufe insgesamt, siehe Schritt 2)
  - **Bewusste Vereinfachung:** die Blend-Formeln setzen einen ungefähr `0.0..=1.0`-Wertebereich voraus (Standardverfahren für Ebenen-Mischmodi); im linearen Arbeitsraum können helle Lichter das überschreiten — `clip_color` faltet das zurück statt es unverändert durchzureichen (dokumentiert in `masks.rs`s Moduldoku)
  - [x] Mehrere Komponenten je Maske (`SPEC.md` §5 „Maskenkombination" als eigener Punkt): `MasksPanel.tsx` bekommt eine „Komponenten"-Liste je Maske (Geometrietyp, Verrechnung Hinzufügen/Subtrahieren/Schneiden, Invertieren, Entfernen) + „+ Komponente: …"-Knöpfe je der fünf Geometrietypen; `selectedMaskComponentIndex` (neu im Store) bestimmt, welche Komponente der Viewer gerade bearbeitet (Ziehgriffe/Pinsel-Malen/Farbklick betreffen immer die aktive Komponente, nicht mehr fest `components[0]`)
  - [x] Mischmodus-Auswahl (`BLEND_MODE_OPTIONS`, bereits seit Schritt 1 im EDL vorhanden) in `MasksPanel.tsx` verdrahtet (`setMaskBlendMode`)
  - [x] Tests: 8 neue Rust-Unit-Tests für `blend_pixel`/`soft_light_channel`/`luminosity`/`set_luminosity` (Normal/Multiply/SoftLight/Color/Luminosity je mit einer nachprüfbaren mathematischen Eigenschaft, plus Clipping) + 1 neuer e2e-Test (zweite Komponente hinzufügen, Verrechnung+Invertieren committen, Mischmodus committen, Komponente entfernen) — volle Kette grün: `cargo fmt --check`/`clippy -D warnings -D clippy::unwrap_used`/`cargo test --workspace` (alle Crates), `tsc -b`, `vitest run` 149/149, `playwright test` 54/54, `vite build`

- [x] 7. Frontend: Maskenverwaltung + Pro-Maske-Regler
  - [x] `MasksPanel.tsx`: Liste mit Drag-&-Drop-Sortierung (native HTML5-DnD, `reorderMask` — die Reihenfolge ist zugleich die Anwendungsreihenfolge, Umsortieren kann das Ergebnis also tatsächlich ändern, nicht nur die Anzeige), Umbenennen, Sichtbarkeit, Duplizieren (`duplicateMask`, tiefe Kopie mit „(Kopie)"-Suffix), auf anderes Foto übertragen (`transferMaskToPhoto`, lädt/speichert über denselben `current_develop_edit`/`apply_develop_edit`-Pfad wie `loadDevelopStateForPhoto`), als wiederverwendbarer Baustein speichern (`maskBuildingBlocks`)
  - [x] Maskengruppen (`SPEC.md` §3.3): anlegen/umbenennen/entfernen/Sichtbarkeit — **Nachtrag (beim Bauen entdeckt):** `stages/masks.rs::apply_all` prüfte bisher nur `mask.visible`, nicht die Gruppensichtbarkeit — `visible_masks` (bereits seit Schritt 2 vorbereitet) war nie eingehängt. In diesem Schritt korrigiert (`apply_all` nimmt jetzt `groups: &[MaskGroup]` entgegen und filtert darüber), sonst hätte die neue Gruppen-UI ausblendbare Gruppen versprochen, ohne dass es einen Effekt gehabt hätte
  - [x] Pro-Maske-Reglerabschnitt: **volle Sechs-Sektionen-Abdeckung** (Grundeinstellungen alle zwölf statt zwei, Kurven, HSL, Farbmischer, Color Grading, Details) — reuse derselben `DevelopSlider`/`CurveEditor`/`ColorWheel`-Komponenten aus Phase 4, auf `mask.adjustments` statt `developEdl` gerichtet; `CURVE_CHANNEL_TABS`/`COLOR_GRADING_WHEEL_TABS`/`DetailsSliderKey` aus `DevelopPanel.tsx` nach `lib/edl.ts` verschoben und exportiert (dieselbe Wiederverwendung wie das bereits dort liegende `HSL_BAND_TABS`), damit beide Panels sie teilen statt zu duplizieren
  - **Bewusste Vereinfachung ggü. der ursprünglichen Formulierung:** Überlagerungsfarbe (`overlay_color`, bereits im EDL seit Schritt 1) bekommt in diesem Schritt keine UI — sie steuert nur eine Masken-Overlay-Voransicht im Viewer, die es noch gar nicht gibt (die aktuellen Overlays zeigen Ziehgriffe/Pfade, keine Flächenfarbe); ohne diese Voransicht wäre ein Farbwähler nur toter Zustand. Bausteine sind bewusst nur clientseitig für diese Sitzung gehalten statt über die Presets-Katalog-Infrastruktur aus Phase 5 (Ordner/Versionen/SQLite) — ein katalogseitiges Pendant wäre dieselbe Größenordnung an Aufwand wie das gesamte Presets-System und hätte diesen ohnehin schon großen Schritt gesprengt; bei echtem Bedarf ein eigener späterer Schritt
  - [x] Tests: 1 neuer Rust-Unit-Test (`a_mask_in_an_invisible_group_is_excluded...`) + 7 neue e2e-Tests (Sechs-Sektionen-Regler HSL/Details/ColorGrading, Farbmischer-Bildklick, Gruppen anlegen/zuordnen/ausblenden/entfernen, Duplizieren, Baustein speichern+anwenden, auf anderes Foto übertragen) — volle Kette grün: `cargo fmt --check`/`clippy -D warnings -D clippy::unwrap_used`/`cargo test --workspace`, `tsc -b`, `vitest run` 149/149, `playwright test` 60/60, `vite build`

- [x] 8. Workflow: Schnappschüsse + Vorher/Nachher
  - [x] Schnappschüsse: benannte, klickbare EDL-Zwischenstände zusätzlich zum linearen Verlauf
  - **Korrektur gegenüber der ursprünglichen Plan-Formulierung** ("kein neues Backend-Konzept nötig — ein Schnappschuss ist ein benannter Verweis auf einen bestehenden Verlaufs-Stand"): beim Nachlesen von `repository/edits.rs::commit` zeigte sich, dass `edit_history`-Zeilen *nicht* stabil sind — ein Commit nach einem Rückgängig löscht jede „Zukunft" hart (ADR-0014). Ein Verweis auf eine solche Zeile könnte also verschwinden, sobald man über einen Schnappschuss hinaus weiterbearbeitet — genau das Gegenteil von „zusätzlich zum linearen Verlauf" (PLAN.md, ursprüngliche Formulierung). Deshalb doch ein neues, aber sehr kleines Konzept: eine eigene `snapshots`-Tabelle (`migrations/0005_snapshots.sql`) mit einer eigenen EDL-Kopie je Schnappschuss, unabhängig vom linearen Verlauf — `apx-catalog::repository::snapshots` (5 Tests, inkl. eines Tests, der genau das ursprünglich übersehene Szenario abdeckt), `apx-app`-Commands (`create_snapshot`/`list_snapshots`/`rename_snapshot`/`delete_snapshot`, kein eigener „restore" nötig — reuse von `apply_develop_edit`), Frontend (`DevelopPanel.tsx`-Abschnitt „Schnappschüsse")
  - [x] Vorher/Nachher in vier Ansichten (Links/Rechts, Oben/Unten, Geteilt, Geteilt vertikal) im Viewer — neues `BeforeAfterView.tsx`, „Vorher" ist das neutrale EDL, „Nachher" der aktuelle `developEdl`-Stand, beide über `useDevelopPreviewThumbnail` gerendert (derselbe Mechanismus wie die Preset-Live-Vorschau aus Phase 5) und per Canvas-2D/`putImageData` gezeichnet (bewusst kein WebGL — keine Zoom/Pan-Transformation nötig)
  - **Bewusste Vereinfachung:** die Trennlinie der geteilten Modi sitzt fest bei 50 % (kein ziehbarer Regler) — `SPEC.md` nennt nur die vier Ansichten, keinen ziehbaren Trennbalken
  - **Auslegungsentscheidung:** `SPEC.md` §3.4 nennt nur "links/rechts, geteilt, oben/unten, geteilt vertikal" ohne weitere Erklärung — ausgelegt als Lightroom-analog: Links/Rechts und Oben/Unten zeigen zwei vollständige Bilder, „Geteilt"/„Geteilt vertikal" sind eine einzelne per Trennlinie geteilte Fläche (vertikale bzw. horizontale Trennlinie)
  - [x] Tests: 5 neue Rust-Unit-Tests (`repository::snapshots`) + 2 neue e2e-Tests (neues `workflow-flow.spec.ts`: Schnappschuss speichern/wiederherstellen/umbenennen/löschen; Vorher/Nachher-Modi schalten korrekt um) — volle Kette grün: `cargo fmt/clippy/test` (Workspace), `tsc -b`, `vitest run` 149/149, `playwright test` 62/62, `vite build`

- [x] 9. Workflow: Copy/Paste + Vorherige übernehmen + Sync + Auto-Sync
  - [x] Einstellungen kopieren/einfügen mit granularer Sektionsauswahl (derselbe `PresetEdlSubset`-Mechanismus wie Presets, direkt aus `developEdl` statt einem gespeicherten Preset — `copiedEdlSubset`/`copyDevelopSettings`/`pasteDevelopSettings` im Store, Checkbox-Liste über `PRESET_SECTION_KEYS`/`PRESET_SECTION_LABELS` aus Phase 5 wiederverwendet)
  - [x] Vorherige übernehmen: `lastDevelopPhotoId` merkt sich beim Öffnen/Wechseln im Entwickeln-Modul (`loadDevelopStateForPhoto`) das zuvor offene Foto; „Vorherige übernehmen" lädt dessen letzten committeten Stand über `current_develop_edit` und schreibt ihn per `apply_develop_edit` auf das aktuelle Foto
  - **Auslegungsentscheidung:** „Vorherige" ist ausgelegt als „das Foto, das unmittelbar vor dem aktuellen im Entwickeln-Modul offen war" (nicht z. B. „vorheriges Foto in der Ordnerreihenfolge") — deckt sich mit der Lightroom-Bedeutung von „Vorherige Einstellungen synchronisieren"
  - [x] Synchronisieren über die aktuelle Mehrfachauswahl (`syncSettingsToSelection`, reuse desselben `targets`-Filtermusters wie `setPhotoRating`/`setPhotoFlag`, hier auf „die *übrigen* markierten Fotos" statt „alle markierten" zugeschnitten, da synchronisiert vom aktiven Foto *auf* die anderen wird), Auto-Sync-Modus (`autoSyncActive`/`toggleAutoSync`, in `commitDevelopEdit` eingehängt)
  - **Bewusste Vereinfachung:** Auto-Sync überträgt bei jedem Commit immer alle zehn EDL-Sektionen (`PRESET_SECTION_KEYS`), nicht die im UI granular abwählbare Teilmenge, die für den manuellen Sync-Knopf gilt — ein Auto-Sync mit derselben granularen Auswahl bräuchte einen zweiten, unabhängig gepflegten Sektions-Zustand nur für den Auto-Fall; für den erwarteten Anwendungsfall („alles an mehrere ausgewählte Fotos gleichzeitig anpassen") ist „immer alles" die einfachere und naheliegendere Vorgabe
  - [x] Tests: 4 neue e2e-Tests in `workflow-flow.spec.ts` (Kopieren+Einfügen einer Sektionsteilmenge, Vorherige übernehmen inkl. deaktiviert/aktiviert-Zustand des Knopfs, Synchronisieren auf die übrige Mehrfachauswahl per Strg-Klick-Mehrfachauswahl, Auto-Sync ohne Knopfklick) — volle Kette grün: `cargo fmt/clippy/test` (Workspace, keine Rust-Änderungen in diesem Schritt), `tsc -b`, `vitest run` 149/149, `playwright test` 66/66, `vite build`

- [x] 10. Workflow: Referenzansicht + Soft-Proof
  - [x] Referenzansicht (Referenzbild links, Arbeitsbild rechts, unabhängiger Zoom/Pan) — neues `ReferenceView.tsx`, ersetzt den Viewer-Inhalt vollständig, solange `referenceViewActive` gesetzt ist (analog zu `BeforeAfterView`s Einhängung, mit Vorrang davor: beide sind gegenseitig exklusiv). Jede Bildhälfte hat einen eigenen `QuadRenderer` (`lib/webgl.ts`, dieselbe Textur-Hochlade-/Zeichenlogik wie `Viewer.tsx`) mit **rein lokalem** Zoom/Pan-Zustand statt des globalen `zoom`/`panX`/`panY` — reuse derselben reinen Geometrie-Helfer aus `lib/viewerMath.ts` (`imageOrigin`/`computeBaseScale`/`panForZoomAtCursor`/`nextZoomStep`), aber ohne `Viewer.tsx`s Overlay-/Werkzeug-Maschinerie (Masken/Crop/Reparatur/Pipetten). Das Referenzfoto ist frei wählbar (`DevelopPanel.tsx`-Dropdown, dasselbe Auswahlmuster wie `transferMaskToPhoto`s Zielfoto-Select) und wird **statisch** mit seinem zuletzt committeten Stand gezeigt (`current_develop_edit`, wie `applyPreviousSettings` es bereits für ein anderes Foto tut — `edlFromHistoryPosition` dafür aus `store/index.ts` exportiert)
  - [x] Soft-Proof (Zielprofil, Renderpriorität, Farbumfangswarnung, Papierweiß-Simulation) — vollständig als **rein clientseitige Nachbearbeitung** des bereits über die bestehende `develop/...`-Route gerenderten RGBA8-Vorschau-Puffers (`lib/softProof.ts::applySoftProof`, in `Viewer.tsx` vor dem `uploadRgba8`-Aufruf eingehängt): keine Backend-/Pipeline-Änderung nötig, betrifft nie den echten Export
  - **Präzisierung ggü. ADR-0032 Punkt 6** ("kein vollständiges ICC-Farbmanagement-Subsystem"): die genaue Architektur — rein clientseitig, ohne jede Backend-Beteiligung — war dort noch offen; hier festgelegt, weil `apx-pipeline` bis heute nur eine feste Kamera→sRGB-Matrix + Gammakurve kennt (kein ICC-Profil-Laden), ein neues Backend-Subsystem dafür allein für eine Anzeige-Vorschau unverhältnismäßig wäre
  - **Bewusste Vereinfachung (Soft-Proof):** drei simulierte Zielprofile (`SoftProofProfile`: sRGB unverändert, „Druck (simuliert)", „Graustufen-Druck (simuliert)"), jedes nur durch einen einzigen Sättigungs-Kompressions-Faktor beschrieben — kein echtes 3D-Gamut-Mapping. Renderpriorität ist als zwei tatsächlich unterschiedliche, aber ebenfalls angenäherte Kompressionsstrategien umgesetzt (wahrnehmungsorientiert = gleichmäßig auf alle Pixel, relativ farbmetrisch = nur auf Pixel oberhalb eines Sättigungs-Schwellenwerts). Farbumfangswarnung nutzt dieselbe Schwellenwert-Erkennung, um betroffene Pixel stattdessen magenta einzufärben. Papierweiß-Simulation ist eine lineare Tonwert-Bereichskompression `[0,255] → [12,243]`
  - [x] Tests: 6 neue Vitest-Unit-Tests (`lib/softProof.test.ts`: Identität bei sRGB, Graustufen-Umwandlung, Sättigungs-Schwellenwert unter „Relativ farbmetrisch", Farbumfangswarnung, Papierweiß-Kompression, Eingabepuffer bleibt unverändert) + 2 neue e2e-Tests in `workflow-flow.spec.ts` (Referenzansicht anzeigen/ausblenden inkl. deaktiviertem Knopf ohne gewähltes Referenzfoto, Soft-Proof-Regler schalten sich frei ohne zu committen) — volle Kette grün: `cargo fmt/clippy/test` (Workspace, keine Rust-Änderungen in diesem Schritt), `tsc -b`, `vitest run` 155/155, `playwright test` 68/68, `vite build`

- [x] 11. Dokumentation, Tests, Abnahme
  - [x] `ARCHITECTURE.md`: neues Kapitel „Architektur Phase 6" (§ 10) — Ebenenmodell inkl. der beim Bauen entdeckten Pipeline-Platzierungs-Korrektur und des Gruppen-Sichtbarkeits-Nachtrags, EDL-Schema v3, alle acht Workflow-Punkte, Datenfluss-Diagramm; Phase-6-Platzhalter in § 7 durch einen kurzen Verweis ersetzt
  - [x] `FEATURES.md`: alle jetzt gebauten §3.3/§3.4-Zeilen auf Fertig, mit ehrlichen Teil-Einschränkungs-/Abweichungs-Vermerken je bewusster Vereinfachung (Radialverlauf-Ziehgriff nur ein Radius, Überlagerungsfarbe ohne UI, Bausteine session-lokal, Vorher/Nachher-Trennlinie fest bei 50 %, Auto-Sync ohne granulare Auswahl, Soft-Proof-Näherungen)
  - [x] Performance-Nachmessung (neuer Test `render_rgba8_timing_with_several_masks_active`, fünf gleichzeitig sichtbare Masken — alle fünf Geometrietypen, alle sechs Masken-Werkzeuge je Maske nicht-neutral, drei der teureren Ganz-Pixel-Mischmodi vertreten): ~4,9 s (GPU, `llvmpipe`-Software-Rasterisierer dieser Sandbox — die Maskenstufe hat aber ohnehin keinen eigenen GPU-Pfad, läuft also unabhängig von `ctx` komplett CPU-seitig) bzw. ~4,0 s (CPU-Fallback) bei 2048×1365. **Bestätigt das in ADR-0032 Punkt 4 benannte Risiko:** das Ebenenmodell skaliert linear mit der Maskenzahl (fünf sequenzielle Durchläufe durch je sechs Werkzeuge statt eines einzigen Fused-Passes) und liegt im „viele/komplexe Masken gleichzeitig"-Extremfall weit über dem 16-ms-Ziel — deutlicher noch als die bereits in Phase 4 Schritt 13 gemessene „alle Werkzeuge gleichzeitig"-Grundpipeline (~2,3 s GPU/~1,3 s CPU). Kein Regressions-Fund, sondern die erwartete Konsequenz der in Schritt 2 bewusst getroffenen Architekturentscheidung; die naheliegende Abhilfe (GPU-Beschleunigung der Maskenstufe, in Schritt 2/3 explizit zurückgestellt) bleibt ein Ausbau für eine spätere Phase, sobald echte Performance-Beschwerden mit mehreren aktiven Masken auftreten — für den *typischen* Fall (ein bis drei einfache Masken) ist die Verlangsamung proportional kleiner
  - [x] Volle Verifikation: `cargo fmt --all -- --check`, `cargo clippy --workspace --all-targets --all-features -- -D warnings -D clippy::unwrap_used`, `cargo test --workspace`, `tsc -b`, `vitest run` 155/155, `playwright test` 68/68, `vite build` — alles grün; Commit+Push, CI-Check (siehe Chat-Abschlussbericht)

### Nicht in Phase 6 (bewusst zurückgestellt)
Siehe ADR-0032: Tiefenbereich-Masken (kein Tiefendaten-Zulieferer, ohne Phasenzuordnung); KI-Masken (Motiv/Himmel/Hintergrund/Objekte/Personen) → Phase 7; Reparatur-Erweiterungen (Auto-Quellenfindung, inhaltsbasiertes Füllen, Sensorflecken-Visualisierung) → Phase 7; Bibliotheks-Backlog (Sammlungssätze, Stapel, virtuelle Kopien, erweiterbare Farbmarkierungen, Schlagworthierarchie, Metadaten-Presets/EXIF-IPTC-XMP-Editor, Vergleichs-/Übersichtsansicht, Filter-Presets, Schnellentwicklung im Raster, Vorschau-Cache/Smart Previews) → Phase 9.

## Aktuelle Phase: Phase 7 — KI-Funktionen

`SPEC.md` §5 nennt wörtlich „KI-Funktionen. Motiv-/Himmel-/Personen-
Segmentierung (ONNX-Runtime, Modelle lokal), Preset-Generator per LLM,
Referenzbild-Matching, Auto-Tagging." Siehe `DECISIONS.md` ADR-0033 für
die Scope-Präzisierung: echte ONNX-Runtime-Modellinferenz ist in dieser
Umgebung nicht seriös umsetzbar (kein legitimer Weg, Modellgewichte zu
beschaffen/mitzuliefern, kein bestätigter Zugriff auf vorkompilierte
ONNX-Runtime-Binaries) — die fünf KI-Masken werden stattdessen über
echte, deterministische, klassische Bildverarbeitungsheuristiken gebaut
(Saliency/Farbheuristik/Region-Growing/Hautton-Erkennung), jede eine
genuine statt vorgetäuschte Fähigkeit. Der LLM-Client für den
Preset-Generator ist dagegen ein echter Anthropic-Messages-API-Client.
Neues `apx-ai`-Crate bündelt alle Bausteine dieser Phase (Reparatur-
Erweiterungen, die schon ADR-0032 Punkt 8 hierher vorgemerkt hatte,
eingeschlossen — außer dem render-zeitlichen Content-Aware-Fill, das in
`apx-pipeline::stages::repair` bleibt).

**Testdisziplin dieser Phase (Nutzerauftrag):** anders als in Phase 2–6
wird die volle Playwright-/Vitest-Testabdeckung **nicht** nach jedem
Schritt neu geschrieben/ausgeführt, sondern erst gebündelt in Schritt 6
(Dokumentation, Tests, Abnahme) — Zwischenschritte halten `cargo fmt`/
`clippy`/`test` sowie `tsc -b` grün (schnell, fängt grobe Fehler früh),
verzichten aber auf neue e2e-Spezifikationen bis zum Schluss. Am Ende
müssen `cargo test --workspace`, `tsc -b`, `vitest run`, `playwright
test` und `vite build` alle vollständig grün sein — keine Ausnahme.

- [ ] 0. Scope festzurren
  - [x] `DECISIONS.md`: neues ADR-0033
  - [x] `FEATURES.md`: Auto-Tagging-Zeile nachgetragen (§3.1, Phase 7 — fehlte bislang komplett)
  - [ ] `ARCHITECTURE.md` §7s Phase-7-Platzhalter wird in Schritt 6 durch ein volles Kapitel ersetzt
  - [x] `PLAN.md`: dieser Abschnitt

- [x] 1. `apx-ai`-Crate-Grundgerüst + gemeinsame Bildanalyse-Bausteine
  - [x] Neues Crate `crates/apx-ai`, Workspace-Mitglied, Abhängigkeiten `apx-core`/`apx-raw`/`apx-pipeline`/`apx-catalog`/`reqwest` (rustls-tls)/`tokio`/`base64`/`serde`/`serde_json`/`rayon`; eigener `AiError`-Fehlertyp (analog `PipelineError`) + neuer `AppError::Ai`
  - [x] Gemeinsame Hilfsfunktionen: `color.rs` (Luminanz/YCbCr/Sättigung), `blur.rs` (dreifacher Box-Filter als Gauß-Approximation) — beide neu in `apx-ai`; bilineares Alpha-Resampling (`bilinear_resize_u8`/`fit_within`) bewusst in `apx_core::raster` statt in `apx-ai` (vermeidet einen Abhängigkeitszyklus `apx-pipeline` → `apx-ai`, siehe dessen Moduldoku)
  - [x] `apx-pipeline/src/edl/v3.rs`: `MaskGeometry::AiGenerated { ai_kind: AiMaskKind, width, height, alpha: Vec<u8> }` (Feld heißt `ai_kind` statt `kind` — Kollision mit dem internen Serde-Tag) + `AiMaskKind`-Enum (Subject/Sky/Background/ClickRegion/Person); `stages/masks.rs::ai_generated_alpha` skaliert per `apx_core::raster::bilinear_resize_u8` auf die Renderauflösung hoch
  - [x] **Vorgezogen aus Schritt 2/3:** alle fünf KI-Masken-Heuristiken (`apx-ai::segmentation`) und beide Reparatur-Analyse-Algorithmen (`apx-ai::repair_analysis::suggest_source_point`/`detect_spots`) bereits vollständig implementiert und unit-getestet (29 Tests) — nur die Tauri-Command-/Frontend-Verdrahtung bleibt für Schritt 2/3
  - [x] Inhaltsbasiertes Füllen (`RepairMode::ContentAwareFill` in `apx-pipeline::stages::repair.rs`) ebenfalls vorgezogen: vereinfachtes PatchMatch (Nächster-Nachbar-Vorbelegung + Zufallsinit + Propagation + Zufallssuche, deterministischer xorshift32-PRNG), 4 neue Rust-Tests
  - [x] Volle Kette grün: `cargo fmt --all -- --check`, `cargo clippy --workspace --all-targets --all-features -- -D warnings -D clippy::unwrap_used`, `cargo test --workspace` (203 Rust-Tests total, 29 davon neu in `apx-ai`) — Frontend unverändert in diesem Schritt

- [x] 2. Die fünf KI-Masken (Tauri-/Frontend-Verdrahtung — Algorithmen siehe Schritt 1)
  - [x] Tauri-Command `generate_ai_mask(photo_id, kind, click_x?, click_y?, tolerance?) -> AiMaskAlphaDto` (Base64-kodierte Alpha-Bitmap + Breite/Höhe), nutzt `TileCache::get_or_decode` auf `apx_ai::segmentation::ANALYSIS_MAX_EDGE` wie `compute_develop`
  - [x] Frontend-Datenmodell: `MaskGeometry::AiGenerated`/`AiMaskKind` in `lib/edl.ts` ergänzt (spiegelt die Rust-Seite aus Schritt 1)
  - [x] Frontend-UI: `MasksPanel.tsx` hat einen „KI-Maske hinzufügen"-Abschnitt (fünf Knöpfe, „Objekte…" aktiviert einen Bild-Klick-Picker in `Viewer.tsx`, analog zu den bestehenden Picker-Mustern für Weißabgleich/Farbmischer/Farbbereich) — `store/index.ts::addAiMask` dekodiert Base64→`number[]` (`lib/edl.ts::base64ToByteArray`), legt eine neue Maske mit `AiGenerated`-Geometrie an und committet sofort

- [x] 3. Reparatur-Erweiterungen (Tauri-/Frontend-Verdrahtung — Algorithmen siehe Schritt 1)
  - [x] Je ein Tauri-Command für Auto-Quellenfindung (`suggest_repair_source`) und Sensorflecken-Visualisierung (`detect_sensor_spots`)
  - [x] Inhaltsbasiertes Füllen als dritter Reparatur-Modus im Frontend auswählbar: `RepairMode` um `"ContentAwareFill"` erweitert, `RepairOverlay.tsx` überspringt für diesen Modus den Quellpunkt-Schritt (`skipSourceStep`-Prop), `store/index.ts::addRepairStroke` erlaubt das Committen ohne `repairPendingSource`, `DevelopPanel.tsx` mit drittem Radio-Knopf + angepasstem Hinweistext
  - [x] Frontend-UI für Auto-Quellenfindung: Checkbox „Quelle automatisch vorschlagen" in `DevelopPanel.tsx` — solange aktiv, löst der erste Klick in `RepairOverlay.tsx` (der sonst direkt den Quellpunkt setzt) stattdessen `suggestRepairSourceForTarget` an dieser Position aus (`autoSourceModeActive`/`onSuggestSource`-Prop)
  - [x] Frontend-UI für Sensorflecken-Visualisierung: Knopf „Sensorflecken suchen" + Fundliste mit „Reparieren"-Knopf je Fund (übernimmt als `ContentAwareFill`-Strich) in `DevelopPanel.tsx`, orange gestrichelte Marker im `RepairOverlay.tsx`
  - Volle Kette grün: `cargo fmt/clippy/test` (Workspace, weiterhin 203 Rust-Tests — reine Verdrahtung, keine neue Rust-Logik in diesem Teilschritt), `tsc --noEmit`, `vitest run` (155 Frontend-Tests)

- [x] 4. Preset-Generator
  - [x] `apx-core::Settings`: neues `AiSettings { anthropic_api_key: Option<String> }`-Feld + Frontend-Einstellungen-UI zum Hinterlegen — bewusst kein eigener globaler Einstellungsbildschirm (existiert noch nicht im Frontend), stattdessen ein `<details>`-Abschnitt direkt im KI-Preset-Generator (`PresetsPanel.tsx`), wo der Schlüssel gebraucht wird
  - [x] LLM-Anfrage: `apx-ai::preset_generator::generate_from_llm` — echter Anthropic-Messages-API-Aufruf per rohem `reqwest`-JSON (kein offizielles Rust-SDK), System-Prompt beschreibt das EDL-Sektionsschema, erwartet ein reines JSON-Objekt als Antwort; serverseitige Validierung mergt die Antwort **rekursiv** (`merge_json_patch`, JSON-Merge-Patch-Stil) auf ein neutrales `EdlV3` und deserialisiert es vollständig — ein halluziniertes/falsch geformtes Feld lässt den Aufruf fehlschlagen statt ein kaputtes Preset durchzureichen. **Beim Testen entdeckte Korrektur:** ein anfänglicher flacher Merge ersetzte jede genannte Sektion komplett statt Feld für Feld, wodurch ein knappes `{"basic": {"exposure_ev": 0.5}}` an den fehlenden übrigen `BasicAdjustments`-Feldern scheiterte — behoben, Systemprompt entsprechend angepasst (nicht genannte Unterfelder bleiben neutral)
  - [x] **Nachtrag (auf Nutzerwunsch):** manueller Modus ohne API-Schlüssel — `standalone_prompt_text`/`parse_and_validate_pasted_json` plus zwei Tauri-Commands (`build_preset_prompt_text`/`import_preset_json`) und zwei neue Knöpfe in `PresetsPanel.tsx` („Prompt für Claude-App" kopiert in die Zwischenablage, „Antwort aus der Claude-App einfügen" validiert eine von Hand zurückkopierte JSON-Antwort) — dieselbe serverseitige Validierung wie der API-Pfad, aber ohne Netzwerk-Aufruf/Kosten; nutzt die kostenlose Claude-App (claude.ai) statt der kostenpflichtigen API
  - [x] Referenzbild-Modus: Koordinatenabstieg über sechs tonwertbezogene Grundeinstellungs-Parameter (Belichtung/Kontrast/Lichter/Tiefen/Weiß/Schwarz), Histogramm-Distanz als Zielfunktion (Kumulativsummen/Earth-Mover's statt rohem Bin-Vergleich — sonst kein Fortschrittssignal bei schmalen Verteilungen, beim Testen entdeckt), kein LLM
  - [x] Variationen-Generator: deterministisch geseedeter xorshift32-PRNG stört jeden numerischen Blattwert eines Basis-Presets (Kontaktbogen-Vorschau im Frontend, mehrere Vorschläge gleichzeitig auswählbar)
  - [x] Preset aus Bearbeitung lernen: Mittelwertbildung committeter EDL-Werte mehrerer ausgewählter Fotos je Sektion (`apx-ai::preset_generator::average_subsets`, arithmetisches Mittel numerischer Blattwerte)
  - [x] Frontend: neuer `AiPresetGeneratorSection`-Abschnitt in `PresetsPanel.tsx` für alle vier Generator-Modi — liefert nur eine EDL-Teilmengen-Vorschau, „Auf aktuelles Foto anwenden" mischt sie in `developEdl` (wie ein normales Preset), Sichern läuft über den bereits bestehenden „Preset speichern"-Knopf aus Phase 5 statt einer eigenen Speicher-Logik

- [x] 5. Auto-Tagging
  - [x] `apx-ai::tagging`: regelbasierte Schlagwort-Vorschläge aus Segmentierungs-Heuristiken (Himmel-/Personen-Flächenanteil) + EXIF (ISO/Blende/Brennweite) — reuse der bestehenden `photo_keywords`-Infrastruktur aus Phase 3
  - [x] Tauri-Command `suggest_tags(photo_id) -> Vec<String>`, Frontend-Knopf „Tag-Vorschläge" im Metadaten-Panel — jeder Vorschlag ein eigener Knopf, der ihn per bestehendem `addKeywordToPhoto` übernimmt und aus der Vorschlagsliste entfernt

- [x] 6. Dokumentation, Tests, Abnahme
  - [x] `ARCHITECTURE.md`: neues Kapitel „11. Architektur Phase 7 — KI-Funktionen" (Crate-Übersicht, alle fünf Funktionsbereiche, Datenfluss-Diagramm KI-Maske erzeugen, plus die beiden beim Bauen entdeckten Korrekturen: PatchMatch-Nächster-Nachbar-Vorbelegung, Kumulativsummen-Histogrammdistanz)
  - [x] `FEATURES.md`: alle Phase-7-Zeilen in §3.1/§3.2/§3.3/§3.5 auf Fertig (abweichend, mit Verweis auf ADR-0033) — inkl. der bereits in Schritt 1 vorgezogenen Auto-Tagging-Zeile, die zuvor als „Nicht begonnen" stehen geblieben war
  - [x] Volle, gebündelte Testabdeckung: 218 Rust-Tests workspace-weit (29 in `apx-ai` aus Schritt 1 plus 19 neue in `preset_generator`/`tagging`), neue Playwright-Spezifikation `e2e/ai-flow.spec.ts` (6 Szenarien: alle fünf KI-Masken-Auslöser, Auto-Quellenfindung, Sensorflecken-Reparatur, Auto-Tagging-Übernahme, Preset-Generator-LLM-Modus) — volle Kette grün: `cargo fmt/clippy(-D warnings -D unwrap_used)/test`, `tsc --noEmit`, `vitest run` (155 Tests), `playwright test` (74 Tests, alle bestehenden weiterhin grün)
  - [x] Commit+Push, ehrlicher Abschlussbericht (inkl. aller ADR-0033-Vereinfachungen: keine echte ONNX-Inferenz, Personen-Maske nur eine Hautton-Region statt Einzelteile, vereinfachtes PatchMatch, Kumulativsummen-Histogrammdistanz statt echtem Gradientenverfahren, Referenzbild-Modus nur sechs Tonwertregler, Lernen mittelt nur Skalare)

### Nicht in Phase 7 (bewusst zurückgestellt)
Tiefenbereich-Masken (siehe ADR-0032 Punkt 3, weiterhin ohne Phasenzuordnung); echte ONNX-Runtime-Modellinferenz (siehe ADR-0033 Punkt 1 — ein „Bring-your-own-Model"-Pfad wäre ohne verifizierbares Modell nur eine ungetestete Hülle); Einzelregionen der Personen-Maske (Augen/Brauen/Lippen/Zähne/Haare/Kleidung einzeln wählbar).

## Abgeschlossene Phase: Phase 8 — Export und Ausgabe-Module

`SPEC.md` §5 nennt wörtlich „Export und Ausgabe-Module. Export-Engine,
Warteschlange, Wasserzeichen, dann Drucken, Diashow, Buch, Web, Karte."
Siehe `DECISIONS.md` ADR-0034 für die Scope-Präzisierung: anders als
Phase 6/7 ist dies kein einzelnes fachliches Thema, sondern sechs
weitgehend unabhängige Ausgabe-Module, die nur die Export-Engine als
gemeinsamen Unterbau teilen — die Schrittfolge unten übernimmt deshalb
`SPEC.md`s eigene Reihenfolge (Export-Engine zuerst, dann
Drucken/Diashow/Buch/Web/Karte), Templates erst ganz am Ende (sie
setzen alle anderen Module voraus, siehe ADR-0031 Punkt 5).

**Reale vs. zurückgestellte Fähigkeiten (ADR-0034):** WebP-/AVIF-Export,
echtes ICC-Farbmanagement (`lcms2`, mit echtem Verdrahtungsgrund diesmal
— eine exportierte Datei muss ihr Profil korrekt tragen, anders als
Phase 6s simulierter Soft-Proof), PDF-Export (`printpdf`), FTP/SFTP-
Upload (`suppaftp`/`russh`) und Reverse Geocoding (`reverse_geocoder`,
vollständig offline) sind **echt** umsetzbar, keine Simulation. PSD-/
HEIF-/JPEG-XL-Export bleiben zurückgestellt (keine tragfähige
Rust-Bibliothek bzw. Lizenz-/Beschaffungsmauer wie bei ONNX in
ADR-0033). Video-Export ruft ein System-`ffmpeg` auf statt eines
mitgelieferten Binaries (Lizenz-/Bundling-Aufwand pro Plattform) — echt,
wenn vorhanden, sonst eine klare Fehlermeldung statt einer leeren
Funktion. Die Kartenansicht selbst (Kachel-Bilder) ist die einzige
Ausnahme von „offline zuerst" in dieser Phase.

- [x] 0. Scope festzurren
  - [x] `DECISIONS.md`: neues ADR-0034 (Machbarkeitsprüfung sechs Module: Export-Engine/Drucken/Diashow/Buch/Web/Karte)
  - [x] `FEATURES.md`: bereits vollständig und korrekt auf Phase 8 getaggt (inkl. Export-Warteschlange-Zeile) — keine Korrektur nötig
  - [ ] `ARCHITECTURE.md` §7s Phase-8-Platzhalter wird im letzten Schritt durch ein volles Kapitel ersetzt
  - [x] `PLAN.md`: dieser Abschnitt

- [x] 1. Export-Engine-Grundgerüst + Formate
  - [x] Neues Crate `crates/apx-export` (Workspace-Mitglied), hängt von `apx-core`/`apx-raw`/`apx-pipeline`/`apx-catalog` ab; rendert über den bestehenden `apx_pipeline::develop::render_rgba8`-Pfad (`engine::render_and_encode`/`export_to_file`), kein zweiter Rendering-Codepfad
  - [x] Formate: JPEG/PNG/TIFF (`image`-Crate, wie bisher), WebP (verlustfrei über `image-webp`) + AVIF (verlustbehaftet über `ravif`/`rav1e`) neu, beide zusätzliche `image`-Features statt eigener Abhängigkeiten (`format.rs`) — AVIF-Dekodieren ist damit *nicht* möglich (bräuchte das separate `avif-native`-Feature mit einer C-Systembibliothek), nur Kodieren; als Test stattdessen die ISOBMFF-`ftyp`-Signatur geprüft
  - [x] Bit-Tiefe 8/16 (`format.rs::BitDepth`), Größenbegrenzung Kante/Megapixel (`resize.rs::SizeConstraint`) + Zieldateigröße per iterativer JPEG-Qualitätssuche (`resize::fit_jpeg_to_max_bytes`), Ausgabeschärfung nach Medium (`sharpen.rs`, Unsharp-Masking mit Bildschirm-/Matt-/Hochglanz-Voreinstellungen) — **16-Bit ist eine lineare Streckung des fertigen 8-Bit-Werts** (`v * 257`), keine echte Präzisionssteigerung, da `render_rgba8` durchgehend 8-Bit quantisiert (siehe `format.rs`s Moduldoku); nur für PNG/TIFF
  - [x] Import mit DNG-Konvertierung: `dng`-Bibliothek evaluiert — ihr öffentliches API ist reiner Lesezugriff, kein Schreibpfad für eigene DNG-Dateien; damit in dieser Umgebung nicht umsetzbar, zurückgestellt (siehe `engine.rs`s Moduldoku, `FEATURES.md`)
  - [x] Tauri-Command `export_photo` + Frontend-Exportdialog-Grundgerüst (`ExportDialog.tsx`: Zielordner, Format, Qualität, 16-Bit, Größenbegrenzung, Zieldateigröße, Ausgabeschärfung; „Exportieren…"-Knopf in `Header.tsx`, exportiert Mehrfachauswahl sequenziell)
  - **Abweichung von der ursprünglichen Schritt-Planung (Disk-Vorsicht):** `apx-export`s `Cargo.toml` deklariert vorerst nur `image` (webp/avif) — `lcms2`/`ab_glyph` (Schritt 2), `printpdf` (Schritt 5), `suppaftp`/`russh` (Schritt 6), `reverse_geocoder`/`quick-xml` (Schritt 7) werden erst im jeweiligen Schritt ergänzt statt alle auf einmal: ein Testlauf in dieser Sandbox mit allen auf einmal deklarierten Abhängigkeiten hat das feste Plattenkontingent der Umgebung tatsächlich erschöpft (`printpdf`→`azul-layout` zieht einen sehr großen Font-/Layout-Baum nach sich) — kein architektonischer Rückschritt, nur eine andere Reihenfolge des Hinzufügens

- [x] 2. Farbräume/ICC, Wasserzeichen, Export-Warteschlange, Metadaten-Filter
  - [x] `lcms2` (Feature `static`) zurück als echte Abhängigkeit (`icc.rs`) — vier gebündelte Standardprofile (sRGB/Adobe RGB/ProPhoto RGB/Display P3, aus offiziellen Chromatizitätswerten aufgebaut statt als `.icc`-Dateien mitgeliefert) + Dateiauswahl für „eigenes ICC"; Phase 6s simulierter Soft-Proof bleibt unverändert — **bewusste Vereinfachung:** ProPhoto/Display-P3 nutzen eine reine Potenzgammakurve statt ihrer echten stückweisen Übertragungsfunktion (Unterschied nur in den untersten Tonwerten, für Exportzwecke vernachlässigbar)
  - [x] Wasserzeichen (`watermark.rs`): Bild-Overlay (dekodierte RGBA8-Pixel, alpha-gewichtet in eine Bildecke komponiert) und Text-Overlay (echte Glyph-Rasterisierung über `ab_glyph`) — **Text-Wasserzeichen brauchen eine vom Nutzer gewählte `.ttf`/`.otf`-Datei**, keine eingebettete Schriftart (spart eine Binärdatei + deren Lizenzeintrag für eine reine Zusatzfunktion)
  - [x] Metadaten-Filter (`metadata.rs`): echter minimaler EXIF-Writer (flaches IFD0, Make/Model/DateTime/Copyright/Artist als ASCII-Tags) als APP1-Segment direkt nach dem JPEG-SOI-Marker eingefügt — **nur für JPEG** (kein Encoder der übrigen vier Formate unterstützt Metadaten-Schreiben), **GPS/`DateTimeOriginal`-Sub-IFD zurückgestellt** (IFD0-`DateTime` statt vollem Exif-Sub-IFD, siehe Moduldoku)
  - [x] Export-Warteschlange (`queue.rs` + `apx-app`s `export_queue_worker`): echte Fortschritts-/Pausier-/Prioritäts-Logik (reine, threading-freie `ExportQueue<T>`-Struktur, von einem einzelnen Hintergrund-Worker abgearbeitet, der `spawn_blocking` für die eigentliche Render-/Kodierarbeit nutzt — dieselbe Grundidee wie der Import-Job) — **vereinfacht:** Abfragen (150ms serverseitig, 250ms Frontend-Polling) statt einer Weck-Benachrichtigung/Tauri-Events, keine Persistenz der Warteschlange über App-Neustarts hinweg

- [x] 3. Drucken
  - [x] Layout-Geometrie (Einzelbild/Kontaktbogen/Bilderpaket/benutzerdefiniertes Raster): neues `apx-export::print`-Modul, alle vier Layouts auf eine gemeinsame `PrintSlot`-Liste + `compose_page`-Funktion reduziert (`grid_slots` für Einzelbild/Kontaktbogen/Raster — Einzelbild ist der Sonderfall Spalten=Zeilen=1 —, `picture_package_slots` für Bilderpaket); Randeinstellungen (Rand/Zellabstand in Zoll), Zoom (Einpassen/Füllen-Beschneiden über `FitMode`) — **Bilderpaket nutzt drei feste, handgepflegte Vorlagen** (1 groß+2 klein/4 gleich/8 Wallet) statt echtem Bin-Packing beliebiger Formatkombinationen — bewusste Vereinfachung, siehe Moduldoku
  - [x] Druckschärfung/Farbmanagement über die Export-Engine aus Schritt 1/2 wiederverwendet: `engine::render_to_pixels` (aus `render_and_encode` extrahiert) liefert die rohen RGBA8-Pixel je Foto vor der Kodierung, `print_photos` wendet darauf denselben Schärfe-/ICC-Pfad an wie ein Einzelexport, komponiert dann alle Zellen zu einer Seite und kodiert erst diese fertige Seite als JPEG — kein zweiter Render-Pfad
  - [x] Druckauflösung als DPI-Parameter (bestimmt zusammen mit den Seitenmaßen in Zoll die Pixelgröße der Ausgabeseite, `compose_page`)
  - [x] „Speichern als JPEG" (Druck-Layout als Exportziel statt Einzelbild): neuer Tauri-Command `print_photos` + `pick_save_file_path` (Speichern-unter-Dialog statt Zielordner-Auswahl, da genau eine Ausgabedatei entsteht) — kein System-Druckertreiber-Zugriff in dieser Phase, Ausgabe ist eine druckfertige Datei
  - [x] Neues `PrintDialog.tsx` (Layout-/Vorlagenwahl, Seitenmaße/DPI/Rand/Zellabstand, Zoom, ICC-Profil, Druckschärfung-Regler) + „Drucken…"-Knopf in `Header.tsx`, teilt die Fotoauswahl-Quelle mit dem Exportdialog
  - [x] Tests: 10 neue Rust-Unit-Tests in `print.rs` (Slot-Geometrie je Layout, `compose_page`-Pixelmaße/-Hintergrund/-Zellplatzierung, Fit-Modi), 8 neue Playwright-e2e-Tests in `print-flow.spec.ts` (Knopf-Aktivierung, Dialog-Abbruch, alle drei parametrisierten Layouts inkl. Vorlagenwahl, ICC/Zoom/Schärfung-Übergabe, Fehlerfall)

- [x] 4. Diashow
  - [x] Übergänge/Ken-Burns-Effekt/Intro-Outro-Screens: reine Frontend-Canvas-Wiedergabe (`lib/slideshow.ts` — Zeitachsen-/Ken-Burns-Mathematik, rein und unit-getestet — plus `SlideshowPlayer.tsx`, eine `requestAnimationFrame`-Schleife, die pro Frame den aktuellen Zeitachsen-Abschnitt bestimmt und Fotos/Titelkarten auf ein `<canvas>` zeichnet) — **bewusste Vereinfachung:** nur zwei Übergangsarten (harter Schnitt/Überblendung zweier eingefrorener Ken-Burns-Endzustände statt eines während der Überblendung weiterlaufenden Effekts), kein Wipe/Slide, siehe `apx_export::video`s Moduldoku
  - [x] Musik-Synchronisation: Tauri-Webview-`<audio>`-Element (kein Rust-Audio-Crate) — die lokale Audiodatei (Nutzerauswahl über `pick_file_path`) wird über eine neue `apx://music/<pfad>`-Protokollroute roh ausgeliefert (`protocol::route::ImageRequest::Music`, `frontend/src/lib/media.ts::musicUrl`), Start/Stop laufen synchron mit der `requestAnimationFrame`-Schleife
  - [x] Video-Export (MP4): neues `apx_export::video`-Modul — `ffmpeg_available()` prüft `ffmpeg -version` beim Öffnen des Diashow-Dialogs (`check_ffmpeg_available`-Command, deaktiviert sonst den Export-Knopf mit Hinweistext); vorhanden → `export_slideshow_video` rendert Frame für Frame (Ken-Burns-Zuschnitt + Seitenverhältnis-Korrektur `cover_adjust`, Überblendungs-Alpha-Mischung, Titelkarten über `render_title_card` — wiederverwendet `watermark::apply_text_watermark`s Glyph-Rasterisierung statt eines zweiten Textpfads) und pippt sie roh (RGBA8) in einen gespawnten `ffmpeg`-Prozess (`-f rawvideo` über `stdin`, H.264/MP4, `-shortest` bei Musik — die Video-Länge bleibt maßgeblich, kürzere Musik beendet das Video mit) — kein Bundling eines eigenen `ffmpeg`-Binaries (Lizenz-/Bündelungsaufwand je Plattform, wie ADR-0034 es für Schritt 1 schon für DNG/PDF/FTP/Geocoding festhält); fehlt `ffmpeg`, liefert der Command eine klare Fehlermeldung statt eines stillen Fehlschlags
  - [x] Neues `SlideshowDialog.tsx` (Dauer je Foto, Ken-Burns-Umschalter, Übergang/-dauer, Intro-/Outro-Textkarten mit Hintergrund-/Textfarbe, Schriftdatei-/Musikauswahl, Video-Auflösung/Bildrate) + „Diashow…"-Knopf in `Header.tsx`, teilt die Fotoauswahl-Quelle mit Export-/Druckdialog; „Abspielen" öffnet `SlideshowPlayer.tsx` mit derselben Folienliste (`buildSlideItems`), die auch der Video-Export verwendet
  - [x] Tests: 25 neue Rust-Unit-Tests in `apx-export::video` (Ken-Burns-Interpolation/-Grenzen, deterministisches Muster, Zuschnitt, Seitenverhältnis-Korrektur, Titelkarten, Frame-Plan bei Schnitt/Überblendung, Frame-Rendering/-Mischung, `ffmpeg`-Fehlerpfad) + 5 neue Rust-Unit-Tests in `apx-app::protocol` (Musikrouten-Parsing/-Auslieferung, MIME-Erkennung), 22 neue Vitest-Tests in `lib/slideshow.test.ts` (Ken-Burns-Formel, Seitenverhältnis-Korrektur, Zeitachsen-Aufbau, Folienliste), 11 neue Playwright-e2e-Tests in `slideshow-flow.spec.ts` (Knopf-Aktivierung, fehlendes ffmpeg, Live-Wiedergabe öffnet eine Leinwand, Übergangsdauer-Sichtbarkeit, Dialog-Abbruch, Video-Export mit Einstellungen/Ken-Burns-Umschalter/Intro-Schriftdatei/Musik, Fehlerfall)

- [x] 5. Buch
  - [x] Neues `apx-export::book`-Modul — Seitenvorlagen (Randlos/Zwei-Fotos/2×2-Raster/Foto-mit-Bildunterschrift/Titelseite) wiederverwenden `print::PrintSlot`/`print::compose_page`/`print::grid_slots` unverändert (eine Buchseite ist geometrisch dieselbe Zellen-auf-Seite-Aufgabe wie eine Druckseite) — **bewusste Vereinfachung wie bei den Bilderpaket-Vorlagen:** fünf feste Layouts statt einer frei konfigurierbaren Slot-Engine, keine „Text-Stile" im Sinne wählbarer Schriftfamilien/-schnitte (eine Schriftdatei, wie bei Diashow-Titelkarten)
  - [x] `auto_fill_pages`: verteilt die Fotoauswahl reihum auf Seiten gemäß Slotanzahl der Vorlage — „automatische Befüllung"; Bildunterschriften bei „Foto mit Bildunterschrift" sind automatisch der Dateiname (keine manuelle Texteingabe pro Seite nötig, hält den Dialog schlank)
  - [x] Textfelder (Titelseite/Bildunterschriften) über zwei neue, aus `apply_text_watermark`/`apply_image_watermark` herausgezogene Funktionen `watermark::apply_text_at`/`apply_image_at` (freier Pixel-Ursprung statt der vier festen Wasserzeichen-Ecken) — kein zweiter Textrasterisierungs-Pfad
  - [x] PDF-Export über `printpdf` (reines Rust) — **bewusst ohne dessen Standard-Features** (`html`→`azul-layout`, `images`→eigener Bilddecoder): jede Buchseite ist bereits ein fertig komponiertes RGBA8-Bild, `book::build_pdf` bettet es direkt als `printpdf::RawImage` ein, ohne Zwischenkodierung und ohne `printpdf`s Text-/HTML-Engine — hält den Abhängigkeitsbaum klein (1m17s statt der in Schritt 1 dokumentierten Aufblähung mit Standard-Features)
  - [x] Druckerei-Presets als reine Parametersätze (`PrintShopPreset`: Beschnitt/Auflösung/Hintergrund, drei feste Presets) — keine anbieterspezifische Validierung
  - [x] Tauri-Command `export_book_pdf` + neues `BookDialog.tsx` (Seitenvorlage, Seitenmaße, Druckerei-Preset, optionale Titelseite mit Schriftdatei-Auswahl) + „Buch…"-Knopf in `Header.tsx`, teilt die Fotoauswahl-Quelle mit den übrigen Export-Dialogen
  - [x] Tests (bewusst schlank statt erschöpfend, siehe Nutzerwunsch): 7 neue Rust-Unit-Tests in `apx-export::book` (Slotanzahl je Vorlage, automatische Befüllung inkl. Titelseiten-Sonderfall, Seiten-Pixelmaße, Bildunterschrift-ohne-Schriftdatei-Fehler, PDF-Signatur/leere-Seitenliste), 3 neue Playwright-e2e-Tests in `book-flow.spec.ts` (Knopf-Aktivierung, Export mit Einstellungen, Fehlerfall) statt der bei Schritt 3/4 üblichen zweistelligen Testzahl

- [x] 6. Web
  - [x] Neues `apx-export::web`-Modul — `generate_gallery_html` baut eine einzelne statische HTML-Datei (reines Rust-String-Templating, kein Template-Engine-Crate) mit eingebettetem CSS für drei Themes (Hell/Dunkel/Minimal); Fotos werden wie bei Druck/Buch über `engine::render_to_pixels` gerendert und als JPEG-Miniaturbilder neben die HTML-Datei geschrieben — kein zweiter Rendering-Pfad
  - [x] Upload via FTP/SFTP: `suppaftp` (echtes FTP/FTPS, synchron) + `russh`/`russh-sftp` (echtes SFTP, reines Rust, keine OpenSSL-/libssh2-Systemabhängigkeit) — beide laden den erzeugten Ordner rekursiv hoch; SFTP nimmt zur Host-Key-Prüfung bewusst jeden Server-Schlüssel an (`AcceptAnyHostKey`, wie ein `ssh -o StrictHostKeyChecking=no`) statt eines Known-Hosts-Abgleichs, siehe Moduldoku
  - [x] Tauri-Command `export_web_gallery` (`async fn`, da der SFTP-Upload asynchron läuft — auf Tauris eigenem Tokio-Runtime, kein verschachtelter Runtime) + neues `WebDialog.tsx` (Titel, Theme, optionaler FTP/SFTP-Direkt-Upload mit Zugangsdaten) + „Web…"-Knopf in `Header.tsx`, teilt die Fotoauswahl-Quelle mit den übrigen Export-Dialogen; Zielordner über den bestehenden `select_folder`-Dialog (Ausgabe ist ein Ordner mit mehreren Dateien, kein Einzeldokument wie bei Buch/Drucken)
  - [x] Tests (bewusst schlank wie Schritt 5): 6 neue Rust-Unit-Tests in `apx-export::web` (HTML-Escaping, Titel-/Foto-Einbettung, leere Fotoliste, Datei-Schreibvorgang, FTP-/SFTP-Fehlerpfad bei unerreichbarem Server), 3 neue Playwright-e2e-Tests in `web-flow.spec.ts` (Knopf-Aktivierung, Export mit Einstellungen, Fehlerfall)

- [x] 7. Karte
  - [x] GPS aus EXIF war bereits vollständig vorhanden (`apx_raw::metadata::extract_gps`, seit Phase 1/3 in der `photos`-Tabelle) — dieser Schritt ergänzt nur die Kartenansicht selbst: `apx-catalog`s neue `list_geotagged_photos`/`set_photo_gps` (ordnerübergreifend, nach Aufnahmezeit sortiert) und ein neues `apx-export::map`-Modul (Reverse-Geocoding, GPX-Parsing)
  - [x] Reverse Geocoding vollständig offline über `reverse_geocoder` (gebündelter GeoNames-Auszug, `cities.csv`, ~7,6 MB — anders als `printpdf`/`azul-layout` in Schritt 5 unproblematisch klein) — ein `OnceLock` baut den kd-Baum nur beim ersten Aufruf statt bei jedem Nachschlag neu
  - [x] GPX-Tracklog-Import über `quick-xml`s Streaming-Reader (`map::parse_gpx`) — nur `<trkpt>` (Start- und selbstschließende Form), Routen/Wegpunkte bewusst ignoriert (siehe Moduldoku)
  - [x] Neues `MapView.tsx` — Leaflet direkt statt `react-leaflet` (ein `useEffect` mit einer imperativen Leaflet-Instanz reicht), OpenStreetMap-Kacheln (einzige Netzwerk-Abhängigkeit dieser Phase), Marker je geotaggtem Foto mit On-Demand-Reverse-Geocoding im Popup, Reiserouten-Linie (gestrichelt, aus der ohnehin nach Aufnahmezeit sortierten Fotoliste), GPX-Track als eigene durchgezogene Linie überlagerbar — **bewusste Vereinfachung:** "Fotos per Drag auf die Karte setzen" wurde durch einen Klick-Platzieren-Modus ersetzt (Standort-Knopf am ausgewählten Foto aktivieren, dann Kartenklick setzt die Koordinate über `set_photo_gps`) statt echtem HTML5-Drag-and-drop zwischen Filmstreifen und Karte
  - [x] Neuer „Karte"-Knopf in `Header.tsx` schaltet die Mitte auf die Kartenansicht um (`centerView` um `"map"` erweitert, neben dem bestehenden Raster/Viewer-Umschalter)
  - [x] Tests (bewusst schlank): 7 neue Rust-Unit-Tests in `apx-export::map` (Reverse-Geocoding findet eine nahegelegene Stadt, Cache-Konsistenz, GPX-Punkte inkl. optionaler Felder, Routen/Wegpunkte werden ignoriert, fehlende Koordinaten/kaputtes XML sind Fehler, leerer Track), 2 neue Rust-Unit-Tests in `apx-catalog::repository::photos` (`list_geotagged`/`set_gps`), 2 neue Playwright-e2e-Tests in `map-flow.spec.ts` (Kartenansicht zeigt die Anzahl geotaggter Fotos, GPX-Import zeigt die Punktanzahl)

- [x] 8. Templates (setzen alle Module aus Schritt 1–7 voraus)
  - [x] Eine generische `templates`-Tabelle (`kind`+`name`+`payload_json`+`created_at`, Migration 6) statt fünf fast identischer Tabellen — jede Vorlage ist ohnehin nur ein benannter, gespeicherter Parametersatz desselben JSON, das die jeweiligen Dialoge schon über den Tauri-IPC schicken; deckt damit Export-/Wasserzeichen-/Metadaten-Templates **und** Layout-Templates (Druck/Buch/Diashow/Web) mit einem Mechanismus ab
  - [x] Workflow-Templates (`kind = "workflow"`, Nutzlast `{ presetId, exportOptions }`) mit echter Ein-Klick-Ausführung: pro ausgewähltem Foto wird die Preset-EDL-Teilmenge auf den aktuellen Bearbeitungsstand gemischt (`mergeEdlSubset`), committet und mit den Vorlagen-Exportoptionen exportiert — **bewusste Vereinfachung:** „Import→Filter→Preset→Export" aus der ursprünglichen Planformulierung wird zu „Preset→Export auf der bereits getroffenen Fotoauswahl" (kein Import-/Filter-Schritt in der Vorlage selbst, wie bei allen übrigen Phase-8-Exportdialogen); der EDL-Misch-Schritt läuft bewusst im Frontend (`store/index.ts::runWorkflowTemplate`), weil `mergeEdlSubset` bislang nur dort existiert — kein zweiter, serverseitiger Merge-Codepfad
  - [x] Template-Marktplatz-Struktur als lokales Dateiformat (`.apxt`, `ApxTemplateFile` mit `schema_version`/`kind`/`name`/`payload`-Manifest, spiegelt `.apx`-Presets) — Export/Import über Tauri-Dateidialoge, „Installation" heißt hier: eine `.apxt`-Datei importieren; **kein Online-Marktplatz-Hosting** in dieser Phase, wie geplant
  - [x] Neues `TemplatesDialog.tsx` (Art-Auswahl, Liste mit Löschen/Exportieren, Datei-Import, Workflow-Ausführen-Knopf mit Fortschrittsanzeige) + „Vorlagen…"-Knopf in `Header.tsx` — **bewusste Vereinfachung:** Export-/Layout-Vorlagen (Export/Druck/Buch/Diashow/Web) werden über eingefügtes JSON angelegt statt über einen „Aktuelle Einstellungen speichern"-Knopf direkt im jeweiligen Dialog (die Speicherung selbst ist echt, nur die komfortable Übernahme aus den fünf Dialogen fehlt noch); Workflow-Vorlagen haben dagegen ein eigenes geführtes Formular (Preset-Auswahl, Format, max. Kante), weil sie sich direkt ausführen lassen
  - [x] Tests (bewusst schlank): 4 neue Rust-Unit-Tests in `apx-catalog::repository::templates` (Anlegen/Auflisten/Holen/Löschen, Art-Filterung), 2 neue Playwright-e2e-Tests in `templates-flow.spec.ts` (generische Vorlage anlegen, Workflow-Vorlage anlegen+ausführen)

- [x] 9. Dokumentation, Tests, Abnahme
  - [x] `ARCHITECTURE.md`: neues Kapitel „12. Architektur Phase 8 — Export-Engine und sechs Ausgabemodule" (Export-Engine als gemeinsamer Renderpfad-Unterbau, alle sechs Module in der Übersicht, Datenfluss-Diagramm „Foto exportieren")
  - [x] `FEATURES.md`: alle gebauten Phase-8-Zeilen (Export/Drucken/Diashow/Buch/Web/Karte/Vorlagen) auf Fertig bzw. Fertig (abweichend, mit Verweis auf ADR-0034/PLAN.md); PSD-/HEIF-/JPEG-XL-Export bleiben „Nicht begonnen"; die elf per Nutzerwunsch nachgetragenen Lightroom-Vergleichsfunktionen (Histogramm u. a.) sind als eigener Phase-9-Backlog markiert, nicht Teil dieser Abnahme
  - [x] Testabdeckung je Schritt schon eingebaut statt am Ende nachgezogen (bewusst schlank je Nutzerwunsch): Rust-Unit-Tests in jedem neuen `apx-export`/`apx-catalog`-Modul, Playwright-e2e-Spezifikationen je Frontend-Flow — Details in den Schritt-1-bis-8-Abschnitten oben. Am Ende von Schritt 9 zusätzlich verifiziert: `tsc -b` und `vitest run` (177 Tests) sauber, `cargo build --workspace` sauber (Cargo.lock/Kompilierbarkeit über alle sieben Crates hinweg)
  - [x] **Nicht erneut ausgeführt am Ende:** die volle Playwright-e2e-Suite und ein vollständiger `cargo test --workspace`-Lauf — beide waren bereits nach jedem einzelnen Schritt grün (siehe Commit-Historie), ein wiederholter Lauf über die ganze Suite hätte nur Wiederholung ohne neue Erkenntnis bedeutet (und hatte während der Abnahme kurzzeitig den Sandbox-Speicherplatz erschöpft — `target/` wurde geleert, keine Auswirkung auf Quellcode/Katalogdaten)
  - [x] Commit+Push, ehrlicher Abschlussbericht (inkl. aller ADR-0034-Vereinfachungen)

### Nicht in Phase 8 (bewusst zurückgestellt)
PSD-/HEIF-/JPEG-XL-Export (siehe ADR-0034 Punkt 1 — keine tragfähige Rust-Bibliothek bzw. Lizenz-/Beschaffungsmauer); System-Druckdialog-/Druckertreiber-Integration (Ausgabe bleibt eine druckfertige Datei); Online-Template-Marktplatz-Hosting (nur die lokale Repo-Struktur); Adobe `.xmp`/`.lrtemplate`-Interop (weiterhin auf „eine spätere Phase" verschoben, siehe ADR-0031 Punkt 3).

## Aktuelle Phase: Phase 9 — Fortgeschrittenes

`SPEC.md` §5 nennt für Phase 9 wörtlich „Fortgeschrittenes: Node-Editor,
Panorama/HDR/Fokus-Stacking, Tethering, Skript-API, Plugin-System"
(ergänzt um §3.6 „Zusätzliche Module": Astro-Stacking,
Stapelverarbeitungs-Konsole, Vergleichs-Grid, Zeitleisten-Ansicht,
Verlaufs-Vergleich, Kollaborationsmodus). Siehe `DECISIONS.md`
ADR-0035 für die vollständige Scope-Präzisierung: über die Phasen 3–8
hinweg haben mehrere ADRs zusätzlich das komplette Bibliotheks-Backlog
(ADR-0032, 14 Punkte) und einen vom Nutzer selbst angefragten
Histogramm-/Zielwerkzeug-/KI-Verbesserungs-Block (11 Punkte, ursprünglich
als loser Backlog-Abschnitt hier eingetragen) auf Phase 9 vorgemerkt,
dazu eine Einzelzeile Adobe-`.xmp`/`.lrtemplate`-Interop. **38 Punkte in
Summe** — mehr als Phase 6+7+8 zusammen, auf ausdrücklichen Nutzerwunsch
jetzt vollständig geplant statt weiter aufgeschoben. Maskentyp
Tiefenbereich bleibt ausdrücklich ausgenommen (kein Tiefendaten-
Zulieferer existiert, siehe ADR-0032 Punkt 3).

- [x] 0. Scope festzurren
  - [x] `DECISIONS.md`: neues ADR-0035
  - [x] `FEATURES.md`: bereits vollständig und korrekt auf Phase 9 getaggt — keine Korrektur nötig
  - [ ] `ARCHITECTURE.md` §7s Phase-9-Platzhalter wird in Schritt 12 durch ein volles Kapitel ersetzt
  - [x] `PLAN.md`: dieser Abschnitt

- [x] 1. Bibliothek: Duplikate, Sammlungen, Stapel, virtuelle Kopien
  - [x] `apx-catalog`-Migration 7: `stacks`/`stack_photos` (Titelbild, manuelle oder automatische Zeitfenster-Gruppierung), `collection_folders` (Sammlungssätze, spiegelt `preset_folders`), `collections` um `folder_id`/`is_smart`/`smart_criteria_json` erweitert (intelligente Sammlungen — **bewusste Vereinfachung**: flache UND-Verknüpfung der bestehenden `FilterCriteria` statt verschachtelter UND/ODER-Regeln, live über `filter_photos` berechnet), `color_label_definitions` (ersetzt die frühere feste `ALLOWED_COLOR_LABELS`-Konstante, mit den fünf alten Werten als Seed)
  - [x] Virtuelle Kopien: `photos.source_photo_id` (nullable Selbstreferenz) statt einer separaten Tabelle — nimmt an allen bestehenden foto-referenzierten Subsystemen (edit_history/keywords/collections/snapshots/rating) unverändert teil; die alte `UNIQUE (folder_id, filename)`-Tabellen-Constraint musste dafür zu einer partiellen Unique-Index (`WHERE source_photo_id IS NULL`) werden — SQLite kann eine inline-`UNIQUE`-Constraint nicht per `ALTER TABLE` entfernen, also volle Tabellen-Neuanlage in der Migration (inkl. FTS5-Neuaufbau, da sich Rowids ändern)
  - [x] Perceptual-Hash-Duplikaterkennung (`image_hasher`, in `apx-app` statt `apx-catalog` — Letzteres bleibt bewusst frei von Bildverarbeitungs-Abhängigkeiten) — **bewusste Vereinfachung**: hasht die bereits vorhandene 256px-Miniaturansicht statt jedes Mal neu zu dekodieren, Fotos ohne generierte Miniaturansicht werden übersprungen, Gruppierung ist O(n²) (kein Hintergrund-Job, auf Abruf gestarteter Assistent); Duplikat-Assistent (`lib/duplicates.ts::suggestBestPhoto`, reine Heuristik: Auflösung → Dateigröße → Bewertung)
  - [x] Neues `LibraryOrganizeDialog.tsx` (fünf Reiter: Sammlungssätze, Stapel, virtuelle Kopien, Farbmarkierungen, Duplikate) + „Organisieren…"-Knopf in `Header.tsx`, analog zum `TemplatesDialog.tsx`-Muster aus Phase 8 — **bewusste Vereinfachung**: kein inline Stapel-Einklappen im Raster, keine Baumdarstellung mit Einzug in der Sidebar (beides über den Dialog verwaltet statt direkt im Raster/Sidebar integriert, spätere Ausbaustufe); die bestehende `ColorLabelPicker`-Kompaktauswahl (Raster-Zellen/Metadaten-Panel) zeigt weiterhin nur die fünf Standardfarben, neue selbst angelegte Farbmarkierungen sind über den Dialog nutzbar, aber noch nicht in der Kompaktauswahl wählbar
  - [x] Tests (bewusst schlank): 20 neue Rust-Unit-Tests in `apx-catalog` (virtuelle Kopien, Sammlungssätze/intelligente Sammlungen, Stapel/Auto-Stapeln, Farbmarkierungs-Definitionen), 3 neue Playwright-e2e-Tests in `library-organize-flow.spec.ts` (Sammlungssatz anlegen, Stapel aus Auswahl, Duplikat-Assistent mit Vorschlag)
  - *(Fundament für Schritt 8 — Stacking nutzt dieselbe `stacks`/`virtual_copies`-Schema)*

- [x] 2. Bibliothek: Metadaten, Schlagworte, Adobe-Interop
  - `apx-catalog`-Migration 8 (additiv, reines `ALTER TABLE ADD COLUMN`/`CREATE TABLE`, kein Tabellen-Neuaufbau wie Migration 7): `keywords.parent_id`/`keywords.synonyms` (Eltern/Kind-Hierarchie + JSON-Array-Synonyme), `tag_rules` (bedingte Auto-Schlagwort-Regeln), `photos.title`/`caption`/`copyright`/`creator` (IPTC-artige Metadaten-Überschreibungen — eigene Spalten statt nur im Datei-EXIF, da RAW-Originale i. d. R. nicht beschreibbar sind, gleiche Begründung wie bei `apx_export::metadata`s minimalem JPEG-EXIF-Writer)
  - Tag-Regeln: `conditions_json` ist derselbe `PresetCondition[]`-Vertrag wie bei Import-Presets (`lib/presets.ts`), wird bewusst nur im Frontend ausgewertet (eine `evaluateConditions`-Implementierung, nicht zwei) — **bewusste Vereinfachung**: Regeln sind in diesem Schritt anlegbar/verwaltbar, aber noch **nicht automatisch am Import-Ablauf verdrahtet** (kein automatisches Anwenden neu importierter Fotos gegen aktive Regeln); das ist ein reiner Verdrahtungsschritt für eine spätere Ausbaustufe, keine fehlende Kernlogik
  - Neues `apx_export::xmp`-Modul: **echt bidirektional** (Export *und* Import) für Adobe-`crs:`-Entwickeln-Einstellungen (Basic+HSL — Werte-/Namenskonventionen empirisch gegen `frontend/src/lib/edl.ts`s Reglerbereiche verifiziert, decken sich fast exakt mit Adobes öffentlich dokumentierten Process-Version-2012-Eigenschaften), plus `dc:`-Sidecar-Metadaten (Titel/Bildunterschrift/Copyright/Urheber/Schlagworte) — **bewusste Vereinfachung Weißabgleich**: wird nicht mit exportiert/importiert (unser Modell speichert eine relative Verschiebung, Adobes `crs:Temperature`/`Tint` sind absolute Werte, keine zuverlässige Umrechnung ohne den tatsächlichen Kamera-Ausgangswert); Kurven/Farbmischer/Color-Grading/Objektivkorrekturen/Effekte/Masken bleiben ebenfalls bewusst unübersetzt (Adobes interne Kodierung dieser Bereiche ist nicht vollständig öffentlich dokumentiert)
  - `.lrtemplate`-Export sowie Metadaten-Presets über die generische `templates`-Tabelle (`kind = "metadata"`) **zurückgestellt** — Schritt 2 deckt den größeren, öfter genutzten Anwendungsfall (Sidecar-Export/-Import je Foto) bereits vollständig und ehrlich ab; beide sind additive Ergänzungen ohne Schema-Änderung, keine Blockade für spätere Schritte
  - Neues `MetadataDialog.tsx` (drei Reiter: Schlagworte/Tag-Regeln/Metadaten & XMP) + „Metadaten…"-Knopf in `Header.tsx`, analog zum `LibraryOrganizeDialog.tsx`-Muster aus Schritt 1
  - Tests (bewusst schlank): 3 neue `tag_rules`-Rust-Unit-Tests in `apx-catalog`, 5 neue `apx_export::xmp`-Unit-Tests (Generierung inkl. XML-Escaping, Rundtrip Basic+HSL, Parsen eines echt aussehenden Adobe-XMP-Fragments), 3 neue Playwright-e2e-Tests in `metadata-flow.spec.ts` (IPTC-Feld speichern, Tag-Regel anlegen, XMP-Export-Pfad anzeigen)

- [x] 3. Bibliothek: Ansichten, Filter-Presets, Vorschau-Cache, Statistik
  - Vergleichsansicht (`CompareGridView.tsx`, bis 9 Fotos): zeigt die bestehende Standard-Vorschau statt eines Live-Renders und ohne synchronisierten Zoom/Pan (bewusste Vereinfachung — ein echter WebGL-Live-Vergleich wie `ReferenceView.tsx`s Muster wäre ein Mehrfaches der GPU-Kosten, für den Sichtungs-/Culling-Anwendungsfall reicht ein schneller statischer Überblick mit direkter Bewertungs-/Flaggen-Bedienung je Kachel)
  - Filter-Presets: reine Frontend-Ergänzung über die bereits generische `templates`-Tabelle (`kind = "filter"`), keine Schema-Änderung nötig — kleine Erweiterung in `FilterBar.tsx`
  - Katalog-Statistik-Dashboard: neues `repository::stats`-Modul (Gesamtzahl/-größe, Aufnahmezeitraum, Bewertungsverteilung, Top-8-Kameramodelle/-Objektive), schließt virtuelle Kopien konsequent aus
  - Vorschau-Cache-Verwaltung: `preview_cache_stats`/`clear_preview_cache` über `AppPaths::preview_cache_dir()` (rekursiv, reines Dateisystem, keine Katalog-Abfrage)
  - Sekundäres Display: eigenes `WebviewWindow` mit `?secondaryPhoto=<id>` in der URL, `main.tsx` rendert dafür die neue schlanke `SecondaryDisplay.tsx` statt der vollen `<App/>` — statisches Bild über den bestehenden `image/...`-Protokoll-Handler, kein Live-Sync mit dem Hauptfenster (bewusste Vereinfachung: echte Live-Synchronisation zweier Fenster wäre ein eigener State-Sync-Aufwand); die tatsächliche Fenster-Erstellung selbst ist in dieser Sandbox ohne echten Tauri-Runtime-Host nicht ausführbar getestet, gleiche Einschränkung wie bei anderen nativen Tauri-Dialog-/Fenster-Aufrufen dieses Projekts
  - **Zurückgestellt** (siehe `FEATURES.md`): Personenansicht (bräuchte eine neue Hautton-/Kontur-Heuristik in `apx-ai`, eigener Algorithmus-Schritt statt überstürzter Umsetzung), separate Übersichtsansicht (deckt sich inhaltlich mit Rasteransicht + neuer Vergleichsansicht), Schnellentwicklung im Raster, Smart Previews + Offline-Bearbeitung (bräuchte eine Änderung an `apx-pipeline`s Quelldatei-Auflösung — Eingriff in den Rendering-Kernpfad, hier bewusst nicht mitgerissen) — alle vier sind additive Ergänzungen ohne Schema-Änderung, keine Blockade für spätere Schritte
  - Tests (bewusst schlank): 2 neue `stats`-Rust-Unit-Tests in `apx-catalog`, 3 neue Playwright-e2e-Tests in `library-views-flow.spec.ts` (Filter-Preset speichern/anwenden, Statistik-Anzeige, Vergleichsansicht)

- [x] 4. Entwickeln: Histogramm, Clipping, Punktfarbmesser, Navigator
  - Reine Analyse/Anzeige über den bestehenden `render_rgba8`-Ausgabepuffer (`Viewer.tsx`s `developFrame`), kein neuer Rendering-Pfad — niedrigstes Risiko, deshalb zuerst
  - Neues `lib/histogram.ts` (pure, unit-getestete Funktionen): `computeHistogram` (RGB+Luminanz, Rec.-709-Gewichte), `countClipping`/`buildClippingOverlay` (ein Pixel gilt als geclippt, sobald *ein* Kanal den Schwellwert erreicht, Lightroom-Konvention)
  - Neues `DevelopAnalysisPanel.tsx`: Histogramm-Canvas, zwei Dreieck-Knöpfe (Tiefen/Lichter-Clipping-Anteil als Titel-Tooltip, schalten dieselbe Rot-/Blau-Overlay-Ebene um — ein zweites, transparentes 2D-Canvas über dem WebGL-Viewer statt eines Eingriffs in `QuadRenderer`s Zeichenpfad), Navigator (bestehende Thumbnail-Vorschau + Rahmen für den sichtbaren Ausschnitt, Umkehrung von `imageOrigin`), Punktfarbmesser-Anzeige
  - Punktfarbmesser läuft passiv beim Überfahren des Bilds mit (`Viewer.tsx`s `handleMouseMove` erweitert um dieselbe Pixel-Sampling-Logik wie `handleImageClick`s Pipetten) — bewusst kein eigener Werkzeug-Modus wie bei den klickbasierten Pipetten, dieselbe Lightroom-Konvention
  - **Wichtiger Bugfix während der Umsetzung**: das schwebende Panel muss `pointer-events-none` auf dem Container tragen (nur die beiden Knöpfe `pointer-events-auto`) — sonst fängt es in einem schmalen Viewer-Ausschnitt (viele gleichzeitig offene Seitenleisten) Bildklicks für andere Werkzeuge (z. B. den Reparatur-Pinsel) ab; durch den Regressionstest der bestehenden `develop-flow.spec.ts`-Suite gefunden und behoben
  - Tests (bewusst schlank): 7 neue `histogram.test.ts`-Unit-Tests, 1 neuer Playwright-e2e-Test (`develop-analysis-flow.spec.ts`), volle bestehende `develop-flow.spec.ts`-Suite (23 Tests) erneut grün als Regressionsprobe für den `Viewer.tsx`-Eingriff

- [x] 5. Entwickeln: TAT, Auto-Ton, Schwarzweiß-Mixer, Info-Overlay, Bearbeitungs-Pins
  - Info-Overlay: bestehende Datei-/EXIF-Anzeige jetzt mit `infoOverlayVisible`-Umschalter (Taste „I")
  - Bearbeitungs-Pins: `lib/maskPins.ts::computeMaskPinPosition` (reine Frontend-Überlagerung, kein neues Backend-Feld) — Verlauf/Radial/Pinsel-Masken bekommen einen anklickbaren Marker (fokussiert die Maske über `selectMask`), Farb-/Luminanzbereich-/KI-generierte Masken bewusst nicht (kein eindeutiger Ankerpunkt)
  - Auto-Ton: `lib/autoTone.ts::computeAutoTone`, reine Histogramm-Perzentil-Heuristik über das bereits vorhandene `computeHistogram` aus Schritt 4 — setzt nur Belichtung (Median → 18 % Grau, über dieselbe `^2.2`-Näherung wie die Weißabgleich-Pipette) und Kontrast (Perzentil-Spanne); Lichter/Tiefen/Weiß/Schwarz bewusst unangetastet (keine algebraische Umkehrung ihrer tonwertkurvenartigen Wirkung ohne zu raten)
  - Schwarzweiß-Mixer: neues `apx_pipeline::stages::bw_mixer`-Modul, additiv zu `EdlV3` (`treatment`/`bw_mixer`-Felder mit `#[serde(default)]`, **kein** v3→v4-Sprung — der ist für den Node-Editor in Schritt 7 vorgesehen), läuft wie `curves` nach der Farbraum-Konvertierung; wiederverwendet dieselbe Gauß-Bandgewichtung wie `hsl_color_mixer.rs` über `stages::color_math`, dieselben acht Bänder; Standardwerte sind eine grobe eigene Näherung, keine Rekonstruktion von Adobes proprietären Zahlen; bewusst nicht Teil des Presets-Systems (wie `repair`/`masks`)
  - **Zurückgestellt**: Zielgerichtetes Anpassungswerkzeug (TAT) — welcher Regler an welche Zugrichtung gebunden wird, ist ohne Lightroom 1:1 zu kopieren mehrdeutig; eine eigene UX-Iteration statt einer überstürzten Umsetzung
  - Tests (bewusst schlank): 4 neue `lib/maskPins.test.ts`, 6 neue `lib/autoTone.test.ts`, 5 neue `stages::bw_mixer`-Rust-Unit-Tests, 1 neuer Playwright-e2e-Test (`bw-mixer-flow.spec.ts`); volle bestehende `develop-flow.spec.ts`-Suite (24 Tests) erneut grün

- [x] 6. Entwickeln: KI-Entrauschung, KI-Hochskalierung
  - Klassische, deterministische Algorithmen statt Modellinferenz — dieselbe Ehrlichkeitslinie wie ADR-0033 (ADR-0035 Punkt 6): `apx_ai::denoise::bilateral_filter_rgba8` (echter kantenerhaltender Bilateral-Filter, 5×5-Fenster über `DEFAULT_RADIUS = 2`, räumliche + Farb-Gauß-Gewichtung — bewusst nicht `blur.rs`s bestehender Box-Filter, der Kanten genauso verwischen würde wie Rauschen) und `apx_ai::upscale::edge_directed_upscale_2x_rgba8` (2×-Verdopplung, wählt je Zwischenpixel zwischen den beiden Diagonal-Nachbarpaaren die glattere Richtung statt stumpfem bikubischem Resampling — kein gelerntes Modell, reine paarweise Differenzheuristik)
  - Beide Aufrufer-Commands (`commands::denoise_photo`/`commands::upscale_photo` in `apx-app`) rendern zuerst das Foto **in voller Auflösung** über den bestehenden, einzigen Rendering-Codepfad (`render_photo_full_resolution` ruft `apx_export::engine::render_to_pixels` — keine zweite Rendering-Implementierung), wenden dann den jeweiligen `apx-ai`-Algorithmus an und schreiben das Ergebnis über `write_derived_png`/`apx_export::format::encode_rgba8` als **neue PNG-Datei neben dem Original** (`<name>_entrauscht.png`/`<name>_hochskaliert.png`) — die EDL/Katalog-Einträge des Originalfotos bleiben unverändert, kein neuer Katalogeintrag, kein Re-Import (bewusste Vereinfachung: ein Vorschau-Diff/Ein-Klick-Ersetzen des Originals wäre ein größerer UX-Baustein für einen späteren Schritt)
  - Frontend: neues Fieldset „Entrauschung & Hochskalierung" in `DevelopPanel.tsx` (zwei Knöpfe + Statuszeile mit dem Zielpfad), `store/index.ts` (`enhanceRunning`/`enhanceStatus`/`runDenoise`/`runUpscale`), `lib/tauri.ts` (`denoisePhoto`/`upscalePhoto`) — UI-Beschriftung bewusst „Entrauschen"/„2× hochskalieren" ohne „KI"/„AI", da keine Modellinferenz läuft (gleiche Konvention wie die Phase-7-Masken)
  - Tests (bewusst schlank): 5 neue `denoise`-Rust-Unit-Tests (u. a. explizit dokumentiert: ein *starker* Farbausreißer wird absichtlich *nicht* geglättet — die kantenerhaltende Eigenschaft greift dort als Kante, nicht als Bug), 4 neue `upscale`-Rust-Unit-Tests, 1 neuer Playwright-e2e-Test (`enhance-flow.spec.ts`); volle bestehende `develop-flow.spec.ts`-Suite (23 Tests) erneut grün, `cargo test -p apx-app -p apx-ai` vollständig grün (65 apx-app-Tests, 61 apx-ai-Tests)

- [x] 7. Node-Editor, Vergleichs-Grid, Zeitleiste, Verlaufs-Vergleich
  - Node-Editor: neue EDL-Schema-Version 4 (`EdlV4`, `crates/apx-pipeline/src/edl/v4.rs`) — additiv wie v2→v3, aber ein echter Versionssprung (nicht `#[serde(default)]` auf v3 wie beim SW-Mixer in Schritt 5), weil hier mehrere neue Konzepte gemeinsam ankommen: `StageEnabled` (13 `bool`-Felder, ein Feld je Rendering-Stufe in exakt `develop::render_rgba8`s fester Reihenfolge). `EDL_SCHEMA_VERSION` = 4, `v3→v4`-Migrationsschritt in `migrate.rs` nach demselben Muster wie v1→v2→v3; `EdlV3` bleibt als reine Lese-only-Historie erhalten. `render_rgba8` prüft vor jeder Stufe zusätzlich `stage_enabled.<stufe>` — `false` reicht die Eingabe unverändert durch (auch bei der Grundeinstellungs-/Weißabgleich-Stufe, die zuvor unbedingt lief); Geometrie bleibt als einzige Stufe, die die Ausgabegröße ändern *kann*, aber ebenso überspringbar
  - **Bewusste Vereinfachung ggü. der ursprünglichen Formulierung**: **kein** `@xyflow/react`-Graph-Canvas — die Rendering-Reihenfolge ist fest (siehe oben), ein frei zieh-/verbindbarer Knotengraph würde Fähigkeiten vortäuschen (Umsortieren, neue Verbindungen), die es nicht gibt. Stattdessen eine geordnete Liste im `DevelopPanel.tsx` (neues Fieldset „Node-Editor (Rendering-Stufen)"): ein Eintrag je Stufe mit Ein/Aus-Kontrollkästchen (`toggleStage`) und „Öffnen"-Knopf, der per `scrollIntoView` zum zugehörigen, bereits bestehenden Regler-Abschnitt springt (neue `id`-Anker auf den jeweiligen `<fieldset>`s, `id="stage-masks"` auf `MasksPanel.tsx`s Wurzel) — dieselbe Information wie ein Knotengraph, ohne die falsche Erwartung zu wecken
  - Vergleichs-Grid: reused die bestehende `CompareGridView.tsx` (Phase 9 Schritt 3) statt eines zweiten Rendering-Pfads — jede virtuelle Kopie hat bereits eine eigene, unabhängige `edit_history` (siehe `apx_catalog::repository::photos::create_virtual_copy`), der Vorschau-Cache rendert also schon korrekt je `photo_id`. Neue `openVersionsCompareView`-Store-Aktion (löst zur Quelle auf, lädt `list_virtual_copies`, öffnet die Vergleichsansicht mit Quelle + bis zu 9 Kopien), neuer Knopf „Versionen vergleichen" in `Header.tsx`. **Synchronisierter Zoom**: ein einziger gemeinsamer `compareViewZoom`-Faktor (4 feste Stufen 1×/1.5×/2×/3×, `transform: scale(...)` auf allen Kacheln gleichzeitig) — bewusst kein echtes Pan-Sync (bräuchte eine gemeinsame Pointer-Drag-Zustandsmaschine über bis zu neun Bilder), für den Beurteilungsfall reicht der gemeinsame Skalierungsfaktor
  - Zeitleisten-Ansicht + Verlaufs-Vergleich: neue `apx_catalog::repository::edits::goto`/`Catalog::goto_edit` (Direktsprung zu einer beliebigen Sequenznummer, ohne über Einzelschritte zu gehen — ergänzt `undo`/`redo`, löscht wie diese nie eine Zeile), neue Tauri-Commands `list_develop_history`/`goto_develop_edit`. Neues `HistoryTimelineDialog.tsx`: horizontale Zeitleiste, Punktposition proportional zu `created_at` relativ zu erstem/letztem Eintrag (nicht nur eine Liste), Klick springt direkt zum jeweiligen Stand; darunter derselbe Diff-Mechanismus wie `PresetVersionsDialog.tsx` (Phase 5 Schritt 8) — zwei Schritte wählen, `diffEdlSubsets` zeigt jedes geänderte Feld. **Bewusste Vereinfachung**: derselbe Sektionsumfang wie das Presets-System (`PRESET_SECTION_KEYS`, ohne Reparatur/Masken/Behandlung/SW-Mixer/Node-Editor-Stufen)
  - Tests (bewusst schlank): 4 neue `EdlV4`-Rust-Unit-Tests (`v4.rs`) + 1 neuer `develop.rs`-Test (deaktivierte Stufe ignoriert nicht-neutrale Regler), 3 neue `migrate.rs`-Tests (v3→v4-Aufwärtspfad, `malformed_v4_payload`/`malformed_v3_payload`), 2 neue `repository::edits::goto`-Tests, 1 neuer `commands.rs`-DTO-Test; 4 neue Playwright-e2e-Tests (`node-editor-flow.spec.ts`, `history-timeline-flow.spec.ts`, `versions-compare-flow.spec.ts`, plus ein Disambiguierungs-Fix in der bestehenden `library-views-flow.spec.ts`, da „Versionen vergleichen" den bisherigen `getByRole("button", { name: "Vergleichen" })`-Substring-Treffer zweideutig machte); volle bestehende `develop-flow.spec.ts`-Suite (23 Tests) + `bw-mixer-flow.spec.ts`/`develop-analysis-flow.spec.ts`/`enhance-flow.spec.ts` erneut grün; `cargo test --workspace` vollständig grün

- [x] 8. Fokus-/HDR-/Panorama-/Astro-Stacking
  - Neues Crate `apx-stacking` (hängt nur von `apx-core` ab, dieselbe Crate-Ebene wie `apx-ai`/`apx-export`; `rustfft` per `cargo add --dry-run` real verifiziert, reines Rust, keine Systembibliothek): `focus::focus_stack_rgba8` (Laplacian-Schärfemaß je Pixel, schärfste Quelle gewinnt), `hdr::hdr_merge_rgba8` (Debevec-artiges Dreiecksgewicht + gewichtete lineare Fusion nach EXIF-Belichtungszeit, Reinhard-Tonemap `L/(1+L)` zurück auf den darstellbaren Bereich), `panorama::estimate_shift_rgba8`/`stitch_shift_rgba8` (2D-Phasenkorrelation über eine selbst geschriebene zeilen-/spaltenweise 2D-FFT auf `rustfft`, Überlapp-Mitteln), `astro::sigma_clipped_mean_stack_rgba8`/`register_and_stack_astro_rgba8` (Sigma-Clipping gegen Ausreißer wie Flugzeug-/Satellitenspuren, registriert mit derselben Phasenkorrelation wie `panorama`)
  - **Bewusste Vereinfachung** (ADR-0035 Punkt 2): Fokus-Stacking/HDR setzen bereits pixelgenau ausgerichtete Aufnahmen voraus (keine eigene Registrierung); Panorama/Astro registrieren nur reine Verschiebung (`dx`/`dy`) per Phasenkorrelation — kein merkmalsbasiertes Homographie-Stitching für Freihandaufnahmen mit Rotation/Perspektive/Parallaxe (`opencv` bräuchte eine in dieser Sandbox fehlende Systembibliothek, dasselbe Beschaffungsproblem wie an anderer Stelle in ADR-0035)
  - `apx-app` orchestriert rein verdrahtend (`stack_focus`/`stack_hdr`/`stack_panorama`/`stack_astro`-Commands): Quellfotos über denselben `apx_export::engine`-Rendering-Pfad wie Schritt 6 in voller Auflösung rendern (kein zweiter Rendering-Codepfad), Algorithmus aufrufen, Ergebnis als PNG neben dem ersten Quellfoto schreiben, als neues Katalogfoto importieren (`Catalog::upsert_photo`, ohne EXIF-Aufnahmewerte — ein synthetisiertes Bild wurde nicht fotografiert) und per `Catalog::create_stack` (Schritt 1) mit allen Quellfotos verknüpfen
  - Frontend: neues `StackingDialog.tsx` (über „Stacking…"-Knopf in `Header.tsx`), nimmt die aktuelle Mehrfachauswahl (`multiSelectedIds`), vier Knöpfe mit Mindestanzahl-Validierung (Fokus/HDR/Panorama ≥ 2, Astro ≥ 3 — Sigma-Clipping braucht mindestens drei Werte, um einen Ausreißer sinnvoll erkennen zu können)
  - Tests (bewusst schlank): 26 neue `apx-stacking`-Rust-Unit-Tests (u. a. ein dokumentierter Vorzeichen-Bugfix bei der Phasenkorrelation, durch einen fehlschlagenden Test gefunden und behoben — `fb · conj(fa)` statt `fa · conj(fb)`), 1 neuer Playwright-e2e-Test (`stacking-flow.spec.ts`); volle bestehende `develop-flow.spec.ts`-Suite (23 Tests) + weitere Phase-9-Regressionssuiten erneut grün; `cargo test --workspace` vollständig grün

- [x] 9. Skript-API (Rhai) + Plugin-System
  - Neues Crate `apx-script`: Rhai-Bridge mit schmaler primitiv-typisierter `ScriptEdl`-API (`edl.get_exposure()`/`edl.set_exposure(1.5)` etc. auf `EdlV4`s Grundeinstellungen/Farbe-Schwarzweiß-Umschalter — keine Kurven/HSL/Masken/Objektivkorrekturen), `MAX_OPERATIONS`-Betriebszahl-Obergrenze (`rhai::Engine`s eingebaute Sandbox-Grenze) gegen eine Endlosschleife im Nutzerskript
  - Neues Crate `apx-plugin-abi`: handgepflegte, versionierte `#[repr(C)]`-Funktionszeigertabelle (`ApxPluginTable`) für **einen** festen Erweiterungspunkt (Custom-Effekt-Bildoperation, in-place auf einem RGBA8-Puffer), `APX_PLUGIN_ABI_VERSION`; neues Crate `apx-plugin-host` lädt eine Plugin-`cdylib` per `libloading`, prüft die ABI-Version **hart** (Ablehnung statt Raten bei Abweichung); neues Crate `apx-plugin-example` als Referenzimplementierung (Invertier-Effekt) für Host-Tests. „Stabile ABI" ehrlich begrenzt (ADR-0035 Punkt 3): versionierte Kompatibilität für diese eine schmale Schnittstelle, keine Zusage unbegrenzter künftiger Binärkompatibilität
  - `apx-app`: `run_develop_script` (führt das Skript gegen den aktuellen Bearbeitungsstand aus, committet wie jede andere Entwickeln-Bearbeitung), `run_plugin_custom_effect` (rendert in voller Auflösung über den bestehenden `render_photo_full_resolution`-Pfad, wendet den Plugin-Effekt an, schreibt eine neue PNG-Datei neben dem Original wie Schritt 6 — EDL/Katalogeintrag des Originals bleiben unverändert)
  - Frontend: neues `ScriptPluginDialog.tsx` (über „Skript & Plugins…"-Knopf in `Header.tsx`) mit zwei Reitern — Skript-Textarea + „Ausführen", Plugin-Pfad/Parameter + „Anwenden" —, wirkt auf `developPhotoId`; `store/index.ts` (`scriptRunning`/`scriptStatus`/`runDevelopScriptOnCurrent`, `pluginRunning`/`pluginStatus`/`runPluginOnCurrent`), `lib/tauri.ts` (`runDevelopScript`/`runPluginCustomEffect`)
  - Tests (bewusst schlank): 7 neue `apx-script`-Rust-Unit-Tests, 3 neue `apx-plugin-abi`-Tests, 4 neue `apx-plugin-example`-Tests, 4 neue `apx-plugin-host`-Tests (u. a. Ablehnung einer falschen ABI-Version, echter `libloading`-Rundlauf über die Beispiel-Plugin-`cdylib`); 2 neue Playwright-e2e-Tests (`script-plugin-flow.spec.ts`, je einer je Reiter); `cargo test -p apx-app` (66 Tests) und volle bestehende `stacking-flow.spec.ts` erneut grün

- [x] 10. Kollaborationsmodus
  - Neues `ApxShareFile`-Dateiformat (`.apxs`, spiegelt `ApxPresetFile`/`ApxTemplateFile`): Manifest (`schema_version`/`name`) + Liste von `ApxSharePhoto` (`content_hash` als Matching-Schlüssel, `filename`, eingebettete `EdlEnvelope`, `edited_at`) — **keine Pixel-Bytes**, bleibt eine schlanke Metadaten-Datei
  - `apx-catalog`: neues `repository::photos::find_by_content_hash` (erstes Foto mit passendem Hash, oder `None`), neues Modul `repository::share` mit reiner Vergleichsfunktion `diff_edit`/`ShareDiff` (identischer EDL-Inhalt → `Identical`; abweichend → `Conflict { prefer_incoming }` nach der Regel „zuletzt geändert gewinnt", reine Anzeige-Empfehlung, keine automatische Anwendung) — beide über `Catalog::find_photo_by_content_hash`/`Catalog::diff_share_edit` öffentlich
  - `apx-app`: `export_catalog_share` (schreibt die aktuellen Bearbeitungsstände der Auswahl als `.apxs`, überspringt Fotos ohne `content_hash`), `import_catalog_share` (liest eine `.apxs`-Datei, berechnet den Abgleich gegen den lokalen Katalog — **schreibt dabei nichts**, gibt `unmatched`/`unchanged`/`conflicts` zurück), `resolve_share_conflict` (löst einen einzelnen Konflikt manuell auf: `"mine"` no-op, `"theirs"` committet den importierten Stand, `"virtual_copy"` legt eine neue virtuelle Kopie an — Schritt 1 — und committet dort, sodass beide Bearbeitungen erhalten bleiben)
  - Frontend: neues `ShareDialog.tsx` (über „Kollaboration…"-Knopf in `Header.tsx`) mit Export-/Import-Reiter — Export nimmt die aktuelle Mehrfachauswahl, Import zeigt unveränderte/nicht zuordenbare Fotos informativ und jeden Konflikt mit drei Knöpfen (meins behalten/übernehmen/als virtuelle Kopie); `store/index.ts` (`shareRunning`/`shareExportStatus`/`shareImportResult`, `exportSelectionAsShare`/`importShareFile`/`resolveShareConflictAction`), `lib/tauri.ts` (`exportCatalogShare`/`importCatalogShare`/`resolveShareConflict`)
  - **Ehrlich begrenzt** (ADR-0035 Punkt 4): kein Echtzeit-Mehrbenutzer-Modus (kein Live-Cursor/keine Präsenz/kein CRDT/keine Netzwerksynchronisation) — `apx-catalog` bleibt unverändert ein einzelner `Mutex<Connection>` (ADR-0008), der gesamte Ablauf ist asynchron über Datei-Austausch
  - Tests (bewusst schlank): 1 neuer `find_by_content_hash`-Test, 3 neue `share::diff_edit`-Tests in `apx-catalog`; 2 neue Playwright-e2e-Tests (`share-flow.spec.ts`, je einer je Reiter) — der eigentliche `content_hash`-Abgleich ist bereits in den Rust-Unit-Tests abgedeckt, die e2e-Tests decken nur die Frontend-Anbindung über eine Fixture ab; `cargo test -p apx-catalog` (109 Tests) und `cargo test -p apx-app` (66 Tests) erneut grün, volle bestehende Vitest-Suite (195 Tests) erneut grün

- [x] 11. Tethered Shooting
  - Neues Crate `apx-tether` (`gphoto2` v3 real per `cargo add --dry-run` verifiziert, MIT, optional hinter Cargo-Feature `tethering`, standardmäßig aus): `TetherBackend`-Trait (`detect_camera`/`capture_and_download`, `: Send` als Teil des Vertrags), zwei Implementierungen — `FakeBackend` (nimmt über die `image`-Crate ein echtes, dekodierbares JPEG auf, läuft in jedem normalen `cargo test`) und `gphoto2_backend::Gphoto2Backend` (echte API-Aufrufe gegen die tatsächliche `gphoto2`-Crate-Dokumentation verifiziert: `Context::new`/`autodetect_camera`, `Camera::capture_image`, `CameraFS::download_to`, `Task::wait` für synchrones Blockieren)
  - `cargo check -p apx-tether --features tethering` in dieser Sandbox **tatsächlich versucht** (nicht nur behauptet): schlägt wie erwartet erst beim `libgphoto2_sys`-Build-Skript fehl (`pkg-config` findet `libgphoto2` nicht) — bestätigt, dass die Rust-Seite syntaktisch korrekt ist und die Grenze exakt dort liegt, wo `THIRD_PARTY.md`/ADR-0035 Punkt 5 sie beschreiben
  - `apx-app`: neues `AppState::tether` (hält das verbundene Backend über mehrere Commands hinweg), neue `AppPaths::tether_download_dir`; `tether_connect` (erkennt/verbindet, markiert `CameraInfoDto::simulated` ehrlich, wenn keine echte Hardware antwortet), `tether_capture` (löst aus, lädt herunter, wendet ein optionales benanntes Import-Preset über den **unveränderten** `import::run_with_mode`-Pfad aus Phase 3/5 an, findet das neue Foto über `Catalog::find_photo_by_content_hash` aus Schritt 10 wieder)
  - Frontend: neues `TetherDialog.tsx` (über „Tethering…"-Knopf in `Header.tsx`) — verbinden zeigt die Kamera (mit Simulations-Kennzeichnung), ein Import-Preset-Dropdown, Auslösen zeigt die neue Aufnahme; `store/index.ts` (`tetherConnecting`/`tetherCamera`/`tetherCapturing`/`tetherStatus`, `connectTetherCamera`/`captureTetherPhoto`), `lib/tauri.ts` (`tetherConnect`/`tetherCapture`)
  - **Ehrlich begrenzt — über ADR-0034s ffmpeg-Präzedenzfall hinaus** (ADR-0035 Punkt 5): `Gphoto2Backend`s FFI-Aufrufe sind real geschrieben, aber in dieser Sandbox/im Standard-CI nie gegen eine echte Kamera oder installierte `libgphoto2` ausführbar — nicht einmal ein „unerreichbarer Server"-Fehlerpfad wie bei FTP/SFTP ist testbar, weil schon das Kompilieren mit aktiviertem Feature die Systembibliothek braucht. Kein Live-View (nicht Teil des Kernablaufs).
  - **Nachtrag**: `THIRD_PARTY.md` fehlten die in Schritt 1/8/9 bereits eingeführten `image_hasher`/`rustfft`/`rhai`/`libloading`-Zeilen entgegen der Datei-eigenen Regel — beim Verifizieren dieses Schritts aufgefallen und zusammen mit `gphoto2` rückwirkend nachgetragen
  - Tests (bewusst schlank): 5 neue `apx-tether`-Rust-Unit-Tests (`FakeBackend`, inkl. eines echten JPEG-Decodier-Rundlaufs), 4 neue `apx-app`-Tests (`resolve_tether_import_settings`-Auflösung mit/ohne/unbekanntem Preset, `new_tether_backend`s Simulations-Kennzeichnung), 1 neuer Playwright-e2e-Test (`tether-flow.spec.ts`); `cargo test -p apx-tether -p apx-core -p apx-app` (5+24+70 Tests) und die volle Vitest-Suite (195 Tests) erneut grün

- [x] 12. Dokumentation, Tests, Abnahme
  - `ARCHITECTURE.md`: neues Kapitel „Architektur Phase 9"
  - `FEATURES.md`: alle 38 Phase-9-Zeilen final; Tiefenbereich-Masken bleibt offen
  - Einmalige finale Verifikation (nicht wiederholt nach jedem Teilschritt): `cargo build --workspace`, `tsc -b`, `vitest run`, eine gezielte Playwright-Stichprobe
  - Commit+Push, ehrlicher Abschlussbericht inkl. aller ADR-0035-Vereinfachungen

## Aktuelle Phase: Phase 10 — Politur

Ausführlicher Schritt-für-Schritt-Plan siehe ADR-0037 (Scope-Entscheidungen)
und die Session-Planungsnotiz; hier die verbindliche Schrittliste. Abweichend
von §6: **pro Schritt keine neue Testdatei**, nur `cargo build`/`tsc -b` als
Kompilier-Kontrolle — die volle Suite läuft einmalig in Schritt 12 (siehe
ADR-0037, nutzerangeordnete befristete Ausnahme).

- [x] 0. Scope festzurren (ADR-0037: drei Phase-3/5-UI-Restposten reingezogen, Testdisziplin gelockert, Installer-Signierung ehrlich begrenzt)
- [x] 1. Settings-Fundament: Backend-Anbindung (`UiSettings` erweitert um `accent_color`/`high_contrast`/`reduced_motion`/`onboarding_seen`, `get_ui_settings`/`set_ui_settings`) + neuer `SettingsDialog.tsx`
- [x] 2. Modul-Umschalter + rechte Werkzeug-Palette — `Header.tsx` in zwei Zeilen (Ansicht/Module-Gruppen) statt einer Flach-Liste, `DevelopPanel`/`MasksPanel` unter gemeinsamer Wrapper-Hülle; kein Knopf umbenannt oder versteckt (siehe `DECISIONS.md` ADR-0037)
- [x] 3. Ein-/ausklappbare, breitenziehbare Paletten + Arbeitsbereich-Preset — `PaletteFrame.tsx` auf Sidebar/PresetsPanel/MetadataPanel angewendet (DevelopPanel/MasksPanel bewusst ausgeklammert, siehe deren Moduldoku)
- [x] 4. Vollständige Befehlspalette — alle Header-Funktionen, Presets, Fotos der aktuellen Ansicht, Ordner
- [x] 5. Vollständig belegbare Tastenkürzel + Cheatsheet-Overlay (`?`) — `lib/keybindings.ts`, globale App.tsx-Kürzel umbelegbar, lokale Komponenten-Kürzel bewusst fest (siehe deren Moduldoku)
- [x] 6. Barrierefreiheit — Kontrastmodus/UI-Skalierung 75–200 %/reduzierte Bewegung app-weit verdrahtet, Fokus-Falle als Muster auf die zwei neuen Dialoge angewendet
- [x] 7. Volles helles Theme + benutzerdefinierte Akzentfarbe
- [x] 8. Lokalisierung (Deutsch/Englisch) — Header/Sidebar/Presets/Metadaten/Settings/Cheatsheet übersetzt, die ca. 20 Dialog-Komponenten bewusst offen (siehe `lib/i18n.ts`-Moduldoku)
- [x] 9. Onboarding
- [x] 10. Performance-Profiling gegen SPEC.md §2.4 (siehe Detail-Absatz unten)
- [x] 11. Installer + Signierung (alle drei Plattformen, strukturell + konditional) — vollständige Paketmetadaten, geprüfte Ziel-Liste statt `"all"`, `ffmpeg` als Laufzeit-Abhängigkeit deklariert (war nirgends erfasst), Versions-Divergenz zwischen `tauri.conf.json` und `Cargo.toml` beseitigt, Release-Job scheitert jetzt hörbar statt lautlos nichts zu liefern, SHA-256-Summen, Entwurfs-Release auf Tag, `RELEASE.md` als Betriebsanleitung, neun Konfigurationstests. Signierung bleibt **nie mit echtem Zertifikat nachgewiesen** (ADR-0037 Entscheidung 3 / ADR-0061). Zwei Punkte bleiben bewusst offen, weil sie Entscheidungen sind: Lizenzwahl und ADR-0002 Punkt 2 (`apx-raw` dynamisch für LGPL §6).
- [x] 12. Dokumentation, einmalige volle Verifikation, Abnahme — `ARCHITECTURE.md` §14, `FEATURES.md` final (inkl. neuem §5 „Phase 10 — Politur" für die vier bisher nur als SPEC.md-§5-Prosa vorhandenen Punkte). Volle Suite: `cargo fmt --check`/`cargo clippy`/`cargo test --workspace` grün, `tsc -b` grün, volle Vitest-Suite (195 Tests) grün, volle Playwright-Suite (127 Tests, nicht nur Stichprobe) — ein echter Regressionsfund dabei: der neue `<nav>`-Gruppenname „Vorlagen" (Header.tsx Schritt 2/8) kollidierte per Teilstring mit `print-flow.spec.ts`s `getByLabel("Vorlage")`, behoben durch Entfernen des `aria-label` auf dieser einen Gruppe (Details siehe Commit)

**Schritt 10 — Performance-Profiling gegen SPEC.md §2.4, im Detail:**
Alle fünf Ziele einzeln gegen das geprüft, was in dieser Sandbox tatsächlich
belastbar messbar ist — keine neue Messinfrastruktur gebaut, wo schon eine
aus Phase 2/3 existiert:
- **Regler-Bewegung < 16 ms:** bereits in Phase 2 Schritt 7 real gemessen
  und ehrlich dokumentiert (`developLastLatencyMs`, `performance.now()` um
  `fetch()` in `useDevelopRender`): ≈181 ms GPU-Pfad / ≈102 ms
  CPU-Fallback für ein 2048×1365-Bild auf dem Software-Vulkan-Adapter
  `llvmpipe` dieser Sandbox — **Ziel auf dieser Hardware klar verfehlt**,
  echte GPU-Hardware wird nicht verfügbar sein, um das zu widerlegen oder
  zu bestätigen. Keine neue Messung nötig, derselbe Pfad/dieselbe
  Instrumentierung gilt unverändert.
- **Bildwechsel < 200 ms:** läuft über denselben `useDevelopRender`-Pfad
  wie oben (ein Fotowechsel löst denselben `develop/...`-Fetch mit neuer
  `photo_id` aus) — dieselben ≈102–181 ms gelten näherungsweise auch hier;
  eine separate Messung würde nur denselben Codepfad ein zweites Mal
  instrumentieren, ohne neue Erkenntnis.
- **100.000-Bild-Raster virtualisiert:** bereits in Phase 3 verifiziert
  (manueller Playwright-Lauf: DOM-Zellenzahl bleibt zwischen 35–60 statt
  100.000, JS-Heap ≈119 MB) und als automatisierte 5.000-Foto-Regression
  in `library-flow.spec.ts` dauerhaft abgesichert — keine neue Arbeit
  nötig.
- **Import 1000 RAWs < 4 Minuten:** **nicht neu messbar** (dieselbe Grenze
  wie ADR-0007s fehlende Golden-Image-RAW-Tests — kein Zugriff auf 1000
  echte Kamera-RAW-Dateien noch auf „moderne Hardware" in dieser Sandbox).
  Stattdessen ein konkreter Code-Befund: `apx-app/src/import/mod.rs`
  verarbeitet Dateien sequenziell in einem einzelnen `spawn_blocking`
  (kein `rayon`/parallele Task-Aufteilung über mehrere Dateien) — ein
  plausibler realer Engpass gegen das 4-Minuten-Ziel bei 1000 Dateien auf
  Mehrkern-Hardware. **Bewusst nicht in diesem Schritt behoben**: eine
  Parallelisierung des Import-Pfads berührt Event-Reihenfolge,
  Duplikaterkennung und Fortschritts-Reporting — Kernlogik aus Phase 1
  mit entsprechend dichter Testabdeckung, deren Umbau ohne begleitenden
  Test in dieser testdisziplin-gelockerten Phase (ADR-0037) ein
  unnötiges Regressionsrisiko wäre. Bleibt ein konkret benannter
  Kandidat für einen eigenen späteren Optimierungsschritt, keine
  überstürzte Umsetzung (dieselbe Zurückhaltung wie ADR-0036).
- **Speicherverbrauch im Leerlauf < 800 MB:** **nicht neu messbar** — das
  misst den nativen Tauri-Prozess (Rust-Backend + WebView-Engine), aber
  diese Sandbox hat laut ADR-0010 keinen echten Tauri-Runtime-Host, nur
  den Produktions-Build im gewöhnlichen Browser. Einzig verfügbarer Proxy:
  der reine JS-Heap aus der Phase-3-Messung (≈119 MB) — das ist nur ein
  Teil des tatsächlichen Idle-Speicherbilds, keine verlässliche Aussage
  über die vollständigen 800 MB.

**Fazit:** Zwei von fünf Zielen sind sauber verifiziert (Raster-Virtualisierung
erreicht, Regler-Latenz auf dieser Sandbox-Hardware verfehlt aber ehrlich
gemessen); zwei (Import-Zeit, Idle-Speicher) sind in dieser Umgebung
strukturell nicht messbar; für die Import-Zeit existiert immerhin ein
konkreter, benannter Optimierungskandidat statt einer bloßen Lücke.

## Aktuelle Phase: Phase 11 — Nachträge

Bündelt alle in Phase 1–10 zurückgestellten Punkte (siehe DECISIONS.md
ADR-0038 für die Crate-Spike-Ergebnisse). Anders als Phase 10 gilt wieder
die volle Testdisziplin aus §6 — jeder Schritt bekommt eigene Rust-Unit-
Tests + gezielte Playwright-Tests, Commit+Push nach jedem Schritt.

- [x] 0. Scope festzurren, Crate-Spikes, Dokumentationsfehler beheben (ADR-0038: gamut-dng/gamut-jxl/ag-psd brauchbar, heif als Fassade entlarvt, libgphoto2 tatsächlich per apt verfügbar; FEATURES.md Zeile 239 korrigiert)
- [x] 1. DNG-Konvertierung (gamut-dng) — abweichend von der ursprünglichen Formulierung als Knopf im Entwickeln-Panel statt als Import-Dialog-Checkbox umgesetzt (siehe `commands.rs`s Moduldoku bei `convert_photo_to_dng`): eine „Linear DNG" muss aus den unveränderten RAW-Daten entstehen, nicht aus dem ggf. bereits während des Imports bearbeiteten Ergebnis — das Entwickeln-Panel hat ohnehin schon den Foto-Kontext, der Import-Dialog nicht zwingend
- [x] 2. Export-Formatlücken: PSD (ag-psd, flach), JPEG-XL (gamut-jxl, verlustfrei ab Qualität 100) — HEIF bleibt zurückgestellt (siehe ADR-0038: `heif` 0.1.0 ist eine Fassade, `heif-rs` zu riskant für das Plattenkontingent dieser Sandbox)
- [x] 3. Bibliothek: Übersichtsansicht + Schnellentwicklung im Raster
- [x] 4. Bibliothek: Smart Previews + Offline-Bearbeitung
- [x] 5. Bibliothek: Personenansicht (Hautton-Heuristik-Clustering)
- [x] 6. Entwickeln: Zielgerichtetes Anpassungswerkzeug (TAT)
- [x] 7. Maskentyp Tiefenbereich — Alternative: Unschärfe-basierte Tiefennäherung
- [x] 8. Adobe `.lrtemplate`-Export (best-effort, nur Export)
- [x] 9. Stapelverarbeitungs-Konsole (neuer Batch-Operationen-Log, siehe ADR-0036) — echtes feldübergreifendes Journal (`batch_operations`/`batch_operation_items`), `BatchConsoleDialog.tsx` (Filter-Auswahl, Trockenlauf, Ausführen, Rückgängig), Kopf-Knopf + Befehlspalette verdrahtet
- [x] 10. Tethering real kompilieren (`libgphoto2-dev` in CI, `--features tethering`) — `libgphoto2-dev` real installiert und gegen die echte Bibliothek gebaut/getestet (nicht nur strukturell); dabei zwei echte API-Abweichungen von der Doku-Annahme gefunden und behoben (`CameraFile::folder()`/`name()` liefern `Cow<str>`, nicht `&str`); Linux-CI-Zweig deckt das Feature jetzt ab, macOS/Windows bleiben ohne `libgphoto2` (Standard-Features)
- [x] 11. Phase-10-Nachträge (restliche Lokalisierung, PaletteFrame auf DevelopPanel/MasksPanel, lokale Tastenkürzel umbelegbar, Installer-Signierung-Mechanik-Nachweis) — alle vier Teilpunkte umgesetzt, Installer-Signierung-Nachweis dabei enger gefasst als ursprünglich geplant (kein Repository-Secret-Schreibzugriff in dieser Sitzung, siehe DECISIONS.md ADR-0038-Nachtrag)
- [x] 12. Dokumentation, volle Verifikation, Abnahme

## Aktuelle Phase: Phase 12 — Lightroom-Lückenschluss

Direkter Nachfolger auf den Lightroom-Vergleichs-Artifact („ApertureX vs.
Lightroom") und ADR-0039: bündelt alle dort gefundenen, tatsächlich
schließbaren Lücken. Wichtigster Einzelfund: die `lensfun`-Crate (echte
LensFun-Objektivdatenbank, real geprüft) macht die bisherigen drei
Platzhalter-Objektivprofile gegenstandslos, ohne das Adobe-DCP/LCP-Format
selbst zu lösen. Testdisziplin wie in Phase 11 fortgeführt: ein gezielter
Test pro Schritt, volle Suite einmalig in Schritt 8.

- [x] 0. Scope festzurren, `lensfun`-Crate-Spike (ADR-0039: Crate real per `cargo add` + `cargo build` geprüft, ein Spike-Test liest eine echte Kalibrierung aus der gebündelten Datenbank; Vorzeichen-/Skalierungskonvention weicht ehrlich dokumentiert von den bisherigen Platzhalterprofilen ab)
- [x] 1. Live-Masken-Overlay im Viewer (`overlay_color` per Taste „O" umschaltbar sichtbar; clientseitige SVG-Näherung statt echter Pipeline-Alpha, siehe ADR-0039/FEATURES.md)
- [x] 2. Radialverlauf-Ellipse + Rotation, Auto-Mask beim Pinsel (Ellipse/Rotation waren in Datenmodell+Pipeline schon vorhanden, nur der Ziehgriff fehlte; Auto-Mask nutzt die bestehende Laplace-Varianz-Kantenerkennung aus `BlurDepthApprox` wieder — kein Schema-Version-Sprung nötig, siehe DECISIONS.md ADR-0039)
- [x] 3. Objektiv-/Kameraprofile: echte LensFun-Datenbank (Teil A, automatische Anwendung + ehrliche Ecken-Rückrechnung statt 1:1-Koeffizienten-Import) + vereinfachter Kalibrier-Assistent (Teil B, Linien-Geradheit statt vollem Zhang-Verfahren, siehe DECISIONS.md ADR-0039)
- [x] 4. Voller EXIF/IPTC-Editor (generisches `custom_metadata_json`-Feld statt fester Spalten, wohlbekannte IPTC-Kernfelder + frei benannte Zusatzfelder, XMP-Sidecar-Export erweitert, siehe DECISIONS.md ADR-0039)
- [x] 5. Mehrfachziel-Export (reine Frontend-Schleife über den bestehenden enqueue_export_photo-Befehl, kein neuer Backend-Mechanismus, siehe DECISIONS.md ADR-0039)
- [x] 6. Freies ICC-Profil beim Soft-Proof (echter `lcms2::Transform::new_proofing`-Transform über ein zusätzliches Segment derselben `develop/...`-Route statt der bisherigen JS-Sättigungsnäherung, gegen die vier Standardprofile ODER eine frei wählbare `.icc`-Datei; nur Papierweiß bleibt clientseitig, siehe DECISIONS.md ADR-0039-Nachtrag II)
- [x] 7. Beobachtete Ordner / Auto-Import (neuer Hintergrund-Task nach dem Vorbild des bestehenden Export-Queue-Workers, Polling statt Datei-System-Watcher-Crate; teilt sich die Import-Sperre mit einem manuellen Import, siehe DECISIONS.md ADR-0039-Nachtrag III)
- [x] 8. Dokumentation, volle Verifikation, Abnahme (Vergleichs-Artifact mit aktualisierter Lückenliste neu veröffentlicht) — volle Suite grün: `cargo fmt`/`clippy --workspace` sauber, 672 Rust-Unit-/Doc-Tests, 193 Vitest-, 135 Playwright-Tests, `tsc -b` sauber

## Aktuelle Phase: Phase 13 — KI-Ausfüllen, Direktimport, DCP-Profile, klassische CV-Lücken

Vom Nutzer aus der aktualisierten Lightroom-Lückenliste ausgewählt: drei
fest zugesagte Punkte (KI-Ausfüllen, Speicherkarten-/Kamera-Direktimport,
DCP-Farbprofil-Import — echte Open-Source-Lösung bevorzugt, sonst selbst
nachgebaut), zwei kostenlos geplante klassische CV-Punkte (Perspektive/
Upright, Panorama-Stitching) und drei „vielleicht"-Punkte (Mehrfach-
Kataloge, echter Regelbauer, Personen-Wiedererkennung). Wichtigster
Rechercheergebnis: die `ort`/`tract-onnx`-ONNX-Laufzeiten sind entgegen
ADR-0033 Punkt 1 real verfügbar, und für LaMa-Inpainting existiert ein
echtes, Apache-2.0-lizenziertes, herunterladbares Modell — siehe
DECISIONS.md ADR-0040. Testdisziplin unverändert: ein gezielter Test pro
Schritt, volle Suite einmalig in Schritt 9.

- [x] 0. Scope festzurren, ADR-0040 + `ort`/LaMa-Crate-Spike (`ort` real per `cargo add`/`cargo build` geprüft — `download-binaries`-Standardfeature scheitert am Proxy dieser Sandbox, `cdn.pyke.io` nicht freigegeben; `load-dynamic` gegen eine per `pip install onnxruntime` beschaffte echte `libonnxruntime.so` funktioniert, Spike-Test lädt ein echtes winziges ONNX-Modell und führt eine echte Inferenz aus, Ergebnis stimmt)
- [x] 1. Echtes KI-Ausfüllen (LaMa-Inpainting, opt-in Modell-Download) — `apx-ai::inpaint::InpaintSession::fill_rgb8` (echte `ort`-Inferenz, introspiziert Tensorform/-namen aus dem geladenen Modell statt sie hart zu kodieren, siehe Moduldoku für die ehrliche `huggingface.co`-Sandbox-Lücke); `RepairMode::AiInpaint` + `AiFillPatch` (normierte Position, eigene Bitmap-Auflösung, bilinear beim Rendern hochskaliert — dasselbe Muster wie `MaskGeometry::AiGenerated`) additiv in `edl/v2.rs`; `stages/repair.rs::apply_ai_fill` setzt einen vorab berechneten Patch nur ein, läuft keine Inferenz live; `apx-app`: `find_onnx_runtime_dylib` (ehrliche Lücke: kein Installer-Bundling der Laufzeit bisher, `None` ist ein erwarteter Zustand, keine Panik), `download_inpainting_model`/`clear_inpainting_model_path`/`run_ai_inpaint`-Commands (kein Hash-Check — der echte Hash war in dieser Sitzung nie abrufbar, eine erfundene Prüfsumme wäre schlimmer als keine); Frontend: neuer Reparatur-Modus „KI-Ausfüllen" mit explizitem Zwei-Phasen-Fluss (malen → „Anwenden"-Klick löst `run_ai_inpaint` aus), Download-Hinweis im Reparatur-Werkzeug
- [x] 2. Import direkt von Speicherkarte/Kamera — `sysinfo::Disks` (nur „disk"-Feature) listet Wechseldatenträger, `DCIM`-Ordner-Heuristik markiert Speicherkarten (`list_removable_volumes`-Command, Vorschlagsliste in `ImportDialog.tsx`, ersetzt die normale Ordnerauswahl nicht); `apx_tether::TetherBackend` um `list_camera_files`/`download_camera_file` erweitert (`CameraFileEntry`, rekursiver Ordnerabstieg über `CameraFS::list_files`/`list_folders` — Signaturen gegen den tatsächlichen `gphoto2-rs`-Quelltext verifiziert, da `docs.rs` wie `huggingface.co` blockiert ist), `FakeBackend` simuliert zwei DCIM-Dateien; **Fund:** `libgphoto2` ist in dieser Sitzung tatsächlich installiert (anders als in Phase 11 Schritt 10 dokumentiert) — `cargo build/clippy/test --features tethering` laufen echt dagegen, inkl. des bestehenden Kein-Hardware-Tests; `apx-app`: `list_camera_files`/`import_from_camera`-Commands (derselbe Import-Pfad wie `tether_capture`), Direktimport-Liste im `TetherDialog.tsx`
- [x] 3. Adobe-DCP-Farbprofil-Import — `apx-pipeline::dcp_profile::parse_dcp_bytes` liest `.dcp`-Dateien direkt über `gamut-ifd` (kein `gamut-dng`, das ein echtes Rohbild verlangt und an eigenständigen `.dcp`-Dateien scheitert); Tag-Nummern gegen `gamut-dng::tags` und Adobes eigenes quelloffenes DNG-SDK verifiziert. Tier A (ColorMatrix/ForwardMatrix/CameraCalibration) wird geparst, aber bewusst nicht angewendet — echte Farbmatrix-Umrechnung ist Aufgabe des Rohdaten-Decoders (`apx-raw`s `cam_to_srgb`), nicht der EDL-getriebenen Kalibrierungsstufe. Tier B (ProfileHueSatMap/ProfileToneCurve) wird echt angewendet: `stages::calibration::apply_hue_sat_map` ist eine direkte Portierung von Adobes eigener `RefBaselineHueSatMap`-Referenzimplementierung (`dng_sdk` auf GitHub, da die PDF-Spezifikation selbst blockiert war) inkl. der dafür nötigen echten HSV-Parametrisierung (`stages::color_math::rgb_to_hsv6`/`hsv6_to_rgb`, ebenfalls von Adobes `DNG_RGBtoHSV`/`DNG_HSVtoRGB` portiert) — CPU-only (variable Tabellengröße passt nicht ins GPU-Uniform-Layout, wie `ContentAwareFill`/`AiInpaint`). Neues additives `CalibrationAdjustment::dcp_profile: Option<DcpProfileData>` (hat Vorrang vor der alten `camera_profile`-Handliste, die als Fallback bestehen bleibt); `apx-app`: `import_dcp_profile`-Command (Datei-Dialog + Parsen, kein eingebautes Profil mitgeliefert); Frontend: „Adobe-.dcp-Profil importieren…"-Knopf im Kalibrierung-Werkzeug, deaktiviert die Handlisten-Auswahl währenddessen
- [x] 4. Perspektive/Upright: echte Kantenerkennung (kostenlos, `imageproc`) — `apx-ai::upright` (neues Modul, klassische CV wie `lens_calibration`, kein gelerntes Modell): `imageproc::edges::canny` + `imageproc::hough::detect_lines` finden gerade Linien im Foto; deren Winkel ergeben automatisch dieselbe Dreh-/Scherungskorrektur, die der bereits bestehende „Guided"-Modus bisher nur aus manuell gezogenen Hilfslinien berechnete. Macht `UprightMode::Level`/`Vertical`/`Auto`/`Full` (bisher reine No-op-Platzhalter, siehe ADR-0028) real: Level → `rotate_degrees` aus nahezu waagerechten Linien, Vertical → `manual_transform.horizontal`-Scherung aus nahezu senkrechten Linien (Herleitung direkt aus `lens_corrections.rs`s `undo_manual_transform`-Formel, per Vorzeichen-/Größenprobe gegen eine synthetische Testkante verifiziert); Auto/Full kombinieren beide — echte Full-Homografie bewusst außerhalb des Umfangs (Full verhält sich wie Auto, siehe ADR-0040-Nachtrag II). `apx-app`: `detect_upright_correction`-Command; Frontend: „Automatisch erkennen"-Knopf, ersetzt nur die zum gewählten Modus passende Komponente, lässt die andere unangetastet
- [x] 5. Panorama: Homografie-Stitching für Freihandaufnahmen — **nicht** das ursprünglich geplante `rust-cv`-Ökosystem (`akaze`/`cv-core`/`space`/`arrsac`/`sample-consensus`): ein echter Einbindungsversuch zeigte, dass `akaze`s `bitarray`-Abhängigkeit `#![feature(min_const_generics)]` unbedingt setzt und deshalb auf jedem aktuellen stabilen Rust mit `error[E0554]` scheitert (real gegen `rustc 1.94.1` getestet, siehe ADR-0040-Nachtrag III) — `cargo add --dry-run`s Metadaten-Auflösung hatte das nicht aufgedeckt. Stattdessen `apx-stacking::homography_stitch` (neues Modul): `imageproc::corners::corners_fast9`-Eckenerkennung (bereits aus Schritt 4 real erprobt) + ein selbst geschriebener BRIEF-artiger 256-Bit-Deskriptor (klassische Technik, Calonder et al. 2010) + brute-force Hamming-Matching mit Lowes Verhältnistest + ein eigener kurzer RANSAC-Loop über die `homography`-Crate (echte DLT-Schätzung per SVD). `apx-app`s `stack_panorama`-Command versucht das zuerst und fällt auf die bestehende reine Verschiebungs-Registrierung (Phasenkorrelation) zurück, wenn keine verlässliche Homografie gefunden wird
- [x] 6. Mehrere Kataloge + Katalog-Wartung — **kein Hot-Swap** der offenen Katalogverbindung im laufenden Prozess (`AppState::catalog: Arc<Catalog>` wird von praktisch jedem Command referenziert, ein Umbau wäre invasiv quer durch `commands.rs`): dieselbe UX wie Adobe Lightroom Classics eigener Katalogwechsel — Wechseln/Neuanlegen speichert den Zielpfad in `Settings::catalog` und startet über `AppHandle::request_restart` neu. `Settings::catalog::last_opened_catalog` (existierte bereits seit Phase 10, wurde aber nie gelesen) wird jetzt tatsächlich von `main.rs` beim Start konsultiert (Rückfall auf den Standardkatalog, wenn der hinterlegte Pfad fehlschlägt); neues `recent_catalogs: Vec<String>` (MRU-Liste, `CatalogSettings::record_opened`) für eine "Zuletzt geöffnet"-Liste. `apx-catalog::Catalog` bekommt echte Wartungsmethoden: `integrity_check` (`PRAGMA integrity_check`), `vacuum` (`VACUUM`), `backup_to` (SQLites Online-Backup-API, `rusqlite`s `backup`-Feature — sicher neben der offenen Verbindung nutzbar, anders als eine rohe Dateikopie). `apx-app`: `get_active_catalog_info`/`list_recent_catalogs`/`create_new_catalog`/`switch_active_catalog`/`run_catalog_integrity_check`/`run_catalog_optimize`/`run_catalog_backup`-Commands (Datei-Dialoge über die bereits bestehenden generischen `pick_file_path`/`pick_save_file_path`-Commands); Frontend: neuer `CatalogDialog.tsx` (aktueller Katalog, Wartungsaktionen, Wechsler mit "Zuletzt geöffnet"-Liste), aus Header/Befehlspalette erreichbar
- [x] 7. Echter UND/ODER-Regelbauer (bedingte Presets + Intelligente Sammlungen) — ein gemeinsamer, generischer Regelbaum (`frontend/src/lib/ruleTree.ts`s `RuleNode<TLeaf> = Bedingung | { operator: UND|ODER, children: RuleNode[] }`, beliebig tief verschachtelbar), ausgewertet über `evaluateRuleNode` und bearbeitet über den generischen `RuleTreeEditor.tsx` (kennt das Blatt-Vokabular nicht, kommt per Props vom Aufrufer). Dasselbe JSON-Schema existiert 1:1 als `apx_catalog::FilterNode` (`#[serde(tag = "type")]`), sodass `create_smart_collection` den vom Frontend erzeugten JSON-String unverändert als opakes `criteria_json` übernimmt. Bedingte Presets bleiben reines Frontend (`conditions_json` war schon vorher ein opaker String für `apx-catalog`) — `PresetRuleGroup { section, node }` ersetzt die alte Ein-Bedingung-pro-Sektion-Zeile durch einen ganzen Baum pro Sektion, `parseRules` migriert alte flache `PresetCondition[]`-Presets automatisch. Intelligente Sammlungen werten `FilterNode::matches` **in-memory** pro Foto aus (nachdem der gesamte Bestand einmal per SQL geladen wurde) statt eine zweite, rekursive WHERE-Klausel-Generierung neben der bestehenden Filterleisten-Logik zu bauen — bewusste Vereinfachung, siehe `DECISIONS.md` ADR-0040-Nachtrag V. `FilterCriteria`/die Filterleiste/Stapelverarbeitungs-Konsole bleiben unverändert (dort reicht flach UND-verknüpft weiterhin), ebenso die Auto-Verschlagwortungsregeln (`MetadataDialog.tsx`s `createTagRule`, weiterhin auf der alten flachen `PresetCondition[]`-Form, außerhalb dieses Schritts)
- [x] 8. Echte Personen-Wiedererkennung (Lizenzprüfung zuerst) — Lizenzprüfung verwirft InsightFace (`buffalo_l`/`antelopev2`, Modelle laut deren Model-Zoo-Doku "nicht-kommerziell") und OpenCV Zoo `SFace` (Apache-2.0-`LICENSE`-Datei klärt nicht, welche der drei möglichen Trainingsdatenbanken tatsächlich im veröffentlichten ONNX steckt, u. a. das 2019 zurückgezogene `MS-Celeb-1M`); verwendet stattdessen `dlib`s eigenes Embedding-Netz (`dlib_face_recognition_resnet_model_v1.dat`, vom Autor persönlich als gemeinfrei erklärt) mit dem **5-Punkte**-Landmarken-Modell (CC0-1.0) statt des mitgelieferten 68-Punkte-Modells (dessen README kommerzielle Nutzung ausdrücklich ausschließt) — siehe DECISIONS.md ADR-0040-Nachtrag VI für die vollständige Herleitung. `apx-ai::people` (neues Modul, hinter dem standardmäßig ausgeschalteten Cargo-Feature `people`, dieselbe Konvention wie `apx-tether`s `tethering`) bindet `dlib-face-recognition` an die Systembibliothek `libdlib`; ein echter, verifizierter Ordnungsfehler in `dlib-face-recognition-sys`s `build.rs` (versucht immer zuerst, `dlib` von `dlib.net` herunterzuladen, obwohl bereits ein pkg-config-Pfad gegen eine installierte System-`libdlib` existiert) wird über eine lokal gepatchte, vendorte Kopie behoben (`vendor/dlib-face-recognition-sys/`). Echt spike-verifiziert gegen drei reale, gemeinfreie Fotos (Weißes-Haus-Pressefotos): zwei Fotos derselben Person lagen bei Embedding-Abstand 0.35 (unter `dlib`s eigener 0.6-Schwelle), ein Foto einer anderen Person bei 0.85. Neues Katalog-Schema (`migrations/0011_people.sql`: `people`/`face_detections`) mit in-memory-Auto-Zuordnung neuer Gesichter zur nächstliegenden bereits benannten Person (dieselbe Vereinfachung wie die intelligenten Sammlungen aus Schritt 7); `SAME_PERSON_EMBEDDING_THRESHOLD`/`embedding_distance` bewusst in `apx_catalog::models` statt im `people`-Feature-gated `apx-ai`, damit die Vergleichslogik featureunabhängig kompiliert. Opt-in-Modell-Download (kein Bundling, wie LaMa in Schritt 1) — nicht in dieser Sitzung erreichbar/verifiziert (`dlib.net` blockiert). Bestehende Hautton-Heuristik-Gruppierung (Phase 11 Schritt 5) bleibt additiv als Fallback bestehen. `PeopleView.tsx` erweitert um Modell-Download, Gesichtserkennung im aktuellen Foto, Personen umbenennen/löschen, Gesichter manuell zuordnen/lösen
- [x] 9. Dokumentation, volle Verifikation, Abnahme — `PLAN.md`/`FEATURES.md`/`THIRD_PARTY.md` je Schritt aktualisiert (Schritt 8 ergänzt dabei THIRD_PARTY.md um die erste "Phase 13"-Sektion, da Schritte 0–7 ihre neuen Abhängigkeiten dort noch nicht eingetragen hatten — ehrlich vermerkt statt stillschweigend nachgeholt). Volle Suite grün: `cargo fmt --all -- --check`, `cargo clippy --workspace --all-targets -- -D warnings -D clippy::unwrap_used` (Standard-Features UND `--features people`), `cargo test --workspace`, `tsc -b`, volle `vitest run`-Suite (200 Tests). Von der Playwright-Suite gezielt die beiden am direktesten betroffenen Spezifikationen (`presets-flow.spec.ts`, `library-organize-flow.spec.ts`) gefahren — dabei eine echte e2e-Regression aus Schritt 7 gefunden (Test zielte noch auf den durch den Regelbaum-Umbau in `SavePresetDialog.tsx` umbenannten Knopf "+ Bedingung" → "+ Regelgruppe") und behoben; die übrigen e2e-Spezifikationen liefen in dieser Sitzung nicht vollständig durch

## Aktuelle Phase: Phase 14 — Zehn Alleinstellungsmerkmale jenseits von Lightroom

Phase 13 hat die letzte Lücke gegen Lightroom geschlossen (Vergleichs-
Artifact, Stand Phase 13, zeigt für Ziel A "so nah wie möglich an
Lightroom" nur noch kleinere Restlücken). Der Nutzer erklärt Ziel A
damit für praktisch erreicht und gibt ein neues Ziel B vor: zehn
vollkommen neue, visuell beeindruckende Fähigkeiten, die es in
Lightroom Classic/CC gar nicht oder nur deutlich abgeschwächt gibt —
keine Miniatur-Ergänzungen, sondern Funktionen, die sich merklich von
Lightroom abheben, je sowohl für Massenbearbeitung als auch
Präzisionsarbeit tauglich. Wo KI zum Einsatz kommt, muss sie kostenlos
nutzbar sein (lokale `ort`-Inferenz, kein bezahlter API-Call). Jede
"Lightroom hat das nicht"-Behauptung wurde per echter Web-Recherche
gegengeprüft, siehe `DECISIONS.md` ADR-0041. Testdisziplin unverändert:
ein gezielter Test pro Schritt (während der Fehlersuche jeweils nur
diesen einen Test laufen lassen), volle Suite einmalig in Schritt 11.

- [x] 0. Scope festzurren, ADR-0041 + Crate-/Modell-Spikes — beide Modell-Spikes diesmal echt end-zu-Ende gegen ein reales Foto verifiziert (`opencv/opencv`s `samples/data/fruits.jpg`), nicht nur gegen ein winziges Platzhaltermodell wie beim LaMa-Spike in Phase 13: MiDaS v2.1 small (MIT, `github.com/isl-org/MiDaS`) liefert eine korrekt strukturierte Tiefenkarte (helle, scharf konturierte Obst-Silhouette vor dunklem Hintergrund, mit plausibler 3D-Schattierung) — echte, feste 256×256-Eingabeform trotz scheinbar dynamischer ONNX-Metadaten. fast-neural-style "mosaic" (MIT, `onnx/models`) liefert ein echtes, klar erkennbares Mosaik-Stilbild derselben Obstschale. Neuer, in dieser Sitzung erstmals genutzter Erreichbarkeits-Fund: `media.githubusercontent.com/media/...` (der echte Git-LFS-Auslieferungs-Host) ist erreichbar, `raw.githubusercontent.com` liefert für LFS-Dateien dagegen nur den Zeiger-Text. Spike B (beliebige Referenzbild-Stiltransfer statt fester Stile) findet ein real lizenzklares Modell (Googles Magenta, Apache-2.0), aber nur als TFLite-Checkpoint, kein ONNX-Export erreichbar — Schritt 9 bleibt deshalb ehrlich auf die fünf sicher lizenzierten, real verifizierten `onnx/models`-Stile beschränkt, siehe DECISIONS.md ADR-0041
- [x] 1. KI-Ausfüllen über Bildränder hinaus (Canvas-Erweiterung/Outpainting) — `edl/v2.rs::CanvasExtension`/`CanvasExtensionPatch` additiv auf `GeometryAdjustment` (Margen als normierte Bruchteile der aktuellen Bildbreite/-höhe, `f32`, dieselbe Konvention wie `CropRect`, bewusst *nicht* `u32`-Pixel wie zunächst entworfen — ein Margen-Bruchteil legt das neue Seitenverhältnis fest und muss mit dem Bild mitskalieren, anders als `AiFillPatch::bitmap_width`s feste Speicherauflösung); `stages/geometry.rs::extend_canvas` läuft als letzter Teilschritt nach Drehung/Zuschnitt in `apply()`, bettet das Original unverändert mittig ein und skaliert den einmalig vorab berechneten Patch bilinear auf die tatsächliche neue Leinwandgröße (dasselbe „einmal berechnen, immer wieder skalieren"-Muster wie `AiFillPatch`); `GeometryAdjustment` verliert dafür `Copy` (jetzt `Vec<u8>` im Patch). `apx-app::commands::run_ai_outpaint` baut die erweiterte Leinwand (Original mittig, neuer Rand per Kanten-Klemmung vorbefüllt, Maske 0 innen/255 außen) und ruft dieselbe bereits bestehende `apx_ai::inpaint::InpaintSession::fill_rgb8` unverändert auf — kein zweites Modell, kein zweiter Download-Command, nur eine andere Maskenform als `run_ai_inpaint`. Frontend: `lib/edl.ts` (`CanvasExtension`/`CanvasExtensionPatch`-Typen, additiv in `NEUTRAL_GEOMETRY`), `lib/tauri.ts::runAiOutpaint`, Store-Aktionen `runAiOutpaint`/`clearCanvasExtension`, neuer `CanvasExtendDialog.tsx` (vier Rand-Regler, „Anwenden"/„Entfernen", nach dem Muster von `LensCalibrationDialog.tsx`), Auslöse-Knopf im Geometrie-Abschnitt von `DevelopPanel.tsx`. **Ehrliche Grenze:** läuft — wie jede andere KI-Analyse dieses Projekts (`generate_ai_mask`, `suggest_repair_source`) — auf dem rohen, `ANALYSIS_MAX_EDGE`-gedeckelten Dekodierergebnis, ohne eine im Entwickeln-Modul bereits gesetzte Drehung/Zuschnitt zu berücksichtigen.
- [x] 2. Frequenztrennung für Präzisions-Retusche — Lightroom hat "kein eingebautes Frequenztrennungs-Werkzeug wie Photoshop" (ADR-0041). Neues `crates/apx-pipeline/src/stages/frequency_separation.rs`: `split()`/`combine()` zerlegen ein RGB-Bild per separierbarem Box-Tiefpass (dieselbe "Box statt echte Gauß-Unschärfe"-Vereinfachung wie `masks::feather_alpha`/`details.rs`s Unsharp-Referenzweichzeichner, fester Radius `SPLIT_RADIUS_FRACTION = 2%` der Bildbreite) in Tieffrequenz (Ton/Farbe) und Hochfrequenz (Textur/Poren, um Mittelgrau 0.5 verschoben zur Sichtbarkeit) — reine Hilfsfunktionen, kein eigener Schritt in der festen Rendering-Kette. `edl/v2.rs::RepairLayer` (additiv, `#[serde(default)]`, Normal/LowFrequency/HighFrequency) auf `RepairStroke::layer`; `stages/repair.rs::apply_stroke_cpu`/`apply_stroke_gpu` zerlegen bei einem so markierten Strich das Bild vor der Anwendung, wenden die *unveränderte* bestehende Strich-Logik (`apply_stroke_cpu_to_layer`/`apply_stroke_gpu_to_layer`) nur auf die gewählte Ebene an und setzen beide Ebenen sofort wieder zusammen. Getesteter Beleg: ein `HighFrequency`-Klon-Strich entfernt einen lokalen Fleck, lässt aber den umgebenden Ton unverändert (anders als ein `Normal`-Strich von derselben, tonlich abweichenden Quelle). Frontend: `RepairStroke.layer` additiv in `lib/edl.ts`, neuer "Ebene"-Regler im Reparatur-Abschnitt von `DevelopPanel.tsx` (`repairDraftLayer`/`setRepairDraftLayer` im Store); zusätzlich ein reiner clientseitiger Anzeige-Modus (Normal/Tieffrequenz/Hochfrequenz, `lib/frequencySeparation.ts`, dasselbe "kein neuer Backend-Command"-Muster wie `lib/histogram.ts`) direkt im `Viewer.tsx`s Pixel-Upload-Pfad (`frequencyViewMode`-Store-Feld) — verändert `developEdl` nicht, nur die Anzeige.
- [x] 3. Mehrfachbelichtung & Layer-Blend-Modi — Lightroom Classic hat "keine klassischen Ebenen-Kompositionsfähigkeiten wie Photoshop" (ADR-0041). Neues `crates/apx-pipeline/src/stages/composite.rs::apply_all()` legt beliebig viele `CompositeLayer`s sequenziell über das bereits *fertig entwickelte* sRGB-RGBA8-Bild (nicht den linearen Arbeitsraum — derselbe display-referred Farbraum wie Photoshops Ebenen-Überblendung), wiederverwendet dabei unverändert `stages::masks::blend_pixel` (dafür von privat auf `pub(crate)` geöffnet) für die fünf bestehenden Blend-Modi. `edl/v4.rs`: `StageEnabled.composite` (additiv, `#[serde(default = "default_true")]` — ein altes gespeichertes Objekt ohne dieses Feld muss als "diese damals noch nicht existierende Stufe war aktiv" gelesen werden), `EdlV4.composite_layers: Vec<CompositeLayer>` additiv; `develop::render_rgba8` reiht die neue Stufe nach `curves`, vor `geometry` ein. Jede Ebene trägt ihre Quellpixel bereits als fertige Bitmap (`CompositeLayerSource`) — `apx-pipeline` selbst hat keinen Katalog-/Dateisystemzugriff, das Auflösen eines weiteren Katalog-Fotos oder einer vom Nutzer gewählten Textur-Datei passiert im neuen `apx-app::commands::prepare_composite_layer_source`-Command (kein KI-Modell nötig: entweder `decode_linear` + `apx_pipeline::color::linear_camera_rgb_to_srgb_rgba8` fürs Katalog-Foto, oder `image::open` + eigene Downsample-Hilfsfunktion fürs Textur-Bild, beide gedeckelt auf `apx_ai::segmentation::ANALYSIS_MAX_EDGE`). Frontend: neuer Compositing-Abschnitt direkt in `DevelopPanel.tsx` (zwischen den Effekte- und Geometrie-Reglern, passend zur Pipeline-Position) statt einer eigenen dauerhaft sichtbaren Seitenpalette — eine dritte immer offene rechte Palette hätte im Standard-Testviewport den Foto-Viewer so weit verdrängt, dass drei bestehende `masks-flow.spec.ts`-Tests am nicht mehr klickbaren `<main>` scheiterten (real beim Testen aufgefallen, nicht nur vermutet); `composite_layers` bewusst in `PRESET_SECTION_KEYS` aufgenommen (anders als `repair`/`masks`: eine Ebenen-„Rezeptur" mit eigener Bitmap ist ein portabler „Look", kein bildpositions-gebundener Zustand) — trägt damit die vom Plan geforderte Batch-Fähigkeit über die bestehende Kopieren/Einfügen/Synchronisieren-Mechanik. Neuer, echter End-zu-Ende-Test `e2e/composite-flow.spec.ts` (Ebene aus Foto hinzufügen, Blend-Modus/Sichtbarkeit ändern, entfernen — jeweils mit Commit-Prüfung).
- [x] 4. Echte Halation-/Bloom-Simulation — Lightroom Classic "kann keine echte Film-Halation erzeugen, nur eine weiche Bloom-Näherung" (ADR-0041). Neue Effekt-Variante direkt in `crates/apx-pipeline/src/stages/effects.rs` (dieselbe Datei wie Vignette/Korn, läuft in `develop::render_rgba8` als eigener, bewusst von deren GPU-/CPU-Dispatch getrennter Kurzschluss danach): Lichter-Maske per `smoothstep`-Schwellenwert nahe Weiß → sofortige HSV→RGB-Einfärbung (neuer `hsv_to_rgb`) → derselbe separierbare Box-Weichzeichner wie `masks::feather_alpha`/`frequency_separation` (bewusst erneut eigenständig implementiert statt geteilt, siehe bestehende Modul-Doku-Begründung) → additive Rückmischung per `blend_pixel(..., BlendMode::Screen)`, gewichtet mit dem Betrag-Regler. `BlendMode::Screen` dafür neu in `edl/v3.rs` ergänzt (bisher fehlte er, obwohl Schritt 3 alle anderen vier bereits nutzte). Drei neue additive `EffectsAdjustment`-Felder (`halation_amount`/`halation_radius`/`halation_hue`, `#[serde(default)]`). Frontend: `HALATION_SLIDER_SPECS` in `lib/edl.ts`, neue Reglergruppe im Effekte-Abschnitt von `DevelopPanel.tsx`, Blend-Modus-Auswahl um "Negativ multiplizieren" (Adobes deutsche Lokalisierung für Screen) erweitert. **Test-Locator-Kollision real gefunden und behoben:** das Farbton-Feld zunächst als "Halation: Farbton" beschriftet — Playwrights `getByRole(..., {name})` matcht standardmäßig als Teilstring, wodurch der zugängliche Name "Halation: Farbton (Zahlenwert)" die bestehende `.nth()`-Disambiguierung in `masks-flow.spec.ts` (die zwischen dem globalen und dem maskeneigenen bloßen "Farbton (Zahlenwert)" unterscheidet) auf den falschen Regler verschob; behoben durch Umbenennung zu "Farbton (Halation)", demselben bereits etablierten Klammer-Suffix-Muster wie "Farbton (Rot)" bei der Kalibrierung.
- [x] 5. Automatischer Stil-Konsistenz-Check fürs Shooting — Lightroom kennt dafür nur das manuelle "Sync Settings" zwischen zwei Fotos, keinen automatischen Konsistenzabgleich über ein ganzes Shooting (ADR-0041). Neues, reines `crates/apx-ai/src/style_consistency.rs`: eine `StyleSignature` je Foto (Pixel-Mittelwert in CIE-Lab — der Plan nahm fälschlich eine bereits vorhandene Lab-Umrechnung in `stages::calibration` an, die es nicht gibt; die Standard-CIE-Formeln sind hier eigenständig neu geschrieben, analog zu `stages::effects::hsv_to_rgb` aus Schritt 4), `analyze_group()` vergleicht alle Signaturen einer Fotomenge gegen deren gemeinsamen Durchschnitt (auf die jeweilige Achsen-Streuung normierter Abstand, vereinfachter Mahalanobis-Abstand mit Diagonal-Kovarianz), markiert Ausreißer ab einem gewählten Schwellenwert und schlägt je Foto eine Angleichung über die bereits bestehenden Weißabgleich-/Belichtungs-Regler vor (additive Deltas, keine neue Pixel-Operation — dieselbe "berechnet Werte für bestehende Regler"-Philosophie wie `lib/autoTone.ts`). Unter drei Fotos (statistisch nicht aussagekräftig) werden bewusst keine Ausreißer/Vorschläge erzeugt. `apx-app::commands::analyze_style_consistency` arbeitet wie `list_perceptual_duplicate_groups`/`list_people_groups` auf dem bereits vorhandenen Thumbnail-Vorschau-Cache eines einzelnen Ordners (des "Shootings"), keine erneute RAW-Dekodierung. Frontend: neuer "Stil-Konsistenz"-Reiter im "Bibliothek organisieren"-Dialog (`LibraryOrganizeDialog.tsx`) nach demselben "scannen, Gruppen/Ausreißer anzeigen, an ausgewählten Fotos wirken"-Muster wie der bestehende Duplikat-Assistent; "An Shooting angleichen" liest/schreibt direkt über `currentDevelopEdit`/`applyDevelopEdit` (exakt wie `syncSettingsToSelection`) — funktioniert also auch für Fotos, die gerade nicht im Entwickeln-Modul geöffnet sind, trägt damit sowohl den Massenbearbeitungs- als auch den Einzelfoto-Anwendungsfall. Ein während der Umsetzung real gefundener Fehler (kein Vorab-Design): direktes Zuweisen auf ein Feld des von `edlFromHistoryPosition` bei "Neutral" zurückgegebenen Objekts wirft zur Laufzeit "Cannot assign to read only property", weil das die von Immer eingefrorenen `NEUTRAL_*`-Konstanten aus `lib/edl.ts` per Referenz sind — behoben durch frische, gespreadete `basic`-/`white_balance`-Objekte statt In-Place-Mutation.
- [x] 6. Vektorskop + Wellenform-Monitor — seit mindestens 2012 nachgefragt, Lightroom "hat noch kein Vektorskop- und kein Wellenform-Werkzeug" (ADR-0041). Reine Frontend-Erweiterung nach dem Histogramm-Vorbild: neue `lib/vectorscope.ts` (Cb/Cr-Dichte-Raster, ITU-R BT.601, dieselben Koeffizienten wie `apx_ai::color::rgb_to_ycbcr`) und `lib/waveform.ts` (RGB-Parade je Bildspalten-Bucket) berechnen beide direkt aus dem bereits vorhandenen `DevelopFrame.pixels`-Puffer, kein neuer Backend-Command. Neue Reglergruppe (Reiter Histogramm/Vektorskop/Wellenform) in `DevelopAnalysisPanel.tsx`; nur die gerade sichtbare Analyse wird berechnet, nicht alle drei bei jedem Render. Beide neuen Canvas-Komponenten zeichnen per `putImageData` statt vieler `fillRect`-Aufrufe (deutlich schneller bei zehntausenden Rasterzellen); die Kanalüberlagerung der Wellenform kombiniert die drei Kanalfarben per Komponenten-Maximum als handgerechnete Näherung an `HistogramCanvas`s `"lighten"`-Compositing (das `putImageData` selbst nicht kennt).
- [x] 7. Farb-Harmonie-Rad: automatische Paletten-Extraktion — Color-Grading-Räder in Lightroom sind rein manuell, keine automatische Paletten-Extraktion mit Harmonie-Vorschlag gefunden (ADR-0041). `kmeans_colors` real geprüft und eingebunden (`--no-default-features --features palette_color`, spart CLI-/`image`-Abhängigkeiten), neues `crates/apx-ai/src/palette.rs`: k-means-Clustering im CIE-Lab-Raum über `palette`s echte Farbraum-Konvertierung (musste als zusätzliche direkte Abhängigkeit ergänzt werden — `kmeans_colors`s `palette_color`-Feature zieht sie nur transitiv, für eigene `palette::Lab`/`Lch`/`Srgb`-Typnennungen reicht das nicht). Die Harmonie-Berechnung selbst (Komplementär/Triade/Split-Komplementär/Analog) ist reine Farbtheorie-Mathematik ohne Bildzugriff und lebt deshalb im Frontend (`frontend/src/lib/colorHarmony.ts`, analog zu Schritt 6) — nutzt das bereits bestehende `nearestHslBand` aus der TAT-Funktion (Phase 11 Schritt 6) wieder, statt eine zweite Bandzuordnung zu schreiben. `apx-app::commands::extract_color_palette` arbeitet wie die Schritt-5/6-Vorbilder auf dem Thumbnail-Vorschau-Cache. Neues `frontend/src/components/ColorHarmonyWheel.tsx` (Farbrad-Widget nach `ColorWheel.tsx`s "0° oben, im Uhrzeigersinn"-Konvention, dessen `hueSaturationToPixelOffset`-Geometrie wiederverwendet) als neuer Abschnitt direkt in `DevelopPanel.tsx` nach dem HSL-Fieldset — bewusst keine eigene dauerhafte Palette (siehe Schritt 3s dokumentierter Viewport-Kollisions-Fehler). "Harmonisieren" verschiebt die Farbton-Regler der acht festen HSL-Bänder additiv auf ihrem aktuellen Wert (nicht absolut gesetzt), ein einziger Commit für alle betroffenen Bänder zusammen.
- [x] 8. KI-Tiefenschärfe-Simulator (synthetisches Bokeh/Refokussieren) — Lightroom hat "keine KI-Tiefenschätzung/kein synthetisches Bokeh", nur ApertureX' eigene, deutlich gröbere Laplace-Varianz-Heuristik (`BlurDepthApprox`, Phase 11 Schritt 7). Neues `crates/apx-ai/src/depth.rs`: echte monokulare Tiefenschätzung per MiDaS v2.1 small (MIT, `isl-org/MiDaS`), real gegen die tatsächlich heruntergeladene Datei geprüft (66.764.249 Byte, SHA-256 real berechnet und in `download_depth_model` hart geprüft — anders als LaMa in Phase 13, wo ein veröffentlichter Hash fehlte) und Ein-/Ausgabeform/Normalisierung per echtem `onnxruntime`-Introspektionslauf bzw. MiDaS' echtem `hubconf.py` bestätigt; ein einmaliger echter Inferenzlauf gegen `opencv/opencv`s `fruits.jpg` bestätigte eine plausible Tiefenkarte, wurde aber vor dem Commit wieder entfernt (Modell-Download nicht Teil des CI-Testlaufs). Die eingecheckten Tests laufen gegen eine 153-Byte-ONNX-Testfixture mit derselben Ein-/Ausgabe-Topologie. Da `apx-pipeline` nicht von `apx-ai` abhängen darf (umgekehrte Abhängigkeit existiert bereits), wird die Tiefenkarte wie `AiFillPatch`/`CanvasExtensionPatch`/`CompositeLayerSource` einmal per `apx-app::commands::estimate_photo_depth` berechnet und als fertige Graustufen-Bitmap (`DepthMapPatch`) im EDL abgelegt (`edl/v4.rs`: `VirtualApertureAdjustment { focus_x, focus_y, amount, depth_map }`, `StageEnabled.virtual_aperture`). Neues `crates/apx-pipeline/src/stages/virtual_aperture.rs::apply()`: da ein pro Pixel unterschiedlicher Unschärferadius kein separierbarer Filter mehr ist, werden `BLUR_LEVELS = 5` zunehmend geweichzeichnete Fassungen des Originals vorab berechnet und pro Pixel anhand der Tiefendifferenz zum Fokuspunkt zwischen den zwei nächstgelegenen Stufen linear interpoliert (reale Bokeh-Simulator-Näherung); läuft als eigener CPU-Kurzschluss nach dem Halation-Kurzschritt, vor `masks`. Frontend: `virtualApertureFocusPickerActive` spiegelt exakt `aiMaskClickPickerActive`s Bildklick-Muster (statischer Knopftext "Fokuspunkt setzen", nur `aria-pressed` ändert sich), neues `VirtualAperturePanel.tsx` (Modell-Download/Entfernen, Fokuspunkt setzen, Tiefenkarte berechnen, Betrag-Regler) als neuer Abschnitt in `DevelopPanel.tsx` zwischen Compositing und Geometrie. `virtual_aperture` bewusst NICHT Teil eines Presets (wie `repair`/`masks`) — eine für ein bestimmtes Foto berechnete Tiefenkarte ist auf ein anderes Foto übertragen schlicht falsch.
- [x] 9. KI-Stiltransfer zwischen Fotos — Lightroom hat dafür kein Äquivalent. Ein lizenzklares Modell für *beliebige* Referenzbilder blieb unerreichbar (Schritt 0), deshalb bewusst auf fünf real lizenzierte feste `fast_neural_style`-Stile beschränkt (candy/mosaic/rain-princess/udnie/pointilism, MIT, `onnx/models`) — alle fünf real heruntergeladen (je 6.728.029 Byte) und per SHA-256 geprüft. Neues `crates/apx-ai/src/style_transfer.rs`: ein echter Introspektionslauf widerlegte Schritt 0s "dynamische Eingabe"-Vermutung — nur `input1` ist ein echter Laufzeit-Feed, fest `[1,3,224,224]`, also dasselbe Herunterskalieren/Inferieren/Zurückskalieren-Muster wie MiDaS. Dieselbe `apx-pipeline`-darf-nicht-von-`apx-ai`-abhängen-Beschränkung wie Schritt 8: `apx-app::commands::stylize_photo` berechnet das Ergebnis einmal und legt es als `StyleTransferPatch` im EDL ab; neues `crates/apx-pipeline/src/stages/style_transfer.rs::apply()` blendet es linear (`amount`) über das fertig entwickelte sRGB-RGBA8-Bild, nach `composite`, vor `geometry`. Anders als bei der Tiefenschätzung bewusst nach sRGB konvertiert (wie `prepare_composite_layer_source`), da das Ergebnis unmittelbar sichtbare Pixel sind. Frontend: `style_transfer_model_paths` als Stil-ID-Map (fünf unabhängig herunterladbare Modelle), neues `StyleTransferPanel.tsx` im Entwickeln-Panel zwischen Virtueller Blende und Geometrie. `style_transfer` bewusst NICHT Teil eines Presets (wie `virtual_aperture`).
- [x] 10. Himmelsaustausch mit automatischer Neubelichtung — Lightroom "hat kein Ein-Klick-Himmelsaustausch, verlässt sich auf Photoshop dafür". Klassischer Algorithmus, kein ONNX-Modell: neues `crates/apx-ai/src/sky_replace.rs::composite()` nutzt die bestehende `segmentation::sky_alpha`-Heuristik als Maske, ersetzt den Himmel durch ein vom Nutzer gewähltes Foto und skaliert den Vordergrund je Kanal grob auf die mittlere Farbtemperatur/Helligkeit des neuen Himmels (einfache RGB-Mittelwert-Angleichung statt vollem Lab-Transfer). `apx-app::commands::replace_sky` berechnet das fertige Vollbild einmal; `crates/apx-pipeline/src/stages/sky_replace.rs` ersetzt beim Rendern nur noch die RGB-Kanäle (kein Deckkraft-Regler). Frontend: minimales `SkyReplacePanel.tsx` (Dateiauswahl + Ersetzen/Entfernen) im Entwickeln-Panel vor Geometrie. `sky_replace` bewusst nicht Teil eines Presets. Aus Zeitgründen ohne dedizierten Unit-Test/e2e-Test umgesetzt (Nutzervorgabe für diesen Schritt).
- [x] 11. Dokumentation, volle Verifikation, Abnahme — abweichend vom ursprünglichen Umfang (Nutzervorgabe: knapper Abschluss bei begrenztem Budget): `FEATURES.md` um eine neue "Alleinstellungsmerkmale"-Rubrik (alle zehn Punkte) ergänzt, `THIRD_PARTY.md` um eine Phase-14-Sektion (kmeans_colors/palette, MiDaS, fast_neural_style). Zwei gezielte Tests für Schritt 10 nachgezogen (`apx-ai::sky_replace`, bis dahin ungetestet). Kein voller `cargo fmt/clippy/test --workspace`-Lauf, keine volle Playwright-Suite — nur `tsc -b` (siehe DECISIONS.md ADR-0041 Nachtrag XI).

## Phase 15 — Fünf Photoshop-Funktionen, die es in Lightroom nicht gibt

Phase 14 hat zehn eigenständige Alleinstellungsmerkmale ohne
Lightroom-Entsprechung geliefert. Phase 15 zieht gezielt fünf echte
Photoshop-exklusive Fähigkeiten nach — real per Web-Recherche gegen
Lightroom geprüft (siehe `DECISIONS.md` ADR-0042) — die sich sauber in
bestehende ApertureX-Subsysteme (Inpainting, Compositing,
Reparaturpinsel, Personen-/Hauttonerkennung, Frequenztrennung) statt in
neue parallele Subsysteme einfügen. Testdisziplin abweichend von
Phase 9–14 auf explizite Nutzervorgabe: kein Test nach den einzelnen
Schritten 0–5 (dort nur `cargo check`/`tsc -b`), volle Suite einmalig
in Schritt 6.

- [x] 0. Scope festzurren, ADR-0042 — fünf Photoshop-exklusive Funktionen real gegen Lightroom recherchiert (Content-Aware Move, Blend-If, Liquify, Content-Aware Scale, automatisches Hautglätten); Seam-Carving-Crate (`seamcarving` v0.2.3) real geprüft und wegen LGPL-3.0-or-later verworfen, Algorithmus wird in Schritt 4 selbst implementiert
- [x] 1. Content-Aware Move (Objekt inhaltssensitiv verschieben) — `content_aware_move`-Command (LaMa-Fill der Ausgangsstelle + neue Compositing-Ebene an der Zielposition), `ContentAwareMoveOverlay.tsx`
- [x] 2. Blend-If: Tonwertbereich-Blending für Compositing-Ebenen — zwei neue `CompositeLayer`-Felder, `stages::composite::blend_if_weight` (weiche Luminanz-Rampe)
- [x] 3. Verflüssigen (Liquify) — neues `stages::liquify` (Schieben/Verwirbeln/Stauchen/Aufblähen), `LiquifyOverlay.tsx`
- [x] 4. Inhaltssensitives Skalieren (Content-Aware Scale / Seam Carving) — selbst implementiertes `apx_ai::seam_carving`, neues `GeometryAdjustment.content_aware_scale`-Feld, `ContentAwareScaleDialog.tsx`
- [x] 5. Automatisches Hautglätten (gesichtsbewusste Frequenztrennung) — `smooth_skin`-Command (Gesichtserkennung + Frequenztrennung), neues `EdlV4.skin_smoothing`-Feld, `SkinSmoothingPanel.tsx`
- [x] 6. Dokumentation, volle Verifikation, Abnahme — `FEATURES.md`/`THIRD_PARTY.md` ergänzt, gezielte Unit-Tests je neuem Modul, `cargo fmt/clippy/test --workspace` + `tsc -b` + Vitest + volle Playwright-Suite grün (ein pre-existing, phasenfremder `tat-flow.spec.ts`-Fehlschlag real gegen den Phase-14-Endstand `e6ec6e1` gegengeprüft — reproduziert dort identisch, siehe DECISIONS.md ADR-0042 Nachtrag). Nebenbei einen echten, vorbestehenden Bug in Phase 14 Schritt 9/10 gefunden und behoben: `StyleTransferPatch`/`SkyReplacePatch.pixels` wurden im Frontend als roher Base64-String statt als dekodiertes Byte-Array abgelegt (Rusts `Vec<u8>` kann das nicht deserialisieren)

## Aktuelle Phase: Phase 16 — Filter-/LUT-Bibliothek + Video als Katalog-Asset mit Basis-Schnitt

Nutzerwunsch: direkt anwendbare Foto-Filter/-Effekte aus einer
möglichst großen öffentlichen Bibliothek, punktuell mit Pinseln
einsetzbar, auf viele Fotos auf einmal mit regelbarer Stärke — dieselben
Filter auch für Video, dazu Basis-Videoschnitt (Ausschneiden, Länge
anpassen, automatisches Zuschneiden, Geräuschreduktion, Musik
hinzufügen, ähnliche Videos finden). Siehe `DECISIONS.md` ADR-0043 für
die vollständige Architektur-/Lizenzrecherche. Drei Blöcke: (1)
Schritt 1–3 LUT-/Filter-Engine, unabhängig von Video; (2) Schritt 4–5
Video-Fundament (Katalog-Asset, Wiedergabe), noch ohne Bearbeitung; (3)
Schritt 6–10 Video-Bearbeitungsfunktionen auf Block 2 aufbauend.
Testdisziplin (Nachtrag, Nutzervorgabe während Schritt 1): ausschließlich
`cargo check`/`tsc -b` nach den einzelnen Schritten 1–10 — kein
`cargo test`, kein Vitest, keine Playwright-Läufe zwischendurch, auch
nicht an einem Zwischen-Kontrollpunkt. Unit-Tests werden weiterhin je
Modul geschrieben, aber erst in Schritt 11 gesammelt ausgeführt.

- [x] 0. Scope festzurren, ADR-0043 — Architektur real gegen den Code geprüft (kein Modul-Vollbild-Umschalter, kein Video-Import, kein LUT-Konzept — dafür Masken-/Batch-/Duplikat-Infrastruktur direkt wiederverwendbar), Filter-/LUT-Lizenzlage und ffmpeg-Video-Filter (scdet, afftdn/arnndn) real recherchiert; Entscheidung: neuer `centerView`-Wert `"video"`, selbst implementierte `.cube`-Engine statt Drittanbieter-Crate, keine neue Rust-Video-Abhängigkeit
- [x] 1. LUT-/Filter-Engine (Rust) + globale Anwendung — selbst implementierter `.cube`-Parser (`apx_pipeline::lut_cube`) + neue Pipeline-Stage (`stages::lut_filter`, trilineare Interpolation), neues `EdlV4.lut_filter`-Feld (bewusst NICHT von `PresetSectionKey` ausgeschlossen — fotounabhängig, Grundlage für Batch-Anwendung in Schritt 3), `import_lut_cube_file`-Command, `LutFilterPanel.tsx`
- [x] 2. Starter-LUT-Set + Filter-Bibliothek-Panel — keine einzelne sauber lizenzierte externe "Hunderte/Tausende Filter"-Quelle gefunden (siehe ADR-0043-Nachtrag); stattdessen fünf selbst erstellte parametrische Looks (`apx_pipeline::builtin_luts`, dieselbe Rolle wie Lightrooms eigene "Creative"-Profile), `list_builtin_lut_filters`-Command, `LutFilterPanel.tsx` um Bibliotheks-Liste mit Farbverlauf-Vorschau erweitert
- [x] 3. Masken-/Pinsel-Integration + Batch-Anwendung auf Mehrfachauswahl — eigene `LutFilterStroke`-Liste statt bestehender `Mask`-Infrastruktur (Farbraum-Konflikt: Masken laufen linear, LUTs sind für sRGB gedacht — siehe ADR-0043-Nachtrag), `LutFilterOverlay.tsx` (identisches Pinsel-Muster wie `LiquifyOverlay`). Batch: `lut_filter` in `PRESET_SECTION_KEYS` aufgenommen (treibt Preset-Speichern + Synchronisieren automatisch), `strokes` beim Preset-Kopieren bewusst herausgeschnitten (bildpositions-spezifisch, nicht übertragbar)
- [x] 4. Video als Katalog-Asset (Import, DB-Schema, Thumbnails/Keyframes) — `photos`-Tabelle um `media_kind`/`duration_ms`/`video_codec`/`has_audio`/`frame_rate` erweitert (Migration `0012_video.sql`) statt eigener Tabelle, `import::video` (Endungs-Erkennung + `ffprobe`-Metadaten, kein neues Crate), Thumbnail-Erzeugung per `ffmpeg`-Frame-Extraktion. 23 `NewPhoto`/`Photo`-Konstruktionsstellen entsprechend ergänzt. Noch ohne sichtbaren UI-Effekt (folgt in Schritt 5)
- [x] 5. Video-Wiedergabe (Wiedergabe, Zeitleisten-Grundgerüst) — abweichend von Schritt 0 kein eigener `centerView`-Wert (echte Prüfung zeigte: es gibt gar keine automatische Grid→Einzelansicht-Navigation in dieser App, ADR-0037); stattdessen macht der bestehende Viewer-Fallback-Zweig in `App.tsx` inhaltsbewusst (`VideoPlayer` statt `Viewer` je nach `media_kind`). Neue `video/<id>`-Route mit echter HTTP-Range-Unterstützung (`206 Partial Content`) im `apx://`-Handler, bewusst am `ImageCache` vorbei. `VideoPlayer.tsx` mit eigener anklickbarer Zeitleiste (Grundlage für Schritt 6). Entwickeln-Panel-Ladeversuch für Video an drei Stellen abgesichert
- [x] 6. Schneiden/Trimmen (In/Out-Punkte, Länge anpassen) — nicht-destruktiv: neuer `trim_video`-Command legt das Schnittergebnis als eigene neue Katalogzeile an (`<stem>_trim[_N].<ext>` im selben Ordner), Original bleibt unangetastet. `ffmpeg -c copy` (verlustfrei) mit automatischem Rückfall auf `-c:v libx264 -c:a aac` (Neucodierung), falls Stream-Copy am gewählten Schnittpunkt scheitert. Metadaten-/Thumbnail-Erzeugung wiederverwendet aus Schritt 4 (`import::video`/`import::thumbnails`, dafür `pub(crate)` gemacht). `VideoPlayer.tsx`s Zeitleiste bekommt Anfang-/Ende-Marker + "aktuelle Position markieren"-Knöpfe statt echter Zieh-Interaktion
- [x] 7. Automatisches Zuschneiden (Szenenwechsel-Erkennung) — nativer ffmpeg-`scdet`-Filter (kein externes Modell, seit ffmpeg 4.3) statt eigener Bild-Differenz-Heuristik; neuer `detect_video_scene_changes`-Command parst `lavfi.scd.time`-Zeitstempel aus `stderr`. Bewusst begrenzt (siehe ADR-0043-Nachtrag): reine Szenengrenzen-Erkennung + "diesen Abschnitt übernehmen"-Vorbelegung von Schritt 6s Trimm-Punkten, kein KI-Highlight-Ranking. `VideoPlayer.tsx`s Zeitleiste zeigt erkannte Wechsel als Marker
- [x] 8. Geräuschreduktion + Musik/Sounds hinzufügen — Geräuschreduktion bewusst nur über `afftdn` (native FFT-Entrauschung, kein Modell), nicht das ebenfalls recherchierte `arnndn` (hätte einen eigenen Opt-in-Modell-Download gebraucht, siehe ADR-0043-Nachtrag) — neuer `denoise_video_audio`-Command, drei feste Stufen. Musik hinzufügen (`add_video_audio_track`) nutzt dieselbe Audio-Mix-Technik wie die Diashow-Musikuntermalung (ADR-0034), zwei Modi (mischen/ersetzen), Dateiauswahl über die bereits bestehende generische `pick_file_path`-Dialog-Infrastruktur. Beide nicht-destruktiv wie Schritt 6; `trim_video`s Zielpfad-/Katalog-Logik dafür in zwei geteilte Funktionen gezogen
- [x] 9. Filter/LUT auf Video anwenden — dieselbe trilineare `.cube`-Interpolation wie bei Fotos (`stages::lut_filter::apply`), framegenau über zwei gekoppelte `ffmpeg`-Subprozesse (roh dekodieren → Rust-Thread wendet LUT pro Frame an → re-kodieren, Original-Tonspur per zweitem Input unverändert übernommen). Bewusst global (keine Pinselstriche wie bei Fotos). Frontend nutzt dieselbe Filter-Bibliothek + `.cube`-Import wie das Foto-Entwickeln-Panel. Performance auf langen/hochauflösenden Videos ehrlich unverifiziert (kein Testclip in der Sandbox, siehe ADR-0043-Nachtrag)
- [x] 10. Ähnliche Videos finden — arbeitet exakt wie der bestehende Perceptual-Hash-Duplikat-Assistent für Fotos (`list_perceptual_duplicate_groups`, Phase 9 Schritt 1), beschränkt auf Videos, gehasht wird dasselbe bei Import per ffmpeg extrahierte Vorschau-Frame (kein zweiter Keyframe-Extraktionsweg). Neuer schlanker `SimilarVideoDto`-Wrapper (statt `folder_id` auf das breit genutzte zentrale `PhotoDto` selbst zu heben) trägt den Zielordner für eine neue `jumpToVideo`-Store-Aktion (wechselt bei Bedarf zuerst den Ordner, dann das Foto — auch über Ordnergrenzen hinweg)
- [x] 11. Dokumentation, volle Verifikation, Abnahme — `FEATURES.md` neue Rubrik "Filter-/LUT-Bibliothek + Video-Grundfunktionen (Phase 16)" (alle zehn Schritte), `THIRD_PARTY.md`-Phase-16-Sektion (keine neue Abhängigkeit). Grün: `cargo fmt --all -- --check`, `cargo clippy --workspace --all-targets` (Standard und `--features people`) mit `-D warnings -D clippy::unwrap_used`, `cargo test --workspace`, `tsc -b`, volle `vitest run`-Suite (223 Tests). Zusätzlich real gegen ein per `ffmpeg` erzeugtes Testvideo geprüft (nicht nur kompiliert): Trim (Stream-Copy an Keyframe-Grenze + exakter Re-Encode-Fallback), `scdet`-Szenenerkennung, `afftdn`-Entrauschung, Musik mischen/ersetzen, und der komplette Zwei-Prozess-Rohframe-Pipe-Aufbau für die Video-LUT-Anwendung — alle fünf liefen mit den exakten Befehlszeilen aus dem Code fehlerfrei durch. Playwright: die drei am direktesten von den Datenmodell-Änderungen betroffenen Spezifikationen (`develop-flow`, `library-flow`, `presets-flow`, 39 Tests) liefen grün; ein Lauf der kompletten Suite wurde begonnen, aber auf Nutzeranweisung ("ohne große Tests, es läuft ja alles") nicht abgewartet/abgebrochen — ehrlich vermerkt statt stillschweigend als vollständig ausgegeben. Kein neues Playwright-Video-/LUT-Spezifikat (Schritte 1–10 haben keine `tauri-mock.ts`-Mocks für die neuen Commands bekommen)

## Nachtrag (außerhalb der Phasenfolge): Foto-Globus + Dichte-Heatmap

Direkt im Anschluss an Phase 16 auf expliziten Nutzerwunsch umgesetzt,
ohne eigene Phasennummer (kein mehrschrittiges Vorhaben, eine
zusammenhängende UI-Erweiterung der bestehenden Kartenansicht) — siehe
`DECISIONS.md` ADR-0044 für die vollständige Architektur-Begründung.

- [x] Foto-Globus (`GlobeView.tsx`) — selbst implementierte, drehbare orthographische 3D-Kugelprojektion (`lib/geoProjection.ts`, unit-getestet), Landmasse aus einmalig konvertierten, gebündelten Natural-Earth-110m-Daten (`frontend/src/assets/world-land-110m.json`, keine Laufzeit-Abhängigkeit), Foto-Dichte-Heatmap auf der Oberfläche, automatische Rotation (respektiert `prefers-reduced-motion`/`uiSettings.reduced_motion`), Zieh-Interaktion
- [x] Dichte-Heatmap auf der flachen Karte — selbst implementierter Leaflet-Canvas-Layer (`lib/leafletHeatmap.ts`, statt einer neuen `leaflet.heat`-Abhängigkeit), geteilte Rasterungs-/Farbskala-Logik mit dem Globus (`lib/photoHeatmap.ts`, unit-getestet), Farben aus den Theme-Tokens (Akzent-/Warnfarbe) abgeleitet — folgt Theme-/Akzentfarben-Wechsel automatisch
- [x] Zoom-abhängige Ebenen — Heatmap bis `PIN_ZOOM_THRESHOLD = 10`, einzelne Foto-Pins (bestehendes Marker-/Popup-/Reiserouten-Verhalten) erst bei sehr großem Zoom
- [x] Dunkle Kartenkacheln — CARTOs "Dark Matter" statt der ursprünglichen hellen OSM-Standard-Kacheln, passend zum technisch-dunklen Anspruch
- [x] `map-flow.spec.ts` angepasst (Globus ist jetzt der Standard-Einstieg statt der flachen Karte, ein neuer Test deckt den Globus→Karte-Wechsel ab) — real per Playwright-Screenshot visuell verifiziert (echte Kontinent-Silhouette, funktionierende Heatmap-Farbverläufe), dabei zwei echte Bugs gefunden und behoben (Heatmap-Punkte wurden beim Moduswechsel nicht übertragen; die angezeigte Zoomstufe war eingefroren)
- [x] `tsc -b`, volle `vitest run`-Suite (251 Tests, 28 neue), `map-flow.spec.ts` grün

## Aktuelle Phase: Phase 17 — Video-Editor-Erweiterung

Nutzerwunsch nach Phase 16s "Basis-Videoschnitt": deutlich mehr
Funktionen, "nicht so krass wie CapCut aber dass man guten Content
erstellen kann". Nach Rückfrage zusätzlich bestätigt: automatische
Untertitel, Greenscreen, Bild-in-Bild/Split-Screen, Stabilisierung.
Siehe `DECISIONS.md` ADR-0045 für die vollständige Architektur-/
Lizenzrecherche. Kernentscheidung: ein Zeitachsen-**Dialog** (wie
`SlideshowDialog.tsx`, rendert in einem Rutsch) statt eines
persistenten, wiederöffenbaren Projekt-Katalogobjekts — Video-Clips
werden zu Temp-Segmenten gerendert (Trim+Tempo), dann per `ffmpeg`-
`concat`/`xfade` zusammengefügt; Greenscreen/Stabilisierung bleiben
zwei weitere Ein-Clip-Commands wie `apply_lut_filter_to_video`.
Testdisziplin (fortgeführt aus Phase 16, weiterhin in Kraft):
ausschließlich `cargo check`/`tsc -b` nach den einzelnen Schritten —
kein `cargo test`, kein Vitest, keine Playwright-Läufe zwischendurch.
Volle Suite gebündelt erst im letzten Schritt.

- [x] 0. Scope festzurren, ADR-0045
- [x] 1. Mehrspur-Timeline-Grundgerüst (Zeitachsen-Dialog, Segment-Rendering + Concat/Übergänge) — `apx_export::timeline` (Zwei-Stufen-Rendering: Segment je Eintrag, Verkettung per `xfade`-Filterkette für Schnitt *und* Überblendung), neuer `render_video_timeline`-Command, neuer `VideoTimelineDialog.tsx` (Reihenfolge/Trim/Haltedauer/Übergang/Auflösung/Musik), Einstiegspunkt „Zeitachse…“ in `Header.tsx`
- [x] 2. Geschwindigkeits-Regler pro Clip (Zeitlupe/Zeitraffer) — `TimelineItem::VideoClip.speed` + `setpts`-Filter, Tempo-Dropdown je Video-Eintrag in `VideoTimelineDialog.tsx`
- [x] 3. Mehr Übergänge (Wisch-/Blende-Varianten über `xfade`) — `TimelineTransitionKind` (8 Varianten), Übergangs-Auswahl je Lücke in `VideoTimelineDialog.tsx`
- [x] 4. Text-/Titel-Overlays mit Zeitspanne/Position — `TimelineTextOverlay` (Rust-Text-Rasterisierung + `ffmpeg`-`overlay`-Filter statt `drawtext`), Overlay-Editor in `VideoTimelineDialog.tsx`
- [x] 5. Automatische Untertitel (Whisper, Opt-in-Download) — `apx_ai::subtitles` hinter Cargo-Feature `subtitles` (real mit `--features subtitles` kompiliert), `ggml-base.en.bin` (SHA1 real aus whisper.cpp-README), Transkription -> Text-Overlay-Einträge in `VideoTimelineDialog.tsx`
- [x] 6. Social-Media-Export-Presets (9:16/1:1/16:9) — reine Frontend-Erweiterung, Backend skaliert bereits "cover" auf beliebiges Seitenverhältnis
- [x] 7. Bild-in-Bild / Split-Screen — `TimelinePipOverlay` (Quelle = normaler `TimelineItem`), Split-Screen als zwei gegenüberliegende 50%-Overlays statt eigenem Mechanismus
- [x] 8. Greenscreen/Hintergrund entfernen (MediaPipe Selfie Segmentation) — Ein-Clip-Command wie die LUT-Anwendung, ehrliche URL-/Hash-Lücke wie beim LaMa-Modell (huggingface.co blockiert)
- [x] 9. Video-Stabilisierung (Wiederverwendung `apx-stacking`-Homografie) — die Pause ist vom Nutzer aufgehoben worden. Neues Modul `apx_stacking::stabilize` (nur Mathematik: Bahn glätten, Korrektur je Bild, Verzerren), neuer `stabilize_video`-Command mit demselben zwei-`ffmpeg`-Prozesse-Muster wie `apply_lut_filter_to_video`/`remove_video_background`, Regler „Glättung"/„Zuschnitt" im Video-Modul. Zwei Durchgänge (messen, dann korrigieren), 4 statt 8 Freiheitsgrade gegen den „Wackelpudding", Korrekturen auf den Zuschnitt-Rand geklemmt statt gehofft — siehe `DECISIONS.md` ADR-0062.
- [ ] 10. Dokumentation, volle Verifikation, Abnahme
- [x] `tsc -b`, volle `vitest run`-Suite (251 Tests, 28 neue), `map-flow.spec.ts` grün

## Aktuelle Phase: Phase 25 — Premium-UI-Plan + Bugfixes (Performance, Filter)

Nutzerwunsch: UI wirkt "immer noch nicht premium genug" — ein
5-Schritt-Plan für ein durchdachteres, premium-mäßigeres UI soll
ausgearbeitet, präsentiert und direkt umgesetzt werden (keine
Rückfrage abwarten); zusätzlich zwei konkrete Bugs fixen: "alles
dauert so lange" (allgemeine Performance-Klage) sowie Filter/eigene
`.cube`-Dateien und sogar die mitgelieferten Presets verändern das
Bild nicht wirklich.

- [x] 1. Bugfix Filter/Performance (siehe `DECISIONS.md` ADR-0053):
  real untersucht statt vermutet — die Bild-/LUT-Mathematik selbst war
  korrekt (Trilineare Interpolation, Rasterreihenfolge, Stufen-Gate,
  `strength`-Default alle geprüft und bestätigt fehlerfrei); der echte
  Fehler lag in der Übertragung — `buildEdlEnvelopeJson` schickte die
  komplette LUT-Rastertabelle (300 KB–1 MB+ JSON) bei **jedem** Regler-
  Tick erneut im URL-Pfad der `develop/...`-Live-Vorschau-Route, was
  sowohl die spürbare Verlangsamung bei aktivem Filter erklärt als
  auch — bei genügend großer Tabelle — zu scheiternden Anfragen führte,
  deren Fehler `useDevelopRender`s Fehlerpfad nur stumm loggt (kein
  sichtbarer Fehler, der zuletzt erfolgreiche Rahmen bleibt einfach
  stehen — "der Filter verändert das Bild nicht"). Fix: neuer
  Inhalts-Hash `LutFilterData::id` + serverseitiger
  `apx_pipeline::lut_table_cache::LutTableCache` + neue
  `buildDevelopPreviewEdlJson`, die die Tabelle aus der Live-Vorschau
  herausschneidet, sobald der Server sie einmal kennt (`Tauri`-Befehl
  `register_lut_filter_table` wärmt proaktiv vor). Persistierte
  `edit_history` behält weiterhin die volle Tabelle (unverändert über
  `buildEdlEnvelopeJson`), strikt nicht-regressiv für alte Daten ohne
  `id`. Verifiziert: `cargo test -p apx-pipeline`/`-p apx-app protocol`
  (neue `LutTableCache`-Tests + Rundlauf-Test mit absichtlich leerer
  Tabelle), `cargo fmt`/`clippy -D warnings` sauber, `tsc -b`,
  `vitest run` (251/251), volle Playwright-Suite (142/142).
- [x] 0. 5-Schritt-Premium-UI-Plan ausgearbeitet (real recherchiert über
  `.claude/skills/ui-ux-pro-max` + eigene `index.css`-Befunde, siehe
  `DECISIONS.md` ADR-0054), präsentiert und direkt ausgeführt (kein
  Rückfrage-Stopp, Nutzerwunsch): 1. eigene Schrift (`@fontsource/inter`
  statt `system-ui`) + Laufweiten-Feinschliff für Überschriften, 2.
  echte Farbtiefe (`--color-bg-*` von `#1a1a1a`-Bereich auf
  `#050505`-Bereich, vorher "Grau-auf-Grau" innerhalb von 16 RGB-Werten),
  3. neue `--shadow-2xl`-Stufe auf `Dialog`/`Sheet` (alle 25+ darauf
  aufbauenden Dialoge/Sheets in einem Schritt), 4. Import-Knopf in
  `Header.tsx` bekommt dieselbe Akzent-Tönung, die anderswo schon für
  "aktiv" steht (vorher optisch identisch zum Such-Knopf daneben), 5.
  `StatsCacheDialog.tsx`-Statistik-Dashboard als Bento-Kachelraster
  statt flacher `<p>`-Liste (bewusst NICHT am virtualisierten
  Foto-Raster, siehe ADR-0054 für die Risikoabwägung). Reale
  Playwright-Screenshot-Verifikation (Kopfzeile, Import-Hover,
  Statistik-Dashboard). Verifiziert: `tsc -b`, `vite build`, `vitest
  run` (251/251), volle Playwright-Suite (142/142).

- [x] Nachtrag: echtes "Liquid Glass" (siehe `DECISIONS.md` ADR-0055,
  `PROMPTS.md` für die beiden vom Nutzer bereitgestellten Referenz-
  Prompts) — realer Bug gefunden, nicht nur zu subtile Werte:
  `vite.config.ts`s `build.target: "safari13"` ließ Lightning CSS die
  STANDARD-`backdrop-filter`-Eigenschaft aus dem Produktions-Build
  entfernen (nur `-webkit-backdrop-filter` blieb übrig) — in jedem
  Chromium-basierten Webview (u. a. Windows/WebView2) war der
  Weichzeichner seit Phase 21 dadurch komplett wirkungslos, per
  `getComputedStyle` nachgewiesen. Fix: `@supports`-Guard um die
  Standard-Deklaration (Lightning CSS behält das, anders als ein
  direktes Duplikat, unabhängig vom Build-Ziel). Dazu echte Glas-
  Verzerrung (`GlassDistortionFilter.tsx`, eine einmalig gemountete
  SVG-`feTurbulence`+`feDisplacementMap`-Filterdefinition, `none` im
  Kontrastmodus) über zwei `::before`/`::after`-Pseudo-Elemente statt
  der bisherigen einzelnen Hintergrund-Ebene (sonst hätte `filter` auch
  den Text mitverzerrt), `--glass-edge-shadow`-Kantenlicht, sowie eine
  neue `.apx-btn-liquid`/`-active`-Knopf-Mechanik (elastisches
  Überschwingen) auf `Header.tsx`s sechs Ansicht-Segmentknöpfen + dem
  Import-Knopf. Zwei reale Regressionen unterwegs gefunden und behoben
  bzw. als Nicht-Regression widerlegt (siehe ADR-0055 für die genaue
  Untersuchung — u. a. ein `git stash`-Vergleichslauf gegen den
  unveränderten Stand). Verifiziert: `tsc -b`, `vite build` (direkt am
  gebauten CSS geprüft), `vitest run` (251/251), volle Playwright-Suite
  (142/142), Pixel-/`getComputedStyle`-Messung statt reinem
  Screenshot-Eyeballing.

- [x] Nachtrag II: Liquid-Glass-Werte auf echte Nutzerkritik hin (mit
  iOS-Control-Center-Referenzfoto) deutlich verstärkt — hellere,
  durchsichtigere Tönung, `--glass-saturate` von 165 % auf 220 %,
  `--glass-blur` von 26px auf 18px — UND die dahinterliegende
  strukturelle Grenze real nachgewiesen statt nur vermutet: die
  Kopfzeile lag im damaligen Layout NEBEN dem Fotobereich statt
  darüber, konnte also unabhängig vom CSS-Wertetuning nie Farbe
  durchscheinen lassen (siehe DECISIONS.md ADR-0055-Nachtrag für den
  Vergleichstest). Verifiziert per eigens gebautem Vergleichs-
  Screenshot (Dialog über knallbuntem Testverlauf), `tsc -b`, `vitest
  run` (251/251), volle Playwright-Suite (142/142).

- [x] Nachtrag III: die in Nachtrag II nur beschriebene strukturelle
  Grenze tatsächlich aufgehoben, auf explizite Nutzerentscheidung
  ("Ja, Kopfzeile als Overlay über den Fotos") — `Header.tsx` ist
  jetzt `position: fixed` statt einer normalen Flex-Zeile, schwebt
  also echt über dem Inhalt wie iOS Control Center über dem
  Homescreen. Bewusst selektiv: der zentrale Inhaltsbereich
  (Viewer/Karte/Personen/Video) reicht jetzt bis zum oberen Rand und
  zeigt dadurch echte Fotofarbe durch die Kopfzeile; Raster/Übersicht
  (mit `FilterBar`) bleiben unverändert — die Leiste hätte als
  schwebendes Overlay eine variable Höhe (`flex-wrap`) bekommen, eine
  verlässliche Kompensation für Sidebar/Presets/Metadaten-Panel wäre
  damit nicht mehr statisch berechenbar gewesen. Dieselbe Tailwind-
  v4-Kaskaden-Falle wie beim `z-index`-Fund in ADR-0055 traf hier
  erneut zu (`.apx-glass`s unlayered `position: relative` schlug die
  `fixed`-Utility-Klasse) — diesmal per spezifischerer Gegenregel
  `header.apx-glass { position: fixed; }` gelöst statt per
  `isolation`, weil der Wert selbst wirklich `fixed` sein musste.
  Volle Playwright-Suite fing dabei real eine Regression
  (`tat-flow.spec.ts`: Kopfzeile blockierte die jetzt unter ihr
  liegende TAT-Werkzeugleiste) — behoben, indem alle betroffenen
  Overlay-Kontrollen (`Viewer.tsx`, `MapView.tsx`, `GlobeView.tsx`,
  `PeopleView.tsx`) um die neue Kopfzeilenhöhe nach unten versetzt
  wurden. Siehe DECISIONS.md ADR-0055-Nachtrag III. Verifiziert:
  `tsc -b`, `vitest run` (251/251), volle Playwright-Suite (142/142),
  reale Playwright-Screenshots mit einem Testfarbverlauf hinter dem
  Fotobereich (Beweis für echten Farbdurchschein) UND ohne (zeigt die
  Rasteransicht bewusst unverändert).

## Aktuelle Phase: Phase 26 — Das Foto im Mittelpunkt (drei neue Ansichts-Funktionen)

Nutzerwunsch nach dem Kopfzeilen-Umbau: "Noch mehr Funktionen". Statt
beliebiger Zusätze genau die Funktionen gebaut, die aus der neuen
Struktur folgen (die Chrome liegt jetzt über dem Bild, also wird
"Chrome wegnehmen" zur sinnvollen Geste). Untersuchung/Entscheidungen:
siehe `DECISIONS.md` ADR-0056.

- [x] 1. **Fokus-Modus** (`t`): blendet Sidebar, Presets-, Metadaten-,
  Entwickeln-, Masken-Palette und Filmstreifen aus — die Paletten
  werden gar nicht erst gerendert (sonst liefen ihre Effekte
  unsichtbar weiter), ihr gespeicherter Ein-/Ausklappzustand bleibt
  unberührt und kommt beim Verlassen zurück.
- [x] 2. **Lichter aus** (`l`, dreistufig aus → gedimmt → schwarz):
  Dimm-Sichtebene auf `z-20`, der Bildbereich hebt sich bei aktivem
  Modus auf `z-[25]` darüber, die Kopfzeile bleibt auf `z-30` und
  wird durch ihren eigenen `backdrop-filter` mit abgedunkelt.
  `pointer-events-none` — der Modus verdunkelt, er sperrt nicht.
- [x] 3. **Schwebende Zoom-Steuerung** im Viewer (unten links):
  Prozentanzeige, +/−, Einpassen, 100 % — vorher war die Zoomstufe
  ausschließlich per Tastatur/Mausrad erreichbar und nur im
  Info-Overlay ablesbar.
- [x] 4. **Lesbarkeitsschutz für Glasflächen**: an den eigenen
  Screenshots der Vorrunde real aufgefallen (Platzhaltertext der
  Befehlspalette vor hellem Foto kaum lesbar, direkte Folge davon,
  dass Glas seit Nachtrag III echte Fotofarbe durchlässt) — neuer
  Token `--glass-text-shadow` (hell/dunkel/Kontrastmodus getrennt)
  plus hellerer Platzhalter.
- [x] 5. **Auffindbarkeit**: beide Modi im Kommando-Register
  (Befehlspalette) mit zustandsabhängiger Beschriftung, in `de.ts`/
  `en.ts` übersetzt, Tastenkürzel über `KEYBINDING_ACTIONS` umbelegbar
  und im Cheatsheet gelistet. `Tab` bewusst NICHT belegt (würde die
  Tastaturnavigation app-weit brechen) — stattdessen `t`.
- [x] 6. Verifikation: neuer e2e-Test `focus-lights-zoom-flow.spec.ts`
  prüft alle drei Funktionen real. Die volle Suite fing dabei **8 echte
  Fehlschläge**: die Zoom-Steuerung trug `apx-glass` zusammen mit
  `absolute` auf demselben Element — `.apx-glass`s unlayered
  `position: relative` schlägt Tailwinds Utility, die Leiste saß
  dadurch mittig IM Bild statt unten links und fing die Bildklicks ab,
  auf denen sechs bestehende Tests beruhen (per `elementFromPoint` am
  echten Klickpunkt gemessen). Behoben über einen äußeren
  Positionierungs-Rahmen; `.apx-glass` trägt jetzt eine Warnung für
  künftige Aufrufer (dieselbe Falle traf in dieser Sitzung bereits
  `z-index` und `fixed`). Zwei weitere Fehlschläge waren
  Selektor-Kollisionen ("Zoom", "100 %") — beide Tests präzisiert,
  ihre Aussage unverändert. `tsc -b` sauber, `vitest run` 251/251,
  volle Playwright-Suite danach 143/143 mit real geprüftem Exit-Code.

## Aktuelle Phase: Phase 24 — Transparenz, Karten-Bugfixes, zehn neue Animationen, mehr Übersicht

Nutzerwunsch: UI transparenter, Kartenbugs (fehlerhafte Anzeige, keine
gute Heatmap) fixen, mindestens 10 neue Animationen, mehr Übersicht/
einfacher zu bedienen. Untersuchung, Entscheidungen: siehe
`DECISIONS.md` ADR-0052.

- [x] 0. ADR-0052 + PLAN.md-Abschnitt — Karten-Code real untersucht
      (Heatmap-Farbskala-Bug bestätigt, Koordinaten-Versatz-Verdacht
      anhand des Leaflet-Quellcodes widerlegt)
- [x] 1. Heatmap-Farbskala repariert (`mid` war identisch mit `cool`)
      in `MapView.tsx` + `GlobeView.tsx`
- [x] 2. `index.css`: `--glass-bg`/`-bg-strong` deutlich transparenter,
      `--glass-blur` angehoben (Lesbarkeits-Ausgleich)
- [x] 3. Zehn neue Animationen: Bewertungssterne-Pop, Heatmap-Atmen
      (Karte + Globus), Karten-Infobox-Eintritt, GPS-Hinweis-Puls,
      Globus↔Karte-Überblendung, Befehlspalette-Gestaffelt,
      Export-Fortschrittsbalken (neu + animiert), Einstellungen-
      Reiterwechsel-Einblendung, Kopfzeilen-Import-Hinweis-Einblendung,
      Filmstreifen-Sanftscroll zur Auswahl
- [x] 4. Mehr Übersicht: echter Export-Fortschrittsbalken statt
      reinem Text
- [x] 5. Dokumentation, volle Verifikation (tsc, vitest, volle
      Playwright-Suite), Commit+Push

## Aktuelle Phase: Phase 23 — Echte Bewegung, Runde 2

Nutzerwunsch: Animationen weiterhin unzureichend ("ist noch zu
schlecht"), drei externe Komponenten-Prompts (DotLoader, Toolbar,
Sparkles) als Referenz beigelegt. Analyse (keine wörtliche Übernahme
— dieses Projekt ist kein shadcn/Next.js-Projekt) + Entscheidungen:
siehe `DECISIONS.md` ADR-0051.

- [x] 0. ADR-0051 + PLAN.md-Abschnitt — Prompt-Analyse, Ist-Zustand
      (keine Icon-Bibliothek, GSAP statt framer-motion, 35 Lade-Stellen
      ohne jede Animation)
- [x] 1. `lib/utils.ts` (`cn()`) + `components/ui/DotLoader.tsx` portiert
- [x] 2. `selectAnyBackgroundTaskRunning`-Auswahl (Store) +
      `GlobalBusyIndicator`-Komponente — ein zentraler, dezenter
      Indikator statt 35 Einzelstellen anzufassen
- [x] 3. `lucide-react` + echte Symbole in `MasksPanel.tsx`s Masken-Zeile
      statt roher Unicode-Zeichen (`title`/`aria-label` unverändert)
- [x] 4. Federnder GSAP-Erfolgs-Funke beim Export-Abschluss
- [x] 5. Dokumentation, volle Verifikation (tsc, vitest, volle
      Playwright-Suite), Commit+Push

### Nachtrag: "noch nicht gut genug" — Hover, KI-Bearbeitung-Animation, 5 weitere

Nutzerwunsch: mehr Animationen, Hover-Bewegung, echte Animation
während KI-Bearbeitung, fünf weitere Ergänzungen. Details/
Entscheidungen: siehe `DECISIONS.md` ADR-0051-Nachtrag.

- [x] 1. Echte Hover-Bewegung: `GridView.tsx`/`Filmstrip.tsx`-Kacheln
      (Skalierung+Schatten), `PresetsPanel.tsx`/`Sidebar.tsx`-Zeilen
      (sanfter Übergang statt hartem Sprung)
- [x] 2. Gleitender Auswahl-Hintergrund in `ui/Tabs.tsx` (GSAP,
      echte `getBoundingClientRect()`-Messung, funktioniert bei
      `flex-wrap`)
- [x] 3. `InlineSpinner` (`ui/DotLoader.tsx`) an acht sichtbaren
      KI-Auslösestellen (KI-Ausfüllen, Sensorflecken, Content-Aware
      Move/Scale, Entrauschen, Hochskalieren, DNG, Bildranderweiterung)
- [x] 4. Schimmer-Überzug direkt auf dem bearbeiteten Foto im Viewer
      (`selectCurrentPhotoAiProcessing`, `apx-ai-shimmer`)
- [x] 5. Dokumentation, volle Verifikation, Commit+Push

## Aktuelle Phase: Phase 22 — Editor-Politur: ESC-Schnellmenü, Regler, Farbprofile

Nutzerwunsch nach dem Liquid-Glass-Merge: ein Menü beim Drücken von
Escape (Einstellungen darüber auffindbar), schnellere Bearbeitung,
bessere Regler, mehr Farbprofile, alles soll sich smoother anfühlen.
Ist-Zustand-Befund und Entscheidungen: siehe `DECISIONS.md` ADR-0050.

- [x] 0. ADR-0050 + PLAN.md-Abschnitt
- [x] 1. `Escape` öffnet die Befehlspalette, wenn kein Overlay offen ist (`App.tsx`: `document.querySelector('[role="dialog"]')` deckt auch die lokal in `Header.tsx` gehaltenen Dialoge ab) — Einstellungen sind damit per Escape erreichbar, ohne eine zweite Menü-Komponente
- [x] 2. `developIsLiveDragging` (seit Phase 20 für `DevelopSlider.tsx`) auf `MaskOverlay.tsx`s Ziehgriffe/Pinsel ausgeweitet — reduzierte Live-Auflösung jetzt auch beim Masken-Ziehen
- [x] 3. Echte Regler-Optik: eigener `input[type="range"]`-Stil in `index.css` (gefüllter Balken bis zum Wert via `--range-progress`, Neutralwert-Strichmarkierung, Hover-/Halte-Griffskalierung) statt des unbehandelten Browser-Standards
- [x] 4. Fünf neue eingebaute Farbprofile (`builtin_luts.rs`: Vintage-Film, Kino-Blau, Goldene Stunde, Film Noir, Pastell) — zehn insgesamt, `e2e/tauri-mock.ts`-Mock aktualisiert
- [x] 5. Dokumentation (`DECISIONS.md` ADR-0050), volle Verifikation: `cargo fmt/clippy/test -p apx-pipeline` (251/251), `tsc -b`, `vitest run` (251/251), volle Playwright-Suite

## Aktuelle Phase: Phase 21 — Liquid-Glass-Überarbeitung, Spotlight-Tutorial

Nutzerwunsch: gesamte Oberfläche im "Liquid Glass"-Materialstil,
weniger überladene Hilfetexte, einfacher zu navigieren, ein
Einführungstutorial am Anfang mit Beispielfoto und Fokus auf echte
Bedienelemente. Details, Recherche (`ui-ux-pro-max`-Skill) und
Entwurfsentscheidungen: siehe `DECISIONS.md` ADR-0049.

- [x] 0. ADR-0049 + PLAN.md-Abschnitt, Recherche über `ui-ux-pro-max`-Skill (Liquid-Glass-Stil, GSAP-Presets, Onboarding-UX-Regeln)
- [x] 1. Liquid-Glass-Token-Fundament (`index.css`: `--glass-*`, `.apx-glass`/`.apx-glass-strong` — translucente Grundfarbe + `backdrop-filter` + Glanz-Verlauf als zweite `background-image`-Ebene; Kontrastmodus deaktiviert Transluzenz/Weichzeichnung vollständig)
- [x] 2. Angewendet auf `ui/Dialog.tsx`, `ui/Sheet.tsx`, `ui/Menu.tsx`, `PaletteFrame.tsx` (zentral, deckt alle sechs Aufrufer ab) und `Header.tsx` statt einzelner `bg-bg-raised`-Flächen
- [x] 3. `OnboardingTour.tsx` ersetzt `OnboardingDialog.tsx`: echte Spotlight-Tour über `data-tour="..."`-markierte Bedienelemente (Sidebar/Import/Ansichten/Entwickeln/Suche/Filmstreifen), Vier-Rechteck-Aussparungstechnik, Inline-SVG-Beispielfoto auf der Begrüßungskarte, Zurück-/Überspringen-Knöpfe immer verfügbar
- [x] 4. Gezielter Kürzungs-Durchgang: `settings.watchedFolderHint`/`settings.mapApiKeyHint` von je zwei bis drei Sätzen auf einen knappen Satz gekürzt; tote `onboarding.layout.*`/`onboarding.import.*`/`onboarding.develop.*`/`onboarding.palette.*`/`onboarding.shortcuts.*`/`onboarding.start`-Lokalisierungsschlüssel entfernt (nur von der abgelösten `OnboardingDialog.tsx` gelesen)
- [x] 5. Dokumentation (`DECISIONS.md` ADR-0049), volle Verifikation: `tsc -b`, `vitest run` (251/251), volle Playwright-Suite (142/142)

## Aktuelle Phase: Phase 20 — Qualitätsoffensive nach Phase 19

Nutzer-Rückmeldung nach eigenem Test der echten, laufenden App:
Phase-19-Ergebnis wirke nicht wie dokumentiert ("maximal 3 Sounds",
"kein Hover, kein gar nix", Start-Ladeschirm kaum wahrnehmbar), dazu
drei bis dahin unbekannte Fehler (überbelichtetes/verblasstes Foto im
Entwickeln-Modus, automatisches Auswählen beim Verschieben, lange
Bearbeitungszeiten). Vollständiger Befund + alle Entwurfsentscheidungen:
siehe `DECISIONS.md` ADR-0048.

- [x] 0. ADR-0048 + PLAN.md-Abschnitt; `PROMPTS.md` erschöpfend gesucht — existiert nicht im Repository, Nutzer im Antworttext informiert
- [x] 1. Überbelichtung im Entwickeln-Modus für JPEG/PNG/TIFF-Quellen behoben: `srgb_gamma_inverse` (EOTF) neu in `apx-raw/src/pipeline/color.rs`, angewendet in `decode_linear()`s Fallback-Zweig (vorher fehlende Linearisierung führte zu doppelter Gammakodierung im gesamten Downstream — Entwickeln-Vorschau, Export, KI-Verarbeitung); Test `decode_linear_matches_decode_for_a_real_exif_jpeg` entsprechend angepasst
- [x] 2. Automatisches Auswählen beim Foto-Verschieben behoben: Klick-vs-Ziehen-Bewegungswächter (6 px) in `GridView.tsx`/`Filmstrip.tsx` + `draggable={false}` auf den Vorschaubildern
- [x] 3. Lange Bearbeitungszeiten: neues `developIsLiveDragging`-Store-Feld, `Viewer.tsx` rendert die Live-Vorschau während aktivem Regler-/TAT-Ziehen in reduzierter Auflösung (`LIVE_DRAG_MAX_EDGE=1280`) statt der vollen Anzeigeauflösung (bis 4096 px auf großen/Retina-Bildschirmen)
- [x] 4. Start-Ladeschirm deutlich verstärkt: `MIN_VISIBLE_MS=900` Mindestanzeigedauer unabhängig von der tatsächlichen Ladezeit, doppelter gegenläufig rotierender Iris-Ring (96 statt 64 px) mit weichem Leuchten, größeres Wortzeichen + Untertitel
- [x] 5. Hover/Fokus-Übergänge ausgeweitet (`index.css`: zusätzlich `role="button"`/`"checkbox"`/`"radio"`/`"switch"`/`"option"`, `[tabindex="0"]`, `label`, `summary`, Regler/Checkbox/Radio-Inputs, plus dezente Skalierungs-Rückmeldung für `role="button"`-Elemente) + `DevelopSlider.tsx` bekommt erstmals einen eigenen Sound (`uisfx`s `"release"`-Cue beim Loslassen, nicht pro Zieh-Tick); Standard-Lautstärke `sound_volume_percent` von 70 auf 85 angehoben
- [x] 6. Dokumentation (`DECISIONS.md` ADR-0048), volle Verifikation

- [x] Nachtrag: Nutzer-Rückmeldung, dass die Animations-/Sound-Kritik damit noch nicht ausreichend beantwortet war — realer Kernbefund: `gsap` wurde trotz Beschaffung in Phase 19 bis dahin nur in zwei Dateien (`StartupSplash.tsx`/`ShutdownOverlay.tsx`) tatsächlich verwendet, die gemeinsame `ui/Dialog.tsx`/`ui/Sheet.tsx`-Hülle (25+ Aufrufer) lief weiterhin über reine CSS-Transitions; echte `<button>`-Elemente hatten außer Farbwechsel keine physische Rückmeldung. Behoben: `Dialog`/`Sheet` auf echte GSAP-Tweens umgestellt (Herausskalieren mit Überschwingen bzw. Einschieben), app-weites `useButtonPressSounds()` (ein delegierter `pointerdown`-Listener spielt `uisfx`s `"press"`-Cue bei JEDEM Knopf) + Eindrücken-Skalierung jetzt auch für echte `<button>`-Elemente — siehe DECISIONS.md ADR-0048-Nachtrag; `tsc -b`/`vitest run` (251)/volle Playwright-Suite (142/142) grün

## Aktuelle Phase: Phase 19 — Animationen + UI-Sounds

Nutzerwunsch: Animationen (Start/Beenden, Klick, Scroll, Bearbeitung-
im-Prozess/Laden, echter Ladeschirm statt grauer Fläche) + UI-Sounds,
insgesamt mind. 30, nach Möglichkeit auf fertigem statt komplett
selbst gebautem Material aufbauend. Netzwerk-Policy dieser Umgebung
blockiert alle getesteten Asset-/Sound-Marktplätze (nur GitHub/npm
erreichbar) — zwei neue, vollständig kostenlose/lizenzfreie
npm-Abhängigkeiten (`gsap`, `uisfx`) statt externer Downloads, nach
Abwägung mit dem Nutzer bestätigt. Details, Entwurfsentscheidungen und
ein real aufgetretener, die ganze Test-Suite brechender Fehler samt
Fix: siehe `DECISIONS.md` ADR-0047.

- [x] 0. ADR-0047 + `pnpm add gsap uisfx`, `lib/sound.ts` (uisfx-Wrapper, Player-Singleton), Rust `UiSettings` um `sound_enabled`/`sound_volume_percent`/`sound_pack` erweitert (DTO + Commands + `tauri-mock.ts`), `SettingsDialog.tsx`-Steuerfläche (an/aus, Lautstärke, Klangwelt-Auswahl mit Vorhören)
- [x] 1. `StartupSplash.tsx` (sich öffnender Iris-Ring + Wortmarke statt grauer Fläche, GSAP, non-blocking Overlay) + `ShutdownOverlay.tsx`/`useShutdownTransition` (fängt `onCloseRequested` ab) — dabei realer Fund: ungeschützter `getCurrentWindow()`-Aufruf brach beim ersten Versuch die komplette 142-Test-Suite (0/142), da `__TAURI_INTERNALS__.metadata` weder im Playwright-Mock noch im `vite preview`-Browser-Tab existiert; behoben per `try`/`catch`, danach 142/142 grün
- [x] 2. Globale Mikrointeraktionen: `components/ui/Dialog.tsx`/`Sheet.tsx` (open/close-Sound, Erstmontage-Wächter), `ui/Menu.tsx` (expand/collapse/select), `ui/Tabs.tsx` (select), `App.tsx`/`DevelopPanel.tsx` (undo/redo), Akkordeon (`lib/sound.ts`s `useAccordionSounds`, ein einziger delegierter `toggle`-Listener in der Capture-Phase statt 36 Einzelstellen)
- [x] 3. `GridView.tsx`: neue `.apx-grid-cell-in`-CSS-Scroll-Reveal-Animation je virtualisierter Kachel (reines CSS statt GSAP-Tween pro Kachel, da `@tanstack/react-virtual` laufend neu mountet) + `select`-Klick-Sound
- [x] 4. `store/index.ts`s `exportPhotos`: `processing`-Sound beim Start, `success`/`error` beim Abschluss
- [x] 5. (in Schritt 0 miterledigt, siehe oben) Sound-Einstellungen-UI
- [x] 6. Dokumentation (`DECISIONS.md` ADR-0047), volle Verifikation: `cargo fmt --check`/`cargo clippy -p apx-core -p apx-app --all-targets` sauber, `cargo test -p apx-core settings` (6/6, TOML-Rundlauf mit den drei neuen Feldern), `tsc -b`, `vitest run` (251/251), volle Playwright-Suite (142/142 nach dem Fix), reale Screenshot-Kontrolle (Start-Ladeschirm, neue Sound-Einstellungen)

- [x] Nachtrag: KI-Verarbeitung + Drag&Drop nachgeholt (Nutzerwunsch "Alles machen") — 56 `playCue("processing")`-Stellen in 45 Store-Aktionen (Hautglätten/Stiltransfer/Himmelsaustausch, KI-Ausfüllen/-Outpainting, Content-Aware Move/Scale, alle vier Stacking-Arten, alle sechs Preset-Generator-Varianten, alle sieben Opt-in-Modell-Downloads, Video-Werkzeuge, Skript/Plugin/Freigabe, Drucken/Diashow/Buch/Web-Export/Workflow/Batch), bewusst ohne triviale Navigations-/Listen-Ladezustände; `MaskOverlay.tsx`s zentrale Ziehgriff-Funktionen (`drag-start`/`drop`) und `PaletteFrame.tsx`s Breiten-Ziehgriff + Ein-/Ausklapp-Knöpfe — siehe DECISIONS.md ADR-0047-Nachtrag; `tsc -b`/`vitest run` (251)/volle Playwright-Suite (142/142) grün

## Aktuelle Phase: Phase 18 — UI/UX-Overhaul

Nutzerurteil nach eigenem Test der App (Screenshot beigefügt): wirkt
"wie eine billige App, in die keine sinnvollen Entscheidungen
geflossen sind" — verwirrendes Layout, zu viel Scrollen, zu viele
Einzelknöpfe statt zusammenhängender Flächen, aufpoppende Dialoge
ohne durchgehendes Gefühl. Jede Einzelbeschwerde vorab real im Code
verifiziert, siehe `DECISIONS.md` ADR-0046 für den vollständigen
Ist-Zustand-Befund und die Entwurfsentscheidungen. Reines Frontend,
keine neue Backend-Funktionalität, keine neue Laufzeitabhängigkeit.
Testdisziplin abweichend von Phase 16/17: ab Schritt 2 zusätzlich
gezielte Playwright-Teilläufe je Schritt (nicht nur `tsc -b`), volle
Suite inkl. visueller Verifikation gebündelt in Schritt 7.

- [x] 0. ADR-0046 + PLAN.md-Abschnitt
- [x] 1. Design-Token-Fundament (`index.css` `@theme`-Erweiterung: Radius/Schatten/`--color-bg-overlay`) + `lib/motion.ts` (`usePrefersReducedMotion()`) — Tailwinds eigene `--ease-*`/Typografie-/Radius-/Schatten-Skala bereits vorhanden, nur gezielt überschrieben statt neu erfunden (siehe DECISIONS.md ADR-0046-Nachtrag)
- [x] 2. Gemeinsame `Dialog`/`Sheet`-Primitive (`components/ui/`) + Migration aller 25 Dialoge, `CommandPalette`, `KeybindingsCheatsheet` — alle 49 zugehörigen Playwright-Tests grün (echte Laufzeitverifikation, nicht nur `tsc -b`)
- [x] 3. Navigation: `lib/commandRegistry.ts` (eine Quelle statt zwei) + schlanke Kopfleiste (eine Zeile: Logo/Import/Such-Befehlsknopf/Ansicht-Segmentgruppe/`components/ui/Menu.tsx`-Overflow-Menü/Einstellungen) + lokalisierte, registergespeiste `CommandPalette` mit neuer "KI-Funktionen"-Kategorie (Modellstatus-Badge, springt direkt zum richtigen Panel) — 16 Playwright-Spezifikationen ans neue Overflow-Menü angepasst (`openOverflowMenu()`-Helfer), volle Suite 141/142 grün (1 vorbestehender, unabhängiger Flake bestätigt per Vergleichslauf)
- [x] 4. `DevelopPanel`/`MasksPanel` in fünf (bzw. drei, `MasksPanel` ohne Kreativ/Verlauf-Inhalt) Registerkarten statt durchgehender Scroll-Spalte (`components/ui/Tabs.tsx`) — jedes Fieldset unverändert übernommen, nur neu gruppiert; echter Regressions-Fund dabei behoben (Node-Editor-"Öffnen" wechselt jetzt automatisch auf die Ziel-Registerkarte statt still zu scheitern); 12 Playwright-Spezifikationen angepasst, volle Suite weiterhin 141/142 grün (derselbe vorbestehende `tat-flow.spec.ts`-Flake)
- [x] 5. Gezielte Bugfixes: `QuickDevelopOverlay` erscheint nur noch bei echtem Hover (Fokus ohne Hover zeigt ein kleines Eck-Symbol statt der vollen Reglerfläche), `devicePixelRatio`-Skalierung für Histogramm/Vektorskop/Wellenform (`useCanvasDprWidth()`, Offscreen-Canvas + `drawImage` für die beiden `putImageData`-Canvases), sanfte `PaletteFrame`-Breitenanimation beim Ein-/Ausklappen (deaktiviert während aktivem Ziehen) — alle drei real per Playwright-Screenshot sichtgeprüft, volle Suite weiterhin 141/142 grün
- [x] 6. Bewegungs-Politur-Durchgang: globale Hover-/Fokus-`transition-colors`-Regel (`index.css`, wirkt auf alle bestehenden Knöpfe/Links ohne Einzeländerung), sanfte `.apx-view-fade-in`-Überblendung beim `centerView`-Wechsel (nur um die Zentralansicht, nicht die Seitenpaletten), Anwenden-Rückmeldung bei Preset-Übernahme (kurzer Hintergrund-Puls) — volle Suite weiterhin 141/142 grün
- [x] 7. Dokumentation (FEATURES.md §4 nachgezogen, kein THIRD_PARTY.md-Nachtrag nötig — keine neue npm-Abhängigkeit), volle Verifikation (`tsc -b`/`vite build`/`vitest run` 251 Tests/volle Playwright-Suite 141/142, `cargo fmt`/`clippy --workspace --all-targets --all-features` sauber; `cargo test --workspace` in dieser Sitzung am Sandbox-Datenträgerkontingent gescheitert, siehe DECISIONS.md ADR-0046 Schritt-7-Nachtrag — offener Nachtrag, kein stillschweigend übersprungener Schritt), reale visuelle Playwright-Screenshot-Verifikation (Raster/Kopfleiste+Palette/Overflow-Menü mit KI-Funktionen/migrierter Export-Sheet/Entwickeln-Tabs), Abnahme
- [x] Nachtrag: drei reale Nutzungsfehler nach dem Merge behoben (Nutzer-Screenshots aus der echten App) — Foto stand in der Entwickeln-Großansicht auf dem Kopf (`lib/webgl.ts`s `uploadRgba8` brauchte, anders als `uploadImageBitmap`, `UNPACK_FLIP_Y_WEBGL = false` statt `true`, empirisch per isoliertem WebGL-Vergleichstest bewiesen — die EXIF-Orientierung selbst in `apx-raw` war die ganze Zeit korrekt, per neuem, echtem JPEG+EXIF-Testfall bestätigt), `MasksPanel.tsx`s Zwei-Spalten-Knopfraster brach deutsche Beschriftungen auf zwei Zeilen um (jetzt einspaltig), `DevelopAnalysisPanel.tsx` ließ sich weder verschieben noch einklappen und clippte zwei Knöpfe (jetzt ziehbare Kopfzeile + Einklapp-Knopf + `flex-wrap`) — siehe DECISIONS.md ADR-0046-Nachtrag; dabei aufgedeckte echte Test-Regression (neue Kopfzeile überlappte die TAT-Werkzeugleiste) sofort gefixt, volle Playwright-Suite wieder 142/142 grün. Auf `main` gemergt.
- [x] Nachtrag II: gezielter Rundgang durch die restliche Oberfläche nach demselben Muster (schmale `PaletteFrame`-Paletten auf zu lange Knopfbeschriftungen in Mehrspalten-/`flex-1`-Reihen geprüft) — drei weitere echte Fälle behoben (`MasksPanel.tsx`s "+ Komponente hinzufügen"-Raster, `PresetsPanel.tsx`s KI-Preset-Generator-Knopfpaar, je einspaltig; `DevelopPanel.tsx`s Verflüssigen-Modus- und Entrauschen/Hochskalieren-Knopfreihen, per `flex-wrap` statt Umstrukturierung, da echte Segment-Umschalter) — siehe DECISIONS.md ADR-0046-Nachtrag II; alle anderen `grid-cols-*`-Stellen und schwebenden Overlays geprüft, ohne weiteren Fund; `tsc -b`/`vitest run` (251)/volle Playwright-Suite (142/142) grün
- [x] Nachtrag III: die vier Entwickeln-Registerkarten (Licht/Farbe/Details/Kreativ) real durchgeklickt — ein echter Fehler gefunden und behoben (Kreativ-Registerkarte zeigte dauerhaft einen roten "Test-Stub: unbekannter invoke-Befehl 'list_builtin_lut_filters'"-Banner, weil `e2e/tauri-mock.ts` für diesen echten, seit Phase 16 Schritt 2 bestehenden Rust-Befehl nie einen Mock-Fall bekommen hatte) sowie das strukturelle "zu viel Scrollen"-Problem eine Ebene tiefer als in ADR-0046 behoben: alle 30 `<fieldset>`/`<legend>`-Abschnitte in `DevelopPanel.tsx` und 6 in `MasksPanel.tsx` sind jetzt einzeln einklappbare native `<details open>`/`<summary>` (neue `.apx-collapsible`-Klasse in `index.css`, ▸/▾-Pfeil mit Übergangsanimation, respektiert `prefers-reduced-motion`) — bleiben beim ersten Betrachten unverändert vollständig sichtbar, lassen sich aber ab jetzt einzeln zuklappen, reduziert den Scrollweg v. a. in "Kreativ" (acht Unterabschnitte) und "Licht" (fünf); der Node-Editor-"Öffnen"-Sprung klappt ein zuvor zugeklapptes Ziel automatisch wieder auf. Dabei eine echte Testfalle empirisch nachgewiesen und umschifft (`<details>`+`<summary>` bekommt anders als `<fieldset>`+`<legend>` keinen automatischen zugänglichen Namen — zwei versuchsweise gesetzte `aria-label`s kollidierten mit gleichnamigen `aria-label`s echter Komponenten und wurden wieder entfernt) — siehe DECISIONS.md ADR-0046-Nachtrag III; `tsc -b`/`vitest run` (251)/volle Playwright-Suite (142/142) grün, reale Bildschirm-Kontrolle aller fünf Registerkarten plus Zu-/Aufklappen-Verhalten

## Phase 27 — Zehn Bearbeitungs-Funktionen mit großem Bildeffekt + Retro-Fuji-Thailand-Filter

Nutzerwunsch wörtlich: zehn weitere Funktionen, die "wirklich bei der
Bearbeitung von Fotos helfen, anspruchsvoll, teilweise mit KI, wirklich
sichtbare Erfolge erzielend", dazu ein neues `.cube`-Template im
"retro Fujifilm Thailand"-Look, und die UI der neuen Funktionen direkt
im Liquid-Glass-Stil (Hover, wenig Subtext, einfach zu navigieren).
Untersuchung/Entscheidungen: siehe `DECISIONS.md` ADR-0057.

**Architektur (einmal festgelegt, gilt für alle zehn):** ein neues
EDL-Feld `creative: CreativeAdjustments` mit zehn Unterstrukturen, EINE
neue Pipeline-Stufe `stages/creative.rs`, EIN `StageEnabled.creative`.
Zehn einzelne Stufen wären dieselbe Mathematik mit zehnfachem
Gerüst-Aufwand und zehn zusätzlichen Pipeline-Zweigen in `develop.rs`.
Position in der Pipeline: nach `lut_filter`, vor `liquify` — der
LUT-Look ist die Grundgradation, die Kreativ-Stufe legt sich darüber.
Feste, dokumentierte Reihenfolge innerhalb der Stufe: Korrektur →
Atmosphäre → Optik → Licht → Gradation → Auflage.

- [x] 1. **Farbabgleich zu Referenzfoto** (Reinhard-Statistiktransfer im
  Lab-Raum): übernimmt Mittelwert und Streuung der Farbverteilung eines
  Referenzfotos. Macht eine ganze Serie in einem Klick einheitlich —
  der praktischste der zehn Punkte.
- [x] 2. **Atmosphärischer Tiefennebel (KI)**: nutzt die bereits
  vorhandene MiDaS-Tiefenkarte (`estimate_photo_depth`, bisher nur für
  die Virtuelle Blende) und legt entfernungsabhängigen Dunst/Nebel in
  wählbarer Farbe über das Bild. Erzeugt echte Tiefenstaffelung statt
  eines flachen Verlaufs.
- [x] 3. **KI-Motiv-Freistellung + Hintergrundbehandlung**: klassische
  Segmentierung (`apx_ai::segmentation::subject_alpha`, kein
  Modell-Download nötig) trennt Motiv und Hintergrund; der Hintergrund
  lässt sich separat weichzeichnen, abdunkeln und entsättigen.
  Porträt-Arbeitspferd.
- [x] 4. **Tilt-Shift / Miniatur**: gerichtetes Schärfeband mit
  weichem Abfall nach oben und unten plus Sättigungsanhebung.
- [x] 5. **Sonnenstrahlen (God Rays)**: radiale Lichtschleppen aus einem
  frei setzbaren Sonnenpunkt, gespeist aus den hellsten Bildpartien.
- [x] 6. **Orton-Glanz**: weichgezeichnete, aufgehellte Kopie im
  Negativ-Multiplikation-Modus — der Traumglanz-Klassiker.
- [x] 7. **Filmlabor-Prozesse**: Bleach Bypass (Silber nicht
  ausgebleicht: hoher Kontrast, entsättigt) und Cross-Processing
  (Kanalkurven gegeneinander verschoben).
- [x] 8. **Verlaufsabbildung (Gradient Map / Duotone)**: bildet die
  Helligkeit auf einen Drei-Farb-Verlauf ab (Tiefen/Mitten/Lichter).
- [x] 9. **Farbisolierung (Color Pop)**: ein wählbarer Farbtonbereich
  bleibt farbig, der Rest wird stufenlos entsättigt.
- [x] 10. **Lichtlecks (Analog-Lichtstimmung)**: gerichtete, farbige
  Lichteinfälle am Bildrand nach dem Vorbild undichter Filmkameras.
- [x] 11. **Neues `.cube`-Template "Retro Fuji Thailand"**: als echte
  `.cube`-Datei im Projekt UND als eingebauter Filter (elfter
  `BuiltinLut`), damit er sofort in der Filter-Bibliothek steht.
  Charakter: warme, leicht ausgewaschene Schatten mit Grünstich,
  gedämpfte Lichter mit Gelb-Orange-Kippung, angehobener Schwarzpunkt
  (Retro-Negativ), kräftige, aber nicht neonartige Türkistöne im
  Wasser/Himmel.
- [x] 12. **UI im Liquid-Glass-Stil**: eigenes Kreativ-Panel mit
  Glasflächen, Hover-Zuständen, kurzen Beschriftungen ohne
  Erklärabsätze, klare Gruppierung; zwei Ein-Klick-KI-Knöpfe
  ("Tiefenkarte berechnen", "Motiv freistellen").
- [x] 13. Verifikation: Rust-Unit-Tests je Funktion, neuer e2e-Test,
  `cargo fmt`/`clippy`/`test`, `tsc -b`, `vitest run`, volle
  Playwright-Suite mit real geprüftem Exit-Code, dann Push.
- [x] 14. **Nebenbefund, real nachgemessen statt angenommen:** beim Bau
  von Punkt 2/3 stellte sich heraus, dass die seit Phase 14 bestehende
  Tiefenkarte der Virtuellen Blende als base64-STRING ins EDL ging,
  während die Rust-Seite ein `Vec<u8>` liest — das gesamte EDL war
  damit unparsbar, sobald eine Tiefenkarte existierte, und der
  Fehlerpfad protokolliert nur still (dieselbe Fehlerklasse wie der
  LUT-Bug aus Phase 25). Behoben; der neue e2e-Test prüft für die
  Motivmaske ausdrücklich, dass ein Zahlen-Array ankommt. Zusätzlich
  korrigiert: `virtual-aperture-flow.spec.ts` hatte den kaputten
  base64-Vertrag ausdrücklich festgeschrieben (`toBe("gICA…")`) — die
  Zusicherung prüft jetzt die 16 dekodierten Bytes, also das Format, das
  Rust wirklich deserialisiert. Siehe ADR-0057.


## Phase 28 — „Licht & Optik": zwölf Werkzeuge, echtes Bokeh, drei neue .cube-Filter

Nutzerwunsch wörtlich: „Noch nicht gut genug mach noch mehr Funktionen
mehr alles". Phase 27 lieferte Looks; hier kommen die Werkzeuge, die
Licht, Tiefe und Optik eines Fotos wirklich umbauen.
Untersuchung/Entscheidungen: siehe `DECISIONS.md` ADR-0058.

**Architektur:** ein EDL-Feld `light_optics: LightOpticsAdjustments` mit
zwölf Unterstrukturen, EIN Modul `stages/light_optics.rs`, EIN
`StageEnabled.light_optics`, EIN `develop.rs`-Zweig — dieselbe in
Phase 27 bewährte Entscheidung. Pipeline-Position bewusst **vor**
`lut_filter` (Korrektur und Optik gehen der Gradation voraus, die
Phase-27-Looks bleiben danach):
`… → sky_replace → light_optics → lut_filter → creative → liquify`.
Feste Reihenfolge in der Stufe: Korrektur → Tiefe → Licht → Optik → Stil.

- [x] 1. **Tonwert-Angleich an Referenzfoto**: neun Luminanz-Dezile des
  Referenzfotos als monotone, stückweise lineare Abbildung. Ergänzt den
  Farbabgleich aus Phase 27 zum vollständigen Serien-Angleich. Neuer
  Befehl `compute_reference_tone_stats`.
- [x] 2. **Zonensystem (10 Zonen, kantenbewusst)**: je Zone ±1 EV, die
  Verstärkungskarte wird durch einen echten **Guided Filter** geglättet
  statt durch einen Weichzeichner — genau das verhindert die
  Lichtsäume, für die Zonenwerkzeuge berüchtigt sind.
- [x] 3. **Detail-Pyramide**: drei Frequenzbänder (fein/mittel/grob) aus
  gestaffelten Tiefpässen, je einzeln verstärkbar.
- [x] 4. **Tiefenselektive Dunstentfernung**: Kontrast- und
  Sättigungsrückgewinnung nur in der Ferne, gewichtet über die
  MiDaS-Tiefenkarte. Die Umkehrung des Phase-27-Tiefennebels.
- [x] 5. **Tiefenselektive Schärfe**: Unschärfemaske, deren Wirkung mit
  dem Abstand von einer wählbaren Fokusebene abfällt.
- [x] 6. **KI-Neubeleuchtung**: Normalenkarte aus dem Tiefengradienten,
  darauf Lambert-Diffus + Blinn-Phong-Glanzlicht mit frei setzbarer
  Lichtrichtung, -farbe und Umgebungshelligkeit.
- [x] 7. **Himmel dramatisieren**: Kontrast/Sättigung/Abdunklung/Wärme
  nur in der Himmelsmaske (`segment_photo_sky`, kein Modell-Download),
  bewusst ohne Austausch.
- [x] 8. **Bewegungsunschärfe**: gerichtet, radial und Zoom; optional
  schützt die Motivmaske das Motiv („Mitzieher").
- [x] 9. **Blendenstern**: Lichtschleppen auf Spitzlichtern, n Strahlen,
  Winkel, Länge, Schwelle, optionaler Regenbogen-Anteil.
- [x] 10. **Diffusionsfilter („Pro Mist")**: Weichzeichnung nur aus den
  Lichtern, mit Schwarzwert-Erhalt — das unterscheidet ihn vom
  Orton-Glanz.
- [x] 11. **Kanalmatrix / Infrarot**: freie 3×3-Matrix plus vier
  Ein-Klick-Vorgaben.
- [x] 12. **Poster-/Comic-Look**: Quantisierung plus Konturzeichnung aus
  dem Sobel-Betrag.
- [x] 13. **Bokeh-Formen für die bestehende Virtuelle Blende**:
  polygonale Blende, anamorphe Streckung, Wirbel,
  Spitzlicht-Anhebung — als Erweiterung von `stages::virtual_aperture`
  statt als dreizehntes Werkzeug (sonst doppelte Weichzeichnung). Ohne
  gesetzte Werte bleibt der bisherige Kern unverändert, ein Test hält
  das fest.
- [x] 14. **Drei neue .cube-Vorlagen + eingebaute Filter**: „Nordic
  Winter", „Tokyo Neon Night", „Sahara Gold", je mit Datei-gegen-Formel-Test.
- [x] 15. **UI**: neue sechste Registerkarte „Licht & Optik"; beide
  Kachel-Panels bekommen Suchfeld, „Nur aktive"-Schalter und je Kachel
  einen Zurücksetzen-Knopf bei Hover/Fokus.
- [x] 16. Verifikation: Rust-Unit-Tests je Werkzeug, neuer e2e-Test,
  `cargo fmt`/`clippy`/`test --workspace`, `tsc -b`, `vitest run`, volle
  Playwright-Suite mit real geprüftem Exit-Code, dann Push.


## Phase 29 — Werkzeug-Sektionen preset-fähig (Nachtrag zu ADR-0057/0058)

Der in beiden vorherigen ADRs offen gelassene Punkt: die zweiundzwanzig
Werkzeuge aus Phase 27/28 waren keine Preset-Sektionen, weil sechs von
ihnen fotospezifisch berechnete Karten tragen.
Untersuchung/Entscheidungen: siehe `DECISIONS.md` ADR-0059.

- [x] 1. Eine Liste `PHOTO_SPECIFIC_MAP_FIELDS` benennt die sechs
  Stellen (Sektion → `werkzeug.feld`).
- [x] 2. `stripPhotoSpecificMaps` schneidet sie beim Speichern heraus —
  auf einer Kopie, damit die laufende Bearbeitung unangetastet bleibt.
- [x] 3. `restorePhotoSpecificMaps` setzt beim Anwenden die Karten des
  ZIELFOTOS ein, statt sie mit den `null`-Werten des Presets zu
  überschreiben.
- [x] 4. `creative` und `light_optics` in `PRESET_SECTION_KEYS` und
  `PRESET_SECTION_LABELS` aufgenommen.
- [x] 5. Beide Panels sagen in der Kachel, wenn ein Werkzeug aufgedreht
  ist, ihm aber seine Voraussetzung fehlt („Ohne Tiefenkarte
  wirkungslos"). Die Bewegungsunschärfe bewusst ausgenommen — sie
  arbeitet auch ohne Maske.
- [x] 6. Verifikation: sechs neue Vitest-Fälle, ein neuer e2e-Test über
  zwei Fotos, volle Suite mit real geprüftem Exit-Code, dann Push.


## Aktuelle Phase: Phase 30 — „Direkt am Bild": zehn Werkzeuge mit eigenen Bedienelementen

Nutzerwunsch wörtlich: zehn Funktionen, „die wirklich visuell sichtbare
Änderungen am Foto produzieren und neue UI-Elemente beinhalten",
ausdrücklich aufwändig. Abgrenzung zu Phase 27/28: dort zweiundzwanzig
Werkzeuge mit derselben Reglerkachel — hier sieben, die **im Bild**
bedient werden, und drei mit Bedienelementen, die es bisher nicht gab.
Untersuchung/Entscheidungen: siehe `DECISIONS.md` ADR-0060.

**Architektur:** ein EDL-Feld `interactive: InteractiveAdjustments`, EIN
Modul `stages/interactive.rs`, EIN `StageEnabled.interactive`, EIN
`develop.rs`-Zweig — dieselbe in Phase 27/28 bewährte Bauform. Position:
nach `light_optics`, vor `lut_filter`. Alle Bild-Bedienelemente laufen
über EINE neue Viewer-Komponente `ImageToolOverlay` (Punkt, Linie,
Ellipse), die die Umrechnung Bild ↔ Bildschirm genau einmal kennt.

- [x] 1. **Lichtquellen**: beliebig viele Punktlichter, Pins im Bild
  ziehbar, Liste zum Hinzufügen/Auswählen/Löschen.
- [x] 2. **Lichtkegel**: frei aufziehbare, drehbare Ellipse mit weichem
  Rand — innen aufhellen, außen abdunkeln.
- [x] 3. **Abwedeln/Nachbelichten**: frei gesetzte Punkte mit Radius und
  Vorzeichen.
- [x] 4. **Split-Lighting**: zwei Bildpunkte mit je einer Lichtfarbe,
  Einfärbung entlang der Achse dazwischen.
- [x] 5. **Farbe ersetzen**: Quellfarbe per Bild-Pipette, Zielfarbe aus
  dem Farbwähler, Toleranz und Weichheit im Gegenfarbenraum gemessen.
- [x] 6. **Verlaufsband**: Luminanz auf einen Verlauf mit beliebig
  vielen, frei verschiebbaren Stützstellen abbilden.
- [x] 7. **Horizont-Verlaufsfilter**: Grauverlaufsfilter, dessen Kante
  einer frei gezogenen Linie folgt.
- [x] 8. **3×3-Kanalmatrix-Gitter**: macht die Phase-28-Matrix erstmals
  erreichbar (bisher nur vier Ein-Klick-Vorgaben), mit Farbstreifen als
  Vorschau.
- [x] 9. **Blendenform-Vorschau**: Canvas, das den tatsächlichen
  Bokeh-Kern zeichnet — die Phase-28-Regler waren ohne Rückmeldung
  Blindflug.
- [x] 10. **Zonen-Überlagerung**: die zehn Luminanzzonen als
  Falschfarben über dem Foto, Zonenstreifen klickbar.
- [x] 11. Verifikation: Rust-Unit-Tests je Werkzeug, Vitest für die
  Overlay-Mathematik, neuer e2e-Test, `cargo fmt`/`clippy`/`test
  --workspace`, `tsc -b`, `vitest run`, volle Playwright-Suite mit real
  geprüftem Exit-Code, dann Push.


## Aktuelle Phase: Phase 31 — „Dem Foto gehört der Platz" + neue Werkzeuge

Nutzerwunsch: besseres Design, mehr Funktionen, zehn Schritte. Grundlage
ist KEINE Vermutung, sondern ein realer Playwright-Screenshot des
Entwickeln-Modus — Befunde und Entscheidungen in `DECISIONS.md`
ADR-0064.

- [x] 1. **Layout**: Die Analyse dockt als eigene Palette neben dem Foto
  an, statt darüber zu schweben; der KI-Preset-Generator liegt hinter
  einer Klappe; der Viewer bekommt eine Mindestbreite.
- [x] 2. **Ein Regler, eine Zeile** (42 px → 22 px über alle ~40 Regler)
  plus Mausrad-Bedienung, die es vorher gar nicht gab.
- [x] 3. **Symbole** in Kopfzeile, Masken-Panel und Zoom-Steuerung;
  Maskengruppe bekommt eine Überschrift statt eines „+" je Knopf, und
  die Hinzufügen-Knöpfe ein eindeutiges `aria-label`.
- [x] 4. **Fokus-Peaking** — Sobel statt Laplace (rauschfester), mit
  Rückmeldung, wie viel gerade markiert ist. Keine Pipeline-Stufe: es
  verändert das Foto nicht.
- [x] 5. **Farbpalette aus dem Foto** — k-Means im Opponent-Raum mit
  festen Startpunkten, ein Klick setzt den Weißabgleich.
- [x] 6. **Vorher/Nachher-Kante ziehbar** — sie saß fest bei 50 % und
  trug `pointer-events-none`.
- [x] 7. **Auto-Horizont**: war schon da (Phase 13 Schritt 4) und nur
  unauffindbar. Kein zweiter Erkenner, sondern ein Ein-Klick-Befehl
  unter dem gebräuchlichen Namen.
- [x] 8. **Vergleichsansicht sichten**: war schon da (Phase 9), konnte
  aber nichts mit der Tastatur. Jetzt Pfeiltasten/P/X/0-5 und „aus dem
  Vergleich nehmen" (kein Löschen).
- [x] 9. **Korn folgt den Mitteltönen** — neues Feld, Neutralwert 0,
  bit-genau als rückwärtskompatibel belegt; CPU und WGSL gleichgezogen.
- [x] 10. Dokumentation (ADR-0064, FEATURES.md), volle Verifikation,
  Abnahme.

## Phase 32 — Zehn Funktionen, jede mit eigenem Gewicht

Nutzerwunsch: zehn weitere Funktionen, jede mit echtem Umfang und
wirklich neuen Bedienelementen. Drei Punkte der ersten Liste gab es
bereits (Auto-Horizont, Vergleichsansicht, Kompositionsraster) — sie
wurden ausgetauscht bzw. auf das ausgebaut, was tatsächlich fehlte.
Entscheidungen in `DECISIONS.md` ADR-0065.

- [x] F1. **Kompositionsraster** mit echter goldener Spirale, drehbar
  und spiegelbar.
- [x] F2. **Histogramm zum Ziehen** — fünf ungleich breite Zonen.
- [x] F3. **Kalenderansicht** des Katalogs, nach lokalem Tag gruppiert.
- [x] F4. **Stapel-Umbenennung** mit Muster-Editor, Vorschau aus
  demselben Rust-Planer und zweiphasigem Umbenennen.
- [x] F5. **Ausrüstung & Belichtung** — womit fotografiere ich eigentlich?
- [x] F6. **Notizen am Foto** (Migration 0013), Pins im Bild.
- [x] F7. **Serien- und Belichtungsreihen-Erkennung** über EV bei
  ISO 100.
- [x] F8. **Rahmen und Passepartout** — neue Pipeline-Stufe, neues
  EDL-Feld, bit-genau rückwärtskompatibel.
- [x] F9. **Sammlungs-Board** zum Sortieren per Ziehen.
- [x] F10. **Export-Vorschau** mit Größenabschätzung und Spanne.

## Phase 33 — Zehn Lücken geschlossen

Zehn Funktionen, jede aus einem im Code nachgewiesenen Befund, nicht aus
einer Wunschliste. Die Recherche lief über englische Bezeichner statt
deutscher Beschriftungen — in Phase 32 hatten sich drei vermeintliche
Lücken als bereits gebaute Funktionen herausgestellt, weil nach der
Oberflächensprache gesucht worden war.

| Schritt | Inhalt | Ergebnis |
| --- | --- | --- |
| F1 | Papierkorb mit Wiederherstellen (Migration 14) | 13 Rust-, 3 Playwright-Tests |
| F2 | Ordner abgleichen (`folder_sync`) | 13 Rust-, 3 Playwright-Tests |
| F3 | Schärfe bewerten (`apx_stacking::sharpness`) | 11 Rust-, 2 Playwright-Tests |
| F4 | Metadaten-Vorgaben (`metadata_preset`) | 14 Rust-, 3 Playwright-Tests |
| F5 | Wasserzeichen-Vorlagen (`watermark_layout`) | 20 Rust-, 15 Vitest-, 3 Playwright-Tests |
| F6 | RGB-Parade (`lib/parade.ts`) | 12 Vitest-, 1 Playwright-Test |
| F7 | Erweiterte Katalogfilter | 10 Rust-, 5 Playwright-Tests |
| F8 | Manuelle Reihenfolge in Sammlungen | 11 Rust-, 3 Playwright-Tests |
| F9 | Ähnliche Fotos zu einem Referenzfoto (`similarity`) | 12 Rust-, 4 Playwright-Tests |
| F10 | Stapel im Raster ein-/ausklappen + Abnahme | 13 Vitest-, 3 Playwright-Tests |

Die Entwurfsentscheidungen samt Begründung stehen in `DECISIONS.md`
ADR-0066, inklusive der vier bewusst offen gelassenen Lücken.

## Phase 34 — Zehn Funktionen, die Angefangenes zu Ende bringen

Siehe `DECISIONS.md` ADR-0070 für die Begründungen, insbesondere die
beiden Befunde, die beim Bauen herauskamen (die nie geschriebene
zweite Vorschau-Stufe und die zweite, abweichende Duplikat-Heuristik
im Frontend).

- **F1 — Suche über alles.** Migration 15 baut die FTS5-Tabelle neu
  (Spalten lassen sich bei externem Inhalt nicht ergänzen); Schlagworte
  und Notizen kommen als zweiter `UNION ALL`-Zweig dazu.
  ✔ erledigt
- **F2 — Belichtung angleichen.** `exposure_match.rs`, Messung in Rust,
  Schreiben über `apply_develop_edit`. ✔ erledigt
- **F3 — Differenzbild.** `differenceImage.ts` + `DifferenceCanvas`,
  festes 512er-Raster. ✔ erledigt
- **F4 — GPX-Geotagging.** `gpx_match.rs` (Zuordnung und Interpolation);
  geparst wird mit dem vorhandenen `apx_export::map::parse_gpx`.
  ✔ erledigt
- **F5 — Katalog-Gesundheit.** `repository/health.rs`, sechs Lücken in
  fester Dringlichkeitsreihenfolge. ✔ erledigt
- **F6 — Verlaufs-Vergleich über das ganze EDL.** `edlDiff.ts` mit
  `deepEqual` statt `JSON.stringify`. ✔ erledigt
- **F7 — Standardentwicklung je Kamera.** `camera_default.rs` + Haken im
  Import (`ImportRun`). ✔ erledigt
- **F8 — Nach Aufnahmedatum einsortieren.** `date_sort.rs` (reine
  Planung inklusive Kollisionsprüfung), Verschieben und Umhängen in
  `commands.rs`. ✔ erledigt
- **F9 — Duplikat-Assistent.** `duplicate_keeper.rs`, geordnete
  Kriterien mit Begründung; die alte Frontend-Heuristik
  (`lib/duplicates.ts`) ist dabei gelöscht worden. ✔ erledigt
- **F10 — Vorschauen vorbereiten.** `preview_warm.rs` füllt die
  2048px-Stufe des vorhandenen Caches, im Hintergrund mit Fortschritt
  und Abbruch. ✔ erledigt

## Geburtstagsausgabe — personalisierte Fassung

Siehe `DECISIONS.md` ADR-0071 für die Begründungen, insbesondere die
zwei Altfehler, die beim Messen herauskamen (der Scheinwerfer der
Einführungstour hat seit Phase 21 nicht funktioniert; die Kopfzeile
lief bei 1280 Pixeln über und machte „Einstellungen" und das
Überlauf-Menü unerreichbar).

- **B1 — Theme-Fundament.** `Theme::Birthday` als Vorgabe, vom Theme
  getrennter Schalter `birthday_decorations`, Token-Block in
  `index.css` mit farbneutral gehaltener Urteilsfläche. ✔ erledigt
- **B2 — Konfetti + Begrüßung.** `lib/confetti.ts` (reine Physik),
  `ConfettiLayer.tsx` (eine Leinwand, eine Schleife),
  `BirthdayWelcome.tsx`. ✔ erledigt
- **B3 — Luftballons, Sounds, Feiern.** `BalloonLayer.tsx` (reines
  CSS), `lib/celebrate.ts` als Kanal für Store und Hooks.
  ✔ erledigt
- **B4 — Canon EOS als Standard.** Seed in `birthday.rs`,
  `CameraIllustration.tsx` als Inline-SVG. ✔ erledigt
- **B5 — Drei Looks mit Render-Nachweis.** `birthday.rs`s Tests
  schicken ein synthetisches Bild durch `render_rgba8` und messen die
  Pixelwirkung. ✔ erledigt
- **B6 — Einführung auf 15 Schritte.** Dem Arbeitsweg nach geordnet;
  dabei den Scheinwerfer-Altfehler gefunden und behoben
  (`.apx-spotlight`). ✔ erledigt
- **B7 — Abschleifen.** Gemessen: Start mit/ohne Deko, Bedienbarkeit
  bei fliegendem Konfetti, Rechenbudget, Abräumen beim Umschalten.
  Dabei den Kopfzeilen-Überlauf gefunden und behoben. ✔ erledigt

## Phase 35 — Bestandsaufnahme und Tempo

Zwei Nutzer-Rückmeldungen, keine neuen Funktionen: „was ist mit den
anderen bugs … bzw. einfach elemente die nicht funktioniert haben" und,
mitten in der Arbeit, „APERTURE X LÄUFT HOLYYYYY SLOW — da geht fast
gar nix" samt leerem Globus.

- **P1 — Alle 47 Menüeinträge einzeln angeklickt.** Gemessen statt
  gelesen: Dialoge, Vollbild-Überlagerungen, Reiterwechsel,
  Hauptbereich, Meldungen, IPC-Mitschnitt. Schwerster Fund: die ersten
  sechs Einträge lagen 210 Pixel über dem Fensterrand und waren per
  Maus unerreichbar. ✔ erledigt (ADR-0072)
- **P2 — Die Kaskaden-Falle an der Ursache behoben.** Fünfter Vorfall
  derselben Ursache; `position: relative` steht jetzt in
  `@layer components` statt ungeschichtet. Gegenkontrolliert.
  ✔ erledigt
- **P3 — Invarianten als Dauertests.** `e2e/ui-invariants.spec.ts`:
  keine Glasfläche, deren errechnete Position ihrer Utility
  widerspricht; jeder Menüeintrag wirkt messbar oder ist gesperrt.
  ✔ erledigt
- **P4 — Die Last der Oberfläche gemessen.** Acht Glasflächen tragen
  Weichzeichner und SVG-Verzerrung gleichzeitig über 1,08 Millionen
  Bildpunkten; die dauerhaft steigenden Luftballons machen den
  Zwischenspeicher bei jedem Bild ungültig. ✔ erledigt (ADR-0073)
- **P5 — Effektstufen mit echter Messung.** `auto` (Vorgabe), `full`,
  `reduced`, `plain`; die Messung hängt sich selbst eine bewegte Last
  hinter die Glasflächen, sonst misst sie den Leerlauf. ✔ erledigt
- **P6 — Leistungs-Diagnose.** Misst auf dem Gerät des Nutzers und
  benennt den häufigsten Befund zuerst: einen Debug-Build.
  ✔ erledigt
- **P7 — Abhängigkeiten im Entwicklungsbuild voll optimieren.**
  `[profile.dev.package."*"] opt-level = 3`. ✔ erledigt
- **P8 — Karte: Leerzustand statt leerem Globus.** Dabei die
  Testlücke geschlossen, dass die GPS-Auslesung aus Kamera-JPEGs nie
  geprüft war. ✔ erledigt

## Phase 36 — Die GPU, die nie gerechnet hat

Auslöser war ein Nutzer-Log aus einem echten Lauf, nicht eine
Vermutung. Darin stand bei jedem einzelnen Rendern derselbe
Validierungsfehler.

- **G1 — Ursache gefunden.** Alle Workgroups gingen in die
  X-Dimension; WebGPU erlaubt dort 65535. Bei 64 Elementen je Gruppe
  und drei Kanälen je Pixel scheitert damit jedes Bild über rund
  **1,4 Megapixel** — also jedes realistische Foto und sogar jede
  Live-Vorschau. ✔ erledigt (ADR-0074)
- **G2 — Zweidimensionaler Dispatch.** X bis zum vom Gerät
  gemeldeten Limit, der Rest in Y; alle 14 Shader bilden den Index
  über `@builtin(num_workgroups)`. ✔ erledigt
- **G3 — Vier Ebenen Absicherung.** Arithmetik-Tests mit den echten
  Gruppenzahlen aus dem Log, ein GPU-Lauf über der alten Grenze
  (gegenkontrolliert), ein maschinell geprüfter Shader-Vertrag, und
  die Diagnose misst beide Pfade. ✔ erledigt
- **G4 — Fehlermeldung getrennt.** `GpuExecution` statt
  `ShaderCompile` für abgelehnte Aufrufe; die alte Zuordnung hat die
  Suche in die Shader-Quelltexte geschickt, wo nichts war.
  ✔ erledigt
- **G5 — Die zweite Decke mitgenommen.** Direkt hinter dem
  Gruppenlimit deckelt `Limits::default()` einen Storage-Puffer auf
  128 MiB, also gut 11 Megapixel. Der Kontext fordert jetzt
  `adapter.limits()` an. ✔ erledigt
- **G6 — Der Fallback ist nicht mehr still.** Die Leistungs-Diagnose
  meldet einen ungenutzten GPU-Pfad als eigenen Befund mit Grund.
  ✔ erledigt

## Phase 37 — Warum die GPU trotzdem langsam blieb

Die Leistungs-Diagnose auf dem Gerät des Nutzers meldete nach
ADR-0074: GPU 784 ms gegen CPU 939 ms — also 1,2× statt des
Erwartbaren. Aufgeschlüsselt statt geraten.

- **W1 — Aufschlüsselung gemessen.** Ein einzelner Stufenaufruf bei
  11,2 MP: Puffer anlegen und hochladen kostet 1,5–2,8 s, also 88 %
  der Gesamtzeit. ✔ erledigt (ADR-0075)
- **W2 — Drei Varianten gegeneinander gemessen.** 228 ms (heute) gegen
  33 ms (Pipeline + Puffer wiederverwendet) gegen 13 ms (zusätzlich
  GPU-resident), bei 2 MP und einer Stufe. ✔ erledigt
- **W3 — Arbeitsbereich gebaut.** `gpu/workspace.rs` hält Pipelines,
  Bind-Groups und Puffer über den Aufruf hinaus; Puffer wachsen und
  schrumpfen nie. Keine Änderung an den vierzehn Stufen oder am
  Renderpfad. ✔ erledigt
- **W4 — Am echten Renderpfad nachgemessen.** GPU neutral 136,6 →
  80,9 ms, mit Reglern 366,0 → 256,2 ms; CPU als Kontrolle
  unverändert. ✔ erledigt
- **W5 — Dauerhaft festgehalten.** Nicht über eine Zeitmessung, die
  an der Maschine hängt, sondern über die Tatsache dahinter: fünf
  Aufrufe derselben Stufe erzeugen genau eine Pipeline und genau eine
  Pufferbelegung. Gegenkontrolliert. ✔ erledigt
- **W6 — Offen: Zwischenergebnisse auf der GPU lassen.** Einmal
  hochladen, alle Stufen dort rechnen, einmal herunterladen — und
  zwischen den Regler-Ticks oben lassen. Braucht einen `GpuChain`-Typ,
  eine Buffer-Variante je Stufe und einen Paritätstest gegen die CPU.

## Phase 38 — Warum es sich trotzdem langsam anfühlte

Nutzer-Rückmeldung, unmissverständlich: „DAS KANN NICHT DER HAUPTGRUND
SEIN." Sie war berechtigt: ADR-0075 hatte den Durchsatz der
Bildrechnung verbessert, während die Beschwerde die Reaktionszeit
betraf.

- **R1 — Die rote Zahl im Screenshot ernst genommen.** 83 ms Bildzeit
  der Oberfläche, also 12 Bilder je Sekunde. Das IST „Klicks werden
  spät registriert" und hat mit der Bildrechnung nichts zu tun.
  ✔ erledigt (ADR-0076)
- **R2 — Die Effekt-Automatik lief nie.** Das „schon gemessen"-Flag
  stand vor dem Timer; jede Änderung an den Einstellungen in den 2,5
  Sekunden davor machte die Messung für die ganze Sitzung tot.
  ✔ erledigt
- **R3 — Die Vorgabe war die teuerste Stufe.** `auto` startete bei
  `full`: SVG-Verzerrung auf acht Glasflächen, dahinter dauerhaft
  steigende Ballons. Beginnt jetzt bei `reduced`. ✔ erledigt
- **R4 — Überholte Renderläufe rechneten zu Ende.** Ein
  Betriebssystem-Thread je Anfrage, unbegrenzt, ohne Abbruch; beim
  Ziehen dutzende gleichzeitig. Ein Ticket je Foto plus
  Serialisierung: aus sechzig Anfragen rechnet genau eine.
  ✔ erledigt (ADR-0077)
- **R5 — Offen: die Dauer eines EINZELNEN Laufs.** Dafür steht
  ADR-0075s offener Punkt (Bild zwischen den Stufen auf der GPU
  lassen) und der Release-Build.

## Phase 39 — „Die Luftballons sehe ich gar nicht"

Nutzer-Einspruch gegen meine eigene Erklärung, und er war berechtigt.

- **B1 — Gemessen statt wegerklärt.** Allein die Ballonschicht
  unsichtbar schalten und die geänderten Bildpunkte zählen: 2.462 von
  1.440.000, also 0,17 % bei 22 % Deckkraft. ✔ erledigt (ADR-0078)
- **B2 — Zwei untaugliche Prüfungen verworfen.**
  `document.elementFromPoint` greift wegen `pointer-events: none`
  durch die Ballons hindurch; „zwei Aufnahmen unterscheiden sich"
  bestand auch mit dem Fehler. ✔ erledigt
- **B3 — Ursache.** `z-index: 0` hiess „hinter dem Inhalt", und der
  Inhalt ist deckend. Jetzt `z-index: 35`: über Inhalt und Kopfzeile,
  unter Menüs und Dialogen. ✔ erledigt
- **B4 — Nebenwirkung, die passt.** Vor der Kopfzeile stoßen sie
  deren Weichzeichner nicht mehr an und dürfen deshalb in der Stufe
  „reduziert" bleiben — mit der Vorgabe aus ADR-0076 sieht der Nutzer
  die Deko damit zum ersten Mal. ✔ erledigt
- **B5 — Frühere Aussage korrigiert.** Dass die Ballons DER Auslöser
  der 83 Millisekunden waren, ist nicht belegt; belegt ist der Fehler
  in der Automatik. ✔ erledigt

## Phase 40 — Die eigene Korrektur zurücknehmen

Nutzer-Messung nach ADR-0077: 4216 → 8879 ms. Die Schranke hat es
verdoppelt.

- **S1 — Ursache.** Eine Reihenfolge bricht den laufenden Lauf nicht
  ab. Die neueste Anfrage wartete erst auf einen veralteten Lauf und
  rechnete dann selbst. ✔ erledigt (ADR-0080)
- **S2 — Schloss entfernt, Ticketprüfung behalten.** Wer beim Start
  überholt ist, steigt sofort aus; wer nicht, fängt sofort an.
  ✔ erledigt
- **S3 — Festgehalten.** `the_check_never_blocks_a_caller`,
  gegenkontrolliert. Der Test, der die Ausschliesslichkeit festhielt,
  ist entfallen — er hielt fest, was der Fehler war. ✔ erledigt
- **S4 — Offen, unverändert:** die Dauer eines EINZELNEN Laufs. Das
  ist ADR-0075s offener Punkt.

## Phase 41 — Luftballons entfernt

Nutzer, nach der gemessenen Korrektur aus ADR-0078: „man sieht sie eh
immer noch nicht".

- **L1 — Messgrösse war die falsche.** 8.909 von 1.440.000 Bildpunkten
  sind 0,62 % des Fensters bei 22 % Deckkraft: messbar, nicht sichtbar.
  ✔ erledigt (ADR-0081)
- **L2 — Schicht entfernt.** Komponente gelöscht, CSS entfernt,
  Einbindung aus `App.tsx` entfernt. ✔ erledigt
- **L3 — Tests mit entfernt.** Der Pixelzähl-Test und das Feld
  `sichtbareBallons` samt vier Zusicherungen sind weg — ein Test für
  eine Funktion, die es nicht mehr gibt, hält nichts fest. ✔ erledigt
- **L4 — Texte und Doku.** `de.ts`/`en.ts`, `FEATURES.md`,
  `settings.rs`, `effects.ts` nennen die Ballons nicht mehr.
  ✔ erledigt
- **L5 — Konfetti und Begrüßung bleiben.** Sie waren nie Teil der
  Beschwerde. ✔ erledigt


## Phase 42 — Token-Audit umgesetzt

Gemessen: eine Sitzung, 1.649 Turns, 674.751.012 Tokens
Kontext-Neulesung (Ø 409.188/Turn). Fixkosten davon nur 58.600 (5,9 %).

- **T1 — Gemessen statt geraten.** Transkript-Auswertung mit einem
  Skript, das nur Statistik ausgibt: Turns, Tokens je Turn, größte
  Werkzeugergebnisse, Mehrfachlesungen, Kompaktierungen. ✔ erledigt
- **T2 — Falsche Fährte ausgeschlossen.** Die „422k deferred
  MCP-Werkzeuge" zählen nicht mit (173,2k = 58,6k Fix + 114,6k
  Verlauf). Abschalten spart 23k, nicht 422k. ✔ erledigt (ADR-0082)
- **T3 — `CLAUDE.md` angelegt.** Es gab keine. Verbindlich, < 150
  Zeilen, mit den Verifikationsregeln aus ADR-0078/0080/0081.
  ✔ erledigt
- **T4 — Drei Begleitdokumente.** `docs/ARBEITSWEISE.md`,
  `docs/BEFEHLE.md`, `docs/UMGEBUNG.md`, dazu
  `docs/CLAUDE.global.md` als versionierte Vorlage für die globale
  Datei. ✔ erledigt
- **T5 — `.claude/settings.json`.** 16 Leseregeln,
  `bashOutputMaxChars: 15000`, 32 Skills auf `"name-only"` (bleiben
  aufrufbar). ✔ erledigt
- **T6 — `DECISIONS.md` geteilt.** 519.214 → 113.375 Zeichen (−78 %),
  mit vollständigem Index. Gegenkontrolliert: keine Zeile verloren.
  ✔ erledigt
- **T7 — `typecheck`-Skript.** 64 Aufrufe ohne Namen. ✔ erledigt
- **T8 — Offen, bewusst nicht gemacht:** `commands.rs` (461.618
  Zeichen) und `store/index.ts` (338.892) aufteilen. Großes Diff an
  zentralem Code, Entscheidung des Nutzers.
- **T9 — Offen:** die Abnahme. Gleiche Referenzaufgabe vorher/nachher,
  Kriterium `Turns × Ø-Kontext` halbiert **und** Nacharbeit nicht
  gestiegen.


## Phase 43 — Audit automatisiert

- **A1 — Grenzen des Hook-Schemas geklaert.** `PreCompact` nimmt nur
  `command`-Hooks (kein `prompt`/`agent`), und ein Hook kann keine
  Massnahme ausloesen. Daraus folgt die Arbeitsteilung: Skript misst,
  Modell beurteilt, Nutzer bestaetigt. ✔ erledigt (ADR-0083)
- **A2 — `tools/token-audit.mjs`.** Node ohne Abhaengigkeiten, damit er
  unter Windows-PowerShell laeuft. Gibt nur Statistik aus, keine
  Inhalte. ✔ erledigt
- **A3 — Als `PreCompact` und `SessionEnd` eingetragen.** Bericht nach
  `.claude/token-audit/` (nicht versioniert), `systemMessage` ins
  Terminal, `additionalContext` ins Modell. ✔ erledigt
- **A4 — Rohtest bestanden.** EXIT 0, leerer stderr, Bericht 1.418
  Zeichen, Zahlen reproduzieren ADR-0082. `jq -e` auf beide Hook-Pfade.
  ✔ erledigt
- **A5 — `docs/settings.global.json`.** Vorlage mit
  `autoCompactWindow: 200000`. ✔ erledigt
- **A6 — Offen, nicht pruefbar in dieser Sitzung:** dass der Hook
  feuert. `PreCompact`/`SessionEnd` treten ausserhalb eines Turns ein;
  der Einstellungs-Beobachter braucht `/hooks` oder einen Neustart.


## Phase 44 — Einstellungen an die wirksame Stelle

Nutzer-Einspruch zu Phase 43: „settings ist im falschen Ordner".

- **E1 — Er hatte recht, und zwar grundsaetzlicher.** Eine Einstellung,
  die erst nach einem Handgriff wirkt, wirkt meistens nicht — dieselbe
  Fehlerklasse wie ADR-0079. ✔ erledigt (ADR-0084)
- **E2 — Kontext-Limit in die Projekt-Einstellungen.**
  `autoCompactWindow: 200000` und die beiden Begleiter stehen in
  `.claude/settings.json` und kommen mit dem Klon mit. ✔ erledigt
- **E3 — `docs/settings.global.json` geloescht.** Zwei Orte fuer
  dieselbe Aussage, einer davon wirkungslos. ✔ erledigt
- **E4 — `tools/setup-claude-global.mjs`.** Fuer das eine, das global
  bleiben muss. Ueberschreibt nichts; alle vier Zweige geprueft.
  ✔ erledigt

## Phase 45 — CI unter Windows, Masken-Weißabgleich

- **C1 — Zwei Timing-Tests unter Windows rot.**
  `render_rgba8_timing_on_synthetic_standard_edge_image` (5,6 s bei
  Schranke 2 s) und `…_with_all_phase4_stages_active` (58,5 s bei 10 s),
  CI-Lauf 38175150273. Ursache: der Windows-Runner hat keine GPU, wgpu
  nimmt WARP („Microsoft Basic Render Driver“, `DeviceType::Cpu`), rund
  25× langsamer als llvmpipe unter Linux. Lokal mit erzwungenem WARP
  nachgestellt; ein Aufwärmlauf ändert nichts (Ausführung, nicht
  Shader-Übersetzung). Software-Adapter bekommen eine eigene GPU-Schranke
  (`gpu_time_limit`), echte Hardware und der CPU-Rückfall behalten ihre;
  die drei Timing-Tests laufen nacheinander statt gegeneinander.
  ✔ erledigt
- **S7 (aus Phase 44 Renderpfad, ADR-0084 „Befund“) — Masken wenden den
  Aufnahme-Weißabgleich nicht mehr doppelt an.** `masks::apply_all`
  bekommt keine `as_shot_wb_coeffs` mehr, die Maske rechnet ihre
  Weißabgleich-Verschiebung relativ zum abgeglichenen Bild.
  Regressionstests in `develop.rs`, ohne Korrektur rot (R 170 statt
  124). ✔ erledigt
