import type { AtlasTheme } from "./types"

export type Palette = {
  theme: AtlasTheme
  bg: string
  bgDeep: string
  text: string
  textMuted: string
  textFaint: string
  chemlib: string
  formalchem: string
  caveat: string
  upstream: string
  downstream: string
  edge: string
  crossEdge: string
  paper: string
  paperLink: string
  conjecture: string
  task: string
  pr: string
  selection: string
  orbit: string
  panelBg: string
  panelBorder: string
  galaxyNeutral: string
  sectors: Record<string, string>
  planetColors: string[]
}

const DARK: Palette = {
  theme: "dark",
  bg: "#0B1016",
  bgDeep: "#070B10",
  text: "#E9F1F3",
  textMuted: "#93A4AD",
  textFaint: "#5D6C74",
  chemlib: "#4FD1B5",
  formalchem: "#E5B869",
  caveat: "#F2B85A",
  upstream: "#63C7F5",
  downstream: "#F0B45A",
  edge: "#9AB6C4",
  crossEdge: "#9AA7FF",
  paper: "#CBB8FF",
  paperLink: "#CBB8FF",
  conjecture: "#E8B25E",
  task: "#5FE0A0",
  pr: "#FF8FC7",
  selection: "#FFFFFF",
  orbit: "#9AB6C4",
  panelBg: "rgba(12, 19, 27, 0.92)",
  panelBorder: "rgba(255, 255, 255, 0.16)",
  galaxyNeutral: "#7D8E9A",
  sectors: {
    foundations: "#2E8C82",
    physical: "#3A6EA8",
    subdisciplines: "#7B5EA7",
    applied: "#7A8F4A",
  },
  planetColors: ["#4FD1B5", "#E5B869", "#63C7F5", "#CBB8FF", "#5FE0A0", "#F2B85A", "#FF8FC7"],
}

const LIGHT: Palette = {
  theme: "light",
  bg: "#FAF9F5",
  bgDeep: "#F1EFE7",
  text: "#1D272B",
  textMuted: "#5E625B",
  textFaint: "#8B918C",
  chemlib: "#0E7C6B",
  formalchem: "#B57A1E",
  caveat: "#C98A1B",
  upstream: "#1F7FB8",
  downstream: "#C47E12",
  edge: "#6F7F89",
  crossEdge: "#5E6DB8",
  paper: "#7C63C9",
  paperLink: "#7C63C9",
  conjecture: "#B57A1E",
  task: "#1F9A63",
  pr: "#D64B92",
  selection: "#121417",
  orbit: "#6F7F89",
  panelBg: "rgba(250, 249, 245, 0.95)",
  panelBorder: "rgba(18, 20, 23, 0.18)",
  galaxyNeutral: "#7D8A8C",
  sectors: {
    foundations: "#2A8A7E",
    physical: "#3D72B0",
    subdisciplines: "#7A5CB0",
    applied: "#6E8A3C",
  },
  planetColors: ["#0E7C6B", "#B57A1E", "#1F7FB8", "#7C63C9", "#1F9A63", "#C98A1B", "#D64B92"],
}

export function getPalette(theme: AtlasTheme): Palette {
  return theme === "light" ? LIGHT : DARK
}

/** Convert a #rrggbb hex colour to rgba() with the given alpha. */
export function rgba(hex: string, alpha: number): string {
  const clean = hex.replace("#", "")
  const full =
    clean.length === 3
      ? clean
          .split("")
          .map((c) => c + c)
          .join("")
      : clean
  const r = parseInt(full.slice(0, 2), 16) || 0
  const g = parseInt(full.slice(2, 4), 16) || 0
  const b = parseInt(full.slice(4, 6), 16) || 0
  const a = Math.max(0, Math.min(1, alpha))
  return `rgba(${r}, ${g}, ${b}, ${a})`
}

export function repoColor(pal: Palette, repo: string): string {
  return repo === "chemlib" ? pal.chemlib : pal.formalchem
}

export function sectorColor(pal: Palette, sectorId: string): string {
  return pal.sectors[sectorId] ?? pal.galaxyNeutral
}
