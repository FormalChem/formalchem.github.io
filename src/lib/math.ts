import katex from "katex"

/* Build-time math rendering helpers. These functions run only in Astro
   frontmatter (server-side); the generated HTML is shipped statically so the
   browser never needs a math runtime. */

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;")
}

const KATEX_OPTIONS = {
  throwOnError: false,
  strict: "ignore" as const,
  trust: false,
}

export function renderDisplayMath(latex: string): string {
  return katex.renderToString(latex, {
    ...KATEX_OPTIONS,
    displayMode: true,
  })
}

export function renderInlineMath(latex: string): string {
  return katex.renderToString(latex, {
    ...KATEX_OPTIONS,
    displayMode: false,
  })
}

/**
 * Render a plain-text string with embedded `$$...$$` (display) and `$...$`
 * (inline) LaTeX segments. Every non-math character is HTML-escaped before it
 * reaches the output, so arbitrary text can be passed safely.
 */
export function renderRichMathText(text: string): string {
  if (!text) return ""
  let out = ""
  let i = 0
  const n = text.length
  while (i < n) {
    // Display math: $$ ... $$
    if (text.startsWith("$$", i)) {
      const end = text.indexOf("$$", i + 2)
      if (end !== -1 && end > i + 2) {
        out += renderDisplayMath(text.slice(i + 2, end))
        i = end + 2
        continue
      }
    }
    // Escaped dollar sign: \$ -> literal $
    if (text[i] === "\\" && text[i + 1] === "$") {
      out += "$"
      i += 2
      continue
    }
    // Inline math: $ ... $ on a single line
    if (text[i] === "$") {
      let j = i + 1
      let end = -1
      while (j < n) {
        if (text[j] === "\\") {
          j += 2
          continue
        }
        if (text[j] === "$") {
          end = j
          break
        }
        if (text[j] === "\n") break
        j += 1
      }
      if (end !== -1 && end > i + 1) {
        out += renderInlineMath(text.slice(i + 1, end))
        i = end + 1
        continue
      }
    }
    // Plain text chunk up to the next math delimiter.
    let next = i + 1
    while (next < n) {
      if (text[next] === "$") break
      if (text[next] === "\\" && text[next + 1] === "$") break
      next += 1
    }
    out += escapeHtml(text.slice(i, next))
    i = next
  }
  return out
}
