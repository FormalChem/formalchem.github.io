import { defineConfig } from "vite"
import react from "@vitejs/plugin-react"
import tailwindcss from "@tailwindcss/vite"

const env = (globalThis as { process?: { env?: Record<string, string | undefined> } }).process?.env

function normalizeBasePath(raw?: string): string {
  const trimmed = raw?.trim()
  if (!trimmed || trimmed === "/") return "/"
  const stripped = trimmed.replace(/^\/+|\/+$/g, "")
  return stripped ? `/${stripped}/` : "/"
}

// Configurable base path for root organization Pages (/) and subpath project
// sites (/website/), defaulting to / for FormalChem/formalchem.github.io.
export default defineConfig({
  base: normalizeBasePath(env?.VITE_BASE_PATH),
  plugins: [react(), tailwindcss()],
  build: {
    outDir: "dist",
    target: "es2022",
  },
})
