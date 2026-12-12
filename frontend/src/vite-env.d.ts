/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** 'demo' runs the site on in-browser sample data instead of the server. */
  readonly VITE_API_MODE?: 'demo' | 'server';
  /** Map tile URL template, e.g. a commercial provider's; defaults to OpenStreetMap. */
  readonly VITE_MAP_TILES_URL?: string;
  /** Attribution HTML the tile provider requires. */
  readonly VITE_MAP_ATTRIBUTION?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
