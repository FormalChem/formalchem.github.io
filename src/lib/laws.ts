import type { Lang } from "./types"

/* Content for the home-page "law ↔ proof" showcase. Every entry id and
   declaration name below exists in src/data/site.json and in the pinned
   upstream sources (chemlib@v0.39.0 / FormalChem@v0.14.0 (c4c43db3)). */

export type ShowcaseLawCopy = {
  tabLabel: string
  formula: string
  whatProved: string[]
  premises: string[]
  boundary: string
  naturalSummary: string
  naturalPoints: { name: string; statement: string }[]
}

export type ShowcaseLaw = {
  id: string
  entryId: string
  declarations: string[]
  leanCode: string
  copy: Record<Lang, ShowcaseLawCopy>
}

export const SHOWCASE_LAWS: ShowcaseLaw[] = [
  {
    id: "arrhenius",
    entryId: "M4-W1-ArrheniusLaw",
    declarations: [
      "Chemlib.Kinetics.ArrheniusLaw.log_arrhenius",
      "Chemlib.Kinetics.ArrheniusLaw.arrhenius_strictMonoOn_of_pos",
      "Chemlib.Kinetics.ArrheniusLaw.activationEnergy_recovered",
    ],
    leanCode: `noncomputable def arrhenius (A Ea R T : ℝ) : ℝ := A * Real.exp (-(Ea / (R * T)))

theorem log_arrhenius {A Ea R T : ℝ} (hA : 0 < A) :
    Real.log (arrhenius A Ea R T) = Real.log A - Ea / (R * T)

theorem arrhenius_strictMonoOn_of_pos {A Ea R : ℝ} (hA : 0 < A) (hEa : 0 < Ea) (hR : 0 < R) :
    StrictMonoOn (arrhenius A Ea R) (Set.Ioi 0)

theorem activationEnergy_recovered {A Ea R T₁ T₂ : ℝ} (hA : 0 < A) (hR : 0 < R)
    (hT₁ : 0 < T₁) (hT₂ : 0 < T₂) (hne : T₁ ≠ T₂) :
    Ea = R * Real.log (arrhenius A Ea R T₁ / arrhenius A Ea R T₂) / (1 / T₂ - 1 / T₁)`,
    copy: {
      en: {
        tabLabel: "Arrhenius rate law",
        formula: "k(T) = A \\exp\\!\\left(-\\dfrac{E_a}{RT}\\right)",
        whatProved: [
          "For a positive prefactor $A$ and positive activation energy $E_a$, the rate constant $k(T)$ increases strictly with temperature on $T > 0$ and always stays below $A$.",
          "The logarithmic form recovers the activation energy $E_a$ from rate constants measured at two temperatures; curvature flips sign at the inflection temperature $T = E_a/(2R)$.",
        ],
        premises: [
          "Positive prefactor A > 0",
          "Constant activation energy Ea > 0",
          "Ideal gas constant R > 0",
          "Absolute temperature T > 0",
        ],
        boundary:
          "Fails when the reaction mechanism changes with temperature, when Ea itself depends on temperature, or when quantum tunnelling dominates at low T.",
        naturalSummary:
          "The module builds the Arrhenius rate constant from its exponential definition and proves its temperature monotonicity, curvature inflection, and two-temperature inversion.",
        naturalPoints: [
          {
            name: "log_arrhenius",
            statement: "log k(T) = log A − Ea / (R T)",
          },
          {
            name: "arrhenius_strictMonoOn_of_pos",
            statement: "k(T) is strictly increasing on T > 0 when A > 0, Ea > 0 and R > 0",
          },
          {
            name: "activationEnergy_recovered",
            statement: "Ea is recovered exactly from k at two distinct temperatures",
          },
        ],
      },
      zh: {
        tabLabel: "Arrhenius 速率定律",
        formula: "k(T) = A \\exp\\!\\left(-\\dfrac{E_a}{RT}\\right)",
        whatProved: [
          "对正指前因子 $A$ 与正活化能 $E_a$，速率常数 $k(T)$ 在 $T>0$ 上随温度严格递增，且始终小于 $A$。",
          "对数形式可由两个温度下的速率常数反演出活化能 $E_a$；曲率在拐点温度 $T = E_a/(2R)$ 两侧改变符号。",
        ],
        premises: [
          "正指前因子 A > 0",
          "活化能 Ea 为常数",
          "理想气体常数 R > 0",
          "绝对温度 T > 0",
        ],
        boundary:
          "当机理随温度改变、Ea 本身依赖温度，或低温下量子隧穿占主导时不再适用。",
        naturalSummary:
          "该模块从指数定义出发构造 Arrhenius 速率常数，并证明其温度单调性、曲率拐点与双温反演。",
        naturalPoints: [
          {
            name: "log_arrhenius",
            statement: "log k(T) = log A − Ea / (R T)",
          },
          {
            name: "arrhenius_strictMonoOn_of_pos",
            statement: "当 A > 0、Ea > 0、R > 0 时，k(T) 在 T > 0 上严格递增",
          },
          {
            name: "activationEnergy_recovered",
            statement: "由两个不同温度下的速率常数可精确反演 Ea",
          },
        ],
      },
    },
  },
  {
    id: "nernst",
    entryId: "M4-W1-NernstEquation",
    declarations: [
      "Chemlib.Electrochemistry.NernstEquation.nernst_eq_standard_add_log_inv",
      "Chemlib.Electrochemistry.NernstEquation.nernst_strictAntiOn",
      "Chemlib.Electrochemistry.NernstEquation.nernst_eq_gibbs",
    ],
    leanCode: `noncomputable def nernst (E0 R T n F Q : ℝ) : ℝ := E0 - (R * T / (n * F)) * Real.log Q

theorem nernst_eq_standard_add_log_inv {E0 R T n F Q : ℝ} (hQ : 0 < Q) :
    nernst E0 R T n F Q = E0 + (R * T / (n * F)) * Real.log (1 / Q)

theorem nernst_strictAntiOn {E0 R T n F : ℝ} (hRT : 0 < R * T) (hnF : 0 < n * F) :
    StrictAntiOn (nernst E0 R T n F) (Set.Ioi 0)

theorem nernst_eq_gibbs {dG0 R T n F Q : ℝ} :
    nernst (-(dG0 / (n * F))) R T n F Q = cellPotentialOfGibbs (dG0 + R * T * Real.log Q) n F`,
    copy: {
      en: {
        tabLabel: "Nernst equation",
        formula: "E = E^\\circ - \\dfrac{RT}{nF}\\ln Q",
        whatProved: [
          "For a positive reaction quotient $Q$, the Nernst potential $E$ decreases strictly as $Q$ grows and equals the standard potential $E^\\circ$ at unit activity ($Q = 1$).",
          "It links directly to the reaction Gibbs energy: $E = -\\Delta_r G/(nF)$ with $\\Delta_r G = \\Delta_r G^\\circ + RT\\ln Q$.",
        ],
        premises: [
          "Reversible cell at zero net current",
          "Isothermal conditions, T > 0",
          "n > 0 electrons transferred, Faraday constant F > 0",
          "Ideal-solution activities referenced to unit activity",
        ],
        boundary:
          "Excludes kinetic overpotentials, liquid-junction potentials, ohmic drop, and non-ideal activity coefficients.",
        naturalSummary:
          "The module derives the Nernst equation from an electrochemical balance, proves its monotonicity in the reaction quotient, and ties it to the Gibbs energy of reaction.",
        naturalPoints: [
          {
            name: "nernst_eq_standard_add_log_inv",
            statement: "E = E° + (R T / (n F)) ln(1/Q) for Q > 0",
          },
          {
            name: "nernst_strictAntiOn",
            statement: "E decreases strictly as the reaction quotient Q increases",
          },
          {
            name: "nernst_eq_gibbs",
            statement: "E = −ΔG / (n F) with ΔG = ΔG° + R T ln Q",
          },
        ],
      },
      zh: {
        tabLabel: "Nernst 电化学方程",
        formula: "E = E^\\circ - \\dfrac{RT}{nF}\\ln Q",
        whatProved: [
          "对正的反应商 $Q$，Nernst 电势 $E$ 随 $Q$ 增大严格递减，并在单位活度（$Q=1$）时等于标准电势 $E^\\circ$。",
          "它与反应 Gibbs 能直接相连：$E = -\\Delta_r G/(nF)$，其中 $\\Delta_r G = \\Delta_r G^\\circ + RT\\ln Q$。",
        ],
        premises: [
          "零净电流的可逆电池",
          "等温条件，温度 T > 0",
          "转移电子数 n > 0，Faraday 常数 F > 0",
          "以单位活度为参考的理想溶液活度",
        ],
        boundary:
          "不包含动力学过电位、液接电位、欧姆压降与非理想活度系数。",
        naturalSummary:
          "该模块从电化学平衡推出 Nernst 方程，证明其关于反应商的单调性，并建立与反应 Gibbs 能的联系。",
        naturalPoints: [
          {
            name: "nernst_eq_standard_add_log_inv",
            statement: "Q > 0 时，E = E° + (R T / (n F)) ln(1/Q)",
          },
          {
            name: "nernst_strictAntiOn",
            statement: "E 随反应商 Q 增大严格递减",
          },
          {
            name: "nernst_eq_gibbs",
            statement: "E = −ΔG / (n F)，其中 ΔG = ΔG° + R T ln Q",
          },
        ],
      },
    },
  },
  {
    id: "gibbs-helmholtz",
    entryId: "M5-W20-GibbsHelmholtz",
    declarations: [
      "Chemlib.Thermodynamics.GibbsHelmholtz.gibbs_div_temperature",
      "Chemlib.Thermodynamics.GibbsHelmholtz.van_t_hoff",
      "Chemlib.Thermodynamics.GibbsHelmholtz.gibbs_integrated",
    ],
    leanCode: `theorem gibbs_div_temperature (h : GibbsAt U q z) (hT : z.1 ≠ 0) :
    HasDerivAt (fun t => gibbs U q (t, z.2) / t) (-enthalpyTP U q z / z.1 ^ 2) z.1

theorem van_t_hoff (hp : GibbsAt Up qp z) (hr : GibbsAt Ur qr z)
    (hT : z.1 ≠ 0) {R : ℝ} (hR : R ≠ 0) {K : ℝ → Ioi (0 : ℝ)}
    (heq : ∀ᶠ t in 𝓝 z.1, gibbs Up qp (t, z.2) - gibbs Ur qr (t, z.2) =
      -R * t * Real.log (K t)) :
    HasDerivAt (fun t => Real.log (K t))
      ((enthalpyTP Up qp z - enthalpyTP Ur qr z) / (R * z.1 ^ 2)) z.1

theorem gibbs_integrated {a b P : ℝ} (h : ∀ t ∈ uIcc a b, GibbsAt U q (t, P))
    (hn : ∀ t ∈ uIcc a b, t ≠ 0) :
    gibbs U q (b, P) / b - gibbs U q (a, P) / a =
      -(∫ t in a..b, enthalpyTP U q (t, P) / t ^ 2)`,
    copy: {
      en: {
        tabLabel: "Gibbs–Helmholtz equation",
        formula: "\\left(\\dfrac{\\partial (G/T)}{\\partial T}\\right)_P = -\\dfrac{H}{T^2}",
        whatProved: [
          "At fixed pressure, differentiating $G/T$ with respect to temperature gives $-H/T^2$, where $H$ is the enthalpy of the state.",
          "Integrating the identity yields the finite-temperature Gibbs–Helmholtz relation and the differential van 't Hoff law for equilibrium constants.",
        ],
        premises: [
          "Fixed composition (single component or closed system)",
          "Differentiable Gibbs potential at the state",
          "Fixed-pressure slice of the potential",
          "Non-zero temperature T ≠ 0",
        ],
        boundary:
          "Local identities only: they do not assert global convexity or phase stability, and assume a single smooth branch of the potential.",
        naturalSummary:
          "The module derives the Gibbs–Helmholtz identity at fixed pressure from the Gibbs differential, then integrates it and recovers the differential van 't Hoff law.",
        naturalPoints: [
          {
            name: "gibbs_div_temperature",
            statement: "d(G/T)/dT = −H/T² at fixed pressure",
          },
          {
            name: "van_t_hoff",
            statement: "d(log K)/dT = ΔH / (R T²) for an equilibrium constant K",
          },
          {
            name: "gibbs_integrated",
            statement: "G(b)/b − G(a)/a = −∫ H(T)/T² dT on an interval avoiding zero",
          },
        ],
      },
      zh: {
        tabLabel: "Gibbs–Helmholtz 方程",
        formula: "\\left(\\dfrac{\\partial (G/T)}{\\partial T}\\right)_P = -\\dfrac{H}{T^2}",
        whatProved: [
          "在恒压条件下，对 $G/T$ 关于温度求导得到 $-H/T^2$，其中 $H$ 为该状态的焓。",
          "积分该恒等式可得有限温区间的 Gibbs–Helmholtz 关系，以及平衡常数的微分 van 't Hoff 定律。",
        ],
        premises: [
          "组成固定（单组分或封闭体系）",
          "该状态下 Gibbs 势可微",
          "沿恒压路径",
          "温度 T ≠ 0",
        ],
        boundary:
          "仅为局部恒等式：不断言全局凸性或相稳定性，并假设势函数在单一光滑分支上。",
        naturalSummary:
          "该模块从 Gibbs 微分出发，在恒压下推出 Gibbs–Helmholtz 恒等式，积分后进一步得到微分形式的 van 't Hoff 定律。",
        naturalPoints: [
          {
            name: "gibbs_div_temperature",
            statement: "恒压下 d(G/T)/dT = −H/T²",
          },
          {
            name: "van_t_hoff",
            statement: "平衡常数满足 d(log K)/dT = ΔH / (R T²)",
          },
          {
            name: "gibbs_integrated",
            statement: "在不含零点的区间上，G(b)/b − G(a)/a = −∫ H(T)/T² dT",
          },
        ],
      },
    },
  },
  {
    id: "langmuir",
    entryId: "M4-W1-LangmuirIsotherm",
    declarations: [
      "Chemlib.SurfaceAndCatalysis.LangmuirIsotherm.coverage_eq_of_site_balance",
      "Chemlib.SurfaceAndCatalysis.LangmuirIsotherm.coverage_strictConcaveOn",
      "Chemlib.SurfaceAndCatalysis.LangmuirIsotherm.lineweaverBurk_identifies_capacity",
    ],
    leanCode: `noncomputable def coverage (K p : ℝ) : ℝ := K * p / (1 + K * p)

theorem coverage_eq_of_site_balance {ka kd theta thetaV p : ℝ} (hkd : kd ≠ 0)
    (hsite : theta + thetaV = 1) (hbal : ka * p * thetaV = kd * theta) :
    theta = coverage (langmuirK ka kd) p

theorem coverage_strictConcaveOn {K : ℝ} (hK : 0 < K) :
    StrictConcaveOn ℝ (Set.Ioi 0) (coverage K)

theorem lineweaverBurk_identifies_capacity {nMax₁ K₁ nMax₂ K₂ : ℝ} (h₁ : 0 < nMax₁) (hK₁ : 0 < K₁)
    (h₂ : 0 < nMax₂) (hK₂ : 0 < K₂)
    (h : ∀ p : ℝ, 0 < p → adsorbedAmount nMax₁ K₁ p = adsorbedAmount nMax₂ K₂ p) :
    nMax₁ = nMax₂`,
    copy: {
      en: {
        tabLabel: "Langmuir isotherm",
        formula: "\\theta(P) = \\dfrac{KP}{1 + KP}",
        whatProved: [
          "Site balance and equal adsorption/desorption rates force the coverage $\\theta = KP/(1+KP)$, which is strictly increasing and strictly concave in pressure $P > 0$.",
          "The Lineweaver–Burk plot of $1/n$ against $1/P$ is a straight line whose intercept recovers the saturation capacity $n_{\\max}$; the adsorption ODE converges to the same equilibrium coverage.",
        ],
        premises: [
          "Homogeneous, non-interacting single-site adsorption",
          "Isothermal equilibrium, positive rate constants ka, kd",
          "Ideal-gas chemical potential",
          "Positive pressure p > 0 and capacity nMax > 0",
        ],
        boundary:
          "Excludes lateral interactions, multilayer uptake, surface heterogeneity, and dissociative adsorption.",
        naturalSummary:
          "The module derives the Langmuir coverage from site balance and rate balance, proves its shape properties, and shows how linearization recovers the saturation capacity.",
        naturalPoints: [
          {
            name: "coverage_eq_of_site_balance",
            statement: "site balance + rate balance ⇒ θ = K p / (1 + K p)",
          },
          {
            name: "coverage_strictConcaveOn",
            statement: "θ(p) is strictly concave on p > 0",
          },
          {
            name: "lineweaverBurk_identifies_capacity",
            statement: "the Lineweaver–Burk intercept identifies the capacity nMax",
          },
        ],
      },
      zh: {
        tabLabel: "Langmuir 表面吸附等温线",
        formula: "\\theta(P) = \\dfrac{KP}{1 + KP}",
        whatProved: [
          "位点守恒与吸附/脱附速率平衡推出覆盖度 $\\theta = KP/(1+KP)$，它在 $P>0$ 上关于压力严格递增且严格凹。",
          "Lineweaver–Burk 图（$1/n$ 对 $1/P$）是一条直线，其截距可复原饱和容量 $n_{\\max}$；相应的动力学 ODE 收敛到同一平衡覆盖度。",
        ],
        premises: [
          "均匀、无侧向相互作用的单一位点吸附",
          "等温平衡，正速率常数 ka、kd",
          "理想气体化学势",
          "正压力 p > 0 与正容量 nMax > 0",
        ],
        boundary:
          "不包含侧向相互作用、多层吸附、表面非均匀性与解离吸附。",
        naturalSummary:
          "该模块由位点守恒与速率平衡推出 Langmuir 覆盖度，证明其形状性质，并说明线性化如何复原饱和容量。",
        naturalPoints: [
          {
            name: "coverage_eq_of_site_balance",
            statement: "位点守恒 + 速率平衡 ⇒ θ = K p / (1 + K p)",
          },
          {
            name: "coverage_strictConcaveOn",
            statement: "θ(p) 在 p > 0 上严格凹",
          },
          {
            name: "lineweaverBurk_identifies_capacity",
            statement: "Lineweaver–Burk 截距唯一确定饱和容量 nMax",
          },
        ],
      },
    },
  },
  {
    id: "beer-lambert",
    entryId: "M3-BeerLambert",
    declarations: [
      "FormalChem.AnalyticalChemistry.BeerLambert.radiativeAttenuation_absorbance",
      "FormalChem.AnalyticalChemistry.BeerLambert.identifiable_tfae",
      "FormalChem.AnalyticalChemistry.BeerLambert.leftInvOLS_gauss_markov_optimal",
    ],
    leanCode: `def absorbance (l : ℝ) (E : Matrix W S ℝ) (c : S → ℝ) : W → ℝ :=
  (l • E) *ᵥ c

theorem radiativeAttenuation_absorbance {l : ℝ} (hl : 0 ≤ l) (E : Matrix W S ℝ)
    (c : S → ℝ) (I₀ : W → ℝ) (I : W → ℝ → ℝ) (h₀ : ∀ w, 0 < I₀ w)
    (h : ∀ w, RadiativeAttenuation ((E *ᵥ c) w) (I w) l ∧ I w 0 = I₀ w) :
    (∀ w, 0 < I w l) ∧ (fun w => Real.log (I₀ w / I w l)) = absorbance l E c

theorem identifiable_tfae {l : ℝ} (hl : 0 < l) (E : Matrix W S ℝ) :
    List.TFAE [Function.Injective (absorbance l E), Function.Injective E.mulVec,
      LinearMap.ker E.mulVecLin = ⊥, E.rank = Fintype.card S, (gramMatrix E).PosDef]

theorem leftInvOLS_gauss_markov_optimal {E : Matrix W S ℝ} {L : Matrix S W ℝ}
    (hL : L * E = 1) (v : S → ℝ) :
    v ⬝ᵥ ((leftInvOLS E * (leftInvOLS E)ᵀ) *ᵥ v) ≤ v ⬝ᵥ ((L * Lᵀ) *ᵥ v)`,
    copy: {
      en: {
        tabLabel: "Beer–Lambert law",
        formula: "A = \\varepsilon \\ell c",
        whatProved: [
          "Radiative attenuation through a homogeneous slab gives optical depth $A = \\ell\\,E\\,c$, and the multi-component concentration map is injective exactly when $E$ has full column rank.",
          "Among all linear unbiased estimators, the ordinary least-squares left inverse $L = (E^\\top E)^{-1}E^\\top$ minimizes the variance of every recovered concentration component (Gauss–Markov optimality).",
        ],
        premises: [
          "Constant attenuation coefficient per channel",
          "Additive multicomponent absorbance",
          "Homogeneous slab with positive path length l > 0",
          "No scattering, fluorescence, or nonlinear saturation",
        ],
        boundary:
          "The inverse problem ranges over all real concentration vectors rather than the nonnegative orthant; the attenuation ODE assumes only boundary-face continuity.",
        naturalSummary:
          "The module derives the multicomponent Beer–Lambert absorbance from radiative attenuation and proves identifiability and Gauss–Markov optimality of least-squares recovery.",
        naturalPoints: [
          {
            name: "radiativeAttenuation_absorbance",
            statement: "optical depth ln(I₀/I) = ℓ · E · c for a homogeneous slab",
          },
          {
            name: "identifiable_tfae",
            statement: "injectivity, full column rank of E, and positive definiteness of EᵀE are equivalent",
          },
          {
            name: "leftInvOLS_gauss_markov_optimal",
            statement: "the OLS left inverse minimizes the variance of recovered concentrations",
          },
        ],
      },
      zh: {
        tabLabel: "Beer–Lambert 多组分光谱定律",
        formula: "A = \\varepsilon \\ell c",
        whatProved: [
          "均匀介质平板中的辐射衰减给出光学深度 $A = \\ell\\,E\\,c$；多组分浓度映射单射，当且仅当 $E$ 列满秩。",
          "在所有线性无偏估计中，普通最小二乘左逆 $L = (E^\\top E)^{-1}E^\\top$ 使每个恢复浓度分量的方差最小（Gauss–Markov 最优性）。",
        ],
        premises: [
          "每通道衰减系数为常数",
          "多组分吸光度线性叠加",
          "均匀平板介质，光程 l > 0",
          "无散射、荧光或非线性饱和",
        ],
        boundary:
          "反问题在全体实浓度向量上讨论，而非仅非负象限；衰减 ODE 仅假设边界面的连续性。",
        naturalSummary:
          "该模块从辐射衰减推出多组分 Beer–Lambert 吸光度，并证明可辨识性与最小二乘复原的 Gauss–Markov 最优性。",
        naturalPoints: [
          {
            name: "radiativeAttenuation_absorbance",
            statement: "均匀平板的光学深度 ln(I₀/I) = ℓ · E · c",
          },
          {
            name: "identifiable_tfae",
            statement: "单射性、E 列满秩与 EᵀE 正定等价",
          },
          {
            name: "leftInvOLS_gauss_markov_optimal",
            statement: "OLS 左逆使恢复浓度的方差最小",
          },
        ],
      },
    },
  },
]
