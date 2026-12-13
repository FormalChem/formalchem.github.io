import * as React from "react"
import { LangProvider, useLang } from "./components/LangContext"
import { Masthead } from "./sections/Masthead"
import { Hero } from "./sections/Hero"
import { Progress } from "./sections/Progress"
import { Examples } from "./sections/Examples"
import { Catalog, INITIAL_FILTERS, type Filters } from "./sections/Catalog"
import { Conjectures } from "./sections/Conjectures"
import { FullCatalog } from "./sections/FullCatalog"
import { Papers } from "./sections/Papers"
import { UseFromLean } from "./sections/UseFromLean"
import { Join } from "./sections/Join"
import { Rigor } from "./sections/Rigor"
import { Ecosystem } from "./sections/Ecosystem"
import { Faq } from "./sections/Faq"
import { Footer } from "./sections/Footer"

function Portal() {
  const { t } = useLang()
  // The catalog filters live here because the domain grid is a second way into
  // the same state: picking a tile is a filter change, not a separate view.
  const [filters, setFilters] = React.useState<Filters>(INITIAL_FILTERS)

  const pickDomain = (name: string) => {
    setFilters((f) => ({ ...f, group: "all", domain: name, page: 1 }))
    document.getElementById("catalog")?.scrollIntoView({ block: "start" })
  }

  return (
    <>
      <a className="skip" href="#main">
        {t("skip")}
      </a>

      <Masthead />

      <main id="main">
        <Hero />
        <Progress onPickDomain={pickDomain} />
        <Examples />
        <Catalog filters={filters} setFilters={setFilters} />
        <Conjectures />
        <FullCatalog />
        <Papers />
        <UseFromLean />
        <Join />
        <Rigor />
        <Ecosystem />
        <Faq />
      </main>

      <Footer />
    </>
  )
}

export default function App() {
  return (
    <LangProvider>
      <Portal />
    </LangProvider>
  )
}
