import { invoke } from "@tauri-apps/api/core";
import type { UprightMode } from "./edl";

/**
 * Dünne, typisierte Hülle um die Tauri-Commands aus
 * `crates/apx-app/src/commands.rs`. Zentral an einer Stelle, statt
 * `invoke("...")`-Strings über die Komponenten verstreut.
 */

export interface FolderDto {
  id: string;
  path: string;
  photo_count: number;
  /** `null` bei einem Wurzelordner. */
  parent_id: string | null;
  /** `true`, wenn der Ordnerpfad im Dateisystem nicht mehr existiert. */
  missing: boolean;
}

export interface CatalogStatusDto {
  catalog_path: string;
  folder_count: number;
  photo_count: number;
}

export interface PhotoDto {
  id: string;
  filename: string;
  /** Dateigröße in Byte — Grundlage für die Sortierung nach Dateigröße,
   * siehe `lib/sortPhotos.ts`. */
  file_size: number;
  width: number | null;
  height: number | null;
  /** EXIF-Orientierung (1–8); bei 5–8 sind `width`/`height` gegenüber
   * der Anzeige vertauscht. Fehlt nur in alten Testdaten. */
  orientation?: number;
  camera_make: string | null;
  camera_model: string | null;
  lens: string | null;
  iso: number | null;
  aperture: number | null;
  shutter: number | null;
  focal_length: number | null;
  captured_at: string | null;
  missing: boolean;
  /** Sternebewertung 0–5. */
  rating: number;
  /** Pick/Reject-Flagge: 1 = Pick, -1 = Reject, 0 = keine. */
  flag: number;
  color_label: string | null;
  /** GPS-Koordinaten aus EXIF oder von Hand über die Kartenansicht gesetzt
   * (Phase 8 Schritt 7) — `null`, wenn kein Standort bekannt. */
  gps_lat: number | null;
  gps_lon: number | null;
  /** `null` = echtes Foto. Gesetzt = virtuelle Kopie (Phase 9 Schritt 1)
   * — teilt sich die Datei mit dem referenzierten Foto. */
  source_photo_id: string | null;
  /** IPTC-artige Metadaten-Überschreibungen (Phase 9 Schritt 2). */
  title: string | null;
  caption: string | null;
  copyright: string | null;
  creator: string | null;
  /** Voller EXIF/IPTC-Editor (Phase 12 Schritt 4, siehe `DECISIONS.md`
   * ADR-0039) — frei benannte Zusatzfelder; bekannte Schlüssel siehe
   * `listWellKnownIptcFields`. */
  custom_metadata: Record<string, string>;
  /** Video als Katalog-Asset (Phase 16 Schritt 4, siehe `DECISIONS.md`
   * ADR-0043). */
  media_kind: "photo" | "video";
  duration_ms: number | null;
  video_codec: string | null;
  has_audio: boolean | null;
  frame_rate: number | null;
}

export interface KeywordDto {
  id: string;
  name: string;
  /** `null` = Wurzel-Schlagwort (Phase 9 Schritt 2). */
  parent_id: string | null;
  synonyms: string[];
}

/** Bedingte Auto-Schlagwort-Regel (Phase 9 Schritt 2, siehe
 * `DECISIONS.md` ADR-0035). `conditions_json` ist derselbe
 * `PresetCondition[]`-Vertrag wie bei Import-Presets (`lib/presets.ts`). */
export interface TagRuleDto {
  id: string;
  name: string;
  keyword_id: string;
  conditions_json: string;
  enabled: boolean;
}

export interface CollectionDto {
  id: string;
  name: string;
  /** `null` = Sammlung liegt an der Wurzel (Phase 9 Schritt 1). */
  folder_id: string | null;
  is_smart: boolean;
  /** JSON-String (`FilterCriteriaDto`-Form), nur gesetzt bei `is_smart`. */
  smart_criteria_json: string | null;
}

// ---- Bibliotheks-Backlog (Phase 9 Schritt 1, siehe DECISIONS.md ADR-0032/ADR-0035) ----

export interface CollectionFolderDto {
  id: string;
  name: string;
  parent_id: string | null;
  position: number;
}

export interface StackDto {
  id: string;
  name: string | null;
  cover_photo_id: string | null;
  photo_ids: string[];
}

export interface ColorLabelDefinitionDto {
  name: string;
  display_name: string;
  hex: string;
  position: number;
}

export interface GeocodedLocationDto {
  name: string;
  admin1: string;
  country_code: string;
  distance_km: number;
}

export interface GpxTrackPointDto {
  lat: number;
  lon: number;
  elevation: number | null;
  time: string | null;
}

/** Alle Felder optional — ein leeres Objekt liefert alle Fotos (siehe
 * `apx_catalog::FilterCriteria`). Bleibt für die Filterleiste/
 * Stapelverarbeitungs-Konsole bestehen (immer flach UND-verknüpft ist dort
 * ausreichend); für intelligente Sammlungen siehe `SmartCollectionLeaf`
 * unten (Phase 13 Schritt 7). */
export interface FilterCriteriaDto {
  rating_at_least?: number;
  flag?: number;
  color_label?: string;
  camera_model?: string;
  /** Erweiterte Katalogfilter (Phase 33 F7) — schließen die in ADR-0065
   * offengelassenen Lücken (Datum aus F3, Objektiv aus F5). */
  lens?: string;
  iso_min?: number;
  iso_max?: number;
  /** Unix-Sekunden. Die Umrechnung aus dem lokalen Datum passiert hier
   * im Frontend — nur hier ist die Zeitzone des Nutzers bekannt. */
  captured_from?: number;
  captured_to?: number;
  aspect?: AspectFilter;
  media_kind?: "photo" | "video";
}

/** Seitenverhältnis, wie es auf dem Bildschirm erscheint — nicht zu
 * verwechseln mit `PhotoDto.orientation`, dem EXIF-Drehungs-Flag. Bei
 * den Werten 5..8 liegt das Bild in der Datei quer und steht auf dem
 * Schirm hochkant; gefiltert wird nach dem, was man sieht. */
export type AspectFilter = "landscape" | "portrait" | "square";

/** Blatt-Bedingung für den intelligenten-Sammlung-Regelbaum (Phase 13
 * Schritt 7, siehe `apx_catalog::{FilterField,FilterOperator,FilterCondition}`
 * und `DECISIONS.md` ADR-0040-Nachtrag V). `value` ist immer ein String,
 * auch für die numerischen Felder Bewertung/Flagge — `RuleTreeEditor.tsx`
 * nutzt ohnehin ein Texteingabefeld. */
export type SmartCollectionField =
  | "rating"
  | "flag"
  | "color_label"
  | "camera_model"
  | "lens"
  | "iso"
  | "media_kind"
  | "aspect"
  | "captured_at";
export type SmartCollectionOperator = "at_least" | "at_most" | "equals" | "not_equals" | "contains";
export interface SmartCollectionLeaf {
  field: SmartCollectionField;
  op: SmartCollectionOperator;
  value: string;
}

export const SMART_COLLECTION_FIELD_OPTIONS: ReadonlyArray<{ value: SmartCollectionField; label: string }> = [
  { value: "rating", label: "Bewertung" },
  { value: "flag", label: "Flagge (-1/0/1)" },
  { value: "color_label", label: "Farbmarkierung" },
  { value: "camera_model", label: "Kameramodell" },
  // Phase 33 F7: dieselben Kriterien, die auch die Filterleiste kennt —
  // sonst gingen sie beim Speichern einer intelligenten Sammlung
  // stillschweigend verloren.
  { value: "lens", label: "Objektiv" },
  { value: "iso", label: "ISO" },
  { value: "media_kind", label: "Medienart (photo/video)" },
  { value: "aspect", label: "Seitenverhältnis (landscape/portrait/square)" },
  { value: "captured_at", label: "Aufnahmezeit (Unix-Sekunden)" },
];

/** Nicht jeder Operator ergibt für jedes Feld Sinn — `matches` auf der
 * Rust-Seite (`apx_catalog::FilterCondition::matches`) behandelt eine
 * unpassende Kombination (z. B. `contains` auf `rating`) konservativ als
 * nicht erfüllt, statt sie im UI hart zu verbieten. */
export const SMART_COLLECTION_OPERATOR_OPTIONS: ReadonlyArray<{ value: SmartCollectionOperator; label: string }> = [
  { value: "at_least", label: ">=" },
  { value: "at_most", label: "<=" },
  { value: "equals", label: "=" },
  { value: "not_equals", label: "≠" },
  { value: "contains", label: "enthält" },
];

// ---- Presets (ab Phase 5, siehe DECISIONS.md ADR-0031) --------------------

export interface PresetFolderDto {
  id: string;
  name: string;
  parent_id: string | null;
  position: number;
}

/** Metadaten eines Presets, ohne seine EDL-Teilmenge — die kommt separat
 * über {@link listPresetVersions}/{@link latestPresetVersion}. */
export interface PresetDto {
  id: string;
  folder_id: string | null;
  name: string;
  is_favorite: boolean;
  tags: string[];
  /** JSON-String, siehe `lib/presets.ts`s `PresetCondition[]`. */
  conditions_json: string;
  created_at: string;
}

export interface PresetVersionDto {
  id: string;
  preset_id: string;
  sequence: number;
  /** JSON-String, siehe `lib/presets.ts`s `PresetEdlSubset`. */
  edl_subset_json: string;
  created_at: string;
}

export interface CreatePresetResultDto {
  preset_id: string;
  version_id: string;
}

export function selectFolderDialog(): Promise<string | null> {
  return invoke<string | null>("select_folder");
}

export function getCatalogStatus(): Promise<CatalogStatusDto> {
  return invoke<CatalogStatusDto>("catalog_status");
}

export function listFolders(): Promise<FolderDto[]> {
  return invoke<FolderDto[]>("list_folders");
}

export function listPhotosInFolder(folderId: string): Promise<PhotoDto[]> {
  return invoke<PhotoDto[]>("list_photos_in_folder", { folderId });
}

export function importFolder(path: string): Promise<void> {
  return invoke<void>("import_folder", { path });
}

export function cancelImport(): Promise<void> {
  return invoke<void>("cancel_import");
}

// ---- Import mit Modus + Umbenennungsmuster + Presets (ab Phase 3, Frontend
// erst Phase 5 Schritt 9 — siehe DECISIONS.md ADR-0031 Punkt 7) -------------

/** Spiegelt `crate::commands::ImportModeDto` (`#[serde(tag = "kind")]`) —
 * Eingabe für {@link importFolderWithMode}. */
export type ImportModeDto = { kind: "AddInPlace" } | { kind: "Copy"; target_dir: string } | { kind: "Move"; target_dir: string };

/** Spiegelt `crate::import::presets::PresetMode` (`#[serde(tag = "mode")]`
 * — eigenes Tag-Feld, ebenfalls `"mode"` genannt, siehe dessen Moduldoku).
 * Bewusst ein eigener Typ statt `ImportModeDto` wiederzuverwenden — beide
 * Rust-Typen sind strukturell identisch, tragen ihre Variante aber unter
 * unterschiedlichen Feldnamen (`kind` vs. `mode`); siehe
 * {@link importPresetModeToImportModeDto} für die Umwandlung. */
export type ImportPresetModeDto = { mode: "AddInPlace" } | { mode: "Copy"; target_dir: string } | { mode: "Move"; target_dir: string };

/** Spiegelt `crate::import::presets::ImportPreset`. */
export interface ImportPresetDto {
  name: string;
  mode: ImportPresetModeDto;
  rename_pattern: string | null;
}

export function importPresetModeToImportModeDto(mode: ImportPresetModeDto): ImportModeDto {
  switch (mode.mode) {
    case "AddInPlace":
      return { kind: "AddInPlace" };
    case "Copy":
      return { kind: "Copy", target_dir: mode.target_dir };
    case "Move":
      return { kind: "Move", target_dir: mode.target_dir };
  }
}

/** Wie {@link importFolder}, aber mit wählbarem Modus (Hinzufügen an Ort
 * und Stelle/Kopieren/Verschieben in einen Zielordner) und optionalem
 * Umbenennungsmuster — `crates/apx-app/src/commands.rs::import_folder_with_mode`. */
export function importFolderWithMode(path: string, mode: ImportModeDto, renamePattern: string | null): Promise<void> {
  return invoke<void>("import_folder_with_mode", { path, mode, renamePattern });
}

export function listImportPresets(): Promise<ImportPresetDto[]> {
  return invoke<ImportPresetDto[]>("list_import_presets");
}

export function saveImportPreset(preset: ImportPresetDto): Promise<ImportPresetDto[]> {
  return invoke<ImportPresetDto[]>("save_import_preset", { preset });
}

export function deleteImportPreset(name: string): Promise<ImportPresetDto[]> {
  return invoke<ImportPresetDto[]>("delete_import_preset", { name });
}

/** Verknüpft einen fehlenden Ordner mit einem neuen Speicherort — siehe
 * `FolderDto.missing` und `crates/apx-app/src/commands.rs::relink_folder`. */
export function relinkFolder(folderId: string, newPath: string): Promise<void> {
  return invoke<void>("relink_folder", { folderId, newPath });
}

// ---- Entwickeln-Verlauf (ab Phase 2, siehe crates/apx-app/src/commands.rs) ----

export type HistoryPositionDto = { kind: "Neutral" } | { kind: "At"; edl_json: string };

export function applyDevelopEdit(photoId: string, edlJson: string, label?: string): Promise<void> {
  return invoke<void>("apply_develop_edit", { photoId, edlJson, label: label ?? null });
}

export function currentDevelopEdit(photoId: string): Promise<HistoryPositionDto> {
  return invoke<HistoryPositionDto>("current_develop_edit", { photoId });
}

export function undoDevelopEdit(photoId: string): Promise<HistoryPositionDto | null> {
  return invoke<HistoryPositionDto | null>("undo_develop_edit", { photoId });
}

export function redoDevelopEdit(photoId: string): Promise<HistoryPositionDto | null> {
  return invoke<HistoryPositionDto | null>("redo_develop_edit", { photoId });
}

/** Ein Eintrag im vollständigen Bearbeitungsverlauf (Phase 9 Schritt 7,
 * „Zeitleisten-Ansicht"/„Verlaufs-Vergleich") — spiegelt
 * `apx_app::commands::EditHistoryEntryDto`. */
export interface EditHistoryEntryDto {
  sequence: number;
  label: string | null;
  edl_json: string;
  created_at: string;
}

export function listDevelopHistory(photoId: string): Promise<EditHistoryEntryDto[]> {
  return invoke<EditHistoryEntryDto[]>("list_develop_history", { photoId });
}

export function gotoDevelopEdit(photoId: string, sequence: number): Promise<HistoryPositionDto | null> {
  return invoke<HistoryPositionDto | null>("goto_develop_edit", { photoId, sequence });
}

/** Ein automatisch gefundenes Objektivprofil (Phase 12 Schritt 3 Teil A,
 * siehe `DECISIONS.md` ADR-0039) — spiegelt `apx_app::commands::
 * LensProfileSuggestionDto`. */
export interface LensProfileSuggestionDto {
  id: string;
  display_name: string;
}

/** Ordnet einen EXIF-Objektiv-String automatisch einem Objektivprofil aus
 * der echten LensFun-Datenbank zu (Fallback: die drei Alt-Profile) —
 * `null`, wenn nichts passt. */
export function resolveLensProfile(lens: string | null): Promise<LensProfileSuggestionDto | null> {
  return invoke<LensProfileSuggestionDto | null>("resolve_lens_profile", { lens });
}

/** Kalibrier-Assistent (Phase 12 Schritt 3 Teil B, siehe `DECISIONS.md`
 * ADR-0039): `lines` sind je eine Liste normierter (`0..1`) Bildpunkte
 * entlang einer in der Realität geraden Linie — mindestens eine Linie
 * mit mindestens drei Punkten. Liefert den gefundenen
 * Verzeichnungskoeffizienten (direkt kompatibel mit
 * `LensCorrectionAdjustment.custom_distortion_k1`). */
export function calibrateLensDistortion(lines: Array<Array<{ x: number; y: number }>>): Promise<number> {
  return invoke<number>("calibrate_lens_distortion", { lines });
}

// ---- Perspektive/Upright: automatische Kantenerkennung (Phase 13 Schritt 4,
// siehe DECISIONS.md ADR-0040-Nachtrag II) -----------------------------------

export interface UprightCorrectionDto {
  rotate_degrees: number;
  horizontal: number;
}

/** Findet gerade Kanten im Foto (Canny + Hough) und berechnet daraus die zu
 * `mode` passende Dreh-/Scherungskorrektur — direkt in
 * `LensCorrectionAdjustment.manual_transform.rotate_degrees`/`.horizontal`
 * übernehmbar. Für `mode === "Off"`/`"Guided"` liefert der Befehl nur
 * Nullen (dort gilt der bestehende manuelle bzw. `guided_lines`-
 * Mechanismus), lehnt sie aber nicht ab. */
export function detectUprightCorrection(photoId: string, mode: UprightMode): Promise<UprightCorrectionDto> {
  return invoke<UprightCorrectionDto>("detect_upright_correction", { photoId, mode });
}

// ---- Adobe-DCP-Farbprofil-Import (Phase 13 Schritt 3) ----------------------

export interface DcpProfileDataDto {
  name: string;
  hue_divisions: number;
  sat_divisions: number;
  val_divisions: number;
  hue_sat_map: Array<[number, number, number]>;
  tone_curve: Array<[number, number]>;
}

/** Öffnet einen Datei-Dialog für eine `.dcp`-Datei und parst sie — `null`,
 * wenn der Dialog abgebrochen wurde. Wirft bei einer strukturell
 * ungültigen Datei oder einer ohne HueSatMap-Daten (siehe
 * `apx_pipeline::dcp_profile`s Moduldoku). */
export function importDcpProfile(): Promise<DcpProfileDataDto | null> {
  return invoke<DcpProfileDataDto | null>("import_dcp_profile");
}

// ---- Filter-/LUT-Bibliothek (Phase 16 Schritt 1) ---------------------------

export interface LutFilterDataDto {
  name: string;
  size: number;
  /** Anders als `SkyReplacePatchDto.pixels_base64`/`StyleTransferPatch::
   * pixels` bewusst als schlichtes JSON-Zahlenfeld übertragen, nicht
   * Base64-codiert — ein `.cube`-Raster ist mit maximal `256^3 * 3`
   * Floats um Größenordnungen kleiner als ein volles Bild, die
   * Base64-Optimierung lohnt sich hier nicht. */
  table: number[];
  domain_min: [number, number, number];
  domain_max: [number, number, number];
  /** Inhalts-Hash (Phase 25, siehe `DECISIONS.md`, aktuelles ADR) —
   * siehe `lib/edl.ts`s `LutFilterData.id`-Feld und
   * `registerLutFilterTable`s Moduldoku. */
  id: string;
}

/** Öffnet einen Datei-Dialog für eine `.cube`-3D-LUT-Datei und parst sie
 * — `null`, wenn der Dialog abgebrochen wurde. Wirft bei einer
 * strukturell ungültigen Datei oder einer reinen 1D-LUT (siehe
 * `apx_pipeline::lut_cube`s Moduldoku). */
export function importLutCubeFile(): Promise<LutFilterDataDto | null> {
  return invoke<LutFilterDataDto | null>("import_lut_cube_file");
}

/** Die zehn eingebauten, selbst erstellten Filter-Looks (Phase 16
 * Schritt 2, siehe `apx_pipeline::builtin_luts`s Moduldoku — original
 * erstellt, kein externer Download). Reine Berechnung serverseitig,
 * sinnvoll einmalig pro Sitzung zu laden statt bei jedem Panel-Öffnen
 * neu anzufragen (siehe `store`s `loadBuiltinLutFilters`). */
export function listBuiltinLutFilters(): Promise<LutFilterDataDto[]> {
  return invoke<LutFilterDataDto[]>("list_builtin_lut_filters");
}

/**
 * Wärmt den serverseitigen `LutTableCache` für `id` vor (Phase 25, siehe
 * `DECISIONS.md`, aktuelles ADR) — behebt den Bug, bei dem Filter/
 * `.cube`-Importe das Bild nicht wirklich veränderten: die
 * `develop/...`-Live-Vorschau-Route bekam bislang bei **jedem** Regler-
 * Tick die komplette `table` (bei einem 17er-Raster über 300 KB JSON,
 * bei einem importierten 33er-Raster über eine Megabyte) erneut im
 * URL-Pfad übertragen, was nicht nur spürbar langsamer war, sondern bei
 * großen Rastern die Anfrage scheitern ließ — sichtbar für Nutzer nur
 * als "das Bild verändert sich nicht" (`useDevelopRender`s Fehlerpfad
 * aktualisiert den zuletzt erfolgreich gerenderten Rahmen nicht).
 *
 * `store/index.ts`s `ensureLutFilterTableRegistered` ruft dies einmal
 * pro `id` und Sitzung auf, **bevor** `lib/edl.ts`s
 * `buildDevelopPreviewEdlJson` die `table` aus der Vorschau-Anfrage
 * herausschneidet — danach reicht `id` allein, der Server löst
 * serverseitig auf. */
export function registerLutFilterTable(id: string, size: number, table: number[]): Promise<void> {
  return invoke<void>("register_lut_filter_table", { id, size, table });
}

// ---- Video-Bearbeitung (Phase 16 Schritt 6) --------------------------------

/** Schneidet `[startMs, endMs)` aus einem Video-Asset — nicht
 * destruktiv, das Ergebnis landet als neues Katalog-Asset im selben
 * Ordner (siehe `apx_app::commands::trim_video`s Moduldoku). Wirft bei
 * einem ungültigen Zeitbereich oder wenn `ffmpeg` fehlschlägt. */
export function trimVideo(photoId: string, startMs: number, endMs: number): Promise<PhotoDto> {
  return invoke<PhotoDto>("trim_video", { photoId, startMs, endMs });
}

/** Automatisches Zuschneiden (Phase 16 Schritt 7, siehe `DECISIONS.md`
 * ADR-0043) — erkennt Szenenwechsel per ffmpegs `scdet`-Filter und gibt
 * ihre Zeitstempel in Millisekunden zurück (aufsteigend sortiert, ohne
 * Duplikate). `threshold` folgt `scdet`s eigener 0–100-Skala (Standard
 * des Filters selbst: 10.0, niedriger = empfindlicher). */
export function detectVideoSceneChanges(photoId: string, threshold?: number): Promise<number[]> {
  return invoke<number[]>("detect_video_scene_changes", { photoId, threshold: threshold ?? null });
}

/** Geräuschreduktion (Phase 16 Schritt 8, siehe `DECISIONS.md` ADR-0043)
 * — nicht-destruktiv, das Ergebnis landet als neues Katalog-Asset (siehe
 * `apx_app::commands::denoise_video_audio`s Moduldoku). `strength`:
 * `"low"`/`"medium"`/`"high"`. */
export function denoiseVideoAudio(photoId: string, strength: "low" | "medium" | "high"): Promise<PhotoDto> {
  return invoke<PhotoDto>("denoise_video_audio", { photoId, strength });
}

/** Musik/Sounds zu einem Video hinzufügen (Phase 16 Schritt 8) —
 * nicht-destruktiv, siehe `apx_app::commands::add_video_audio_track`s
 * Moduldoku. `mode`: `"mix"` (mit vorhandener Tonspur mischen, fällt
 * automatisch auf `"replace"` zurück, falls das Video keine Tonspur
 * hat) oder `"replace"` (Tonspur ersetzen). `musicVolume` skaliert nur
 * die neu hinzugefügte Spur (1.0 = unverändert). */
export function addVideoAudioTrack(
  photoId: string,
  audioPath: string,
  mode: "mix" | "replace",
  musicVolume?: number,
): Promise<PhotoDto> {
  return invoke<PhotoDto>("add_video_audio_track", { photoId, audioPath, mode, musicVolume: musicVolume ?? null });
}

/** Filter/LUT auf Video anwenden (Phase 16 Schritt 9, siehe
 * `DECISIONS.md` ADR-0043) — wendet `lut` framegenau auf jedes Bild an
 * (dieselbe trilineare Interpolation wie bei Fotos), nicht-destruktiv
 * (siehe `apx_app::commands::apply_lut_filter_to_video`s Moduldoku).
 * Bewusst global (keine Pinselstriche wie bei Fotos). Kann bei langen/
 * hochauflösenden Videos spürbar dauern (reine CPU-Pipeline, siehe
 * ADR-0043) — die Promise löst erst nach vollständiger Verarbeitung
 * auf. */
export function applyLutFilterToVideo(photoId: string, lut: LutFilterDataDto, strength: number): Promise<PhotoDto> {
  return invoke<PhotoDto>("apply_lut_filter_to_video", { photoId, lut, strength });
}

// ---- Greenscreen/Hintergrund entfernen (Phase 17 Schritt 8, siehe --------
// DECISIONS.md ADR-0045) -----------------------------------------------------

/** Lädt das MediaPipe-Selfie-Segmentation-ONNX-Modell herunter (Apache-2.0)
 * — löst erst nach ausdrücklicher Nutzerbestätigung. Liefert den lokalen
 * Zielpfad zurück. **Keine Hash-Prüfung** (siehe `apx_app::commands::
 * SELFIE_SEGMENTATION_MODEL_URL`s Moduldoku). */
export function downloadSelfieSegmentationModel(): Promise<string> {
  return invoke<string>("download_selfie_segmentation_model");
}

/** Entfernt nur den hinterlegten Pfad — löscht die heruntergeladene Datei
 * selbst nicht. */
export function clearSelfieSegmentationModelPath(): Promise<void> {
  return invoke<void>("clear_selfie_segmentation_model_path");
}

/** Ersetzt den Hintergrund eines Videos framegenau durch eine einfarbige
 * Fläche (`backgroundRgb`) — braucht ein zuvor heruntergeladenes Modell
 * (siehe `downloadSelfieSegmentationModel`), nicht-destruktiv wie jeder
 * andere Video-Bearbeitungs-Command. Kann bei langen/hochauflösenden
 * Videos spürbar dauern (Segmentierung läuft je Einzelbild). */
export function removeVideoBackground(photoId: string, backgroundRgb: [number, number, number]): Promise<PhotoDto> {
  return invoke<PhotoDto>("remove_video_background", { photoId, backgroundRgb });
}

/** Stabilisiert ein Video (Phase 17 Schritt 9, siehe `DECISIONS.md`
 * ADR-0062) und legt das Ergebnis als neues Katalog-Video daneben —
 * nicht-destruktiv wie jeder andere Video-Bearbeitungs-Command.
 *
 * `smoothingRadius` ist die halbe Fensterbreite der Glättung in
 * Einzelbildern (größer = ruhiger, gewollte Schwenks setzen träger ein),
 * `cropZoom` der Hineinzoom, der die von der Korrektur freigelegten
 * Ränder verdeckt. Braucht KEIN KI-Modell (anders als
 * `removeVideoBackground`), kann aber spürbar dauern: das Video wird
 * zweimal durchlaufen — einmal zum Messen, einmal zum Verzerren. */
export function stabilizeVideo(
  photoId: string,
  smoothingRadius: number,
  cropZoom: number,
): Promise<PhotoDto> {
  return invoke<PhotoDto>("stabilize_video", { photoId, smoothingRadius, cropZoom });
}

/** Ein Video innerhalb einer `listSimilarVideoGroups`-Gruppe —
 * `folder_id` steht hier separat (nicht auf `PhotoDto` selbst, siehe
 * dessen Rust-Gegenstück `SimilarVideoDto`s Moduldoku), weil nur diese
 * eine Funktion wissen muss, in welchem Ordner ein ähnliches Video
 * liegt (zum Dorthin-Springen, siehe `store`s `jumpToVideo`). */
export interface SimilarVideoDto {
  photo: PhotoDto;
  folder_id: string;
}

/** Ähnliche Videos finden (Phase 16 Schritt 10, siehe `DECISIONS.md`
 * ADR-0043) — arbeitet wie `listPerceptualDuplicateGroups`, aber auf
 * Videos beschränkt (siehe `apx_app::commands::list_similar_video_groups`s
 * Moduldoku). */
export function listSimilarVideoGroups(maxDistance: number): Promise<SimilarVideoDto[][]> {
  return invoke<SimilarVideoDto[][]>("list_similar_video_groups", { maxDistance });
}

// ---- Video-Zeitachse (Phase 17 Schritt 1, siehe DECISIONS.md ADR-0045) -----

/** Ein einzelner Zeitachsen-Eintrag — `photoId` referenziert entweder
 * ein Video (dann sind `inMs`/`outMs` Pflicht) oder ein Foto (dann ist
 * `holdSeconds` maßgeblich). Siehe `apx_app::commands::TimelineItemInput`s
 * Moduldoku. */
export interface TimelineItemInput {
  photoId: string;
  inMs?: number;
  outMs?: number;
  holdSeconds?: number;
  /** Tempo-Faktor für Video-Einträge (Phase 17 Schritt 2, siehe
   * `DECISIONS.md` ADR-0045) — `undefined` = `1.0` (unverändert),
   * `> 1` Zeitraffer, `< 1` Zeitlupe. Für Foto-/Titel-Einträge ohne
   * Wirkung. */
  speed?: number;
}

/** Ein Text-/Titel-Overlay über einer Zeitspanne der fertigen Sequenz
 * (Phase 17 Schritt 4, siehe `DECISIONS.md` ADR-0045) — Zeiten
 * beziehen sich auf die verkettete Gesamt-Sequenz, nicht auf einen
 * einzelnen Eintrag. `position` folgt demselben Vertrag wie das
 * bestehende Bild-/Text-Wasserzeichen beim Foto-Export
 * (`"top_left"`/`"top_right"`/`"bottom_left"`/`"bottom_right"`/
 * `"center"`). Siehe `apx_app::commands::TimelineTextOverlayInput`s
 * Moduldoku. */
export interface TimelineTextOverlayInput {
  text: string;
  position: "top_left" | "top_right" | "bottom_left" | "bottom_right" | "center";
  startSeconds: number;
  endSeconds: number;
  fontPath: string;
  fontSize?: number;
  colorRgb?: [number, number, number];
}

/** Ein Bild-in-Bild-/Split-Screen-Overlay (Phase 17 Schritt 7, siehe
 * `DECISIONS.md` ADR-0045) — die Quelle folgt demselben Vertrag wie
 * {@link TimelineItemInput}, zusätzlich Zeitspanne/Position/Größe.
 * Split-Screen ist derselbe Mechanismus mit `scale` nahe `1.0` und
 * zwei Overlays an gegenüberliegenden Positionen. Siehe
 * `apx_app::commands::TimelinePipOverlayInput`s Moduldoku. */
export interface TimelinePipOverlayInput {
  photoId: string;
  inMs?: number;
  outMs?: number;
  holdSeconds?: number;
  speed?: number;
  startSeconds: number;
  endSeconds: number;
  position: "top_left" | "top_right" | "bottom_left" | "bottom_right" | "center";
  /** Anteil an der Ziel-Auflösung, `0.05..=1.0`. */
  scale: number;
}

export interface VideoTimelineOptions {
  width: number;
  height: number;
  fps: number;
  /** `"cut"`/`"cross_fade"` je Übergang — Länge muss `items.length - 1` sein. */
  transitions: string[];
  transitionSeconds?: number;
  musicPath?: string;
  textOverlays?: TimelineTextOverlayInput[];
  pipOverlays?: TimelinePipOverlayInput[];
}

/** Rendert `items` zu einer neuen Video-Zeitachse und legt sie als
 * neues Katalog-Video an — nicht-destruktiv, siehe
 * `apx_app::commands::render_video_timeline`s Moduldoku. Kann bei
 * vielen/langen Einträgen spürbar dauern (jeder Eintrag wird erst zu
 * einem eigenen Segment gerendert, dann verkettet) — die Promise löst
 * erst nach vollständiger Verarbeitung auf. */
export function renderVideoTimeline(items: TimelineItemInput[], options: VideoTimelineOptions): Promise<PhotoDto> {
  return invoke<PhotoDto>("render_video_timeline", { items, options });
}

// ---- Automatische Untertitel (Phase 17 Schritt 5, siehe DECISIONS.md ------
// ADR-0045) -------------------------------------------------------------------

/** Lädt das ~142-MB-Whisper-`base.en`-Modell herunter (MIT, `whisper.cpp`,
 * SHA1-geprüft) — löst erst nach ausdrücklicher Nutzerbestätigung. Liefert
 * den lokalen Zielpfad zurück. */
export function downloadWhisperModel(): Promise<string> {
  return invoke<string>("download_whisper_model");
}

/** Entfernt nur den hinterlegten Pfad — löscht die heruntergeladene Datei
 * selbst nicht. */
export function clearWhisperModelPath(): Promise<void> {
  return invoke<void>("clear_whisper_model_path");
}

/** Ein transkribierter Zeitabschnitt — siehe
 * `apx_ai::subtitles::SubtitleSegment`s Moduldoku. */
export interface SubtitleSegmentDto {
  start_ms: number;
  end_ms: number;
  text: string;
}

/** Transkribiert die Tonspur des Videos `photoId` per Whisper — braucht
 * ein zuvor heruntergeladenes Modell (siehe [`downloadWhisperModel`]).
 * `language`: ISO-639-1-Kürzel (z. B. `"de"`) oder `undefined` für
 * Auto-Erkennung. Die zurückgegebenen Zeitabschnitte sind relativ zum
 * Beginn der Tonspur des jeweiligen Videos — `VideoTimelineDialog.tsx`
 * verschiebt sie beim Übernehmen in Text-Overlays um die Startposition
 * des Eintrags in der Gesamt-Sequenz. */
export function transcribeVideoAudio(photoId: string, language?: string): Promise<SubtitleSegmentDto[]> {
  return invoke<SubtitleSegmentDto[]>("transcribe_video_audio", { photoId, language: language ?? null });
}

// ---- Schnappschüsse (Phase 6 Schritt 8) -------------------------------------
// Anders als der lineare Verlauf oben: siehe `crates/apx-app/src/commands.rs`s
// Moduldoku für die Abgrenzung. Kein eigener "restore"-Aufruf — die
// gespeicherte `edl_json` wird wie jeder andere EDL-Stand über
// `applyDevelopEdit` committet (siehe `store/index.ts`s `restoreSnapshot`).

export interface SnapshotDto {
  id: string;
  name: string;
  edl_json: string;
  created_at: string;
}

export function createSnapshot(photoId: string, name: string, edlJson: string): Promise<void> {
  return invoke<void>("create_snapshot", { photoId, name, edlJson });
}

export function listSnapshots(photoId: string): Promise<SnapshotDto[]> {
  return invoke<SnapshotDto[]>("list_snapshots", { photoId });
}

export function renameSnapshot(snapshotId: string, name: string): Promise<void> {
  return invoke<void>("rename_snapshot", { snapshotId, name });
}

export function deleteSnapshot(snapshotId: string): Promise<void> {
  return invoke<void>("delete_snapshot", { snapshotId });
}

// ---- Bibliothek: Bewertung/Flagge/Farbe (ab Phase 3) -----------------------

export function setPhotoRating(photoId: string, rating: number): Promise<void> {
  return invoke<void>("set_photo_rating", { photoId, rating });
}

export function setPhotoFlag(photoId: string, flag: number): Promise<void> {
  return invoke<void>("set_photo_flag", { photoId, flag });
}

export function setPhotoColorLabel(photoId: string, colorLabel: string | null): Promise<void> {
  return invoke<void>("set_photo_color_label", { photoId, colorLabel });
}

// ---- Bibliothek: Schlagworte (ab Phase 3) ----------------------------------

export function addPhotoKeyword(photoId: string, name: string): Promise<string> {
  return invoke<string>("add_photo_keyword", { photoId, name });
}

export function removePhotoKeyword(photoId: string, keywordId: string): Promise<void> {
  return invoke<void>("remove_photo_keyword", { photoId, keywordId });
}

export function listPhotoKeywords(photoId: string): Promise<KeywordDto[]> {
  return invoke<KeywordDto[]>("list_photo_keywords", { photoId });
}

export function listAllKeywords(): Promise<KeywordDto[]> {
  return invoke<KeywordDto[]>("list_all_keywords");
}

// ---- Bibliothek: Schlagworthierarchie, Tag-Regeln, Metadaten (ab Phase 9
// Schritt 2, siehe DECISIONS.md ADR-0035) ------------------------------------

export function setKeywordParent(keywordId: string, parentId: string | null): Promise<void> {
  return invoke<void>("set_keyword_parent", { keywordId, parentId });
}

export function setKeywordSynonyms(keywordId: string, synonyms: string[]): Promise<void> {
  return invoke<void>("set_keyword_synonyms", { keywordId, synonyms });
}

export function deleteKeyword(keywordId: string): Promise<void> {
  return invoke<void>("delete_keyword", { keywordId });
}

export function createTagRule(name: string, keywordId: string, conditionsJson: string): Promise<string> {
  return invoke<string>("create_tag_rule", { name, keywordId, conditionsJson });
}

export function setTagRuleEnabled(tagRuleId: string, enabled: boolean): Promise<void> {
  return invoke<void>("set_tag_rule_enabled", { tagRuleId, enabled });
}

export function deleteTagRule(tagRuleId: string): Promise<void> {
  return invoke<void>("delete_tag_rule", { tagRuleId });
}

export function listTagRules(): Promise<TagRuleDto[]> {
  return invoke<TagRuleDto[]>("list_tag_rules");
}

/** Stapel-Metadatenbearbeitung: der Aufrufer ruft dies für jedes Foto in
 * der Auswahl einzeln auf. */
export function setPhotoMetadata(
  photoId: string,
  title: string | null,
  caption: string | null,
  copyright: string | null,
  creator: string | null,
): Promise<void> {
  return invoke<void>("set_photo_metadata", { photoId, title, caption, copyright, creator });
}

/** Ersetzt die frei benannten IPTC-Zusatzfelder (Phase 12 Schritt 4,
 * voller EXIF/IPTC-Editor, siehe `DECISIONS.md` ADR-0039) — wie
 * `setPhotoMetadata` deckt das auch Stapel-Metadatenbearbeitung ab. */
export function setPhotoCustomMetadata(photoId: string, metadata: Record<string, string>): Promise<void> {
  return invoke<void>("set_photo_custom_metadata", { photoId, metadata });
}

/** Die wohlbekannten IPTC-Kernfeld-Schlüssel, die der Dialog fest
 * anbietet (`[Schlüssel, Anzeigename]`-Paare) — statische Liste, wird
 * beim ersten Öffnen des Dialogs einmal geladen. */
export function listWellKnownIptcFields(): Promise<Array<[string, string]>> {
  return invoke<Array<[string, string]>>("list_well_known_iptc_fields");
}

/** Schreibt eine `.xmp`-Sidecar-Datei neben dem Original, gibt deren Pfad
 * zurück. Siehe `apx_export::xmp`s Moduldoku für den genauen Umfang
 * (Basic+HSL, kein Weißabgleich/Kurven/Masken). */
export function exportXmpSidecar(photoId: string, withDevelopSettings: boolean): Promise<string> {
  return invoke<string>("export_xmp_sidecar", { photoId, withDevelopSettings });
}

/** Liest die `crs:`-Entwickeln-Einstellungen aus `xmpContent` und
 * committet sie als neuen Bearbeitungsschritt für `photoId`. */
export function importXmpDevelopSettings(photoId: string, xmpContent: string): Promise<void> {
  return invoke<void>("import_xmp_develop_settings", { photoId, xmpContent });
}

/** Wie {@link importXmpDevelopSettings}, öffnet aber einen nativen
 * Datei-Dialog statt den Inhalt entgegenzunehmen — `false` = Dialog
 * abgebrochen. */
export function importXmpSidecarFromFile(photoId: string): Promise<boolean> {
  return invoke<boolean>("import_xmp_sidecar_from_file", { photoId });
}

// ---- Bibliothek: Sammlungen (ab Phase 3, Sammlungssätze/intelligente ------
// Sammlungen ab Phase 9 Schritt 1) -------------------------------------------

export function createCollection(name: string, folderId?: string): Promise<string> {
  return invoke<string>("create_collection", { name, folderId: folderId ?? null });
}

/** `criteriaJson` ist der serialisierte UND/ODER-Regelbaum (siehe
 * `SmartCollectionLeaf` oben, `apx_catalog::FilterNode`) — vom Aufrufer
 * per `JSON.stringify` erzeugt, hier als opakes JSON durchgereicht (siehe
 * `apx_catalog::Catalog::create_smart_collection`s Moduldoku). */
export function createSmartCollection(name: string, folderId: string | undefined, criteriaJson: string): Promise<string> {
  return invoke<string>("create_smart_collection", { name, folderId: folderId ?? null, criteriaJson });
}

export function moveCollectionToFolder(collectionId: string, folderId: string | null): Promise<void> {
  return invoke<void>("move_collection_to_folder", { collectionId, folderId });
}

export function listCollections(): Promise<CollectionDto[]> {
  return invoke<CollectionDto[]>("list_collections");
}

export function addToCollection(collectionId: string, photoId: string): Promise<void> {
  return invoke<void>("add_to_collection", { collectionId, photoId });
}

export function removeFromCollection(collectionId: string, photoId: string): Promise<void> {
  return invoke<void>("remove_from_collection", { collectionId, photoId });
}

export function listPhotosInCollection(collectionId: string): Promise<PhotoDto[]> {
  return invoke<PhotoDto[]>("list_photos_in_collection", { collectionId });
}

// ---- Bibliothek: Sammlungssätze (Phase 9 Schritt 1) ------------------------

export function createCollectionFolder(name: string, parentId?: string): Promise<string> {
  return invoke<string>("create_collection_folder", { name, parentId: parentId ?? null });
}

export function renameCollectionFolder(folderId: string, name: string): Promise<void> {
  return invoke<void>("rename_collection_folder", { folderId, name });
}

export function deleteCollectionFolder(folderId: string): Promise<void> {
  return invoke<void>("delete_collection_folder", { folderId });
}

export function listCollectionFolders(): Promise<CollectionFolderDto[]> {
  return invoke<CollectionFolderDto[]>("list_collection_folders");
}

// ---- Bibliothek: virtuelle Kopien (Phase 9 Schritt 1) ----------------------

export function createVirtualCopy(photoId: string): Promise<PhotoDto> {
  return invoke<PhotoDto>("create_virtual_copy", { photoId });
}

export function listVirtualCopies(photoId: string): Promise<PhotoDto[]> {
  return invoke<PhotoDto[]>("list_virtual_copies", { photoId });
}

// ---- Serien-/Belichtungsreihen-Erkennung (Phase 32 F7) ---------------------

export type SeriesKind = "burst" | "exposure_bracket" | "mixed";

export interface DetectedSeriesDto {
  kind: SeriesKind;
  photo_ids: string[];
  span_seconds: number;
  /** EV bei ISO 100 je Aufnahme, `null` wo die EXIF-Werte fehlen. */
  ev_values: (number | null)[];
  ev_spread: number | null;
}

export function detectPhotoSeries(folderId: string, maxGapSeconds: number): Promise<DetectedSeriesDto[]> {
  return invoke<DetectedSeriesDto[]>("detect_photo_series", { folderId, maxGapSeconds });
}

// ---- Notizen am Foto (Phase 32 F6) -----------------------------------------

/** Eine Notiz an einer Stelle im Bild. `x`/`y` sind normiert (0..1) und
 * beziehen sich aufs **unbeschnittene** Original — siehe
 * `lib/notePins.ts` für die Umrechnung auf den angezeigten Ausschnitt. */
export interface PhotoNoteDto {
  id: string;
  photo_id: string;
  x: number;
  y: number;
  body: string;
  done: boolean;
  created_at: string;
  updated_at: string;
}

export function createPhotoNote(photoId: string, x: number, y: number, body: string): Promise<PhotoNoteDto> {
  return invoke<PhotoNoteDto>("create_photo_note", { photoId, x, y, body });
}

export function listPhotoNotes(photoId: string): Promise<PhotoNoteDto[]> {
  return invoke<PhotoNoteDto[]>("list_photo_notes", { photoId });
}

/** Nicht übergebene Felder bleiben unverändert (`x`/`y` nur zusammen). */
export function updatePhotoNote(
  noteId: string,
  patch: { body?: string; done?: boolean; x?: number; y?: number },
): Promise<PhotoNoteDto> {
  return invoke<PhotoNoteDto>("update_photo_note", { noteId, ...patch });
}

export function deletePhotoNote(noteId: string): Promise<void> {
  return invoke<void>("delete_photo_note", { noteId });
}

export function photoNoteOpenCounts(): Promise<[string, number][]> {
  return invoke<[string, number][]>("photo_note_open_counts");
}

// ---- Bibliothek: Stapel-Umbenennung (Phase 32 F4) --------------------------

/** Status einer geplanten Umbenennung — Schlüssel aus
 * `apx-app`s `batch_rename::RenameStatus`, hier übersetzt angezeigt. */
export type RenamePlanStatus =
  | "planned"
  | "unchanged"
  | "empty_name"
  | "duplicate_in_batch"
  | "collides_with_existing"
  | "virtual_copy";

export interface RenamePlanEntryDto {
  photo_id: string;
  current_filename: string;
  new_filename: string;
  status: RenamePlanStatus;
}

/** Zeigt, was eine Stapel-Umbenennung täte — ohne etwas zu ändern. */
export function previewBatchRename(photoIds: string[], pattern: string, startSeq: number): Promise<RenamePlanEntryDto[]> {
  return invoke<RenamePlanEntryDto[]>("preview_batch_rename", { photoIds, pattern, startSeq });
}

/** Führt die Umbenennung aus; liefert die umbenannten Fotos zurück. */
export function applyBatchRename(photoIds: string[], pattern: string, startSeq: number): Promise<PhotoDto[]> {
  return invoke<PhotoDto[]>("apply_batch_rename", { photoIds, pattern, startSeq });
}

// ---- Bibliothek: Stapel (Phase 9 Schritt 1) --------------------------------

export function createStack(name: string | undefined, photoIds: string[]): Promise<string> {
  return invoke<string>("create_stack", { name: name ?? null, photoIds });
}

export function deleteStack(stackId: string): Promise<void> {
  return invoke<void>("delete_stack", { stackId });
}

export function setStackCover(stackId: string, coverPhotoId: string): Promise<void> {
  return invoke<void>("set_stack_cover", { stackId, coverPhotoId });
}

export function listStacks(): Promise<StackDto[]> {
  return invoke<StackDto[]>("list_stacks");
}

/** Siehe `apx_catalog::Catalog::auto_stack_by_time`s Moduldoku. */
export function autoStackByTime(photoIds: string[], windowSeconds: number): Promise<string[]> {
  return invoke<string[]>("auto_stack_by_time", { photoIds, windowSeconds });
}

// ---- Bibliothek: erweiterbare Farbmarkierungen (Phase 9 Schritt 1) --------

export function listColorLabelDefinitions(): Promise<ColorLabelDefinitionDto[]> {
  return invoke<ColorLabelDefinitionDto[]>("list_color_label_definitions");
}

export function createColorLabelDefinition(name: string, displayName: string, hex: string): Promise<void> {
  return invoke<void>("create_color_label_definition", { name, displayName, hex });
}

export function deleteColorLabelDefinition(name: string): Promise<void> {
  return invoke<void>("delete_color_label_definition", { name });
}

// ---- Bibliothek: Perceptual-Hash-Duplikaterkennung (Phase 9 Schritt 1) -----

/** Siehe `apx-app`s `list_perceptual_duplicate_groups`-Command-Moduldoku
 * für die Vereinfachung (nur bereits generierte Miniaturansichten). */
export function listPerceptualDuplicateGroups(maxDistance: number): Promise<PhotoDto[][]> {
  return invoke<PhotoDto[][]>("list_perceptual_duplicate_groups", { maxDistance });
}

// ---- Bibliothek: Personenansicht (Phase 11 Schritt 5, siehe
// DECISIONS.md ADR-0038) -----------------------------------------------

/** Siehe `apx-app`s `list_people_groups`-Command-Moduldoku für die
 * Einschränkung (grobe Vorsortierung nach Blob-Anzahl/-Fläche, keine
 * echte Personen-Identifizierung). */
export function listPeopleGroups(): Promise<PhotoDto[][]> {
  return invoke<PhotoDto[][]>("list_people_groups");
}

// ---- Stil-Konsistenz-Check fürs Shooting (Phase 14 Schritt 5, siehe
// DECISIONS.md ADR-0041 Nachtrag V) ------------------------------------

export interface StylePhotoAnalysisDto {
  photo: PhotoDto;
  mean_l: number;
  mean_a: number;
  mean_b: number;
  distance_from_group: number;
  is_outlier: boolean;
  suggested_exposure_ev_delta: number;
  suggested_temp_shift_kelvin_delta: number;
  suggested_tint_shift_delta: number;
}

/** Siehe `apx-app`s `analyze_style_consistency`-Command-Moduldoku:
 * arbeitet wie `listPerceptualDuplicateGroups`/`listPeopleGroups` auf dem
 * bereits vorhandenen Thumbnail-Vorschau-Cache eines einzelnen Ordners
 * (des "Shootings"), keine erneute RAW-Dekodierung. */
export function analyzeStyleConsistency(folderId: string): Promise<StylePhotoAnalysisDto[]> {
  return invoke<StylePhotoAnalysisDto[]>("analyze_style_consistency", { folderId });
}

// ---- Farb-Harmonie-Rad (Phase 14 Schritt 7, siehe DECISIONS.md
// ADR-0041 Nachtrag VII) ------------------------------------------------

export interface PaletteColorDto {
  r: number;
  g: number;
  b: number;
  hue_degrees: number;
  chroma: number;
  lightness: number;
  percentage: number;
}

/** Siehe `apx-app`s `extract_color_palette`-Command-Moduldoku: arbeitet
 * wie `analyzeStyleConsistency`/`listPerceptualDuplicateGroups` auf dem
 * bereits vorhandenen Thumbnail-Vorschau-Cache, keine erneute RAW-
 * Dekodierung. */
export function extractColorPalette(photoId: string, k?: number): Promise<PaletteColorDto[]> {
  return invoke<PaletteColorDto[]>("extract_color_palette", { photoId, k });
}

// ---- Presets (ab Phase 5, siehe DECISIONS.md ADR-0031) --------------------

export function createPresetFolder(name: string, parentId: string | null): Promise<string> {
  return invoke<string>("create_preset_folder", { name, parentId });
}

export function renamePresetFolder(folderId: string, name: string): Promise<void> {
  return invoke<void>("rename_preset_folder", { folderId, name });
}

export function deletePresetFolder(folderId: string): Promise<void> {
  return invoke<void>("delete_preset_folder", { folderId });
}

export function listPresetFolders(): Promise<PresetFolderDto[]> {
  return invoke<PresetFolderDto[]>("list_preset_folders");
}

export function createPreset(
  folderId: string | null,
  name: string,
  tags: string[],
  conditionsJson: string,
  edlSubsetJson: string,
): Promise<CreatePresetResultDto> {
  return invoke<CreatePresetResultDto>("create_preset", { folderId, name, tags, conditionsJson, edlSubsetJson });
}

export function updatePresetMetadata(
  presetId: string,
  folderId: string | null,
  name: string,
  tags: string[],
  conditionsJson: string,
): Promise<void> {
  return invoke<void>("update_preset_metadata", { presetId, folderId, name, tags, conditionsJson });
}

export function setPresetFavorite(presetId: string, isFavorite: boolean): Promise<void> {
  return invoke<void>("set_preset_favorite", { presetId, isFavorite });
}

export function deletePreset(presetId: string): Promise<void> {
  return invoke<void>("delete_preset", { presetId });
}

export function listPresets(): Promise<PresetDto[]> {
  return invoke<PresetDto[]>("list_presets");
}

export function addPresetVersion(presetId: string, edlSubsetJson: string): Promise<string> {
  return invoke<string>("add_preset_version", { presetId, edlSubsetJson });
}

export function listPresetVersions(presetId: string): Promise<PresetVersionDto[]> {
  return invoke<PresetVersionDto[]>("list_preset_versions", { presetId });
}

export function latestPresetVersion(presetId: string): Promise<PresetVersionDto> {
  return invoke<PresetVersionDto>("latest_preset_version", { presetId });
}

/** Öffnet einen Speichern-Dialog und schreibt das Preset als `.apx`-Datei.
 * `null`, wenn der Dialog abgebrochen wurde. */
export function exportPresetToApxFile(presetId: string): Promise<string | null> {
  return invoke<string | null>("export_preset_to_apx_file", { presetId });
}

/** Adobe `.lrtemplate`-Export (Phase 11 Schritt 8, siehe `DECISIONS.md`
 * ADR-0038) — siehe `apx-app`s `export_preset_to_lrtemplate_file`-
 * Moduldoku für die abgedeckte Teilmenge (Basic ohne Weißabgleich + HSL)
 * und die Nur-Export-Einschränkung. `null`, wenn der Dialog abgebrochen
 * wurde. */
export function exportPresetToLrtemplateFile(presetId: string): Promise<string | null> {
  return invoke<string | null>("export_preset_to_lrtemplate_file", { presetId });
}

/** Öffnet einen Öffnen-Dialog und legt die gewählte `.apx`-Datei als neues
 * Preset an. `null`, wenn der Dialog abgebrochen wurde. */
export function importPresetFromApxFile(folderId: string | null): Promise<PresetDto | null> {
  return invoke<PresetDto | null>("import_preset_from_apx_file", { folderId });
}

// ---- Bibliothek: Suche/Filter (ab Phase 3) ---------------------------------

export function searchPhotos(query: string): Promise<PhotoDto[]> {
  return invoke<PhotoDto[]>("search_photos", { query });
}

export function filterPhotos(criteria: FilterCriteriaDto): Promise<PhotoDto[]> {
  return invoke<PhotoDto[]>("filter_photos", { criteria });
}

/** Kombiniert Volltextsuche (optional) und Attributfilter per UND — additiv
 * zu {@link searchPhotos}/{@link filterPhotos}, siehe `DECISIONS.md` ADR-0027. */
export function searchAndFilterPhotos(query: string | null, criteria: FilterCriteriaDto): Promise<PhotoDto[]> {
  return invoke<PhotoDto[]>("search_and_filter_photos", { query, criteria });
}

// ---- Bibliothek: Stapelverarbeitungs-Konsole (Phase 11 Schritt 9, siehe
// DECISIONS.md ADR-0038) -----------------------------------------------

/** Spiegelt `apx_catalog::BatchAction` — siehe `apx-app`s
 * `BatchActionDto`. */
export type BatchAction =
  | { kind: "SetRating"; rating: number }
  | { kind: "SetColorLabel"; color_label: string | null }
  | { kind: "AddKeyword"; name: string };

/** Fotos, die `criteria` treffen würden — schreibt nichts. */
export function previewBatchRule(criteria: FilterCriteriaDto): Promise<PhotoDto[]> {
  return invoke<PhotoDto[]>("preview_batch_rule", { criteria });
}

/** Wendet `action` auf alle `criteria`-treffenden Fotos an und
 * journalisiert jede tatsächliche Änderung — gibt die neue Stapel-ID
 * zurück (für {@link undoBatchOperation}). */
export function applyBatchRule(criteria: FilterCriteriaDto, action: BatchAction): Promise<string> {
  return invoke<string>("apply_batch_rule", { criteria, action });
}

/** Macht jede im Stapel `batchId` journalisierte Änderung einzeln
 * rückgängig. Gibt die Zahl tatsächlich rückgängig gemachter Änderungen
 * zurück. */
export function undoBatchOperation(batchId: string): Promise<number> {
  return invoke<number>("undo_batch_operation", { batchId });
}

// ---- Bibliothek: Duplikaterkennung (ab Phase 3, Schritt 8.2) ---------------

/** Gruppen von Fotos mit identischem Inhalt (exakter Hash-Vergleich), siehe
 * `DECISIONS.md` ADR-0027 — reine Anzeige, verhindert den Import selbst nicht. */
export function listDuplicatePhotoGroups(): Promise<PhotoDto[][]> {
  return invoke<PhotoDto[][]>("list_duplicate_photo_groups");
}

// ---- KI-Funktionen (Phase 7, siehe DECISIONS.md ADR-0033) ------------------

export interface AiMaskAlphaDto {
  kind: string;
  width: number;
  height: number;
  /** Base64-kodierte Ein-Kanal-`u8`-Alpha-Bitmap. */
  alpha_base64: string;
}

/** Die fünf KI-Masken (`apx_ai::segmentation`) — `clickX`/`clickY` (normierte
 * Bildkoordinaten) sind nur für `kind === "click_region"` Pflicht,
 * `tolerance` nur dafür relevant (Vorgabe serverseitig `0.15`). */
export function generateAiMask(
  photoId: string,
  kind: string,
  clickX?: number,
  clickY?: number,
  tolerance?: number,
): Promise<AiMaskAlphaDto> {
  return invoke<AiMaskAlphaDto>("generate_ai_mask", {
    photoId,
    kind,
    clickX: clickX ?? null,
    clickY: clickY ?? null,
    tolerance: tolerance ?? null,
  });
}

export interface RepairSourceSuggestionDto {
  x: number;
  y: number;
}

/** Auto-Quellenfindung (`apx_ai::repair_analysis::suggest_source_point`). */
export function suggestRepairSource(
  photoId: string,
  targetX: number,
  targetY: number,
  brushRadius: number,
): Promise<RepairSourceSuggestionDto> {
  return invoke<RepairSourceSuggestionDto>("suggest_repair_source", { photoId, targetX, targetY, brushRadius });
}

export interface SpotCandidateDto {
  x: number;
  y: number;
  radius: number;
  strength: number;
}

/** Sensorflecken-Visualisierung (`apx_ai::repair_analysis::detect_spots`). */
export function detectSensorSpots(photoId: string, sensitivity: number, maxSpots: number): Promise<SpotCandidateDto[]> {
  return invoke<SpotCandidateDto[]>("detect_sensor_spots", { photoId, sensitivity, maxSpots });
}

export interface AiSettingsDto {
  anthropic_api_key: string | null;
  /** `null`, solange der Nutzer den Download nicht bestätigt hat (Phase 13
   * Schritt 1, siehe `DECISIONS.md` ADR-0040). */
  inpainting_model_path: string | null;
  /** `null`, solange der Nutzer den Download nicht bestätigt hat (Phase 13
   * Schritt 8, siehe `DECISIONS.md` ADR-0040-Nachtrag VI). */
  people_landmark_model_path: string | null;
  people_encoder_model_path: string | null;
  /** `false`, wenn diese Build ohne das Cargo-Feature `people` kompiliert
   * wurde — `PeopleView.tsx` zeigt dann einen Hinweis statt der Download-/
   * Erkennungs-Aktionen. */
  people_feature_compiled: boolean;
  /** `null`, solange der Nutzer den Download nicht bestätigt hat (Phase 14
   * Schritt 8, siehe `DECISIONS.md` ADR-0041 Nachtrag VIII). */
  depth_model_path: string | null;
  /** Je Stil (`STYLE_TRANSFER_STYLES`-ID als Schlüssel, `lib/edl.ts`) der
   * lokale Pfad, sobald heruntergeladen (Phase 14 Schritt 9, siehe
   * `DECISIONS.md` ADR-0041 Nachtrag IX) — ein fehlender Schlüssel heißt
   * „dieser Stil noch nicht heruntergeladen". */
  style_transfer_model_paths: Record<string, string>;
  /** `null`, solange der Nutzer den Download nicht bestätigt hat (Phase 17
   * Schritt 5, siehe `DECISIONS.md` ADR-0045). */
  whisper_model_path: string | null;
  /** `false`, wenn diese Build ohne das Cargo-Feature `subtitles`
   * kompiliert wurde — `VideoTimelineDialog.tsx` zeigt dann einen Hinweis
   * statt der Untertitel-Aktionen. */
  subtitles_feature_compiled: boolean;
  /** `null`, solange der Nutzer den Download nicht bestätigt hat (Phase 17
   * Schritt 8, siehe `DECISIONS.md` ADR-0045). */
  selfie_segmentation_model_path: string | null;
}

export function getAiSettings(): Promise<AiSettingsDto> {
  return invoke<AiSettingsDto>("get_ai_settings");
}

/** `null`/leerer String löscht den hinterlegten Schlüssel. */
export function setAnthropicApiKey(apiKey: string | null): Promise<void> {
  return invoke<void>("set_anthropic_api_key", { apiKey: apiKey || null });
}

// ---- KI: Ausfüllen (LaMa-Inpainting, Phase 13 Schritt 1) -------------------

/** Lädt das ~208-MB-Modell herunter (Apache-2.0, `Carve/LaMa-ONNX`, siehe
 * `DECISIONS.md` ADR-0040) — löst erst nach ausdrücklicher Nutzerbestätigung
 * (Einstellungsdialog-Button). Liefert den lokalen Zielpfad zurück. */
export function downloadInpaintingModel(): Promise<string> {
  return invoke<string>("download_inpainting_model");
}

/** Entfernt nur den hinterlegten Pfad — löscht die heruntergeladene Datei
 * selbst nicht (der Nutzer kann sie manuell entfernen). */
export function clearInpaintingModelPath(): Promise<void> {
  return invoke<void>("clear_inpainting_model_path");
}

// ---- KI: Tiefenschärfe-Simulator "Virtuelle Blende" (Phase 14 Schritt 8,
// siehe DECISIONS.md ADR-0041 Nachtrag VIII) --------------------------------

/** Lädt das ~66-MB-Modell herunter (MIT, `isl-org/MiDaS` v2.1 small,
 * SHA-256-geprüft) — löst erst nach ausdrücklicher Nutzerbestätigung
 * (Einstellungsdialog-Button). Liefert den lokalen Zielpfad zurück. */
export function downloadDepthModel(): Promise<string> {
  return invoke<string>("download_depth_model");
}

/** Entfernt nur den hinterlegten Pfad — löscht die heruntergeladene Datei
 * selbst nicht (der Nutzer kann sie manuell entfernen). */
export function clearDepthModelPath(): Promise<void> {
  return invoke<void>("clear_depth_model_path");
}

export interface DepthMapDto {
  bitmap_width: number;
  bitmap_height: number;
  /** Base64-kodiertes Graustufen-`u8`-Ergebnis, näher = heller. */
  depth_base64: string;
}

/** Führt echte monokulare Tiefenschätzung (MiDaS v2.1 small) für ein Foto
 * aus — braucht ein zuvor heruntergeladenes Modell (siehe
 * [`downloadDepthModel`]), scheitert sonst mit einer klaren
 * Fehlermeldung. Das Ergebnis wird unverändert in
 * `EdlPayload.virtual_aperture.depth_map` abgelegt. */
export function estimatePhotoDepth(photoId: string): Promise<DepthMapDto> {
  return invoke<DepthMapDto>("estimate_photo_depth", { photoId });
}

// ---- KI: Stiltransfer zwischen Fotos (Phase 14 Schritt 9, siehe
// DECISIONS.md ADR-0041 Nachtrag IX) -----------------------------------------

/** Lädt das ~6,7-MB-ONNX-Modell für genau einen Stil herunter (MIT,
 * `onnx/models` `fast_neural_style`, SHA-256-geprüft) — `style` ist eine
 * der `STYLE_TRANSFER_STYLES`-IDs (`lib/edl.ts`). Löst erst nach
 * ausdrücklicher Nutzerbestätigung. Liefert den lokalen Zielpfad zurück. */
export function downloadStyleTransferModel(style: string): Promise<string> {
  return invoke<string>("download_style_transfer_model", { style });
}

/** Entfernt nur den hinterlegten Pfad für `style` — löscht die
 * heruntergeladene Datei selbst nicht. */
export function clearStyleTransferModelPath(style: string): Promise<void> {
  return invoke<void>("clear_style_transfer_model_path", { style });
}

export interface StyleTransferPatchDto {
  bitmap_width: number;
  bitmap_height: number;
  /** Base64-kodiertes interleaved-RGB-`u8`-Ergebnis. */
  pixels_base64: string;
}

/** Führt echten Stiltransfer für `photoId` mit dem gewählten `style` aus
 * — braucht ein zuvor heruntergeladenes Modell für diesen Stil (siehe
 * [`downloadStyleTransferModel`]), scheitert sonst mit einer klaren
 * Fehlermeldung. Das Ergebnis wird unverändert in
 * `EdlPayload.style_transfer.patch` abgelegt. */
export function stylizePhoto(photoId: string, style: string): Promise<StyleTransferPatchDto> {
  return invoke<StyleTransferPatchDto>("stylize_photo", { photoId, style });
}

// ---- Himmelsaustausch (Phase 14 Schritt 10) --------------------------------

export interface SkyReplacePatchDto {
  bitmap_width: number;
  bitmap_height: number;
  pixels_base64: string;
}

export function replaceSky(photoId: string, skyImagePath: string): Promise<SkyReplacePatchDto> {
  return invoke<SkyReplacePatchDto>("replace_sky", { photoId, skyImagePath });
}

// ---- Automatisches Hautglätten (Phase 15 Schritt 5) -----------------------

export interface SkinSmoothingPatchDto {
  bitmap_width: number;
  bitmap_height: number;
  pixels_base64: string;
}

/** Erkennt Gesichter und glättet nur die Hautbereiche darin
 * (gesichtsbewusste Frequenztrennung) — kein Modell-Download nötig. Wirft
 * einen Fehler, wenn keine Gesichter erkannt wurden. */
export function smoothSkin(photoId: string): Promise<SkinSmoothingPatchDto> {
  return invoke<SkinSmoothingPatchDto>("smooth_skin", { photoId });
}

// ---- KI: Echte Personen-Wiedererkennung (Phase 13 Schritt 8) ---------------

export interface FaceDetectionDto {
  id: string;
  photo_id: string;
  person_id: string | null;
  rect_left: number;
  rect_top: number;
  rect_right: number;
  rect_bottom: number;
}

export interface PersonDto {
  id: string;
  name: string | null;
  cover_face_id: string | null;
}

/** Lädt beide gemeinfreien `dlib`-Modelldateien herunter (siehe
 * `DECISIONS.md` ADR-0040-Nachtrag VI) — löst erst nach ausdrücklicher
 * Nutzerbestätigung. */
export function downloadPeopleModels(): Promise<void> {
  return invoke<void>("download_people_models");
}

export function clearPeopleModelPaths(): Promise<void> {
  return invoke<void>("clear_people_model_paths");
}

/** Erkennt alle Gesichter in `photoId`s Vorschau, speichert sie (ersetzt
 * frühere Erkennungen desselben Fotos) und ordnet neue Gesichter
 * automatisch bereits benannten Personen zu, wenn ähnlich genug. */
export function detectFacesForPhoto(photoId: string): Promise<FaceDetectionDto[]> {
  return invoke<FaceDetectionDto[]>("detect_faces_for_photo", { photoId });
}

export function listFacesForPhoto(photoId: string): Promise<FaceDetectionDto[]> {
  return invoke<FaceDetectionDto[]>("list_faces_for_photo", { photoId });
}

export function listPeople(): Promise<PersonDto[]> {
  return invoke<PersonDto[]>("list_people");
}

export function listPhotosForPerson(personId: string): Promise<PhotoDto[]> {
  return invoke<PhotoDto[]>("list_photos_for_person", { personId });
}

export function createPerson(name: string | null): Promise<string> {
  return invoke<string>("create_person", { name });
}

export function renamePerson(personId: string, name: string | null): Promise<void> {
  return invoke<void>("rename_person", { personId, name });
}

export function deletePerson(personId: string): Promise<void> {
  return invoke<void>("delete_person", { personId });
}

/** `personId: null` legt eine neue, unbenannte Person an und ordnet das
 * Gesicht dieser zu — gibt die (ggf. neu angelegte) Personen-ID zurück. */
export function assignFaceToPerson(faceId: string, personId: string | null): Promise<string> {
  return invoke<string>("assign_face_to_person", { faceId, personId });
}

export function unassignFace(faceId: string): Promise<void> {
  return invoke<void>("unassign_face", { faceId });
}

export interface AiFillPatchDto {
  x: number;
  y: number;
  width: number;
  height: number;
  bitmap_width: number;
  bitmap_height: number;
  /** Base64-kodiertes interleaved-RGB-`u8`-Ergebnis. */
  pixels_base64: string;
}

/** Führt echte LaMa-Inferenz für ein normiertes Rechteck aus (`x`/`y`/
 * `width`/`height`, `0.0..=1.0`) — braucht ein zuvor heruntergeladenes
 * Modell (siehe [`downloadInpaintingModel`]), scheitert sonst mit einer
 * klaren Fehlermeldung. */
export function runAiInpaint(
  photoId: string,
  x: number,
  y: number,
  width: number,
  height: number,
): Promise<AiFillPatchDto> {
  return invoke<AiFillPatchDto>("run_ai_inpaint", { photoId, x, y, width, height });
}

// ---- Photoshop-Funktion: Content-Aware Move (Phase 15 Schritt 1) ----------

export interface ContentAwareMoveDto {
  fill: AiFillPatchDto;
  moved: CompositeLayerSourceDto;
  dest_scale: number;
}

/** Schneidet das normierte Rechteck (`x`/`y`/`width`/`height`,
 * `0.0..=1.0`) aus, füllt die Ausgangsstelle per LaMa-Inferenz und
 * liefert beides zurück — braucht dasselbe zuvor heruntergeladene
 * Modell wie [`runAiInpaint`]. */
export function contentAwareMove(
  photoId: string,
  x: number,
  y: number,
  width: number,
  height: number,
): Promise<ContentAwareMoveDto> {
  return invoke<ContentAwareMoveDto>("content_aware_move", { photoId, x, y, width, height });
}

// ---- KI: Leinwand-Erweiterung / Outpainting (Phase 14 Schritt 1) ----------

export interface CanvasExtensionPatchDto {
  margin_left: number;
  margin_top: number;
  margin_right: number;
  margin_bottom: number;
  bitmap_width: number;
  bitmap_height: number;
  /** Base64-kodiertes interleaved-RGB-`u8`-Ergebnis der gesamten
   * erweiterten Leinwand (Original + KI-erzeugter Rand). */
  pixels_base64: string;
}

/** Erweitert die Leinwand um `marginLeft`/`marginTop`/`marginRight`/
 * `marginBottom` (normierte Bruchteile der aktuellen Bildbreite/-höhe,
 * `0.0..=1.0`) und füllt den neuen Rand per LaMa-Inferenz — dasselbe
 * heruntergeladene Modell wie [`runAiInpaint`], braucht also denselben
 * vorherigen Download. */
export function runAiOutpaint(
  photoId: string,
  marginLeft: number,
  marginTop: number,
  marginRight: number,
  marginBottom: number,
): Promise<CanvasExtensionPatchDto> {
  return invoke<CanvasExtensionPatchDto>("run_ai_outpaint", {
    photoId,
    marginLeft,
    marginTop,
    marginRight,
    marginBottom,
  });
}

// ---- Inhaltssensitives Skalieren / Seam Carving (Phase 15 Schritt 4) -----

export interface ContentAwareScalePatchDto {
  width_fraction: number;
  height_fraction: number;
  bitmap_width: number;
  bitmap_height: number;
  /** Base64-kodiertes interleaved-RGB-`u8`-Ergebnis. */
  pixels_base64: string;
}

/** Berechnet das seam-carvte Ergebnis für `widthFraction`/
 * `heightFraction` (Bruchteile der aktuellen Bildbreite/-höhe) — kein
 * heruntergeladenes Modell nötig, klassischer Algorithmus
 * (`apx_ai::seam_carving`). */
export function contentAwareScale(photoId: string, widthFraction: number, heightFraction: number): Promise<ContentAwareScalePatchDto> {
  return invoke<ContentAwareScalePatchDto>("content_aware_scale", {
    photoId,
    widthFraction,
    heightFraction,
  });
}

// ---- Mehrfachbelichtung/Layer-Compositing (Phase 14 Schritt 3) ------------

export interface CompositeLayerSourceDto {
  bitmap_width: number;
  bitmap_height: number;
  /** Base64-kodiertes interleaved-RGB-`u8`-Ergebnis. */
  pixels_base64: string;
}

/** Löst genau eine der beiden Quellen zu einer fertigen RGB-Bitmap auf
 * (`photoId` **oder** `texturePath`, nie beide/keines) — für
 * `CompositeLayer::source`. */
export function prepareCompositeLayerSource(photoId: string | null, texturePath: string | null): Promise<CompositeLayerSourceDto> {
  return invoke<CompositeLayerSourceDto>("prepare_composite_layer_source", { photoId, texturePath });
}

// ---- UI-Einstellungen (Phase 10 Schritt 1) --------------------------------

/** `"birthday"` ist die Vorgabe dieser Fassung (siehe `DECISIONS.md`
 * ADR-0071); `"dark"`/`"light"` bleiben unverändert wählbar. */
export type Theme = "birthday" | "dark" | "light";

/** Siehe `lib/effects.ts` — dort steht auch, warum es diese Stufe gibt. */
export type EffectSetting = "auto" | "full" | "reduced" | "plain";

export interface UiSettingsDto {
  theme: Theme;
  accent_color: string | null;
  locale: string;
  ui_scale_percent: number;
  high_contrast: boolean;
  reduced_motion: boolean;
  onboarding_seen: boolean;
  /** UI-Sounds an/aus (Phase 19, siehe `DECISIONS.md` ADR-0047). */
  sound_enabled: boolean;
  /** Lautstärke der UI-Sounds, 0–100. */
  sound_volume_percent: number;
  /** `uisfx`-Klangwelt, siehe `lib/sound.ts`s `SOUND_PACKS`. */
  sound_pack: string;
  /** Geburtstags-Deko (Konfetti, Begrüßung) an/aus —
   * unabhängig vom Theme, siehe `DECISIONS.md` ADR-0071. */
  birthday_decorations: boolean;
  /** Aufwand der Oberflächen-Effekte, siehe `lib/effects.ts` und
   * `DECISIONS.md` ADR-0073. `"auto"` misst die echte Bildzeit auf dem
   * Gerät und stuft bei Bedarf herunter. */
  effect_level: EffectSetting;
}

/** Ergebnis der Leistungs-Diagnose (siehe `DECISIONS.md` ADR-0073 und
 * `crates/apx-app/src/diagnostics.rs`). */
export interface PerformanceReportDto {
  /** `true` = die laufende Binaerdatei ist ein Debug-Build. Meist die
   * Antwort auf „warum ist das so langsam". */
  debug_build: boolean;
  threads: number;
  bench_megapixels: number;
  develop_neutral_ms: number;
  develop_loaded_ms: number;
  megapixels_per_second: number;
  /** Dieselbe Entwicklung ueber den GPU-Pfad. `null` = der Pfad greift
   * nicht und das Rendern faellt auf die CPU zurueck (ADR-0074). */
  develop_gpu_ms: number | null;
  /** Warum der GPU-Pfad nicht greift, falls er es nicht tut. */
  gpu_fallback_reason: string | null;
}

/** Misst die Bildberechnung auf diesem Geraet. Dauert bewusst mehrere
 * Sekunden — das ist echte Rechenarbeit, kein Schaetzwert. */
export function runPerformanceBenchmark(): Promise<PerformanceReportDto> {
  return invoke<PerformanceReportDto>("run_performance_benchmark");
}

export function getUiSettings(): Promise<UiSettingsDto> {
  return invoke<UiSettingsDto>("get_ui_settings");
}

export function setUiSettings(settings: UiSettingsDto): Promise<void> {
  return invoke<void>("set_ui_settings", { settings });
}

// ---- Beobachteter Ordner / Auto-Import (Phase 12 Schritt 7) ---------------

export interface WatchedFolderSettingsDto {
  path: string | null;
  enabled: boolean;
  poll_seconds: number;
}

export function getWatchedFolderSettings(): Promise<WatchedFolderSettingsDto> {
  return invoke<WatchedFolderSettingsDto>("get_watched_folder_settings");
}

export function setWatchedFolderSettings(settings: WatchedFolderSettingsDto): Promise<void> {
  return invoke<void>("set_watched_folder_settings", { settings });
}

// ---- Karte: CARTO-API-Schlüssel (Foto-Globus, Phase 15/ADR-0044) ---------

export interface MapSettingsDto {
  carto_api_key: string | null;
}

export function getMapSettings(): Promise<MapSettingsDto> {
  return invoke<MapSettingsDto>("get_map_settings");
}

export function setMapSettings(settings: MapSettingsDto): Promise<void> {
  return invoke<void>("set_map_settings", { settings });
}

/** LLM-Modus des Preset-Generators — liefert die EDL-Teilmenge als
 * JSON-String (`lib/presets.ts::parseEdlSubset`). Braucht einen
 * hinterlegten Anthropic-API-Schlüssel. */
export function generatePresetFromLlm(description: string): Promise<string> {
  return invoke<string>("generate_preset_from_llm", { description });
}

/** **Manueller LLM-Modus ohne API-Schlüssel:** liefert einen fertigen
 * Prompt-Text (System-Prompt + `description`) zum Einfügen in die
 * Claude-App (claude.ai) — kein Netzwerk-Aufruf, keine Einstellungen
 * nötig. Die Antwort von dort kommt über {@link importPresetJson}
 * zurück. */
export function buildPresetPromptText(description: string): Promise<string> {
  return invoke<string>("build_preset_prompt_text", { description });
}

/** Validiert ein von Hand eingefügtes JSON-Ergebnis (aus der Claude-App
 * kopiert, siehe {@link buildPresetPromptText}) serverseitig, ohne
 * selbst einen API-Aufruf zu machen — liefert es normalisiert als
 * JSON-String zurück (dieselbe Form wie {@link generatePresetFromLlm}). */
export function importPresetJson(json: string): Promise<string> {
  return invoke<string>("import_preset_json", { json });
}

/** Referenzbild-Modus — öffnet einen Datei-Auswahldialog, `null` wenn
 * abgebrochen. Kein LLM, kein API-Schlüssel nötig. */
export function generatePresetFromReference(photoId: string): Promise<string | null> {
  return invoke<string | null>("generate_preset_from_reference", { photoId });
}

/** Variationen-Generator — `seed` reproduzierbar, liefert `count`
 * EDL-Teilmengen als JSON-Strings. */
export function generatePresetVariations(edlSubsetJson: string, count: number, seed: number): Promise<string[]> {
  return invoke<string[]>("generate_preset_variations", { edlSubsetJson, count, seed });
}

/** Preset aus Bearbeitung lernen — mittelt `sections` über den aktuell
 * committeten Bearbeitungsstand der genannten Fotos. */
export function learnPresetFromPhotos(photoIds: string[], sections: string[]): Promise<string> {
  return invoke<string>("learn_preset_from_photos", { photoIds, sections });
}

/** Auto-Tagging-Vorschläge (`apx_ai::tagging`) — schreibt nichts in den
 * Katalog, das Frontend übernimmt ausgewählte Vorschläge über
 * {@link addPhotoKeyword}. */
export function suggestTags(photoId: string): Promise<string[]> {
  return invoke<string[]>("suggest_tags", { photoId });
}

// ---- Export (Phase 8, siehe DECISIONS.md ADR-0034) -------------------------

export type ExportFormat = "jpeg" | "png" | "tiff" | "webp" | "avif" | "psd" | "jxl";

export type WatermarkPosition = "top_left" | "top_right" | "bottom_left" | "bottom_right" | "center";
export type IccProfileChoice = "srgb" | "adobe_rgb" | "pro_photo_rgb" | "display_p3" | "custom";

export interface ExportPhotoOptions {
  format: ExportFormat;
  quality?: number;
  bitDepth16?: boolean;
  maxEdge?: number;
  maxMegapixels?: number;
  maxFileSizeBytes?: number;
  sharpenAmount?: number;
  sharpenRadius?: number;
  filename?: string;
  /** Schritt 2: ICC-Farbmanagement, Wasserzeichen, Metadaten-Filter. */
  iccProfile?: IccProfileChoice;
  iccProfilePath?: string;
  watermarkText?: string;
  watermarkFontPath?: string;
  watermarkFontSize?: number;
  watermarkColor?: [number, number, number];
  watermarkImagePath?: string;
  watermarkPosition?: WatermarkPosition;
  watermarkOpacity?: number;
  watermarkMargin?: number;
  /** Relative Platzierung (Phase 33 F5) — gesetzt, gelten Größe und Rand
   * in Prozent der kürzeren Kante statt in Pixeln. Erst damit
   * funktioniert eine gespeicherte Vorlage über verschiedene
   * Exportgrößen hinweg. */
  watermarkSizePercent?: number;
  watermarkMarginPercent?: number;
  watermarkTile?: boolean;
  watermarkTileSpacingPercent?: number;
  watermarkRotationDegrees?: number;
  metadataMake?: string;
  metadataModel?: string;
  metadataDateTime?: string;
  metadataCopyright?: string;
  metadataArtist?: string;
}

export interface ExportOutcomeDto {
  path: string;
  width: number;
  height: number;
  byte_size: number;
}

/** Exportiert ein Foto mit seinem aktuellen Bearbeitungsstand nach
 * `destFolder` (siehe `apx_export::engine`) — rendert serverseitig über
 * denselben Pfad wie die Entwickeln-Vorschau. Läuft synchron/sofort; für
 * einen Stapelexport mehrerer Fotos mit Fortschritt/Pausieren siehe
 * {@link enqueueExportPhoto} (Schritt 2). */
export function exportPhoto(
  photoId: string,
  destFolder: string,
  options: ExportPhotoOptions,
): Promise<ExportOutcomeDto> {
  return invoke<ExportOutcomeDto>("export_photo", { photoId, destFolder, options });
}

// ---- Export-Warteschlange (Phase 8 Schritt 2) ------------------------------

export interface ExportQueueProgressDto {
  done: number;
  total: number;
  failed: number;
  paused: boolean;
}

/** Reiht einen Foto-Export in die Backend-Warteschlange ein, statt ihn
 * sofort auszuführen — gibt die Auftrags-ID zurück. */
export function enqueueExportPhoto(photoId: string, destFolder: string, options: ExportPhotoOptions): Promise<number> {
  return invoke<number>("enqueue_export_photo", { photoId, destFolder, options });
}

export function getExportQueueProgress(): Promise<ExportQueueProgressDto> {
  return invoke<ExportQueueProgressDto>("export_queue_progress");
}

export function pauseExportQueue(): Promise<void> {
  return invoke<void>("pause_export_queue");
}

export function resumeExportQueue(): Promise<void> {
  return invoke<void>("resume_export_queue");
}

export function cancelExportJob(jobId: number): Promise<boolean> {
  return invoke<boolean>("cancel_export_job", { jobId });
}

export function clearFinishedExportJobs(): Promise<void> {
  return invoke<void>("clear_finished_export_jobs");
}

/** Generischer Datei-Auswahldialog (ICC-Profil, Wasserzeichen-Schriftdatei/
 * -Bild) — gibt nur den gewählten Pfad zurück, `null` wenn abgebrochen. */
export function pickFilePath(filterName: string, extensions: string[]): Promise<string | null> {
  return invoke<string | null>("pick_file_path", { filterName, extensions });
}

/** Speichern-unter-Dialog (Drucken/Buch) — gibt den gewählten Zielpfad
 * zurück, `null` wenn abgebrochen. */
export function pickSaveFilePath(filterName: string, extensions: string[], defaultFileName: string): Promise<string | null> {
  return invoke<string | null>("pick_save_file_path", { filterName, extensions, defaultFileName });
}

// ---- Mehrere Kataloge + Katalog-Wartung (Phase 13 Schritt 6, siehe
// DECISIONS.md ADR-0040-Nachtrag IV) -----------------------------------

export interface CatalogInfoDto {
  path: string;
  file_size_bytes: number | null;
}

export function getActiveCatalogInfo(): Promise<CatalogInfoDto> {
  return invoke<CatalogInfoDto>("get_active_catalog_info");
}

export interface RecentCatalogDto {
  path: string;
  file_name: string;
  exists: boolean;
  is_current: boolean;
  file_size_bytes: number | null;
}

export function listRecentCatalogs(): Promise<RecentCatalogDto[]> {
  return invoke<RecentCatalogDto[]>("list_recent_catalogs");
}

/** Legt unter `path` einen neuen, leeren Katalog an und startet die App
 * neu, um ihn zu öffnen (kein Hot-Swap im laufenden Prozess, siehe
 * `apx-app::commands`s Moduldoku) — die Zusage kommt praktisch nie beim
 * Aufrufer an, da der Prozess kurz danach neu startet. */
export function createNewCatalog(path: string): Promise<void> {
  return invoke<void>("create_new_catalog", { path });
}

/** Wechselt per Neustart zu einem bestehenden Katalog unter `path`. */
export function switchActiveCatalog(path: string): Promise<void> {
  return invoke<void>("switch_active_catalog", { path });
}

/** `PRAGMA integrity_check` auf dem aktuell geöffneten Katalog — leere
 * Liste = keine Probleme gefunden. */
export function runCatalogIntegrityCheck(): Promise<string[]> {
  return invoke<string[]>("run_catalog_integrity_check");
}

/** `VACUUM` auf dem aktuell geöffneten Katalog. */
export function runCatalogOptimize(): Promise<void> {
  return invoke<void>("run_catalog_optimize");
}

/** Ergebnis von {@link rescanPhotoMetadata}. */
export interface MetadataRescanResultDto {
  scanned: number;
  updated: number;
  /** Fotos, die vorher kein Aufnahmedatum hatten und jetzt eins haben. */
  dates_added: number;
  unreadable: number;
  skipped: number;
}

/**
 * Liest die technischen (EXIF-)Metadaten bereits importierter Fotos neu
 * von der Platte ein — ohne `folderId` für den ganzen Katalog.
 *
 * Nötig, weil bis Phase 34 kein JPEG/PNG/TIFF ein Aufnahmedatum bekam
 * (siehe `DECISIONS.md` ADR-0068): der Import-Fix wirkt nur auf neue
 * Importe, dieser Befehl zieht den vorhandenen Bestand nach.
 */
export function rescanPhotoMetadata(folderId?: string): Promise<MetadataRescanResultDto> {
  return invoke<MetadataRescanResultDto>("rescan_photo_metadata", { folderId: folderId ?? null });
}

/** Sichert den aktuell geöffneten Katalog nach `destinationPath` (per
 * {@link pickSaveFilePath} ausgewählt). */
export function runCatalogBackup(destinationPath: string): Promise<void> {
  return invoke<void>("run_catalog_backup", { destinationPath });
}

// ---- Drucken (Phase 8 Schritt 3) -------------------------------------------

export type PrintLayoutKind = "single" | "contact_sheet" | "custom_grid" | "picture_package";
export type PrintFit = "contain" | "cover";
export type PicturePackageTemplate = "one_large_two_small" | "four_equal" | "eight_wallet";

export interface PrintLayoutOptions {
  layout: PrintLayoutKind;
  cols?: number;
  rows?: number;
  picturePackageTemplate?: PicturePackageTemplate;
  pageWidthIn: number;
  pageHeightIn: number;
  dpi: number;
  marginIn?: number;
  gapIn?: number;
  fit?: PrintFit;
  backgroundRgb?: [number, number, number];
  sharpenAmount?: number;
  sharpenRadius?: number;
  iccProfile?: IccProfileChoice;
  iccProfilePath?: string;
}

/** Rendert `photoIds` (eines je Layout-Zelle) auf eine gemeinsame
 * Druckseite und schreibt sie als JPEG nach `destPath` — wiederverwendet
 * dieselbe Export-Engine wie {@link exportPhoto} (siehe
 * `apx_export::print`s Moduldoku). Kein System-Druckdialog in dieser
 * Phase, siehe ADR-0034. */
export function printPhotos(photoIds: string[], destPath: string, options: PrintLayoutOptions): Promise<ExportOutcomeDto> {
  return invoke<ExportOutcomeDto>("print_photos", { photoIds, destPath, options });
}

// ---- Diashow (Phase 8 Schritt 4) -------------------------------------------
//
// Übergänge/Ken-Burns-Effekt/Intro-Outro-Screens/Musik-Synchronisation
// laufen für die Live-Wiedergabe komplett im Frontend (siehe
// `lib/slideshow.ts`, `SlideshowPlayer.tsx`) — diese Commands decken nur
// den optionalen Video-Export ab (`apx_export::video`, `DECISIONS.md`
// ADR-0034).

export type SlideshowTransition = "cut" | "cross_fade";

export interface SlideshowTitleCardOptions {
  text: string;
  seconds: number;
  backgroundRgb: [number, number, number];
  textColor: [number, number, number];
  /** Fehlt nur, wenn `text` leer ist (reine Farbfläche). */
  fontPath?: string;
  fontSize?: number;
}

export interface SlideshowVideoOptions {
  slideSeconds: number;
  kenBurns: boolean;
  transition: SlideshowTransition;
  transitionSeconds?: number;
  width: number;
  height: number;
  fps: number;
  intro?: SlideshowTitleCardOptions;
  outro?: SlideshowTitleCardOptions;
  /** Beliebiges von `ffmpeg` unterstütztes Audioformat. */
  musicPath?: string;
}

export interface SlideshowVideoOutcomeDto {
  path: string;
  frame_count: number;
  duration_seconds: number;
}

/** Ob ein aufrufbares System-`ffmpeg` gefunden wurde — steuert, ob der
 * Video-Export-Knopf im Diashow-Dialog aktiv ist. */
export function checkFfmpegAvailable(): Promise<boolean> {
  return invoke<boolean>("check_ffmpeg_available");
}

/** Rendert `photoIds` (mit ihrem aktuellen Bearbeitungsstand, wie
 * {@link exportPhoto}) zu einer Diashow und kodiert sie über ein System-
 * `ffmpeg` als MP4 nach `destPath`. */
export function exportSlideshowVideo(
  photoIds: string[],
  destPath: string,
  options: SlideshowVideoOptions,
): Promise<SlideshowVideoOutcomeDto> {
  return invoke<SlideshowVideoOutcomeDto>("export_slideshow_video", { photoIds, destPath, options });
}

// ---- Buch (Phase 8 Schritt 5) -----------------------------------------

export type BookPageTemplate = "full_bleed" | "two_side_by_side" | "grid_2x2" | "photo_with_caption";

export interface BookOptions {
  template: BookPageTemplate;
  pageWidthIn: number;
  pageHeightIn: number;
  dpi: number;
  marginIn?: number;
  fit?: "contain" | "cover";
  backgroundRgb?: [number, number, number];
  /** Name aus {@link PRINT_SHOP_PRESET_NAMES} — überschreibt dpi/backgroundRgb. */
  printShopPreset?: string;
  /** Titelseite voranstellen — braucht `fontPath`. */
  title?: string;
  /** Für Titelseite und `photo_with_caption`-Bildunterschriften (= Dateiname). */
  fontPath?: string;
}

export interface BookOutcomeDto {
  path: string;
  page_count: number;
  byte_size: number;
}

/** Namen der eingebauten Druckerei-Presets (`apx_export::book::PRINT_SHOP_PRESETS`). */
export const PRINT_SHOP_PRESET_NAMES = [
  "Digitaldruck (Standard, 300 dpi)",
  "Fotobuch (Premium, 400 dpi)",
  "Softcover (kein Beschnitt, 250 dpi)",
] as const;

/** Rendert `photoIds` (mit ihrem aktuellen Bearbeitungsstand, wie
 * {@link exportPhoto}) zu einem Fotobuch — automatische Befüllung gemäß
 * `options.template` — und schreibt es als mehrseitige PDF-Datei nach
 * `destPath`. */
export function exportBookPdf(photoIds: string[], destPath: string, options: BookOptions): Promise<BookOutcomeDto> {
  return invoke<BookOutcomeDto>("export_book_pdf", { photoIds, destPath, options });
}

// ---- Web (Phase 8 Schritt 6) -----------------------------------------

export type GalleryTheme = "light" | "dark" | "minimal";

export interface WebUploadOptions {
  /** `"ftp"`/`"sftp"`. */
  protocol: "ftp" | "sftp";
  host: string;
  port: number;
  username: string;
  password: string;
  remoteDir?: string;
}

export interface WebGalleryOptions {
  title: string;
  theme: GalleryTheme;
  maxEdge?: number;
  upload?: WebUploadOptions;
}

export interface WebGalleryOutcomeDto {
  dest_dir: string;
  photo_count: number;
  uploaded_count: number | null;
}

/** Rendert `photoIds` (mit ihrem aktuellen Bearbeitungsstand, wie
 * {@link exportPhoto}) zu einer statischen HTML-Galerie unter `destDir`
 * und lädt sie optional per FTP/SFTP hoch (`apx_export::web`). */
export function exportWebGallery(photoIds: string[], destDir: string, options: WebGalleryOptions): Promise<WebGalleryOutcomeDto> {
  return invoke<WebGalleryOutcomeDto>("export_web_gallery", { photoIds, destDir, options });
}

// ---- Karte (Phase 8 Schritt 7) -----------------------------------------
//
// GPS-Koordinaten selbst kommen über die normalen Foto-Listen-Aufrufe
// (`PhotoDto.gps_lat`/`gps_lon`, aus EXIF beim Import gelesen) — die
// folgenden Commands decken nur die Kartenansicht selbst ab.

/** Alle Fotos mit bekannten GPS-Koordinaten, ordnerübergreifend. */
export function listGeotaggedPhotos(): Promise<PhotoDto[]> {
  return invoke<PhotoDto[]>("list_geotagged_photos");
}

/** Vollständig offline Reverse-Geocoding (kein Netzwerkaufruf), siehe
 * `apx_export::map`s Moduldoku. */
export function reverseGeocodeLocation(lat: number, lon: number): Promise<GeocodedLocationDto> {
  return invoke<GeocodedLocationDto>("reverse_geocode_location", { lat, lon });
}

/** Liest und parst eine GPX-Datei (Pfad über {@link pickFilePath}) —
 * gibt alle Trackpunkte für die Reiserouten-Anzeige zurück. */
export function importGpxTrack(path: string): Promise<GpxTrackPointDto[]> {
  return invoke<GpxTrackPointDto[]>("import_gpx_track", { path });
}

// ---- Geotagging aus einem GPX-Track (Phase 34 F4) --------------------------

/** Ein Foto und die aus dem Track ermittelte Position. */
export interface GpxMatchDto {
  photo_id: string;
  filename: string;
  captured_at: string | null;
  lat: number | null;
  lon: number | null;
  /** Warum es keinen Treffer gab — `null` bei Erfolg. */
  reason: string | null;
  /** Hatte das Foto schon eine Position? Die würde überschrieben. */
  had_position: boolean;
}

/**
 * Ordnet Fotos einem GPX-Track zu, ohne etwas zu schreiben.
 *
 * `offsetSeconds` wird auf die Aufnahmezeit addiert und gleicht damit
 * eine falsch gehende Kamerauhr aus — bei Zeitzonen der Normalfall,
 * nicht der Randfall.
 */
export function previewGpxGeotag(
  gpxPath: string,
  photoIds: string[],
  offsetSeconds: number,
  toleranceSeconds: number,
): Promise<GpxMatchDto[]> {
  return invoke<GpxMatchDto[]>("preview_gpx_geotag", {
    gpxPath,
    photoIds,
    offsetSeconds,
    toleranceSeconds,
  });
}

/** Schreibt genau die Positionen, die die Vorschau gezeigt hat. */
export function applyGpxGeotag(
  positions: { photo_id: string; lat: number; lon: number }[],
): Promise<number> {
  return invoke<number>("apply_gpx_geotag", { positions });
}

/** Setzt oder löscht (beide `null`) die GPS-Koordinaten eines Fotos von
 * Hand — z. B. per Klick auf die Kartenansicht platziert. */
export function setPhotoGps(photoId: string, lat: number | null, lon: number | null): Promise<void> {
  return invoke<void>("set_photo_gps", { photoId, lat, lon });
}

// ---- Vorlagen (Phase 8 Schritt 8) --------------------------------------
//
// Eine generische Vorlage — `kind` ist eine der Zeichenketten "export"/
// "print"/"book"/"slideshow"/"web"/"workflow", `payload_json` das
// jeweilige `*Options`-DTO als JSON (für Export-/Layout-Vorlagen)
// beziehungsweise `{ presetId, exportOptions }` (für Workflow-Vorlagen,
// siehe {@link WorkflowTemplatePayload}).
export type TemplateKind = "export" | "print" | "book" | "slideshow" | "web" | "workflow" | "filter" | "rename" | "metadata" | "watermark";

export interface TemplateDto {
  id: string;
  kind: string;
  name: string;
  payload_json: string;
  created_at: string;
}

export interface WorkflowTemplatePayload {
  presetId: string;
  exportOptions: ExportPhotoOptions;
}

export function saveTemplate(kind: TemplateKind, name: string, payloadJson: string): Promise<string> {
  return invoke<string>("save_template", { kind, name, payloadJson });
}

export function listTemplates(kind: TemplateKind): Promise<TemplateDto[]> {
  return invoke<TemplateDto[]>("list_templates", { kind });
}

export function deleteTemplate(templateId: string): Promise<void> {
  return invoke<void>("delete_template", { templateId });
}

/** Öffnet einen Speichern-Dialog und schreibt die Vorlage als `.apxt`-Datei
 * — das lokale Dateiformat-„Marktplatz"-Format aus `PLAN.md` Schritt 8
 * (kein Online-Hosting). `null`, wenn der Dialog abgebrochen wurde. */
export function exportTemplateToFile(templateId: string): Promise<string | null> {
  return invoke<string | null>("export_template_to_file", { templateId });
}

/** Öffnet einen Öffnen-Dialog und legt die gewählte `.apxt`-Datei als neue
 * Vorlage an ("Installation" einer lokal geteilten Vorlage). `null`, wenn
 * der Dialog abgebrochen wurde. */
export function importTemplateFromFile(): Promise<TemplateDto | null> {
  return invoke<TemplateDto | null>("import_template_from_file");
}

/** Einzelnes Foto per ID — u. a. für das sekundäre Display, das als
 * eigenes Fenster keinen Zugriff auf den Store des Hauptfensters hat. */
export function getPhoto(photoId: string): Promise<PhotoDto> {
  return invoke<PhotoDto>("get_photo", { photoId });
}

// ---- Bibliothek: Statistik, Vorschau-Cache (ab Phase 9 Schritt 3, siehe
// DECISIONS.md ADR-0035) ------------------------------------------------

export interface CatalogStatisticsDto {
  total_photos: number;
  total_file_size: number;
  earliest_captured_at: string | null;
  latest_captured_at: string | null;
  rating_distribution: [number, number][];
  top_camera_models: [string, number][];
  top_lenses: [string, number][];
}

export function catalogStatistics(): Promise<CatalogStatisticsDto> {
  return invoke<CatalogStatisticsDto>("catalog_statistics");
}

/** Ein Balken einer Verteilung (Phase 32 F5). `missing` markiert den
 * Sammelbalken „keine Angabe" — kein Messwert, sondern die ehrliche
 * Lücke. */
export interface DistributionBucketDto {
  label: string;
  count: number;
  missing: boolean;
}

/** Ausrüstungs-/Belichtungs-Statistik (Phase 32 F5) — vollständige
 * Kamera-/Objektivlisten (nicht auf acht gekürzt wie
 * `CatalogStatisticsDto`) plus vier Verteilungen. */
export interface GearStatisticsDto {
  cameras: [string, number][];
  lenses: [string, number][];
  focal_lengths: DistributionBucketDto[];
  apertures: DistributionBucketDto[];
  isos: DistributionBucketDto[];
  shutters: DistributionBucketDto[];
  total: number;
}

export function gearStatistics(): Promise<GearStatisticsDto> {
  return invoke<GearStatisticsDto>("gear_statistics");
}

export interface PreviewCacheStatsDto {
  file_count: number;
  total_bytes: number;
}

export function previewCacheStats(): Promise<PreviewCacheStatsDto> {
  return invoke<PreviewCacheStatsDto>("preview_cache_stats");
}

/** Leert den Vorschau-Cache — Vorschauen werden bei Bedarf aus dem
 * Original neu generiert, kein Datenverlust. */
export function clearPreviewCache(): Promise<void> {
  return invoke<void>("clear_preview_cache");
}

/** Smart Previews (Phase 11 Schritt 4, siehe `DECISIONS.md` ADR-0038):
 * erzeugt je Foto eine feste, verkleinerte JPEG-Zwischendatei, die als
 * Fallback dient, wenn die Originaldatei später nicht erreichbar ist
 * (z. B. eine getrennte externe Festplatte) — ermöglicht eingeschränktes
 * Weiterarbeiten offline. Gibt die Zahl tatsächlich erzeugter Previews
 * zurück (überspringt Fotos, deren Original selbst schon nicht
 * erreichbar ist). */
export function generateSmartPreviews(photoIds: string[]): Promise<number> {
  return invoke<number>("generate_smart_previews", { photoIds });
}

// ---- Entwickeln: Entrauschung, Hochskalierung (ab Phase 9 Schritt 6, siehe
// DECISIONS.md ADR-0035) — klassische Algorithmen, keine echte
// Modellinferenz (dieselbe Ehrlichkeitslinie wie ADR-0033). -----------------

/** Entrauscht (kantenerhaltender Bilateral-Filter) und schreibt eine neue
 * PNG-Datei neben dem Original, gibt deren Pfad zurück. */
export function denoisePhoto(photoId: string, rangeSigma?: number): Promise<string> {
  return invoke<string>("denoise_photo", { photoId, rangeSigma: rangeSigma ?? null });
}

/** Skaliert auf das Doppelte hoch (kantengerichtete Interpolation) und
 * schreibt eine neue PNG-Datei neben dem Original, gibt deren Pfad
 * zurück. */
export function upscalePhoto(photoId: string): Promise<string> {
  return invoke<string>("upscale_photo", { photoId });
}

/** DNG-Konvertierung (Phase 11 Schritt 1) — schreibt eine „Linear DNG" aus
 * den unveränderten, kamera-nativen RAW-Daten neben das Original, gibt
 * deren Pfad zurück. */
export function convertPhotoToDng(photoId: string): Promise<string> {
  return invoke<string>("convert_photo_to_dng", { photoId });
}

// ---- Fortgeschrittenes: Fokus-/HDR-/Panorama-/Astro-Stacking (Phase 9
// Schritt 8, siehe DECISIONS.md ADR-0035 Punkt 2) — reine, deterministische
// Algorithmen in apx-stacking, keine externe Registrierungs-Bibliothek. ----

/** Ergebnis eines Stacking-Commands — spiegelt
 * `apx_app::commands::StackResultDto`. */
export interface StackResultDto {
  photo_id: string;
  stack_id: string;
  width: number;
  height: number;
}

/** Fokus-Stacking über bereits ausgerichtete Aufnahmen (Laplacian-
 * Schärfemaß, schärfste Quelle je Pixel). */
export function stackFocus(photoIds: string[]): Promise<StackResultDto> {
  return invoke<StackResultDto>("stack_focus", { photoIds });
}

/** HDR-Zusammenführung über eine Belichtungsreihe (jedes Foto braucht
 * eine EXIF-Belichtungszeit). */
export function stackHdr(photoIds: string[]): Promise<StackResultDto> {
  return invoke<StackResultDto>("stack_hdr", { photoIds });
}

/** Panorama-Zusammenführung — v1 nur Verschiebungs-Registrierung per
 * Phasenkorrelation (siehe `apx_stacking::panorama`s Moduldoku). */
export function stackPanorama(photoIds: string[]): Promise<StackResultDto> {
  return invoke<StackResultDto>("stack_panorama", { photoIds });
}

/** Astro-Stacking — Sigma-geclipptes Mittel über viele Kurzbelichtungen,
 * registriert per Phasenkorrelation. */
export function stackAstro(photoIds: string[], sigma?: number): Promise<StackResultDto> {
  return invoke<StackResultDto>("stack_astro", { photoIds, sigma: sigma ?? null });
}

// ---- Fortgeschrittenes: Skript-API (Rhai) + Plugin-System (Phase 9
// Schritt 9, siehe DECISIONS.md ADR-0035 Punkt 3) ---------------------------

/** Führt ein Rhai-Skript gegen den aktuellen Bearbeitungsstand aus
 * (schmale, primitiv-typisierte API — siehe `apx_script`s Moduldoku:
 * `edl.set_exposure(1.5)` statt ganze EDL-Structs) und committet das
 * Ergebnis. */
export function runDevelopScript(photoId: string, script: string): Promise<void> {
  return invoke<void>("run_develop_script", { photoId, script });
}

/** Lädt ein Plugin (`.so`/`.dylib`/`.dll`, ABI-Version wird hart geprüft)
 * und wendet dessen Custom-Effekt auf `photoId` an — schreibt eine neue
 * PNG-Datei neben dem Original, gibt deren Pfad zurück. */
export function runPluginCustomEffect(photoId: string, pluginPath: string, param: number): Promise<string> {
  return invoke<string>("run_plugin_custom_effect", { photoId, pluginPath, param });
}

// ---- Fortgeschrittenes: Kollaborationsmodus (Phase 9 Schritt 10, siehe
// DECISIONS.md ADR-0035 Punkt 4) ---------------------------------------------

export interface UnmatchedSharePhotoDto {
  filename: string;
  content_hash: string;
}

export interface ShareConflictDto {
  photo_id: string;
  filename: string;
  incoming_edl_json: string;
  prefer_incoming: boolean;
  local_edited_at: string;
  incoming_edited_at: string;
}

export interface ImportShareResultDto {
  name: string;
  unmatched: UnmatchedSharePhotoDto[];
  unchanged: string[];
  conflicts: ShareConflictDto[];
}

/** Öffnet einen Speichern-Dialog und schreibt die aktuellen Bearbeitungs-
 * stände von `photoIds` als `.apxs`-Datei (keine Pixel-Bytes, Matching über
 * `content_hash`). `null`, wenn der Dialog abgebrochen wurde. */
export function exportCatalogShare(photoIds: string[], name: string): Promise<string | null> {
  return invoke<string | null>("export_catalog_share", { photoIds, name });
}

/** Öffnet einen Öffnen-Dialog, liest eine `.apxs`-Datei und berechnet den
 * Abgleich gegen den lokalen Katalog — schreibt dabei nichts. `null`, wenn
 * der Dialog abgebrochen wurde. */
export function importCatalogShare(): Promise<ImportShareResultDto | null> {
  return invoke<ImportShareResultDto | null>("import_catalog_share", {});
}

/** Löst einen einzelnen Konflikt aus [`ImportShareResultDto.conflicts`]
 * auf: `"mine"` (nichts tun), `"theirs"` (importierten Stand committen)
 * oder `"virtual_copy"` (als neue virtuelle Kopie behalten). */
export function resolveShareConflict(
  photoId: string,
  incomingEdlJson: string,
  resolution: "mine" | "theirs" | "virtual_copy",
): Promise<void> {
  return invoke<void>("resolve_share_conflict", { photoId, incomingEdlJson, resolution });
}

// ---- Fortgeschrittenes: Tethered Shooting (Phase 9 Schritt 11, siehe
// DECISIONS.md ADR-0035 Punkt 5) ---------------------------------------------

export interface CameraInfoDto {
  model: string;
  port: string;
  /** true, wenn dieser Build ohne das `tethering`-Feature läuft (oder keine
   * echte Kamera gefunden wurde) — zeigt eine Simulation statt echter
   * Hardware. */
  simulated: boolean;
}

/** (Neu-)Verbindet zu einer Kamera und erkennt sie. `null`, wenn keine
 * gefunden wurde. */
export function tetherConnect(): Promise<CameraInfoDto | null> {
  return invoke<CameraInfoDto | null>("tether_connect", {});
}

/** Löst über die verbundene Kamera aus, lädt herunter und importiert über
 * den bestehenden Import-Pfad — optional mit einem benannten Import-Preset
 * (Phase 3/5). `null`, wenn die heruntergeladene Datei nicht neu war. */
export function tetherCapture(presetName?: string): Promise<PhotoDto | null> {
  return invoke<PhotoDto | null>("tether_capture", { presetName: presetName ?? null });
}

// ---- Direktimport von Speicherkarte/Kamera (Phase 13 Schritt 2) -----------

export interface RemovableVolumeDto {
  mount_point: string;
  name: string;
  /** `true`, wenn ein `DCIM`-Ordner gefunden wurde — das stärkere Signal
   * für „Speicherkarte" als `is_removable()` allein (siehe Backend-Doku). */
  has_dcim: boolean;
}

/** Reine Erkennungs-Bequemlichkeit — der Nutzer bestätigt weiterhin per
 * Klick, ersetzt keinen bestehenden Import-Weg. */
export function listRemovableVolumes(): Promise<RemovableVolumeDto[]> {
  return invoke<RemovableVolumeDto[]>("list_removable_volumes");
}

export interface CameraFileEntryDto {
  folder: string;
  name: string;
}

/** Listet bereits aufgenommene Dateien auf der über [`tetherConnect`]
 * verbundenen Kamera — im Unterschied zu [`tetherCapture`], das eine neue
 * Aufnahme auslöst. */
export function listCameraFiles(): Promise<CameraFileEntryDto[]> {
  return invoke<CameraFileEntryDto[]>("list_camera_files");
}

/** Lädt eine per [`listCameraFiles`] gefundene Datei herunter und
 * importiert sie über den bestehenden Import-Pfad — optional mit einem
 * benannten Import-Preset (Phase 3/5). */
export function importFromCamera(
  folder: string,
  name: string,
  presetName?: string,
): Promise<PhotoDto | null> {
  return invoke<PhotoDto | null>("import_from_camera", { folder, name, presetName: presetName ?? null });
}

// ---- Kreativ-Werkzeuge (Phase 27, siehe DECISIONS.md ADR-0057) -------------

export interface SubjectMaskDto {
  bitmapWidth: number;
  bitmapHeight: number;
  /** Base64-kodierte `0..=255`-Alphamaske (`255` = Motiv). */
  alphaBase64: string;
}

/** Trennt Motiv und Hintergrund für die Hintergrundbehandlung der
 * Kreativ-Stufe. Anders als Tiefenkarte/Stiltransfer braucht das **kein**
 * heruntergeladenes Modell — klassische Saliency, läuft sofort. */
export function segmentPhotoSubject(photoId: string): Promise<SubjectMaskDto> {
  return invoke<SubjectMaskDto>("segment_photo_subject", { photoId });
}

export interface ColorStatsDto {
  lMean: number;
  lStd: number;
  aMean: number;
  aStd: number;
  bMean: number;
  bStd: number;
}

/** Liest die Farbstatistik eines Referenzfotos für den Farbabgleich —
 * nur sechs Zahlen, kein zweites Bild im EDL. */
export function computeReferenceColorStats(photoId: string): Promise<ColorStatsDto> {
  return invoke<ColorStatsDto>("compute_reference_color_stats", { photoId });
}

// ---- Licht & Optik (Phase 28, siehe `DECISIONS.md` ADR-0058) --------------

/** Trennt Himmel und Boden für „Himmel dramatisieren". Dieselbe Hülle
 * wie `segmentPhotoSubject` und ebenfalls **ohne** Modell-Download. */
export function segmentPhotoSky(photoId: string): Promise<SubjectMaskDto> {
  return invoke<SubjectMaskDto>("segment_photo_sky", { photoId });
}

export interface ToneStatsDto {
  /** 10 %, 20 %, …, 90 % der Luminanzverteilung. */
  deciles: number[];
}

/** Liest die Tonwertverteilung eines Referenzfotos für den
 * Tonwert-Angleich — neun Zahlen, kein zweites Bild im EDL. */
export function computeReferenceToneStats(photoId: string): Promise<ToneStatsDto> {
  return invoke<ToneStatsDto>("compute_reference_tone_stats", { photoId });
}

// ---- Papierkorb (Phase 33 F1) ----------------------------------------------

/** Warum ein Foto im Papierkorb liegt. Schlüssel statt Text, damit die
 * Beschriftung im Frontend bleibt — siehe `migrations/0014_trash.sql`. */
export type TrashReason = "manual" | "duplicate" | "blurry" | "missing";

export interface TrashEntryDto {
  photo: PhotoDto;
  /** RFC-3339. */
  deleted_at: string;
  reason: TrashReason;
}

export interface EmptyTrashResultDto {
  purged: number;
  /** Dateien, die nicht gelöscht werden konnten (Rechte, Laufwerk weg) —
   * der Katalogeintrag ist trotzdem weg. */
  failed_files: string[];
}

export function trashPhotos(photoIds: string[], reason: TrashReason): Promise<number> {
  return invoke<number>("trash_photos", { photoIds, reason });
}

export function restorePhotos(photoIds: string[]): Promise<number> {
  return invoke<number>("restore_photos", { photoIds });
}

export function listTrash(): Promise<TrashEntryDto[]> {
  return invoke<TrashEntryDto[]>("list_trash");
}

/** Leert den Papierkorb. Leeres `photoIds` = alles. */
export function emptyTrash(photoIds: string[], deleteFiles: boolean): Promise<EmptyTrashResultDto> {
  return invoke<EmptyTrashResultDto>("empty_trash", { photoIds, deleteFiles });
}

// ---- Ordner-Abgleich (Phase 33 F2) -----------------------------------------

/** Was sich an einer Datei geändert hat. Schlüssel statt Text — die
 * Beschriftung bleibt im Frontend. */
export type SyncChange = "new" | "vanished" | "modified" | "returned";

export interface SyncEntryDto {
  filename: string;
  change: SyncChange;
  /** `null` bei neuen Dateien — die stehen noch in keinem Katalog. */
  photo_id: string | null;
}

export interface FolderSyncPlanDto {
  entries: SyncEntryDto[];
  new_count: number;
  vanished_count: number;
  modified_count: number;
  returned_count: number;
}

export interface FolderSyncResultDto {
  returned: number;
  handled_vanished: number;
  import_started: boolean;
}

export function previewFolderSync(folderId: string): Promise<FolderSyncPlanDto> {
  return invoke<FolderSyncPlanDto>("preview_folder_sync", { folderId });
}

export function applyFolderSync(
  folderId: string,
  importNew: boolean,
  trashVanished: boolean,
): Promise<FolderSyncResultDto> {
  return invoke<FolderSyncResultDto>("apply_folder_sync", { folderId, importNew, trashVanished });
}

// ---- Vorschauen vorbereiten (Phase 34 F10) ---------------------------------

export interface PreviewWarmPlanDto {
  pending: number;
  already: number;
}

export interface PreviewWarmProgressEvent {
  done: number;
  total: number;
  current_file: string | null;
}

export interface PreviewWarmFinishedEvent {
  prepared: number;
  failed: number;
  cancelled: boolean;
}

export function previewWarmPlan(folderId: string | null, force: boolean): Promise<PreviewWarmPlanDto> {
  return invoke<PreviewWarmPlanDto>("preview_warm_plan", { folderId, force });
}

/** Gibt zurück, wie viele Fotos vorbereitet werden — der Fortschritt
 * kommt danach über `preview-warm:progress`/`:finished`. */
export function startPreviewWarm(folderId: string | null, force: boolean): Promise<number> {
  return invoke<number>("start_preview_warm", { folderId, force });
}

export function cancelPreviewWarm(): Promise<void> {
  return invoke<void>("cancel_preview_warm");
}

// ---- Duplikat-Assistent (Phase 34 F9) --------------------------------------

/** Welches Kriterium den Vorschlag entschieden hat. Schlüssel statt
 * Text — die Beschriftung bleibt im Frontend. */
export type KeeperReason =
  | "picked"
  | "higher_rating"
  | "has_edits"
  | "raw"
  | "higher_resolution"
  | "larger_file"
  | "indistinguishable";

export interface DuplicateCandidateDto {
  photo: PhotoDto;
  has_edits: boolean;
}

export interface DuplicateGroupDto {
  photos: DuplicateCandidateDto[];
  keeper_id: string;
  reason: KeeperReason;
}

export interface DuplicateCleanupPlanDto {
  groups: DuplicateGroupDto[];
  discard_count: number;
}

/** `"exact"` = byte-identisch, sonst ähnlich per Wahrnehmungs-Hash. */
export type DuplicateMode = "exact" | "similar";

export function planDuplicateCleanup(mode: DuplicateMode, maxDistance: number): Promise<DuplicateCleanupPlanDto> {
  return invoke<DuplicateCleanupPlanDto>("plan_duplicate_cleanup", { mode, maxDistance });
}

export function applyDuplicateCleanup(
  mode: DuplicateMode,
  maxDistance: number,
  discardIds: string[],
): Promise<number> {
  return invoke<number>("apply_duplicate_cleanup", { mode, maxDistance, discardIds });
}

// ---- Nach Aufnahmedatum einsortieren (Phase 34 F8) -------------------------

/** Was mit einem Foto passieren würde. Schlüssel statt Text, wie beim
 * Ordner-Abgleich — die Beschriftung bleibt im Frontend. */
export type DateSortOutcome = "move" | "already" | "no_date" | "collision";

export interface DateSortEntryDto {
  photo_id: string;
  filename: string;
  current_dir: string;
  /** Leer bei `no_date`. */
  target_dir: string;
  outcome: DateSortOutcome;
  /** Das Datum kam aus der Dateizeit, nicht aus EXIF. */
  used_mtime: boolean;
}

export interface DateSortPlanDto {
  entries: DateSortEntryDto[];
  move_count: number;
  already_count: number;
  no_date_count: number;
  collision_count: number;
}

export interface DateSortResultDto {
  moved: number;
  folders_created: number;
  failures: string[];
}

export interface DateSortOptions {
  /** `null` = der ganze Katalog; dann ist `root` Pflicht. */
  folderId: string | null;
  /** Zielwurzel; leer = der gewählte Ordner selbst. */
  root: string | null;
  /** Ordnermuster, leer = `{year}/{year}-{month}-{day}`. */
  pattern: string | null;
  /** Fotos ohne EXIF-Datum nach der Dateizeit einsortieren. */
  useMtimeFallback: boolean;
}

export function previewDateSort(options: DateSortOptions): Promise<DateSortPlanDto> {
  return invoke<DateSortPlanDto>("preview_date_sort", { ...options });
}

export function applyDateSort(options: DateSortOptions): Promise<DateSortResultDto> {
  return invoke<DateSortResultDto>("apply_date_sort", { ...options });
}

// ---- Schärfe-Bewertung (Phase 33 F3) ---------------------------------------

export interface SharpnessResultDto {
  photo_id: string;
  filename: string;
  score: number;
  mean: number;
  /** `score` relativ zum besten Wert der Gruppe, 0..1. */
  relative: number;
  /** 1 = schärfste Aufnahme. */
  rank: number;
}

export function scorePhotoSharpness(photoIds: string[]): Promise<SharpnessResultDto[]> {
  return invoke<SharpnessResultDto[]>("score_photo_sharpness", { photoIds });
}

// ---- Standardentwicklung je Kamera (Phase 34 F7) ---------------------------

export interface CameraDefaultDto {
  camera_model: string;
  edl_json: string;
}

export function listCameraDefaults(): Promise<CameraDefaultDto[]> {
  return invoke<CameraDefaultDto[]>("list_camera_defaults");
}

/**
 * Legt die Standardentwicklung für ein Kameramodell fest — neu
 * importierte Fotos dieser Kamera starten damit statt neutral.
 *
 * Das EDL wird im Backend geprüft, bevor es gespeichert wird: eine
 * kaputte Nutzlast fiele sonst erst beim nächsten Import auf, wo sie
 * stillschweigend übersprungen würde.
 */
export function setCameraDefault(cameraModel: string, edlJson: string): Promise<void> {
  return invoke<void>("set_camera_default", { cameraModel, edlJson });
}

export function deleteCameraDefault(cameraModel: string): Promise<void> {
  return invoke<void>("delete_camera_default", { cameraModel });
}

// ---- Katalog-Gesundheit (Phase 34 F5) --------------------------------------

/** Bezeichner der Kategorien — dieselben Zeichenketten wie
 * `apx-catalog`s `HealthKind::as_str`. */
export type CatalogHealthKind =
  | "missing"
  | "with_open_notes"
  | "without_capture_date"
  | "without_keywords"
  | "without_rating"
  | "without_position";

export interface CatalogHealthEntryDto {
  kind: CatalogHealthKind;
  count: number;
}

/** Zähler aller Kategorien, in der Dringlichkeitsreihenfolge des
 * Katalogs. */
export function catalogHealth(): Promise<CatalogHealthEntryDto[]> {
  return invoke<CatalogHealthEntryDto[]>("catalog_health");
}

/** Die Fotos einer Kategorie, höchstens `limit` Stück. */
export function listHealthPhotos(kind: CatalogHealthKind, limit: number): Promise<PhotoDto[]> {
  return invoke<PhotoDto[]>("list_health_photos", { kind, limit });
}

// ---- Belichtung angleichen (Phase 34 F2) -----------------------------------

/** Ein Zielfoto und die für den Abgleich nötige Belichtungskorrektur. */
export interface ExposureMatchDto {
  photo_id: string;
  filename: string;
  /** Um wie viele EV die Belichtung verschoben werden müsste. */
  delta_ev: number;
  /** `false` = keine Vorschau oder vollständig beschnitten; das Foto
   * wird dann nicht angefasst. */
  measurable: boolean;
}

/**
 * Misst, wie weit jedes Foto aus `photoIds` vom Referenzfoto abweicht
 * (siehe `DECISIONS.md` ADR-0070).
 *
 * Rust misst nur; geschrieben wird die Korrektur vom Store über den
 * bestehenden {@link applyDevelopEdit}-Weg, damit Validierung und
 * Verlaufseintrag durch genau eine Stelle laufen.
 */
export function measureExposureMatch(
  referencePhotoId: string,
  photoIds: string[],
): Promise<ExposureMatchDto[]> {
  return invoke<ExposureMatchDto[]>("measure_exposure_match", { referencePhotoId, photoIds });
}

// ---- Metadaten-Vorgaben (Phase 33 F4) --------------------------------------

/** Was mit den Stichwörtern der Vorgabe passiert. */
export type KeywordMode = "add" | "replace";

/** Eine Metadaten-Vorgabe. `null` in einem der vier IPTC-Felder heißt
 * „nicht Teil der Vorgabe" (bestehender Wert bleibt), `""` heißt
 * „leeren" — siehe `crates/apx-app/src/metadata_preset.rs`. Gespeichert
 * wird sie als `templates`-Eintrag der Art `"metadata"`. */
export interface MetadataPreset {
  title: string | null;
  caption: string | null;
  copyright: string | null;
  creator: string | null;
  custom: Record<string, string>;
  keywords: string[];
  keyword_mode: KeywordMode;
}

export interface MetadataPresetApplyResultDto {
  photos: number;
  keywords_set: number;
  keywords_removed: number;
}

export function applyMetadataPreset(
  photoIds: string[],
  preset: MetadataPreset,
): Promise<MetadataPresetApplyResultDto> {
  return invoke<MetadataPresetApplyResultDto>("apply_metadata_preset", {
    photoIds,
    presetJson: JSON.stringify(preset),
  });
}

// ---- Manuelle Reihenfolge in einer Sammlung (Phase 33 F8) ------------------

/** Verschiebt ein Foto innerhalb einer Sammlung an `targetIndex` —
 * gezählt in der Liste **vor** dem Verschieben, so wie das Ziehen es
 * liefert. Gibt die neue Reihenfolge als Foto-IDs zurück. */
export function reorderCollectionPhoto(
  collectionId: string,
  photoId: string,
  targetIndex: number,
): Promise<string[]> {
  return invoke<string[]>("reorder_collection_photo", { collectionId, photoId, targetIndex });
}

// ---- Ähnliche Fotos zu einem Referenzfoto (Phase 33 F9) -------------------

export interface SimilarPhotoDto {
  photo: PhotoDto;
  /** `0..1`, 1 = gleich. */
  similarity: number;
}

/** `colorWeight` mischt zwischen Motiv (0) und Farbe (1). */
export function findSimilarPhotos(
  photoId: string,
  colorWeight: number,
  minSimilarity: number,
  limit: number,
): Promise<SimilarPhotoDto[]> {
  return invoke<SimilarPhotoDto[]>("find_similar_photos", { photoId, colorWeight, minSimilarity, limit });
}
