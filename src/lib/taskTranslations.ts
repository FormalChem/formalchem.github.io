import type { Lang } from "./types"

/* Complete Chinese renderings for the 11 open claimable tasks (TASK-36 …
   TASK-47; TASK-42 and TASK-43a are completed), plus concise one-line English
   summaries used on task cards. Client-safe: no site data import, so React
   islands may import it too. */

export type TaskTranslation = {
  title_zh: string
  summary_zh: string
  summary_en: string
}

export const TASK_TRANSLATIONS: Record<string, TaskTranslation> = {
  "TASK-36": {
    title_zh: "MolecularDynamics：超越谐振模型的影子能量误差界",
    summary_zh:
      "把分子动力学的全时能量界与正定影子哈密顿量从谐振模型推广到一般光滑势：在力 Jacobian 有界的凸邻域上构造每步变化 O(h³) 的修正哈密顿量，证明有限时间能量漂移界，并把谐振结果作为特例恢复。",
    summary_en:
      "Extend the all-time energy bound and positive shadow Hamiltonian from the harmonic model to a general smooth potential with bounded force Jacobian, constructing a modified Hamiltonian with O(h³) single-step variation and proving a finite-time energy-drift bound.",
  },
  "TASK-37": {
    title_zh: "GaussianIntegrals：归一化原始高斯函数与 T = 0 Boys 递推",
    summary_zh:
      "补齐高斯积分模块的两处适用边界：加入归一化笛卡尔原始高斯函数并证明重叠、动能与核吸引矩阵元与未归一化公式相差显式归一化因子；同时在不除以零的前提下处理分式 Boys 前向递推的 T = 0 情形，并证明对每个有定义的 m 都与 boys (m + 1) 0 一致。",
    summary_en:
      "Add normalized Cartesian primitive Gaussians and handle the T = 0 divided Boys recurrence without dividing by zero.",
  },
  "TASK-38": {
    title_zh: "ReactionQValueThreshold：精确相对论两体运动学",
    summary_zh:
      "在 ReactionQValueThreshold 模块中补充相对论两体处理（无质量末态产物）：在实验室系中守恒能量与动量，推导吸热反应的精确阈动能（含 m1 + m2 总质量因子），证明现有非相对论阈值在显式小速度假设下作为低能极限恢复，并记录精确与近似阈值的差异。",
    summary_en:
      "Add a relativistic two-body treatment with massless final products and derive the exact endothermic threshold kinetic energy including the m1 + m2 factor.",
  },
  "TASK-39": {
    title_zh: "NormalModesThermochemistry：线型分子 3N − 5 模式计数与转动配分函数",
    summary_zh:
      "把非线性 3N − 6 模式计数推广到线型分子：定义共线几何谓词，证明刚性运动子空间秩为 5 而非 6，从而内空间为 3N − 5 维并在相同加权 Hessian 假设下具有正频率简正模式基；补充线型转子转动谱与配分函数，并恢复非线性计数作为推论。",
    summary_en:
      "Extend the mode count to collinear (linear-molecule) geometries with a rank-5 rigid-motion subspace and add the linear-rotor rotational partition function.",
  },
  "TASK-40": {
    title_zh: "FloryRehnerSwelling：离子 Donnan 项对溶胀平衡的贡献",
    summary_zh:
      "把 Flory–Rehner 溶胀推广到带电网络：加入来自可动盐离子与固定网络电荷的 Donnan 离子渗透压项，复用 Electrochemistry/DonnanEquilibrium 中的理想 Donnan 平衡，定义量纲一致的剩余化学势，在显式单调性与可行性假设下证明正溶胀平衡的存在唯一性，并在固定电荷为零时恢复中性网络平衡。",
    summary_en:
      "Extend Flory–Rehner swelling to charged networks with a Donnan ionic osmotic pressure term reusing the existing ideal Donnan equilibria.",
  },
  "TASK-41": {
    title_zh: "ZimmDynamics：无预平均的有限珠簧流体力学矩阵",
    summary_zh:
      "将连续的预平均适用边界替换为有限珠簧模型：在 N 珠链上结合自阻力与对角外 Oseen 耦合构造显式对称迁移率矩阵，配以离散高斯连接刚度，证明对称性、正定性与齐次链的精确对角化或严格长时弛豫界，并把离散简正模式与既有连续模式公式对应起来。",
    summary_en:
      "Replace the continuum preaverage caveat with a finite bead-spring mobility matrix combining self drag and Oseen coupling.",
  },
  "TASK-43b": {
    title_zh: "FilmTheory：反应增强吸收（Hatta 数 / 增强因子）与非线性界面动力学",
    summary_zh:
      "扩展液膜理论，超越被动线性界面传质：定义 Hatta 数与增强因子（如停滞液膜中的一级不可逆反应）并证明慢反应（E → 1）与快反应渐近性；再把界面跳跃与非线性或微观界面动力学（如双向一级或 Hertz–Knudsen 型速率律）联系起来，并证明在小驱动力极限下恢复线性被动阻力 R。",
    summary_en:
      "Add Hatta-number reaction enhancement and nonlinear interfacial kinetics to FilmTheory, recovering the linear passive resistance in the small-driving-force limit.",
  },
  "TASK-44": {
    title_zh: "量纲化迁移：Beer–Lambert 定律与光度反演",
    summary_zh:
      "使用 Chemlib.Foundations 的 Units、UnitSystems 与 QuantityBridge 为 BeerLambert 模块添加量纲化包装：给出带类型的路径长度、浓度与摩尔吸光系数并返回无量纲吸光度，在相干单位制下证明其数值与现有标量公式一致，并验证光程可加性与满列秩反演可迁移到 Quantity API。",
    summary_en:
      "Add dimensioned Beer–Lambert wrappers with typed path length, concentration and molar absorptivity, matching the scalar formula under coherent units.",
  },
  "TASK-45": {
    title_zh: "把 SedimentationEquilibrium 桥接到 Chemlib 单位体系与渗透维里尺度",
    summary_zh:
      "把沉降平衡模块中的 kT、浮力质量、重力与高度从裸实数改为带量纲桥接：复用 Chemlib.Foundations.Premises / Quantity 表述 Stokes–Einstein 与 Boltzmann 尺度沉降高度，并在适用处复用 StokesEinstein 与 OsmoticVirial，证明在相干 SI 单位下恢复标量高度分布，并补充格点自由能比较以连接连续化学势。",
    summary_en:
      "Bridge SedimentationEquilibrium onto Chemlib unit systems with dimensioned Stokes–Einstein and Boltzmann-scale sedimentation heights, recovering the scalar profile in coherent SI units.",
  },
  "TASK-46": {
    title_zh: "Mathlib 上游：准备 Majorization.lean PR 草稿",
    summary_zh:
      "将 Majorization 模块中的 Hardy–Littlewood–Pólya T-变换可达性、Schur 凸性与 Karamata 结果提取为 roadmap/mathlib_upstream/ 下符合 Mathlib 命名与最小导入约定的独立草稿，不含化学专用文档字符串，并尽可能推广到一般有限指标类型；记录草稿位置、定理拆分及剩余推广缺口。",
    summary_en:
      "Extract Hardy–Littlewood–Pólya T-transform reachability, Schur convexity and Karamata results into a standalone Mathlib-ready PR draft.",
  },
  "TASK-47": {
    title_zh: "Mathlib 上游：把 DimensionalAnalysis 推广到任意域并起草 PR",
    summary_zh:
      "把 DimensionalAnalysis 中的 Buckingham π 群 API 从有理矩阵推广到域一般的核/子空间表述，分离仅依赖域的秩–零化度与张成刻画引理与有理指数解释；在 roadmap/mathlib_upstream/ 准备精简的 Mathlib 草稿，并在 Zulip 评估一般矩阵核重参数化 API 是否适合上游。",
    summary_en:
      "Generalize the Buckingham pi-group API from rational matrices to a field-generic kernel/subspace formulation and prepare a Mathlib PR draft.",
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
