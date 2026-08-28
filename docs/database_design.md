# 第一阶段生产计划自动编排数据库设计方案

## 1. 文档目的

本文档定义第一阶段生产计划后端的关系型数据库结构。设计目标不仅是存储计划结果，还要完整表达自动编排所需输入、生成过程和版本化输出。

项目范围以 [项目目标与范围约束](./project_goals.md) 为准。本设计不包含每日实际生产进度和滚动计划；这些属于第一阶段上线后的第二阶段目标。

---

## 2. 设计边界与数据分类

第一阶段数据分为三类，必须彼此分离：

1. **用户输入约束**：车型工序、依赖树、默认进度差、项目覆盖值、打通阶段节奏、锚点开工日期、订单总量、锚点稳定节奏和生产日历；
2. **生成过程**：一次自动编排使用的算法版本、输入摘要、状态和诊断；
3. **计划输出**：计划版本、版本车型和日期×工序的计划数量。

本期包含以下 16 张核心表：

| 分类 | 数据表 | 用途 |
|---|---|---|
| 基础数据 | `process` | 工序主数据 |
| 基础数据 | `wagon_model` | 车型主数据 |
| 车型约束 | `model_process` | 车型包含的工序 |
| 车型约束 | `model_constraint_version` | 可发布、不可变的车型约束版本 |
| 车型约束 | `model_process_dependency` | 以锚点为根的工序依赖树及默认进度差 |
| 日历 | `production_calendar` | 生产日历主表 |
| 日历 | `production_calendar_day` | 每日是否生产及产能系数 |
| 项目 | `production_project` | 生产项目 |
| 项目约束 | `project_model` | 项目车型、订单量、锚点开工和约束版本 |
| 项目约束 | `project_process_gap_override` | 项目对默认进度差的覆盖 |
| 项目约束 | `project_anchor_rhythm_segment` | 锚点稳定阶段分段生产节奏 |
| 项目约束 | `project_ramp_rhythm` | 打通阶段各工序显式日节奏 |
| 生成过程 | `plan_generation_run` | 自动编排运行及诊断 |
| 计划输出 | `plan_version` | 项目计划版本 |
| 计划输出 | `plan_version_model` | 版本内车型及约束快照引用 |
| 计划输出 | `plan_daily_detail` | 自动生成的日计划明细 |

---

## 3. 核心业务语义

### 3.1 依赖树和进度差

每个已发布的车型约束版本必须恰好有一个锚点工序。锚点通常为钢结构，但由用户指定。

其余工序通过 `model_process_dependency` 形成以锚点为根的树。每个非锚点节点恰好有一个父节点，不能存在环，也不能存在与锚点不连通的节点。

父子进度差采用以下统一定义：

```text
target_gap_quantity = 子工序累计计划量 - 父工序累计计划量
```

- 正数：子工序应领先父工序；
- 负数：子工序应落后父工序；
- 0：两者目标累计进度一致。

沿锚点到任意节点路径累加各边差值，即可得到该工序相对锚点的目标累计进度差。

### 3.2 打通、拟合和稳定阶段

自动生成的计划在逻辑上分为：

1. **打通段**：直接采用 `project_ramp_rhythm` 中用户确认的日计划量；
2. **拟合段**：显式节奏结束后，通过增加后续可用产能逐步达到依赖树目标差；
3. **稳定段**：达到目标差后，由锚点节奏和依赖树推导各工序节奏。

打通段数据不得被算法减少。若无法在产能与订单总量边界内完成拟合，生成运行必须失败并保存诊断。

### 3.3 完工日期

`project_model` 保存订单总量和锚点开工日期，不保存用户指定的计划完工日期。计划结束日期由生成后的最后一条有效日计划推导，并作为输出快照保存在 `plan_version_model.derived_completion_date`。

---

## 4. 总体关系

```text
wagon_model ── model_process ── process
      │                │
      └─ model_constraint_version
                 │
                 └─ model_process_dependency

production_calendar ── production_calendar_day
          │
production_project ── project_model
                            ├─ project_process_gap_override
                            ├─ project_anchor_rhythm_segment
                            └─ project_ramp_rhythm
                                      │
production_project ── plan_generation_run
          │                    │
          └─ plan_version ─────┘
                    │
                    └─ plan_version_model ── plan_daily_detail
```

---

# 5. 基础数据与车型约束

## 5.1 工序基础表 `process`

维护全局工序主数据。稳定编码用于接口和集成，名称允许在不改变编码的情况下修正。

| 字段 | 类型 | 约束 | 说明 |
|---|---|---|---|
| `uid` | BIGINT UNSIGNED | PK, AUTO_INCREMENT | 工序 UID，API 中按字符串传输 |
| `process_code` | VARCHAR(50) | NOT NULL, UNIQUE | 稳定工序编码 |
| `process_name` | VARCHAR(100) | NOT NULL | 工序名称 |
| `is_active` | BOOLEAN | NOT NULL, DEFAULT TRUE | 是否允许新约束版本使用 |
| `created_at` | DATETIME(3) | NOT NULL | 创建时间 |
| `updated_at` | DATETIME(3) | NOT NULL | 更新时间 |

已被约束或计划引用的工序不得物理删除；停用只影响后续配置。

## 5.2 车型基础表 `wagon_model`

| 字段 | 类型 | 约束 | 说明 |
|---|---|---|---|
| `uid` | BIGINT UNSIGNED | PK, AUTO_INCREMENT | 车型 UID |
| `model_code` | VARCHAR(50) | NOT NULL, UNIQUE | 稳定车型编码 |
| `model_name` | VARCHAR(100) | NOT NULL | 车型名称 |
| `is_active` | BOOLEAN | NOT NULL, DEFAULT TRUE | 是否允许新项目使用 |
| `created_at` | DATETIME(3) | NOT NULL | 创建时间 |
| `updated_at` | DATETIME(3) | NOT NULL | 更新时间 |

## 5.3 车型工序表 `model_process`

定义车型可以使用的工序。依赖关系和顺序不直接写在本表，以便车型约束版本化。

| 字段 | 类型 | 约束 | 说明 |
|---|---|---|---|
| `uid` | BIGINT UNSIGNED | PK, AUTO_INCREMENT | 车型工序 UID |
| `model_uid` | BIGINT UNSIGNED | FK, NOT NULL | 所属车型 |
| `process_uid` | BIGINT UNSIGNED | FK, NOT NULL | 工序 |
| `is_active` | BOOLEAN | NOT NULL, DEFAULT TRUE | 是否允许新约束版本引用 |

业务唯一约束：

```text
(model_uid, process_uid)
```

## 5.4 车型约束版本表 `model_constraint_version`

保存一个车型在某一时期采用的完整工序树版本。只有草稿可修改；发布后不可原地修改。

| 字段 | 类型 | 约束 | 说明 |
|---|---|---|---|
| `uid` | BIGINT UNSIGNED | PK, AUTO_INCREMENT | 约束版本 UID |
| `model_uid` | BIGINT UNSIGNED | FK, NOT NULL | 所属车型 |
| `version_no` | INT UNSIGNED | NOT NULL | 车型内版本序号 |
| `anchor_model_process_uid` | BIGINT UNSIGNED | NOT NULL | 锚点车型工序 |
| `status` | VARCHAR(20) | NOT NULL | `DRAFT`、`PUBLISHED`、`OBSOLETE` |
| `created_at` | DATETIME(3) | NOT NULL | 创建时间 |
| `published_at` | DATETIME(3) | NULL | 发布时间 |
| `remark` | VARCHAR(500) | NULL | 版本说明 |

唯一约束：

```text
(model_uid, version_no)
```

通过复合外键 `(anchor_model_process_uid, model_uid)` 保证锚点属于该车型。同一车型是否只允许一个当前发布版本，由发布事务和可空唯一槽共同保证。

## 5.5 工序依赖树表 `model_process_dependency`

每行表示约束版本中的一条父子边。锚点不作为子节点出现；其他每个有效车型工序必须恰好作为子节点出现一次。

| 字段 | 类型 | 约束 | 说明 |
|---|---|---|---|
| `uid` | BIGINT UNSIGNED | PK, AUTO_INCREMENT | 依赖边 UID |
| `constraint_version_uid` | BIGINT UNSIGNED | FK, NOT NULL | 车型约束版本 |
| `model_uid` | BIGINT UNSIGNED | NOT NULL | 用于复合外键锁定同一车型 |
| `parent_model_process_uid` | BIGINT UNSIGNED | FK, NOT NULL | 直接参考父节点 |
| `child_model_process_uid` | BIGINT UNSIGNED | FK, NOT NULL | 依赖子节点 |
| `target_gap_quantity` | INT | NOT NULL | 子累计量减父累计量，可正可负 |
| `sequence_no` | INT UNSIGNED | NOT NULL | 同一父节点下展示顺序 |

唯一约束：

```text
(constraint_version_uid, child_model_process_uid)
(constraint_version_uid, parent_model_process_uid, sequence_no)
```

数据库通过复合外键保证版本、父节点和子节点属于同一车型，并通过 `CHECK(parent <> child)` 排除自环。发布前由应用使用图遍历验证唯一锚点、无环、全连通和节点覆盖完整。

---

# 6. 生产日历

## 6.1 生产日历表 `production_calendar`

| 字段 | 类型 | 约束 | 说明 |
|---|---|---|---|
| `uid` | BIGINT UNSIGNED | PK, AUTO_INCREMENT | 日历 UID |
| `calendar_code` | VARCHAR(50) | NOT NULL, UNIQUE | 日历编码 |
| `calendar_name` | VARCHAR(100) | NOT NULL | 日历名称 |
| `timezone` | VARCHAR(50) | NOT NULL | 业务时区，如 `Asia/Shanghai` |
| `is_active` | BOOLEAN | NOT NULL, DEFAULT TRUE | 是否可供新项目使用 |
| `created_at` | DATETIME(3) | NOT NULL | 创建时间 |
| `updated_at` | DATETIME(3) | NOT NULL | 更新时间 |

## 6.2 生产日历明细表 `production_calendar_day`

| 字段 | 类型 | 约束 | 说明 |
|---|---|---|---|
| `calendar_uid` | BIGINT UNSIGNED | PK, FK, NOT NULL | 日历 UID |
| `calendar_date` | DATE | PK, NOT NULL | 日期 |
| `is_working_day` | BOOLEAN | NOT NULL | 是否安排生产 |
| `capacity_factor` | DECIMAL(6,3) | NOT NULL, DEFAULT 1.000 | 当日相对标准产能系数 |
| `remark` | VARCHAR(200) | NULL | 节假日或调整说明 |

`capacity_factor` 必须大于等于0。非生产日必须为0；生产日通常为1，也可以表达半日或临时增班。日历必须覆盖整个生成区间，否则计划生成失败。

---

# 7. 项目与项目级约束

## 7.1 生产项目表 `production_project`

| 字段 | 类型 | 约束 | 说明 |
|---|---|---|---|
| `uid` | BIGINT UNSIGNED | PK, AUTO_INCREMENT | 项目 UID |
| `project_code` | VARCHAR(50) | NOT NULL, UNIQUE | 项目编码 |
| `project_name` | VARCHAR(200) | NOT NULL | 项目名称 |
| `status` | VARCHAR(20) | NOT NULL | `ACTIVE` 或 `CLOSED` |
| `created_at` | DATETIME(3) | NOT NULL | 创建时间 |
| `updated_at` | DATETIME(3) | NOT NULL | 更新时间 |

## 7.2 项目车型表 `project_model`

“一个具体项目中的一种车型”仍保留代理 UID，并集中保存生成计划所需的车型级入口约束。

| 字段 | 类型 | 约束 | 说明 |
|---|---|---|---|
| `uid` | BIGINT UNSIGNED | PK, AUTO_INCREMENT | 项目车型 UID |
| `project_uid` | BIGINT UNSIGNED | FK, NOT NULL | 所属项目 |
| `model_uid` | BIGINT UNSIGNED | FK, NOT NULL | 车型 |
| `constraint_version_uid` | BIGINT UNSIGNED | FK, NOT NULL | 采用的已发布车型约束版本 |
| `calendar_uid` | BIGINT UNSIGNED | FK, NOT NULL | 采用的生产日历 |
| `order_quantity` | INT UNSIGNED | NOT NULL | 车型订单总量，必须大于0 |
| `anchor_start_date` | DATE | NOT NULL | 锚点工序开工日期 |
| `created_at` | DATETIME(3) | NOT NULL | 创建时间 |
| `updated_at` | DATETIME(3) | NOT NULL | 更新时间 |

唯一约束：

```text
(project_uid, model_uid)
```

复合外键保证 `constraint_version_uid` 属于同一 `model_uid`。这里不设置输入完工日期。

## 7.3 项目进度差覆盖表 `project_process_gap_override`

项目只允许调整依赖边的目标差，不直接改变车型依赖树结构。

| 字段 | 类型 | 约束 | 说明 |
|---|---|---|---|
| `project_model_uid` | BIGINT UNSIGNED | PK, FK, NOT NULL | 项目车型 |
| `constraint_version_uid` | BIGINT UNSIGNED | FK, NOT NULL | 项目车型采用的约束版本 |
| `dependency_uid` | BIGINT UNSIGNED | PK, FK, NOT NULL | 被覆盖的车型约束依赖边 |
| `target_gap_quantity` | INT | NOT NULL | 项目采用的新目标差 |
| `reason` | VARCHAR(500) | NULL | 微调原因 |
| `created_at` | DATETIME(3) | NOT NULL | 创建时间 |
| `updated_at` | DATETIME(3) | NOT NULL | 更新时间 |

覆盖值可能随项目推进被多次调整，`created_at`/`updated_at` 用于追溯调整历史，呼应项目目标文档中"自动计划必须可解释，至少能追溯项目覆盖值"的要求。复合外键保证依赖边属于 `project_model.constraint_version_uid`。生成时有覆盖值则采用覆盖值，否则采用车型默认值。

## 7.4 锚点稳定节奏表 `project_anchor_rhythm_segment`

用分段方式描述锚点工序在打通阶段之后的标准生产节奏，支持达产后的节奏变化。

| 字段 | 类型 | 约束 | 说明 |
|---|---|---|---|
| `uid` | BIGINT UNSIGNED | PK, AUTO_INCREMENT | 节奏段 UID |
| `project_model_uid` | BIGINT UNSIGNED | FK, NOT NULL | 项目车型 |
| `effective_start_date` | DATE | NOT NULL | 节奏开始日期 |
| `effective_end_date` | DATE | NULL | 节奏结束日期，末段可为空 |
| `daily_quantity` | INT UNSIGNED | NOT NULL | 标准工作日锚点计划量，必须大于0 |
| `created_at` | DATETIME(3) | NOT NULL | 创建时间 |
| `updated_at` | DATETIME(3) | NOT NULL | 更新时间 |

唯一约束：

```text
(project_model_uid, effective_start_date)
```

同一项目车型的节奏段不得重叠，且必须覆盖打通段结束后的生成区间。日期连续性和重叠检查由事务内应用逻辑保证。

实际当日产量上限按以下方式计算：

```text
daily_quantity × production_calendar_day.capacity_factor
```

结果的取整规则必须由计划算法版本固定并记录。

## 7.5 打通阶段显式节奏表 `project_ramp_rhythm`

保存用户手工确定的前期生产计划约束。它是算法输入，不是最终版本输出。

| 字段 | 类型 | 约束 | 说明 |
|---|---|---|---|
| `project_model_uid` | BIGINT UNSIGNED | PK, FK, NOT NULL | 项目车型 |
| `model_uid` | BIGINT UNSIGNED | FK, NOT NULL | 用于复合外键锁定车型 |
| `model_process_uid` | BIGINT UNSIGNED | PK, FK, NOT NULL | 车型工序 |
| `plan_date` | DATE | PK, NOT NULL | 明确约束的日期 |
| `plan_quantity` | INT UNSIGNED | NOT NULL | 用户确认的当日产量，可为0 |
| `created_at` | DATETIME(3) | NOT NULL | 创建时间 |
| `updated_at` | DATETIME(3) | NOT NULL | 更新时间 |

应用必须保证工序属于项目车型、日期不早于合理工艺边界且累计量不超过订单量。是否必须按日期连续填写由接口协议明确；缺失日期不能在不同接口中有时解释为0、有时解释为未约束。

---

# 8. 自动编排运行

## 8.1 计划生成运行表 `plan_generation_run`

记录每次自动编排，保证结果可以解释和复现。失败运行也保留诊断，但不创建可发布计划版本。

| 字段 | 类型 | 约束 | 说明 |
|---|---|---|---|
| `uid` | BIGINT UNSIGNED | PK, AUTO_INCREMENT | 生成运行 UID |
| `project_uid` | BIGINT UNSIGNED | FK, NOT NULL | 生成目标项目 |
| `algorithm_version` | VARCHAR(100) | NOT NULL | 算法实现版本 |
| `input_revision` | CHAR(64) | NOT NULL | 规范化输入约束摘要 |
| `input_snapshot` | JSON | NOT NULL | 本次生成采用的完整规范化输入快照 |
| `status` | VARCHAR(20) | NOT NULL | `PENDING`、`RUNNING`、`SUCCEEDED`、`FAILED` |
| `started_at` | DATETIME(3) | NULL | 开始时间 |
| `finished_at` | DATETIME(3) | NULL | 结束时间 |
| `diagnostics` | JSON | NULL | 不可行原因、拟合信息及警告 |
| `created_at` | DATETIME(3) | NOT NULL | 创建时间 |

`input_snapshot` 必须包含本次采用的项目车型、约束版本、差距覆盖、生产日历、锚点节奏和打通节奏，避免源输入后续修改导致运行不可重现；`input_revision` 是该规范化快照的 SHA-256 摘要。相同 `algorithm_version + input_revision` 应产生确定性一致的计划。如果算法允许非确定性搜索，还必须增加随机种子并纳入快照和摘要。

---

# 9. 计划版本与输出

## 9.1 计划版本表 `plan_version`

| 字段 | 类型 | 约束 | 说明 |
|---|---|---|---|
| `uid` | BIGINT UNSIGNED | PK, AUTO_INCREMENT | 计划版本 UID |
| `project_uid` | BIGINT UNSIGNED | FK, NOT NULL | 所属项目 |
| `version_no` | INT UNSIGNED | NOT NULL | 项目内版本号 |
| `version_name` | VARCHAR(100) | NULL | 版本名称 |
| `parent_version_uid` | BIGINT UNSIGNED | NULL | 同项目来源版本 |
| `generation_run_uid` | BIGINT UNSIGNED | NULL | 自动生成来源；手工复制草稿时可为空 |
| `status` | VARCHAR(20) | NOT NULL | `DRAFT`、`PUBLISHED`、`OBSOLETE` |
| `created_at` | DATETIME(3) | NOT NULL | 创建时间 |
| `published_at` | DATETIME(3) | NULL | 发布时间 |
| `remark` | VARCHAR(500) | NULL | 版本说明 |

唯一约束：

```text
(project_uid, version_no)
```

父版本通过复合外键保证属于同一项目。一个项目同时最多有一个 `PUBLISHED` 版本。只有草稿可以修改；发布和替换必须在事务内完成。

手工复制产生的版本 `generation_run_uid` 为空，不直接拥有 `plan_generation_run.input_snapshot`。此时可解释性由 `parent_version_uid` 链路保证：沿链向上回溯即可找到最近一个具备 `generation_run_uid` 的祖先版本，从其快照还原最初的自动生成输入；复制过程本身只搬运既有 `plan_daily_detail`，不重新推导计划，因此不需要独立快照。

## 9.2 计划版本车型表 `plan_version_model`

| 字段 | 类型 | 约束 | 说明 |
|---|---|---|---|
| `uid` | BIGINT UNSIGNED | PK, AUTO_INCREMENT | 版本车型 UID |
| `project_uid` | BIGINT UNSIGNED | NOT NULL | 用于复合外键保证同项目 |
| `plan_version_uid` | BIGINT UNSIGNED | FK, NOT NULL | 计划版本 |
| `project_model_uid` | BIGINT UNSIGNED | FK, NOT NULL | 项目车型 |
| `model_uid` | BIGINT UNSIGNED | FK, NOT NULL | 车型快照及同车型完整性字段 |
| `constraint_version_uid` | BIGINT UNSIGNED | FK, NOT NULL | 本版本实际采用的车型约束快照 |
| `order_quantity` | INT UNSIGNED | NOT NULL | 生成时订单量快照 |
| `anchor_start_date` | DATE | NOT NULL | 生成时锚点开工日期快照 |
| `derived_completion_date` | DATE | NOT NULL | 根据输出推导的完成日期 |

唯一约束：

```text
(plan_version_uid, project_model_uid)
```

`project_uid` 不是无约束冗余字段；复合外键同时保证计划版本与项目车型属于同一项目。关键输入值在此保存快照，使之后修改草稿项目约束不会改变已生成版本的含义。

## 9.3 日计划明细表 `plan_daily_detail`

一行表达某计划版本车型在某日、某工序的计划完成量。

| 字段 | 类型 | 约束 | 说明 |
|---|---|---|---|
| `plan_version_model_uid` | BIGINT UNSIGNED | PK, FK, NOT NULL | 版本车型 UID |
| `model_uid` | BIGINT UNSIGNED | FK, NOT NULL | 用于复合外键锁定车型 |
| `plan_date` | DATE | PK, NOT NULL | 计划日期 |
| `model_process_uid` | BIGINT UNSIGNED | PK, FK, NOT NULL | 车型工序，而非无上下文的全局工序 |
| `plan_quantity` | INT UNSIGNED | NOT NULL | 当日产量，可为0 |
| `phase` | VARCHAR(20) | NOT NULL | `RAMP`、`FITTING` 或 `STABLE` |
| `is_user_fixed` | BOOLEAN | NOT NULL | 是否源自不可减少的用户显式节奏 |

主键：

```text
(plan_version_model_uid, plan_date, model_process_uid)
```

使用 `model_process_uid` 可以保留车型上下文，复合外键保证日计划工序与版本车型一致。保存输出时仍须验证该工序属于版本采用的约束版本。

---

# 10. 关键完整性与生成规则

## 10.1 约束发布校验

车型约束版本从草稿发布前必须验证：

- 锚点属于当前车型；
- 锚点没有父节点；
- 每个非锚点有效工序恰有一个父节点；
- 所有节点从锚点可达；
- 不存在自环或间接环；
- 同一父节点下顺序唯一；
- 发布后依赖边和锚点不可修改。

## 10.2 生成前校验

每个项目车型必须具备：

- 大于0的订单量；
- 锚点开工日期；
- 已发布且完整的车型约束版本；
- 覆盖生成区间的生产日历；
- 覆盖稳定阶段的锚点节奏；
- 合法的项目进度差覆盖；
- 合法且不超过订单量的打通阶段显式节奏。

缺少任何必要输入时，生成运行标记为 `FAILED` 并保存结构化诊断。

## 10.3 生成不变量

算法输出必须满足：

1. `RAMP` 明细与用户显式节奏一致，不得减少；
2. 每道工序累计计划量不得超过车型订单总量；
3. 必经工序在计划结束时累计量等于订单总量；
4. 非生产日不得排产，除非日历明确给出正产能系数；
5. 拟合只能通过后续正向产量完成，不得产生负产量或回改已确认数据；
6. 达到稳定段后，各依赖边累计进度差应符合项目采用的目标值；
7. 若约束不可同时满足，运行失败，不得擅自放宽；
8. `derived_completion_date` 取该车型全部必经工序完成订单量的最晚日期；
9. 同一输入摘要和算法版本必须生成相同结果。

## 10.4 数量语义

订单量不是所有工序明细之和。若每辆车都经过某一道必经工序，则应满足：

```text
SUM(该工序所有日期的 plan_quantity) = order_quantity
```

各工序分别计算累计量。不能把多道工序的计划量相加后与订单量比较。

---

# 11. 完整 MySQL 8.x DDL 基线

以下 DDL 展示核心数据库约束。树的无环与全连通、日期段不重叠、发布后不可修改等跨行规则仍由事务内应用逻辑保证。

```sql
CREATE TABLE process (
    uid BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    process_code VARCHAR(50) NOT NULL,
    process_name VARCHAR(100) NOT NULL,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3)
        ON UPDATE CURRENT_TIMESTAMP(3),
    UNIQUE KEY uk_process_code (process_code)
);

CREATE TABLE wagon_model (
    uid BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    model_code VARCHAR(50) NOT NULL,
    model_name VARCHAR(100) NOT NULL,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3)
        ON UPDATE CURRENT_TIMESTAMP(3),
    UNIQUE KEY uk_wagon_model_code (model_code)
);

CREATE TABLE model_process (
    uid BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    model_uid BIGINT UNSIGNED NOT NULL,
    process_uid BIGINT UNSIGNED NOT NULL,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    UNIQUE KEY uk_model_process (model_uid, process_uid),
    UNIQUE KEY uk_model_process_uid_model (uid, model_uid),
    CONSTRAINT fk_model_process_model FOREIGN KEY (model_uid)
        REFERENCES wagon_model(uid),
    CONSTRAINT fk_model_process_process FOREIGN KEY (process_uid)
        REFERENCES process(uid)
);

CREATE TABLE model_constraint_version (
    uid BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    model_uid BIGINT UNSIGNED NOT NULL,
    version_no INT UNSIGNED NOT NULL,
    anchor_model_process_uid BIGINT UNSIGNED NOT NULL,
    status VARCHAR(20) NOT NULL DEFAULT 'DRAFT',
    published_slot TINYINT GENERATED ALWAYS AS
        (CASE WHEN status = 'PUBLISHED' THEN 1 ELSE NULL END) STORED,
    created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    published_at DATETIME(3) NULL,
    remark VARCHAR(500) NULL,
    UNIQUE KEY uk_constraint_version (model_uid, version_no),
    UNIQUE KEY uk_constraint_uid_model (uid, model_uid),
    UNIQUE KEY uk_one_published_constraint (model_uid, published_slot),
    CONSTRAINT chk_constraint_status
        CHECK (status IN ('DRAFT', 'PUBLISHED', 'OBSOLETE')),
    CONSTRAINT chk_constraint_publish_time CHECK (
        (status = 'DRAFT' AND published_at IS NULL) OR
        (status IN ('PUBLISHED', 'OBSOLETE') AND published_at IS NOT NULL)
    ),
    CONSTRAINT fk_constraint_model FOREIGN KEY (model_uid)
        REFERENCES wagon_model(uid),
    CONSTRAINT fk_constraint_anchor FOREIGN KEY
        (anchor_model_process_uid, model_uid)
        REFERENCES model_process(uid, model_uid)
);

CREATE TABLE model_process_dependency (
    uid BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    constraint_version_uid BIGINT UNSIGNED NOT NULL,
    model_uid BIGINT UNSIGNED NOT NULL,
    parent_model_process_uid BIGINT UNSIGNED NOT NULL,
    child_model_process_uid BIGINT UNSIGNED NOT NULL,
    target_gap_quantity INT NOT NULL,
    sequence_no INT UNSIGNED NOT NULL,
    UNIQUE KEY uk_dependency_child
        (constraint_version_uid, child_model_process_uid),
    UNIQUE KEY uk_dependency_sequence
        (constraint_version_uid, parent_model_process_uid, sequence_no),
    UNIQUE KEY uk_dependency_uid_version (uid, constraint_version_uid),
    CONSTRAINT chk_dependency_not_self
        CHECK (parent_model_process_uid <> child_model_process_uid),
    CONSTRAINT fk_dependency_version FOREIGN KEY
        (constraint_version_uid, model_uid)
        REFERENCES model_constraint_version(uid, model_uid),
    CONSTRAINT fk_dependency_parent FOREIGN KEY
        (parent_model_process_uid, model_uid)
        REFERENCES model_process(uid, model_uid),
    CONSTRAINT fk_dependency_child_process FOREIGN KEY
        (child_model_process_uid, model_uid)
        REFERENCES model_process(uid, model_uid)
);

CREATE TABLE production_calendar (
    uid BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    calendar_code VARCHAR(50) NOT NULL,
    calendar_name VARCHAR(100) NOT NULL,
    timezone VARCHAR(50) NOT NULL DEFAULT 'Asia/Shanghai',
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3)
        ON UPDATE CURRENT_TIMESTAMP(3),
    UNIQUE KEY uk_calendar_code (calendar_code)
);

CREATE TABLE production_calendar_day (
    calendar_uid BIGINT UNSIGNED NOT NULL,
    calendar_date DATE NOT NULL,
    is_working_day BOOLEAN NOT NULL,
    capacity_factor DECIMAL(6,3) NOT NULL DEFAULT 1.000,
    remark VARCHAR(200) NULL,
    PRIMARY KEY (calendar_uid, calendar_date),
    CONSTRAINT chk_calendar_capacity CHECK (
        capacity_factor >= 0 AND
        (is_working_day = TRUE OR capacity_factor = 0)
    ),
    CONSTRAINT fk_calendar_day_calendar FOREIGN KEY (calendar_uid)
        REFERENCES production_calendar(uid)
);

CREATE TABLE production_project (
    uid BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    project_code VARCHAR(50) NOT NULL,
    project_name VARCHAR(200) NOT NULL,
    status VARCHAR(20) NOT NULL DEFAULT 'ACTIVE',
    created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3)
        ON UPDATE CURRENT_TIMESTAMP(3),
    UNIQUE KEY uk_project_code (project_code),
    CONSTRAINT chk_project_status CHECK (status IN ('ACTIVE', 'CLOSED'))
);

CREATE TABLE project_model (
    uid BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    project_uid BIGINT UNSIGNED NOT NULL,
    model_uid BIGINT UNSIGNED NOT NULL,
    constraint_version_uid BIGINT UNSIGNED NOT NULL,
    calendar_uid BIGINT UNSIGNED NOT NULL,
    order_quantity INT UNSIGNED NOT NULL,
    anchor_start_date DATE NOT NULL,
    created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3)
        ON UPDATE CURRENT_TIMESTAMP(3),
    UNIQUE KEY uk_project_model (project_uid, model_uid),
    UNIQUE KEY uk_project_model_uid_model (uid, model_uid),
    UNIQUE KEY uk_project_model_uid_constraint
        (uid, constraint_version_uid),
    UNIQUE KEY uk_project_model_uid_project_constraint
        (uid, project_uid, constraint_version_uid),
    CONSTRAINT chk_project_model_order CHECK (order_quantity > 0),
    CONSTRAINT fk_project_model_project FOREIGN KEY (project_uid)
        REFERENCES production_project(uid),
    CONSTRAINT fk_project_model_model FOREIGN KEY (model_uid)
        REFERENCES wagon_model(uid),
    CONSTRAINT fk_project_model_constraint FOREIGN KEY
        (constraint_version_uid, model_uid)
        REFERENCES model_constraint_version(uid, model_uid),
    CONSTRAINT fk_project_model_calendar FOREIGN KEY (calendar_uid)
        REFERENCES production_calendar(uid)
);

CREATE TABLE project_process_gap_override (
    project_model_uid BIGINT UNSIGNED NOT NULL,
    constraint_version_uid BIGINT UNSIGNED NOT NULL,
    dependency_uid BIGINT UNSIGNED NOT NULL,
    target_gap_quantity INT NOT NULL,
    reason VARCHAR(500) NULL,
    created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3)
        ON UPDATE CURRENT_TIMESTAMP(3),
    PRIMARY KEY (project_model_uid, dependency_uid),
    CONSTRAINT fk_gap_override_project_model FOREIGN KEY
        (project_model_uid, constraint_version_uid)
        REFERENCES project_model(uid, constraint_version_uid),
    CONSTRAINT fk_gap_override_dependency FOREIGN KEY
        (dependency_uid, constraint_version_uid)
        REFERENCES model_process_dependency(uid, constraint_version_uid)
);

CREATE TABLE project_anchor_rhythm_segment (
    uid BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    project_model_uid BIGINT UNSIGNED NOT NULL,
    effective_start_date DATE NOT NULL,
    effective_end_date DATE NULL,
    daily_quantity INT UNSIGNED NOT NULL,
    created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3)
        ON UPDATE CURRENT_TIMESTAMP(3),
    UNIQUE KEY uk_anchor_rhythm_start
        (project_model_uid, effective_start_date),
    CONSTRAINT chk_anchor_rhythm_quantity CHECK (daily_quantity > 0),
    CONSTRAINT chk_anchor_rhythm_dates CHECK (
        effective_end_date IS NULL OR
        effective_end_date >= effective_start_date
    ),
    CONSTRAINT fk_anchor_rhythm_project_model FOREIGN KEY (project_model_uid)
        REFERENCES project_model(uid)
);

CREATE TABLE project_ramp_rhythm (
    project_model_uid BIGINT UNSIGNED NOT NULL,
    model_uid BIGINT UNSIGNED NOT NULL,
    model_process_uid BIGINT UNSIGNED NOT NULL,
    plan_date DATE NOT NULL,
    plan_quantity INT UNSIGNED NOT NULL,
    created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3)
        ON UPDATE CURRENT_TIMESTAMP(3),
    PRIMARY KEY (project_model_uid, model_process_uid, plan_date),
    CONSTRAINT fk_ramp_project_model FOREIGN KEY
        (project_model_uid, model_uid)
        REFERENCES project_model(uid, model_uid),
    CONSTRAINT fk_ramp_model_process FOREIGN KEY
        (model_process_uid, model_uid)
        REFERENCES model_process(uid, model_uid)
);

CREATE TABLE plan_generation_run (
    uid BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    project_uid BIGINT UNSIGNED NOT NULL,
    algorithm_version VARCHAR(100) NOT NULL,
    input_revision CHAR(64) NOT NULL,
    input_snapshot JSON NOT NULL,
    status VARCHAR(20) NOT NULL DEFAULT 'PENDING',
    started_at DATETIME(3) NULL,
    finished_at DATETIME(3) NULL,
    diagnostics JSON NULL,
    created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    UNIQUE KEY uk_generation_run_uid_project (uid, project_uid),
    KEY idx_generation_project_created (project_uid, created_at),
    CONSTRAINT chk_generation_status CHECK (
        status IN ('PENDING', 'RUNNING', 'SUCCEEDED', 'FAILED')
    ),
    CONSTRAINT fk_generation_project FOREIGN KEY (project_uid)
        REFERENCES production_project(uid)
);

CREATE TABLE plan_version (
    uid BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    project_uid BIGINT UNSIGNED NOT NULL,
    version_no INT UNSIGNED NOT NULL,
    version_name VARCHAR(100) NULL,
    parent_version_uid BIGINT UNSIGNED NULL,
    generation_run_uid BIGINT UNSIGNED NULL,
    status VARCHAR(20) NOT NULL DEFAULT 'DRAFT',
    published_slot TINYINT GENERATED ALWAYS AS
        (CASE WHEN status = 'PUBLISHED' THEN 1 ELSE NULL END) STORED,
    created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    published_at DATETIME(3) NULL,
    remark VARCHAR(500) NULL,
    UNIQUE KEY uk_plan_version (project_uid, version_no),
    UNIQUE KEY uk_plan_version_uid_project (uid, project_uid),
    UNIQUE KEY uk_one_published_plan (project_uid, published_slot),
    UNIQUE KEY uk_plan_generation_run (generation_run_uid),
    CONSTRAINT chk_plan_version_status
        CHECK (status IN ('DRAFT', 'PUBLISHED', 'OBSOLETE')),
    CONSTRAINT chk_plan_version_publish_time CHECK (
        (status = 'DRAFT' AND published_at IS NULL) OR
        (status IN ('PUBLISHED', 'OBSOLETE') AND published_at IS NOT NULL)
    ),
    CONSTRAINT fk_plan_version_project FOREIGN KEY (project_uid)
        REFERENCES production_project(uid),
    CONSTRAINT fk_plan_version_parent FOREIGN KEY
        (parent_version_uid, project_uid)
        REFERENCES plan_version(uid, project_uid),
    CONSTRAINT fk_plan_version_generation FOREIGN KEY
        (generation_run_uid, project_uid)
        REFERENCES plan_generation_run(uid, project_uid)
);

CREATE TABLE plan_version_model (
    uid BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    project_uid BIGINT UNSIGNED NOT NULL,
    plan_version_uid BIGINT UNSIGNED NOT NULL,
    project_model_uid BIGINT UNSIGNED NOT NULL,
    model_uid BIGINT UNSIGNED NOT NULL,
    constraint_version_uid BIGINT UNSIGNED NOT NULL,
    order_quantity INT UNSIGNED NOT NULL,
    anchor_start_date DATE NOT NULL,
    derived_completion_date DATE NOT NULL,
    UNIQUE KEY uk_plan_version_model
        (plan_version_uid, project_model_uid),
    UNIQUE KEY uk_plan_version_model_uid_model (uid, model_uid),
    CONSTRAINT chk_version_model_order CHECK (order_quantity > 0),
    CONSTRAINT fk_version_model_version FOREIGN KEY
        (plan_version_uid, project_uid)
        REFERENCES plan_version(uid, project_uid),
    CONSTRAINT fk_version_model_project_model FOREIGN KEY
        (project_model_uid, project_uid, constraint_version_uid)
        REFERENCES project_model(uid, project_uid, constraint_version_uid),
    CONSTRAINT fk_version_model_model FOREIGN KEY
        (project_model_uid, model_uid)
        REFERENCES project_model(uid, model_uid),
    CONSTRAINT fk_version_model_constraint FOREIGN KEY (constraint_version_uid)
        REFERENCES model_constraint_version(uid)
);

CREATE TABLE plan_daily_detail (
    plan_version_model_uid BIGINT UNSIGNED NOT NULL,
    model_uid BIGINT UNSIGNED NOT NULL,
    plan_date DATE NOT NULL,
    model_process_uid BIGINT UNSIGNED NOT NULL,
    plan_quantity INT UNSIGNED NOT NULL DEFAULT 0,
    phase VARCHAR(20) NOT NULL,
    is_user_fixed BOOLEAN NOT NULL DEFAULT FALSE,
    PRIMARY KEY (plan_version_model_uid, plan_date, model_process_uid),
    CONSTRAINT chk_plan_daily_phase
        CHECK (phase IN ('RAMP', 'FITTING', 'STABLE')),
    CONSTRAINT fk_plan_daily_version_model FOREIGN KEY
        (plan_version_model_uid, model_uid)
        REFERENCES plan_version_model(uid, model_uid),
    CONSTRAINT fk_plan_daily_model_process FOREIGN KEY
        (model_process_uid, model_uid)
        REFERENCES model_process(uid, model_uid)
);
```

---

# 12. 索引与典型查询

唯一键和外键已覆盖大多数项目内查询。额外索引应以真实查询和 `EXPLAIN` 为依据，避免重复创建已有联合索引的最左前缀。

`plan_daily_detail` 主键 `(plan_version_model_uid, plan_date, model_process_uid)` 已覆盖"按某个版本车型查日计划"这一核心查询（见下），因此本基线不预先建立跨版本的 `plan_date`、`model_process_uid` 索引。若后续出现真实的跨版本日期报表或按工序全局统计需求，应在 `EXPLAIN` 证实主键无法满足后再针对该查询单独建索引，避免为未发生的查询预先付出维护成本。

查询某版本车型的日计划及工序名称：

```sql
SELECT
    pdd.plan_date,
    p.process_code,
    p.process_name,
    pdd.plan_quantity,
    pdd.phase,
    pdd.is_user_fixed
FROM plan_daily_detail pdd
JOIN model_process mp
    ON mp.uid = pdd.model_process_uid
JOIN process p
    ON p.uid = mp.process_uid
WHERE pdd.plan_version_model_uid = ?
ORDER BY pdd.plan_date, pdd.model_process_uid;
```

若需要按依赖树层级展示，应由服务层读取版本对应的树后进行遍历排序，不能使用工序 UID 代替业务顺序。

---

# 13. 事务与生命周期

以下操作必须使用数据库事务：

- 发布车型约束版本；
- 创建自动生成运行及其计划草稿；
- 复制计划版本及全部车型、日计划明细；
- 发布新计划并将原正式版本作废；
- 删除尚未发布的草稿及其明细。

发布计划时应锁定项目记录，避免两个请求同时成为正式版本。已发布和已作废版本不得物理删除或修改业务明细；主数据原则上只停用，不物理删除。

`model_constraint_version` 和 `plan_version` 都通过 `published_slot` 生成列加唯一键实现"同一车型/项目最多一个当前发布版本"。MySQL 的唯一约束是逐语句立即检查，不支持像 PostgreSQL 那样的 `DEFERRABLE` 延迟校验，因此同一事务内替换正式版本时，必须先把旧版本的 `status` 改为 `OBSOLETE`（使其 `published_slot` 回落为 `NULL`、释放唯一槽位），再把新版本的 `status` 改为 `PUBLISHED`。顺序颠倒会导致新版本更新时立即触发唯一键冲突，即便二者本应在事务提交后互不冲突。

---

# 14. 第二阶段扩展边界

第二阶段可以在当前模型之外增加实际生产进度、数据截止时点、冻结窗口和滚动生成运行。实际数据不能写入 `plan_daily_detail`，因为该表只表达计划输出。

本期不预建含义尚未确定的实际进度表，也不实现滚动重排逻辑。第一阶段只保证计划版本、生成运行和约束引用足够清晰，使第二阶段可以新增数据链路而不改写历史计划。

---

# 15. 设计结论

本方案确定：

1. 第一阶段数据库同时支持计划约束、自动生成过程和版本化计划结果；
2. 车型依赖树以锚点为根，边上的有符号差值表达父子累计进度关系；
3. 车型约束采用不可变版本，项目只能覆盖差值，不能悄然改变树结构；
4. 用户显式打通节奏与自动生成结果分表保存；
5. 自动计划明确区分打通、拟合和稳定阶段；
6. 拟合不得减少用户确认的前期产量，约束不可行时必须失败并诊断；
7. 完工日期由开工日期、订单量、日历和生产节奏推导，不作为用户输入硬约束；
8. 计划生成记录保存算法版本、输入摘要和诊断，支持结果复现；
9. 复合外键阻止计划版本与其他项目车型错误关联；
10. 每个项目最多一个正式计划版本，发布和替换通过事务完成；
11. 日计划继续采用长表，前端可以转换为日期×工序宽表；
12. 每日实际进度和滚动计划严格保留到第二阶段。
