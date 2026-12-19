import type { Lang } from "./types"

/* Complete Chinese renderings for the 25 open tasks (TASK-01 … TASK-25),
   plus concise one-line English summaries used on task cards. Client-safe:
   no site data import, so React islands may import it too. */

export type TaskTranslation = {
  title_zh: string
  summary_zh: string
  summary_en: string
}

export const TASK_TRANSLATIONS: Record<string, TaskTranslation> = {
  "TASK-01": {
    title_zh: "Kohn–Sham 方程：系综极小化、阻尼迭代与双位点 SCF 反例",
    summary_zh:
      "形式化有限基组下 Kohn–Sham 自洽方程的系综密度矩阵定义域与 Euler–Lagrange 极小化条件，并可延伸证明阻尼迭代下降性与双位点 SCF 反例。",
    summary_en:
      "Formalize the finite-basis ensemble density-matrix domain and Euler–Lagrange minimizer conditions for Kohn–Sham self-consistency, with an optional damped-iteration and two-site SCF counterexample follow-up.",
  },
  "TASK-02": {
    title_zh: "化学反应网络理论：弱可逆网络的持久性与全局吸引子引理",
    summary_zh:
      "形式化弱可逆反应网络的已知持久性判据（如临界虹吸排除或低维弱可逆持久性），并严格区分未解决的公开猜想，不引入公理。",
    summary_en:
      "Formalize a known persistence criterion for weakly reversible reaction networks, keeping open conjectures strictly separated and unaxiomatized.",
  },
  "TASK-03": {
    title_zh: "Onsager 倒易关系：微观细致平衡生成元与关联反转恒等式",
    summary_zh:
      "形式化满足扩展细致平衡的有限状态可逆 Markov 生成元，并证明平衡态时间关联函数的反转恒等式，复用已有热力学前提结构。",
    summary_en:
      "Formalize the finite-state reversible Markov generator with extended detailed balance and prove the equilibrium time-correlation reversal identity.",
  },
  "TASK-04": {
    title_zh: "模型假设文档：分析化学（配位滴定与氧化还原滴定）",
    summary_zh:
      "为 ComplexometricAndRedoxTitration 模块补全五点式 ModelAssumptions 文档段，说明结构字段、理想化、有效区间、失效模式与无关结果，不改动任何定理陈述。",
    summary_en:
      "Add the five-point ModelAssumptions section to the ComplexometricAndRedoxTitration module docstring without changing any theorem statement.",
  },
  "TASK-05": {
    title_zh: "模型假设文档：量子化学（耦合簇方法）",
    summary_zh:
      "为 CoupledCluster 模块补全五点式 ModelAssumptions 文档，覆盖两个假设结构并明确单位约定。",
    summary_en:
      "Add the five-point ModelAssumptions section to the CoupledCluster module docstring, covering both assumption structures and unit conventions.",
  },
  "TASK-06": {
    title_zh: "模型假设文档：统计力学（非平衡功）",
    summary_zh:
      "为 NonequilibriumWork 模块补全五点式 ModelAssumptions 文档，覆盖测度空间与有限状态两种变体。",
    summary_en:
      "Add the five-point ModelAssumptions section to the NonequilibriumWork module docstring, covering both measure-space and finite-state variants.",
  },
  "TASK-07": {
    title_zh: "模型假设文档：高分子与软物质（Flory 指数）",
    summary_zh:
      "为 FloryExponent 模块补全五点式 ModelAssumptions 文档，说明自回避行走、排除体积理想化与 Flory 指数的适用区间。",
    summary_en:
      "Document the self-avoiding walk and excluded-volume idealizations and the regime of the Flory exponent in the FloryExponent module.",
  },
  "TASK-08": {
    title_zh: "模型假设文档：表面与催化（BET 等温线）",
    summary_zh:
      "为 BETIsotherm 模块补全五点式 ModelAssumptions 文档，说明多层吸附理想化与低压适用窗口。",
    summary_en:
      "Document the multilayer adsorption idealizations and low-pressure applicability window in the BETIsotherm module.",
  },
  "TASK-09": {
    title_zh: "模型假设文档：生物化学（MWC 变构模型）",
    summary_zh:
      "为 AllostericMWCModel 模块补全五点式 ModelAssumptions 文档，说明协同变构假设、构象平衡区间与失效模式。",
    summary_en:
      "Document the concerted allosteric assumptions, conformational equilibrium regime, and failure modes in the AllostericMWCModel module.",
  },
  "TASK-10": {
    title_zh: "共享前提：将 VanDerWaals 迁移到 Chemlib GasConstant",
    summary_zh:
      "把 VanDerWaals 模块中的气体常数前提改为继承 Chemlib 的 GasConstant，保持所有公开定理名称与类型不变，并同步更新假设台账。",
    summary_en:
      "Migrate the gas-constant premise in VanDerWaals to inherit Chemlib GasConstant while preserving all public theorem names and types.",
  },
  "TASK-11": {
    title_zh: "共享前提：将 DonnanEquilibrium 迁移到 Chemlib ThermalState",
    summary_zh:
      "将 DonnanEquilibrium 迁移为继承 Chemlib 的 ThermalState 与共享常数记录，保持公开定理类型不变。",
    summary_en:
      "Migrate DonnanEquilibrium to inherit Chemlib ThermalState and shared constant records while preserving public theorem types.",
  },
  "TASK-12": {
    title_zh: "共享前提：将 CurtinHammettPrinciple 迁移到 Chemlib BoltzmannConstant",
    summary_zh:
      "用 Chemlib 的 BoltzmannConstant 替换 CurtinHammettPrinciple 中的局部 kB 前提，保持公开定理签名并更新假设台账。",
    summary_en:
      "Replace the local kB premise in CurtinHammettPrinciple with Chemlib BoltzmannConstant, preserving public theorem signatures.",
  },
  "TASK-13": {
    title_zh: "适用边界：VanDerWaals 理想气体极限的有限反例",
    summary_zh:
      "在 VanDerWaals 模块中给出显式有限数值反例，证明去掉稀薄气体或非相互作用前提后主理想气体结论失效，并附区间边界见证定理。",
    summary_en:
      "Add an explicit finite numerical counterexample showing that dropping the dilute-gas or non-interacting premise falsifies the ideal-gas conclusion.",
  },
  "TASK-14": {
    title_zh: "适用边界：朴素 SCF 的 Roothaan–Hall 不收敛见证",
    summary_zh:
      "在 RoothaanHall 模块中形式化双位点有限反例，说明去掉谱隙或弱耦合前提后朴素无阻尼 SCF 迭代可能振荡。",
    summary_en:
      "Formalize a two-site finite counterexample showing that naive undamped SCF iteration can oscillate without the spectral-gap or small-coupling premise.",
  },
  "TASK-15": {
    title_zh: "适用边界：BET 等温线低压窗口外的有限反例",
    summary_zh:
      "为 BETIsotherm 添加具体有限反例，说明超出低压窗口或去掉多层吸附假设后 BET 线性化失效。",
    summary_en:
      "Add a concrete finite counterexample showing that BET linearization fails outside its pressure window or without multilayer assumptions.",
  },
  "TASK-16": {
    title_zh: "实验证伪：van 't Hoff 吸附定律实例化",
    summary_zh:
      "在 ExperimentalFalsification 中为 van 't Hoff 吸附定律补全正向包络与证伪实例化，复用已有吸附定律定义，不硬编码外部数据集。",
    summary_en:
      "Add a forward-envelope and falsification instantiation of the van 't Hoff adsorption law without hardcoding external datasets.",
  },
  "TASK-17": {
    title_zh: "实验证伪：Clausius–Clapeyron 定律实例化",
    summary_zh:
      "为 Clausius–Clapeyron 蒸气压关系补全正向包络与证伪实例化，使用通用单调窗口定理。",
    summary_en:
      "Add a forward-envelope and falsification instantiation of the Clausius–Clapeyron vapor-pressure relation.",
  },
  "TASK-18": {
    title_zh: "实验证伪：Michaelis–Menten 饱和曲线实例化",
    summary_zh:
      "在 ExperimentalFalsification 中为 Michaelis–Menten 底物饱和曲线实例化 MonotoneWindow，并证明相应证伪定理。",
    summary_en:
      "Instantiate MonotoneWindow for Michaelis–Menten substrate saturation and prove the corresponding falsification theorem.",
  },
  "TASK-19": {
    title_zh: "实验证伪：Debye–Hückel 极限斜率实例化",
    summary_zh:
      "为 Debye–Hückel 极限定律补全正向包络与证伪实例化，并显式写明离子强度有效窗口。",
    summary_en:
      "Add a forward-envelope and falsification instantiation for the Debye–Hückel limiting law with an explicit ionic-strength validity window.",
  },
  "TASK-20": {
    title_zh: "实验证伪：BET 低压窗口实例化",
    summary_zh:
      "在 ExperimentalFalsification 中为 BET 低压窗口补全证伪实例化，复用 BETIsotherm 的覆盖度定义。",
    summary_en:
      "Add a BET low-pressure-window falsification instantiation reusing the coverage definitions in BETIsotherm.",
  },
  "TASK-21": {
    title_zh: "Mathlib 上游：准备 CauchyBinet.lean PR 草稿",
    summary_zh:
      "把 Cauchy–Binet 恒等式从本地模块提取为符合 Mathlib 约定的独立 PR 草稿，最小化导入且不改动本地公开签名。",
    summary_en:
      "Extract the Cauchy–Binet identity into a standalone Mathlib-ready draft with minimal imports, without changing local public signatures.",
  },
  "TASK-22": {
    title_zh: "Mathlib 上游：准备 HoffmanWielandt.lean PR 草稿",
    summary_zh:
      "把 Hoffman–Wielandt 双随机矩阵最大值定理及其重排推论提取为不依赖 WeylInequalities 的 Mathlib PR 草稿。",
    summary_en:
      "Extract HoffmanWielandt.doublyStochastic_maximum and its rearrangement corollary into a Mathlib-ready draft independent of WeylInequalities.",
  },
  "TASK-23": {
    title_zh: "Mathlib 上游：准备 Gershgorin.lean PR 草稿",
    summary_zh:
      "把 Gershgorin 特征值计数与严格对角占优正定性结果提取为 Mathlib PR 草稿，去掉区室动力学部分并显式写出正对角元。",
    summary_en:
      "Extract the Gershgorin eigenvalue-counting and strict diagonal dominance results into a Mathlib-ready draft.",
  },
  "TASK-24": {
    title_zh: "构建性能：降低 JahnTeller 的展开开销",
    summary_zh:
      "剖析并优化 JahnTeller 模块（当前最慢模块）的展开时间，用项证明替换慢策略，同时保持全部声明签名与公理配置不变。",
    summary_en:
      "Profile and reduce elaboration time in JahnTeller by replacing slow tactics with term proofs while keeping all signatures unchanged.",
  },
  "TASK-25": {
    title_zh: "构建性能：降低 StereoisomerCounting 的展开开销",
    summary_zh:
      "剖析并优化 StereoisomerCounting 模块（第二慢模块）的类型检查开销，重构证明项并保持全部声明签名不变。",
    summary_en:
      "Profile and reduce elaboration time in StereoisomerCounting by restructuring proof terms while keeping all signatures unchanged.",
  },
}

export function taskTitle(lang: Lang, task: { id: string; title: string }): string {
  if (lang === "zh") return TASK_TRANSLATIONS[task.id]?.title_zh ?? task.title
  return task.title
}

export function taskSummary(
  lang: Lang,
  task: { id: string; title: string },
): string {
  const tr = TASK_TRANSLATIONS[task.id]
  if (lang === "zh") return tr?.summary_zh ?? task.title
  return tr?.summary_en ?? task.title
}
