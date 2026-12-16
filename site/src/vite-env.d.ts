/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** ArcGIS Location Platform key for satellite imagery (restrict it to the site's referrer). */
  readonly VITE_ARCGIS_KEY?: string;
  /** Tile URL template with {z}/{x}/{y}, overrides the ArcGIS one (local previews). */
  readonly VITE_SAT_TILES?: string;
  /** Web Push public key (VAPID) for the race-week alert; its private half is a GitHub Actions secret. */
  readonly VITE_VAPID_PUBLIC_KEY?: string;
}
