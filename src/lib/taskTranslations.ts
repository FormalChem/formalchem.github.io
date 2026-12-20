import type { Lang } from "./types"

/* Complete Chinese renderings for the 35 open tasks (TASK-01 … TASK-35),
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
  "TASK-26": {
    title_zh: "AquaticAndPourbaix：补全碳酸交叉点与水窗口斜率的正性守卫，证明析氧电位高于析氢",
    summary_zh:
      "关闭 AquaticAndPourbaix 中因全除定义产生的适用边界：为 alpha_crossovers 的 K1、K2 添加正性守卫，约束 waterWindow_conv 与 waterWindow_width 中的 Nernst 斜率与正热尺度，并在明确的氧析出电位高于氢析出电位标准电位前提下证明 EO2 严格高于 EH2；保持既有公开声明可用并同步更新模型假设。",
    summary_en:
      "Add positivity guards to the carbonate crossover and water-window theorems and prove that the oxygen boundary lies strictly above hydrogen.",
  },
  "TASK-27": {
    title_zh: "BeerLambert：非负浓度反演桥接与非均匀衰减积分形式",
    summary_zh:
      "收窄或桥接多组分反演与最小二乘定理，使其覆盖非负浓度象限，同时保留无约束实向量结果；将 RadiativeAttenuation 的均匀薄层常微分方程推广为连续正系数下的非均匀衰减积分形式，并把均匀情形作为推论。",
    summary_en:
      "Bridge multicomponent inversion to the nonnegative concentration orthant and generalize attenuation to an inhomogeneous integral form.",
  },
  "TASK-28": {
    title_zh: "MultiPointFalsification：观测结构到证伪定理的桥接与冗余定义域清理",
    summary_zh:
      "把 TwoPointObservationAssumptions 与 MultiPointRealizable 桥接到现有证伪定理，使这些结构不再只是未连接的定义骨架；删除证明无关或与更强条件重复的定义域假设而不弱化结论，并把倒数坐标下的 Langmuir 定理与物理压强域关联起来。",
    summary_en:
      "Bridge the observation scaffolds to the falsification theorems, prune redundant domain hypotheses, and tie the reciprocal Langmuir theorem to the physical pressure domain.",
  },
  "TASK-29": {
    title_zh: "RadicalHalogenationSelectivity：消除零分母定义域缺口并收紧通道正性条件",
    summary_zh:
      "为目前仅依赖 Lean 全除定义才成立的指数与对数恒等式补充显式热尺度守卫，为暴露时间变量补充非零约束，并把产物比假设收紧为各组分正参考产率与位点、速率符号条件，同时保留全部物理单调性与界定理。",
    summary_en:
      "Add explicit thermal-scale and exposure-time guards to totalized-division identities and tighten product-ratio positivity hypotheses.",
  },
  "TASK-30": {
    title_zh: "HohenbergKohnAndHuckel：离散 Hohenberg–Kohn 定理提升至复 Hermitian 哈密顿量",
    summary_zh:
      "把有限格点实对称一粒子哈密顿量上的第一、第二 Hohenberg–Kohn 定理及其反例推广到复 Hermitian 情形，密度定义为 ρ i = ‖ψ i‖²；保留实数结论作为推论，并在有意义处延伸双位点严格单调性与单射性结果。",
    summary_en:
      "Generalize the finite-lattice Hohenberg–Kohn theorems to complex Hermitian Hamiltonians with the real-valued results retained as corollaries.",
  },
  "TASK-31": {
    title_zh: "QSSA：约化与完整质量作用方程组的显式 Gronwall 轨迹误差界",
    summary_zh:
      "将 QSSA 现有残差比较界扩展为轨迹误差定理：定义以 c = cQSS P s 闭合的约化系统，假设其解与完整质量作用系统的 IsMMTrajectory 共享初始底物浓度，证明 |s_full t - s_reduced t| 与 |c_full t - c_reduced t| 的 Gronwall 型显式常数界。",
    summary_en:
      "Lift the residual comparison bounds to an explicit Gronwall trajectory error bound between reduced and full mass-action solutions.",
  },
  "TASK-32": {
    title_zh: "IonSelectiveElectrodeSelectivity：不等价态 Nikolsky–Eisenman 相界推导",
    summary_zh:
      "将 IonExchangeEquilibrium 从等价二元离子交换推广到不等价态 z_i ≠ 0、z_j ≠ 0，在位点守恒 m_i + m_j = c_site 下推导指数为 z_i / z_j 的 Nikolsky–Eisenman 相界电位，证明分配与分数公式并把等价情形作为推论，同步更新模型假设。",
    summary_en:
      "Derive the unequal-valence Nikolsky–Eisenman phase boundary with exponent z_i / z_j and recover equal-valence exchange as a corollary.",
  },
  "TASK-33": {
    title_zh: "GeometryOptimization：一般 Morse 指标 k 驻点的谱刻画",
    summary_zh:
      "将指标为一的鞍点刻画推广到任意 Morse 指标 k 的驻点：证明余维 k 局部极小横截子空间存在且不存在余维 k - 1 的此类子空间，当且仅当 Hessian 恰有 k 个严格负特征值，并证明沿负、正特征空间的下降与上升邻域。",
    summary_en:
      "Characterize stationary points of arbitrary Morse index k through the Hessian spectrum and prove ready descent and ascent neighborhoods.",
  },
  "TASK-34": {
    title_zh: "BlochTheorem：d 维 Bravais 格 Born–von Karman Bloch 约化",
    summary_zh:
      "将一维 ZMod N Born–von Karman Bloch 约化推广到 d 维有限 Bravais 环面 (Fin d → ZMod (N i)) 与多指标动量，证明平移群、量子化 Bloch 相位、分解、周期算子纤维约化、谱并集与第一 Brillouin 区约化，并把一维结论作为推论。",
    summary_en:
      "Lift the 1D Born–von Karman Bloch reduction to a d-dimensional finite Bravais torus with multi-index momentum.",
  },
  "TASK-35": {
    title_zh: "OverpotentialDecomposition：浓度依赖电导率与多产物扩散耦合",
    summary_zh:
      "将集总一维输运结果推广到位置或浓度依赖电导率与多反应产物情形：用显式积分 ∫ x in 0..L, i / κ x 描述欧姆压降，并通过 Faraday 化学计量把多个产物的 Fick 边界层与界面电流耦合，恢复常数电导率与单产物情形作为推论。",
    summary_en:
      "Generalize the lumped transport results to an integral conductivity profile and multi-product diffusion coupled through Faraday stoichiometry.",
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
