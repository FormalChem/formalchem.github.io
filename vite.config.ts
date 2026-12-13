import { defineConfig } from "vite"
import react from "@vitejs/plugin-react"
import tailwindcss from "@tailwindcss/vite"

const env = (globalThis as { process?: { env?: Record<string, string | undefined> } }).process?.env

function normalizeBasePath(raw?: string): string {
  const trimmed = raw?.trim()
  if (!trimmed) return "/website/"
  if (trimmed === "/") return "/"
  const stripped = trimmed.replace(/^\/+|\/+$/g, "")
  return stripped ? `/${stripped}/` : "/"
}

// Configurable base path for GitHub Pages project sites (/website/) and root
// organization sites (/), defaulting to /website/.
export default defineConfig({
  base: normalizeBasePath(env?.VITE_BASE_PATH),
  plugins: [react(), tailwindcss()],
  build: {
    outDir: "dist",
    target: "es2022",
  },
})
