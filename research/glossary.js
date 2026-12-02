(function(root){
"use strict";
const seed=[
  {
    "term": "4D打印",
    "english": "4D printing",
    "aliases": [
      "4D打印结构",
      "4D printing"
    ],
    "definition": "先用3D打印制造物体，再利用热、水、光等刺激，让它随时间按设计改变形状或性质。第4维指时间相关的变化，不是额外的空间维度。"
  },
  {
    "term": "机械超材料",
    "english": "Mechanical metamaterial",
    "aliases": [
      "超材料",
      "mechanical metamaterials",
      "metamaterials"
    ],
    "definition": "主要通过内部几何结构获得特殊力学表现的人工材料。即使原材料相同，改变内部排列也可能改变刚度、变形方向或吸能能力。"
  },
  {
    "term": "熔融沉积成型",
    "english": "Fused deposition modeling",
    "aliases": [
      "FDM",
      "热塑性FDM",
      "FFF"
    ],
    "definition": "把热塑性丝材加热软化后，经喷嘴逐道逐层挤出成形的3D打印方法。"
  },
  {
    "term": "热塑性材料",
    "english": "Thermoplastic",
    "aliases": [
      "热塑性"
    ],
    "definition": "加热时软化、冷却时重新变硬的一类聚合物，可在适当条件下反复热加工。"
  },
  {
    "term": "液晶弹性体",
    "english": "Liquid crystal elastomer",
    "aliases": [
      "LCE",
      "liquid crystal elastomers"
    ],
    "definition": "具有弹性高分子网络和可取向液晶基元的材料，取向变化可使它在温度等刺激下产生方向相关的形变。"
  },
  {
    "term": "主动-被动结构",
    "english": "Active–passive architecture",
    "aliases": [
      "主动-被动",
      "active-passive"
    ],
    "definition": "由会主动响应刺激的材料或区域与相对不响应的区域组合而成。两者变形不一致时可能引起弯曲。"
  },
  {
    "term": "双主动材料",
    "english": "Active–active architecture",
    "aliases": [
      "双主动材料设计",
      "双主动材料纤维",
      "active-active",
      "active–active"
    ],
    "definition": "两个组成部分均会主动响应刺激，利用不同甚至相反的变形趋势产生整体运动。"
  },
  {
    "term": "打印路径",
    "english": "Toolpath",
    "aliases": [
      "沉积路径",
      "toolpath geometry"
    ],
    "definition": "打印喷嘴在制造过程中移动并沉积材料的路线。路径会影响几何形状，也可能影响材料取向和冷却过程。"
  },
  {
    "term": "沉积历史",
    "english": "Deposition history",
    "aliases": [
      "沉积时序",
      "热历史",
      "thermal history"
    ],
    "definition": "材料在逐道逐层打印过程中经历的时间、温度、冷却与约束历史。它可能改变材料内部残余应力和后续变形。"
  },
  {
    "term": "取向",
    "english": "Orientation",
    "aliases": [
      "局部取向",
      "沉积方向"
    ],
    "definition": "材料分子、纤维或打印线条排列的方向。排列方向不同，材料沿不同方向的表现也可能不同。"
  },
  {
    "term": "固化",
    "english": "Curing",
    "aliases": [
      "共同固化",
      "依次固化",
      "co-curing"
    ],
    "definition": "材料通过化学反应、光照或其他过程形成稳定固体网络；共同固化是多个区域在同一过程中固化。"
  },
  {
    "term": "界面剥离强度",
    "english": "Interfacial peel strength",
    "aliases": [
      "剥离强度",
      "peel strength"
    ],
    "definition": "把相邻材料层沿界面剥开所需的力或相应归一化指标。它反映界面抵抗分离的能力，不等同于整体承载强度。"
  },
  {
    "term": "曲率",
    "english": "Curvature",
    "aliases": [
      "curvature"
    ],
    "definition": "描述一条线弯得有多厉害的量，圆弧曲率大小等于半径的倒数；半径越小，弯曲越急。"
  },
  {
    "term": "应变",
    "english": "Strain",
    "aliases": [
      "宏观应变",
      "拉伸应变",
      "strain"
    ],
    "definition": "描述物体相对变形程度的量，例如一根10毫米长的条伸长1毫米，工程拉伸应变为10%。"
  },
  {
    "term": "自由应变",
    "english": "Free strain",
    "aliases": [
      "自由收缩应变",
      "自由收缩",
      "自由变形参数",
      "自由变形"
    ],
    "definition": "材料不受外部约束时因温度、湿度等刺激自行产生的变形。它不一定等于被其他材料约束后的实际变形。"
  },
  {
    "term": "应变场",
    "english": "Strain field",
    "aliases": [
      "应变分布"
    ],
    "definition": "记录物体每个位置应变大小和方向的空间分布，可用来判断哪里变形最多。"
  },
  {
    "term": "应变梯度",
    "english": "Strain gradient",
    "aliases": [
      "应变梯度分布"
    ],
    "definition": "应变随位置变化的程度。例如薄片上下表面收缩不同，就存在厚度方向的应变梯度。"
  },
  {
    "term": "体积分数",
    "english": "Volume fraction",
    "aliases": [
      "材料体积分数"
    ],
    "definition": "某一种组成材料所占体积与总体积的比值。"
  },
  {
    "term": "热循环稳定性",
    "english": "Thermal cycling stability",
    "aliases": [
      "热循环"
    ],
    "definition": "多次加热、冷却之后，材料或结构能否保持原有功能和变形表现。"
  },
  {
    "term": "各向异性",
    "english": "Anisotropy",
    "aliases": [
      "anisotropy"
    ],
    "definition": "材料或结构沿不同方向表现不同，例如横向较硬、纵向较软。"
  },
  {
    "term": "各向同性",
    "english": "Isotropy",
    "aliases": [
      "isotropic"
    ],
    "definition": "材料性质在不同方向相同的理想状态。在具体分析中需说明是哪些性质近似相同。"
  },
  {
    "term": "单胞",
    "english": "Unit cell",
    "aliases": [
      "unit cell"
    ],
    "definition": "周期结构中最小的重复构造单元。重复排列单胞可以形成较大的规则结构。"
  },
  {
    "term": "尺度丰富性",
    "english": "Scale richness",
    "aliases": [
      "尺度丰富结构",
      "scale-rich",
      "scale richness"
    ],
    "definition": "结构内部同时存在多个显著不同的长度或厚度尺度，而非只重复一个尺寸的基本单元。"
  },
  {
    "term": "网络科学",
    "english": "Network science",
    "aliases": [
      "network-based",
      "network science"
    ],
    "definition": "把系统表示为节点与节点之间的连接，研究连接方式怎样影响整体行为。"
  },
  {
    "term": "连通度",
    "english": "Connectivity",
    "aliases": [
      "连接度",
      "connectivity"
    ],
    "definition": "描述网络节点之间如何连接的性质。具体量化指标因模型而异，例如节点平均连接数。"
  },
  {
    "term": "衰减指数",
    "english": "Decay exponent",
    "aliases": [
      "衰减规律"
    ],
    "definition": "控制某个量随尺度或迭代步数减小速度的指数参数，具体含义取决于公式。"
  },
  {
    "term": "局部失稳",
    "english": "Local instability",
    "aliases": [
      "失稳阈值",
      "失稳传播",
      "失稳"
    ],
    "definition": "结构一部分在加载过程中失去原有平衡形态，例如细杆突然屈曲。局部失稳可能进一步扩展。"
  },
  {
    "term": "变形局部化",
    "english": "Deformation localization",
    "aliases": [
      "局部化变形",
      "损伤局部化",
      "局部化指标",
      "变形集中"
    ],
    "definition": "变形集中在少数位置而非均匀分布的现象；损伤局部化则强调损坏集中。需按论文采用的指标分别判断。"
  },
  {
    "term": "塌缩带",
    "english": "Collapse band",
    "aliases": [
      "塌缩"
    ],
    "definition": "结构中一条较集中的压溃区域，往往承担了大部分变形。"
  },
  {
    "term": "相对密度",
    "english": "Relative density",
    "aliases": [
      "名义相对密度",
      "relative density"
    ],
    "definition": "多孔结构的表观密度除以其实体材料密度。相同材料下可用于近似比较结构使用的材料比例。"
  },
  {
    "term": "准静态压缩",
    "english": "Quasi-static compression",
    "aliases": [
      "准静态"
    ],
    "definition": "以足够低的加载速度压缩试样，使惯性作用通常可以忽略；并不意味着材料完全没有速率效应。"
  },
  {
    "term": "有限元",
    "english": "Finite element method",
    "aliases": [
      "有限元模型",
      "有限元计算",
      "FEM",
      "FEA",
      "finite element"
    ],
    "definition": "把复杂物体划分成许多小单元，用材料模型和方程近似计算每个位置的变形、力与应力。"
  },
  {
    "term": "Voronoi结构",
    "english": "Voronoi tessellation",
    "aliases": [
      "Voronoi",
      "Voronoi tessellation"
    ],
    "definition": "以一组种子点为中心，把空间分成距离各点最近的区域，形成类似不规则蜂窝的分区结构。"
  },
  {
    "term": "光固化打印",
    "english": "Photopolymerization-based printing",
    "aliases": [
      "光固化树脂",
      "光固化"
    ],
    "definition": "用光触发液态光敏材料发生聚合并固化，从而逐层或逐区域制造物体。"
  },
  {
    "term": "应变率",
    "english": "Strain rate",
    "aliases": [
      "初始应变率",
      "strain rate"
    ],
    "definition": "应变随时间变化的速度，单位常为每秒。相同变形在更短时间完成，应变率就更高。"
  },
  {
    "term": "落锤实验",
    "english": "Drop-weight impact test",
    "aliases": [
      "落锤",
      "落球实验",
      "落球试验",
      "落球"
    ],
    "definition": "让已知质量物体从一定高度下落撞击试件，测量冲击力、变形或能量变化等。"
  },
  {
    "term": "比能量耗散",
    "english": "Specific energy dissipation",
    "aliases": [
      "比能量吸收",
      "specific energy dissipation"
    ],
    "definition": "单位质量等归一化尺度下耗散或吸收的能量；比较时需核对论文采用的分母和能量定义。"
  },
  {
    "term": "峰值力",
    "english": "Peak force",
    "aliases": [
      "峰值载荷",
      "力峰值",
      "peak force"
    ],
    "definition": "一次加载过程中出现的最大力。对冲击防护而言，降低峰值力可能有利，但仍需结合总能量和变形。"
  },
  {
    "term": "光弹性成像",
    "english": "Photoelastic imaging",
    "aliases": [
      "光弹性"
    ],
    "definition": "利用某些透明材料受力后产生的光学变化，观察与应力差相关的分布。定量解释需要材料标定。"
  },
  {
    "term": "应力集中",
    "english": "Stress concentration",
    "aliases": [
      "stress concentration"
    ],
    "definition": "孔洞、尖角等位置的局部应力显著高于周围区域，可能成为损伤起点。"
  },
  {
    "term": "边界条件",
    "english": "Boundary conditions",
    "aliases": [
      "boundary conditions"
    ],
    "definition": "实验或模型中对物体边界施加的固定、位移、力、接触等约束。"
  },
  {
    "term": "有效压缩行程",
    "english": "Effective compression stroke",
    "aliases": [
      "有效行程"
    ],
    "definition": "在指定性能判据或压缩终止条件下，结构可用的压缩位移范围；不是所有研究都采用同一判据。"
  },
  {
    "term": "pH",
    "english": "pH",
    "aliases": [
      "酸碱度",
      "pH-responsive"
    ],
    "definition": "描述溶液酸碱性的量，通常以氢离子活度负对数定义。pH越低一般越酸，越高一般越碱。"
  },
  {
    "term": "多光子激光打印",
    "english": "Multiphoton lithography",
    "aliases": [
      "多光子打印",
      "multiphoton printing",
      "multiphoton lithography"
    ],
    "definition": "利用聚焦激光在很小的体积内触发光聚合，制造微米尺度的复杂三维结构。"
  },
  {
    "term": "深共熔体系",
    "english": "Deep eutectic system",
    "aliases": [
      "深共熔溶剂",
      "deep eutectic systems"
    ],
    "definition": "由不同组分混合并相互作用形成熔点显著降低的体系，可进一步设计为可聚合或功能性配方。"
  },
  {
    "term": "咪唑基",
    "english": "Imidazole group",
    "aliases": [
      "咪唑"
    ],
    "definition": "含有两个氮原子的五元芳香杂环相关基团，其质子化状态可能随酸碱环境变化。"
  },
  {
    "term": "膦酸基",
    "english": "Phosphonic acid group",
    "aliases": [
      "膦酸"
    ],
    "definition": "含膦酸结构的官能团，可随酸碱环境发生不同程度的解离，改变材料的电荷与相互作用。"
  },
  {
    "term": "溶胀",
    "english": "Swelling",
    "aliases": [
      "溶胀比",
      "溶胀程度",
      "swelling"
    ],
    "definition": "材料吸收液体后体积或尺寸增大的过程。溶胀比的分母可能是质量、体积或长度，需核对定义。"
  },
  {
    "term": "超弹性",
    "english": "Hyperelasticity",
    "aliases": [
      "超弹性模型",
      "hyperelastic"
    ],
    "definition": "描述可发生较大、可恢复变形的材料的本构建模方式，通常通过应变能函数表示材料响应。"
  },
  {
    "term": "纳米压痕",
    "english": "Nanoindentation",
    "aliases": [
      "nanoindentation"
    ],
    "definition": "用非常小的压头压入材料表面，通过力与压入深度的关系估计局部硬度、弹性模量等。"
  },
  {
    "term": "弹性模量",
    "english": "Elastic modulus",
    "aliases": [
      "elastic modulus"
    ],
    "definition": "反映材料在弹性变形范围内抵抗变形的能力。模量越高，同样应力下的应变通常越小。"
  },
  {
    "term": "刚度",
    "english": "Stiffness",
    "aliases": [
      "动态刚度",
      "动态硬化"
    ],
    "definition": "物体抵抗位移或变形的能力，通常同时取决于材料性质与结构几何。不能与材料模量简单等同。"
  },
  {
    "term": "本构关系",
    "english": "Constitutive relation",
    "aliases": [
      "本构假设",
      "本构模型"
    ],
    "definition": "描述材料受力与变形、温度、时间等状态变量之间关系的模型。"
  },
  {
    "term": "疲劳",
    "english": "Fatigue",
    "aliases": [
      "疲劳性能",
      "循环寿命"
    ],
    "definition": "材料或结构经历多次重复加载后逐渐损伤的现象，最终可能在低于一次破坏载荷时失效。"
  },
  {
    "term": "冲击硬化",
    "english": "Impact stiffening",
    "aliases": [
      "impact-stiffening",
      "impact stiffening",
      "速率响应"
    ],
    "definition": "材料在快速加载时表现出比缓慢加载更强的变形抵抗能力，原因可能涉及分子松弛、结构运动等。"
  },
  {
    "term": "主客体相互作用",
    "english": "Host–guest interaction",
    "aliases": [
      "主客体结构",
      "host–guest interactions",
      "host-guest interactions"
    ],
    "definition": "一个分子提供可容纳另一个分子的空间或结合位置，两者通过非共价相互作用等结合。"
  },
  {
    "term": "假轮烷",
    "english": "Pseudorotaxane",
    "aliases": [
      "假轮烷连接",
      "polypseudorotaxanes",
      "pseudorotaxane"
    ],
    "definition": "环状分子套在链状分子上，但通常没有阻止其脱离的永久封端，因而可能解套。"
  },
  {
    "term": "柱芳烃",
    "english": "Pillararene",
    "aliases": [
      "柱芳烃大环",
      "pillararene"
    ],
    "definition": "由芳香单元连接形成的柱状大环分子，内部空腔可用于选择性容纳客体分子。"
  },
  {
    "term": "聚硫辛酸",
    "english": "Poly(thioctic acid)",
    "aliases": [
      "聚硫辛酸侧链"
    ],
    "definition": "由硫辛酸相关单元形成的聚合物体系，可涉及含硫键的动态交换；具体结构取决于制备方法。"
  },
  {
    "term": "竞争客体",
    "english": "Competitive guest",
    "aliases": [
      "竞争客体干扰"
    ],
    "definition": "能够与原客体竞争同一主分子结合位置的另一种分子，用于干扰特定主客体结合并检验其作用。"
  },
  {
    "term": "机械互锁",
    "english": "Mechanical interlocking",
    "aliases": [
      "永久机械互锁",
      "永久互锁"
    ],
    "definition": "分子或结构部件通过几何套合彼此限制脱离，而不一定需要直接共价连接。"
  },
  {
    "term": "分子解离",
    "english": "Molecular dissociation",
    "aliases": [
      "解离时间",
      "解套",
      "解离"
    ],
    "definition": "原先结合的分子或组成部分分开。解离需要的时间可能影响材料受快速载荷时的行为。"
  },
  {
    "term": "松弛时间",
    "english": "Relaxation time",
    "aliases": [
      "分子松弛时间",
      "特征时间",
      "relaxation time"
    ],
    "definition": "一个受到扰动的系统恢复或释放应力所需的典型时间尺度。实际材料可能具有多种松弛时间。"
  },
  {
    "term": "储能模量",
    "english": "Storage modulus",
    "aliases": [
      "storage modulus"
    ],
    "definition": "周期加载中描述材料储存并释放弹性能量的模量分量。它与加载频率和温度有关，不直接等于冲击强度。"
  },
  {
    "term": "流变",
    "english": "Rheology",
    "aliases": [
      "流变测试",
      "流变试验",
      "高频小振幅流变"
    ],
    "definition": "研究材料在不同力、变形速度和时间下如何流动或变形的学科及测量方法。"
  },
  {
    "term": "Deborah数",
    "english": "Deborah number",
    "aliases": [
      "Deborah number",
      "De数"
    ],
    "definition": "材料松弛特征时间与观察或加载特征时间的比值。比值大时材料来不及充分松弛，可能表现得更像弹性固体。"
  },
  {
    "term": "黏弹性",
    "english": "Viscoelasticity",
    "aliases": [
      "粘弹性",
      "viscoelastic"
    ],
    "definition": "材料既有类似弹簧的可恢复变形，也有随时间变化的耗散或流动响应。"
  },
  {
    "term": "链缠结",
    "english": "Polymer chain entanglement",
    "aliases": [
      "缠结"
    ],
    "definition": "长聚合物链在空间中相互缠绕而受到运动限制，影响材料黏度、松弛和力学响应。"
  },
  {
    "term": "残余形变",
    "english": "Residual deformation",
    "aliases": [
      "残余变形"
    ],
    "definition": "卸载并经过规定恢复时间后仍保留下来的形状变化。"
  },
  {
    "term": "瞬态冲击",
    "english": "Transient impact",
    "aliases": [
      "瞬态"
    ],
    "definition": "持续时间较短、载荷和响应随时间快速变化的碰撞过程。"
  },
  {
    "term": "能量耗散",
    "english": "Energy dissipation",
    "aliases": [
      "能量吸收",
      "吸收能",
      "energy dissipation"
    ],
    "definition": "输入机械能的一部分通过摩擦、黏弹性、塑性变形等转化为其他形式。吸收的能量可能含可恢复储能，不能不加区分地等同于耗散。"
  },
  {
    "term": "接触历时",
    "english": "Contact duration",
    "aliases": [
      "冲击持续时间"
    ],
    "definition": "物体发生碰撞时接触力持续作用的时间，常影响力峰值及载荷传递过程。"
  },
  {
    "term": "JIF",
    "english": "Journal Impact Factor",
    "aliases": [
      "影响因子",
      "期刊影响因子"
    ],
    "definition": "期刊层面的引文指标，通常基于特定统计年份对前两年发表的可引用文献的引用情况计算；不等于单篇论文质量。"
  },
  {
    "term": "应力",
    "english": "Stress",
    "aliases": [
      "stress"
    ],
    "definition": "描述物体内部单位面积承受的力的物理量，单位常为帕斯卡。应力与变形量应变不同。"
  },
  {
    "term": "仿生",
    "english": "Biomimetics",
    "aliases": [
      "bioinspired",
      "biomimetic"
    ],
    "definition": "从生物的形态、材料或行为中提取可借鉴的原理，并用于工程设计。"
  },
  {
    "term": "自修复",
    "english": "Self-healing",
    "aliases": [
      "self-healing"
    ],
    "definition": "材料受损后通过自身或外部刺激触发的机制恢复部分结构或功能的能力。"
  },
  {
    "term": "再加工",
    "english": "Reprocessability",
    "aliases": [
      "reprocessability"
    ],
    "definition": "材料在适当条件下被再次成形或处理的能力，通常需通过性能保持等试验验证。"
  }
];
function key(s){return String(s||"").trim().toLowerCase();}
function build(papers){
 const records=new Map();
 function add(g){if(!g||!g.term||!g.definition)return;const k=key(g.term);if(!k)return;
  if(!records.has(k))records.set(k,{...g,aliases:[...(g.aliases||[])]});
  else {const old=records.get(k);old.aliases=Array.from(new Set([...old.aliases,...(g.aliases||[]),g.english].filter(Boolean)));if(!old.sourceUrl&&g.sourceUrl)old.sourceUrl=g.sourceUrl;}
 }
 seed.forEach(add);for(const p of papers||[])if(!p.deletedAt)for(const g of p.glossary||[])add(g);
 const entries=Array.from(records.values()),aliases=new Map();
 for(const g of entries)for(const alias of [g.term,g.english,...g.aliases]){const a=key(alias);if(a&&!aliases.has(a))aliases.set(a,g);}
 const sorted=Array.from(aliases.keys()).sort((a,b)=>b.length-a.length||a.localeCompare(b));
 // Compile literal aliases, longest first, with no HTML interpolation.
 const pattern=sorted.length?new RegExp(sorted.map(s=>s.replace(/[.*+?^${}()|[\]\\]/g,"\\$&")).join("|"),"gi"):null;
 return {entries,records,aliases,pattern};
}
function segments(text,index){
 const value=String(text??""),result=[];if(!index?.pattern)return [{text:value}];
 let last=0;const re=new RegExp(index.pattern.source,index.pattern.flags);
 for(const m of value.matchAll(re)){
  const start=m.index,end=start+m[0].length,word=m[0],entry=index.aliases.get(key(word));
  // Avoid highlighting a short English abbreviation embedded in another word.
  if((/^[a-z0-9]/i.test(word)&&/[a-z0-9]/i.test(value[start-1]||""))||
     (/[a-z0-9]$/i.test(word)&&/[a-z0-9]/i.test(value[end]||"")))continue;
  if(start>last)result.push({text:value.slice(last,start)});
  result.push({text:word,term:entry.term});last=end;
 }
 if(last<value.length)result.push({text:value.slice(last)});return result.length?result:[{text:value}];
}
function search(index,query){const q=key(query);return index.entries.filter(g=>!q||[g.term,g.english,...g.aliases,g.definition].some(s=>key(s).includes(q))).sort((a,b)=>a.term.localeCompare(b.term,"zh"));}
const api={build,segments,search,key};if(typeof module==="object"&&module.exports)module.exports=api;else root.FGResearchGlossary=api;
})(globalThis);
