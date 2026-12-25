/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** ArcGIS Location Platform key for satellite imagery (restrict it to the site's referrer). */
  readonly VITE_ARCGIS_KEY?: string;
  /** Tile URL template with {z}/{x}/{y}, overrides the ArcGIS one (local previews). */
  readonly VITE_SAT_TILES?: string;
  /** GoatCounter account name; visits are not counted without it. */
  readonly VITE_GOATCOUNTER?: string;
}
