import { defineConfig } from "astro/config"
import react from "@astrojs/react"

const env = globalThis.process?.env ?? {}

function normalizeBasePath(raw) {
  const trimmed = (raw ?? "").trim()
  if (!trimmed || trimmed === "/") return "/"
  const stripped = trimmed.replace(/^\/+|\/+$/g, "")
  return stripped ? `/${stripped}/` : "/"
}

// PORTAL_BASE_PATH and VITE_BASE_PATH are both accepted so existing Pages
// workflows and legacy subpath hosting keep working unchanged.
const base = normalizeBasePath(env.PORTAL_BASE_PATH || env.VITE_BASE_PATH)

export default defineConfig({
  site: "https://formalchem.github.io",
  base,
  output: "static",
  trailingSlash: "always",
  integrations: [react()],
  build: {
    format: "directory",
  },
})
