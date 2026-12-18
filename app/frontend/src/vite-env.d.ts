/// <reference types="vite/client" />
interface ImportMetaEnv {
  /** Address of the API, for example https://example-api.vercel.app. Empty means the same address as the site. */
  readonly VITE_API_BASE_URL?: string;
}
