# 生产计划关系型数据库设计方案

## 1. 文档目的

本文档用于定义生产计划维护系统的关系型数据库结构，作为后续数据库建表、后端接口开发、前端计划维护及版本管理的统一设计依据。

本阶段设计遵循“控制开发范围、满足当前生产计划维护需求、保留必要扩展能力”的原则，重点解决以下业务问题：

- 维护统一的工序基础数据；
- 维护统一的车型基础数据；
- 一个生产项目可包含一个或多个车型；
- 每个项目可维护多个生产计划版本；
- 每个计划版本可分别维护项目内各车型的计划数量；
- 日计划以“日期 × 工序 × 计划数量”为核心数据；
- 数据库底层采用规范化长表存储，前端可转换为“日期为行、工序为列”的宽表形式进行维护；
- 保留计划版本历史，避免新版本覆盖旧版本数据。

---

## 2. 本期设计范围

本期数据库包含以下 8 张核心表：

1. `process`：工序基础表；
2. `wagon_model`：车型基础表；
3. `model_process`：车型与工序关系表；
4. `production_project`：生产项目表；
5. `project_model`：项目与车型关系表；
6. `plan_version`：项目计划版本表；
7. `plan_version_model`：计划版本车型表；
8. `plan_daily_detail`：日生产计划明细表。

### 2.1 明确不纳入本期范围的内容

为避免项目范围蔓延，本期暂不增加以下设计：

- 独立的 `production_plan` 计划主表；
- 主生产计划、交付计划、物料计划等“计划类型”体系；
- 实际生产完成数据；
- MES / APS 数据接口；
- 自动排产、滚动排产及动态重排；
- 生产异常、节拍、资源、班组、设备等扩展数据。

如后续业务确有需要，再基于当前结构独立扩展。

---

## 3. 核心设计原则

### 3.1 基础数据与业务数据分离

工序、车型作为基础主数据独立维护，不直接与具体项目、计划版本绑定。

### 3.2 项目与车型采用多对多关系建模

一个项目可以包含多个车型，同一车型也可以出现在多个不同项目中，因此通过 `project_model` 建立项目与车型的关联。

### 3.3 项目直接管理计划版本

当前阶段不单独建立“计划主表”，一个项目可直接拥有多个计划版本：

```text
production_project
        │
        ├── plan_version V1
        ├── plan_version V2
        └── plan_version V3
```

### 3.4 使用代理主键与业务唯一约束结合

对于具有独立业务含义、需要被下游表引用的实体或关系对象，统一使用 `uid` 作为代理主键，同时通过 `UNIQUE` 约束保证业务唯一性。

例如 `project_model`：

```text
uid
```

用于其他表引用；

```text
(project_uid, model_uid)
```

用于保证同一个项目下同一车型不能重复登记。

### 3.5 日计划底层采用长表结构

数据库不直接采用：

```text
日期 | 底架 | 钢结构 | 喷漆 | 交车
```

这样的固定工序宽表，而采用：

```text
日期 | 工序 | 计划数量
```

的长表存储方式。

前端在展示和编辑时再转换成宽表。

这样可以避免新增工序时修改数据库表结构。

---

# 4. 数据库总体关系

```text
┌──────────────────┐
│     process      │
│     工序主数据    │
└────────┬─────────┘
         │
         │
┌────────▼─────────┐
│  model_process   │
│   车型工序关系    │
└────────▲─────────┘
         │
         │
┌────────┴─────────┐
│  wagon_model   │
│     车型主数据    │
└────────┬─────────┘
         │
         │
┌────────▼─────────┐
│  project_model   │◄──────────────┐
│   项目车型关系    │               │
└────────┬─────────┘               │
         │                         │
         │                 ┌───────┴──────────┐
         │                 │ production_project│
         │                 │     生产项目      │
         │                 └───────┬──────────┘
         │                         │
         │                         ▼
         │                 ┌──────────────────┐
         │                 │   plan_version   │
         │                 │    计划版本       │
         │                 └────────┬─────────┘
         │                          │
         └──────────────┐           │
                        ▼           ▼
                  ┌──────────────────────┐
                  │ plan_version_model   │
                  │   版本车型关系        │
                  └──────────┬───────────┘
                             │
                             ▼
                  ┌──────────────────────┐
                  │  plan_daily_detail   │
                  │     日计划明细        │
                  └──────────────────────┘
```

---

# 5. 数据表设计

## 5.1 工序基础表 `process`

### 5.1.1 用途

维护系统中所有可使用的生产工序。

按照当前要求，本表仅保存 `uid` 与工序名称。

### 5.1.2 字段设计

| 字段 | 类型 | 约束 | 说明 |
|---|---|---|---|
| `uid` | BIGINT | PK, AUTO_INCREMENT | 工序唯一标识 |
| `process_name` | VARCHAR(100) | NOT NULL, UNIQUE | 工序名称 |

### 5.1.3 示例

| uid | process_name |
|---:|---|
| 1 | 下料 |
| 2 | 中梁 |
| 3 | 底架 |
| 4 | 钢结构 |
| 5 | 喷漆 |
| 6 | 落成 |
| 7 | 交车 |

---

## 5.2 车型基础表 `wagon_model`

### 5.2.1 用途

维护生产系统中所有车型基础信息。

按照当前要求，本表仅保存 `uid` 与车型名称。

### 5.2.2 字段设计

| 字段 | 类型 | 约束 | 说明 |
|---|---|---|---|
| `uid` | BIGINT | PK, AUTO_INCREMENT | 车型唯一标识 |
| `model_name` | VARCHAR(100) | NOT NULL, UNIQUE | 车型名称 |

### 5.2.3 示例

| uid | model_name |
|---:|---|
| 1 | C70E |
| 2 | X70 |
| 3 | SQ6 |
| 4 | NX70A |
| 5 | GN70 |

---

## 5.3 车型工序关系表 `model_process`

### 5.3.1 用途

定义某一车型包含哪些生产工序，以及各工序在该车型中的顺序。

工序顺序不直接维护在 `process` 表中，是因为同一工序在不同车型中的使用情况和顺序可能不同。

### 5.3.2 字段设计

| 字段 | 类型 | 约束 | 说明 |
|---|---|---|---|
| `model_uid` | BIGINT | PK, FK, NOT NULL | 车型 UID |
| `process_uid` | BIGINT | PK, FK, NOT NULL | 工序 UID |
| `sequence_no` | INT | NOT NULL | 工序排序号 |

### 5.3.3 主键

```text
(model_uid, process_uid)
```

### 5.3.4 唯一约束

```text
(model_uid, sequence_no)
```

用于避免同一车型出现两个相同排序号。

### 5.3.5 排序号建议

建议采用：

```text
10
20
30
40
```

而非：

```text
1
2
3
4
```

这样后续需要在两道工序之间插入新工序时，可直接增加：

```text
10
15
20
```

避免整体重新编号。

---

## 5.4 生产项目表 `production_project`

### 5.4.1 用途

维护所有生产项目。

一个项目可以包含一个或多个车型。

### 5.4.2 字段设计

| 字段 | 类型 | 约束 | 说明 |
|---|---|---|---|
| `uid` | BIGINT | PK, AUTO_INCREMENT | 项目唯一标识 |
| `project_code` | VARCHAR(50) | NOT NULL, UNIQUE | 项目编号 |
| `project_name` | VARCHAR(200) | NOT NULL | 项目名称 |
| `status` | VARCHAR(30) | NOT NULL | 项目状态 |
| `created_at` | DATETIME | NOT NULL | 创建时间 |

### 5.4.3 状态建议

当前可先使用简单状态：

```text
ACTIVE
CLOSED
```

如后续业务需要，再增加更多状态，不建议本阶段过度扩展。

---

## 5.5 项目车型关系表 `project_model`

### 5.5.1 用途

建立项目与车型之间的关系，并维护项目中对应车型的项目数量。

### 5.5.2 是否保留 `uid`

本设计确定：

> **保留 `uid`。**

虽然 `(project_uid, model_uid)` 已能够唯一确定一条业务记录，但 `project_model` 本身代表一个具有明确业务含义的对象：

> “某个具体项目中的某一种车型”。

保留独立 `uid` 可以显著简化后续 `plan_version_model` 等表的外键关系，避免联合主键持续向下传播。

### 5.5.3 字段设计

| 字段 | 类型 | 约束 | 说明 |
|---|---|---|---|
| `uid` | BIGINT | PK, AUTO_INCREMENT | 项目车型关系 UID |
| `project_uid` | BIGINT | FK, NOT NULL | 项目 UID |
| `model_uid` | BIGINT | FK, NOT NULL | 车型 UID |
| `project_quantity` | INT | NOT NULL | 项目中该车型总数量 |

### 5.5.4 唯一约束

```text
(project_uid, model_uid)
```

即同一项目中的同一车型只能存在一条记录。

### 5.5.5 设计含义

例如：

| uid | project_uid | model_uid | project_quantity |
|---:|---:|---:|---:|
| 101 | 1001 | 4 | 950 |
| 102 | 1001 | 5 | 600 |

表示：

```text
项目 1001
├── NX70A：950辆
└── GN70：600辆
```

---

## 5.6 项目计划版本表 `plan_version`

### 5.6.1 用途

维护同一项目的多个生产计划版本。

例如：

```text
SQ6项目
├── V1 原始计划
├── V2 调整计划
└── V3 最新执行计划
```

旧版本不得被新版本直接覆盖，以满足计划追溯和版本对比需要。

### 5.6.2 字段设计

| 字段 | 类型 | 约束 | 说明 |
|---|---|---|---|
| `uid` | BIGINT | PK, AUTO_INCREMENT | 计划版本 UID |
| `project_uid` | BIGINT | FK, NOT NULL | 所属项目 UID |
| `version_no` | INT | NOT NULL | 版本序号 |
| `version_name` | VARCHAR(100) | NULL | 版本名称 |
| `parent_version_uid` | BIGINT | FK, NULL | 来源版本 UID |
| `status` | VARCHAR(30) | NOT NULL | 版本状态 |
| `created_at` | DATETIME | NOT NULL | 创建时间 |
| `published_at` | DATETIME | NULL | 发布时间 |
| `remark` | VARCHAR(500) | NULL | 版本说明 |

### 5.6.3 唯一约束

```text
(project_uid, version_no)
```

同一项目下版本序号不得重复。

### 5.6.4 版本状态建议

```text
DRAFT       草稿
PUBLISHED   已发布
OBSOLETE    已作废
```

当前系统可约定：

- `DRAFT`：允许修改；
- `PUBLISHED`：正式版本，原则上不直接修改；
- `OBSOLETE`：已被新版本替代，但历史数据继续保留。

### 5.6.5 `parent_version_uid`

用于记录新版本从哪个旧版本复制或调整而来。

例如：

```text
V1 uid = 501
V2 uid = 502, parent_version_uid = 501
V3 uid = 503, parent_version_uid = 502
```

该字段用于版本追溯，不参与计划数据唯一性判断。

---

## 5.7 计划版本车型表 `plan_version_model`

### 5.7.1 用途

记录某一个计划版本下实际包含的项目车型，以及该版本对应的计划数量。

### 5.7.2 是否增加 `plan_uid`

本设计确定：

> **不增加 `plan_uid`。**

当前设计不存在独立的 `production_plan` 表，项目直接关联 `plan_version`。

因此计划版本本身已经通过：

```text
plan_version.project_uid
```

确定所属项目。

### 5.7.3 是否重复保存 `project_uid` 或 `model_uid`

不保存。

因为这些字段均可通过外键关系推导：

```text
plan_version_model
    │
    ├── plan_version_uid
    │      └── plan_version
    │             └── project_uid
    │
    └── project_model_uid
           └── project_model
                  ├── project_uid
                  └── model_uid
```

重复保存会增加数据不一致风险。

### 5.7.4 字段设计

| 字段 | 类型 | 约束 | 说明 |
|---|---|---|---|
| `uid` | BIGINT | PK, AUTO_INCREMENT | 版本车型关系 UID |
| `plan_version_uid` | BIGINT | FK, NOT NULL | 计划版本 UID |
| `project_model_uid` | BIGINT | FK, NOT NULL | 项目车型关系 UID |
| `plan_quantity` | INT | NOT NULL | 该版本中的计划数量 |

### 5.7.5 唯一约束

```text
(plan_version_uid, project_model_uid)
```

同一个计划版本中，同一个项目车型只能存在一条记录。

### 5.7.6 数据完整性要求

应保证：

```text
plan_version 所属 project_uid
=
project_model 所属 project_uid
```

例如，项目 A 的计划版本不能关联项目 B 的 `project_model`。

第一阶段建议由应用层在新增或修改 `plan_version_model` 时完成该业务校验，不使用复杂触发器或联合外键，以降低数据库结构复杂度。

---

## 5.8 日计划明细表 `plan_daily_detail`

### 5.8.1 用途

保存最终的日生产计划数据。

一条记录表达：

> 某计划版本中的某个车型，在某一天、某一道工序上的计划完成数量。

### 5.8.2 字段设计

| 字段 | 类型 | 约束 | 说明 |
|---|---|---|---|
| `plan_version_model_uid` | BIGINT | PK, FK, NOT NULL | 计划版本车型 UID |
| `plan_date` | DATE | PK, NOT NULL | 计划日期 |
| `process_uid` | BIGINT | PK, FK, NOT NULL | 工序 UID |
| `plan_quantity` | INT | NOT NULL | 当日该工序计划数量 |

### 5.8.3 主键

```text
(plan_version_model_uid, plan_date, process_uid)
```

本表不单独设置 `uid`。

原因是日计划明细属于典型明细数据，上述三个字段已经能够完整、稳定地唯一确定一条记录。

### 5.8.4 为什么不能只使用日期作为主键

日期仅在用户进入某个具体版本、具体车型后具有界面层面的唯一性。

数据库全局中，同一天可能同时存在：

- 多个项目；
- 多个计划版本；
- 多个车型；
- 多道工序。

因此：

```text
plan_date
```

不能作为数据库表的单独主键。

### 5.8.5 示例数据

底层数据：

| plan_version_model_uid | plan_date | process_uid | plan_quantity |
|---:|---|---:|---:|
| 10001 | 2026-08-01 | 3 | 10 |
| 10001 | 2026-08-01 | 4 | 8 |
| 10001 | 2026-08-01 | 5 | 6 |
| 10001 | 2026-08-02 | 3 | 12 |
| 10001 | 2026-08-02 | 4 | 10 |

前端可转换为：

| 日期 | 底架 | 钢结构 | 喷漆 |
|---|---:|---:|---:|
| 2026-08-01 | 10 | 8 | 6 |
| 2026-08-02 | 12 | 10 | 0 |

---

# 6. 表之间的关系

## 6.1 `wagon_model` 与 `process`

关系：

```text
wagon_model
    1
    │
    N
model_process
    N
    │
    1
process
```

表示一个车型具有多个工序，一个工序也可被多个车型使用。

---

## 6.2 `production_project` 与 `wagon_model`

通过 `project_model` 建立关系：

```text
production_project
    1
    │
    N
project_model
    N
    │
    1
wagon_model
```

---

## 6.3 `production_project` 与 `plan_version`

```text
production_project
    1
    │
    N
plan_version
```

一个项目可以存在多个计划版本。

---

## 6.4 `plan_version` 与 `project_model`

通过 `plan_version_model` 建立：

```text
plan_version
    1
    │
    N
plan_version_model
    N
    │
    1
project_model
```

---

## 6.5 `plan_version_model` 与 `plan_daily_detail`

```text
plan_version_model
    1
    │
    N
plan_daily_detail
```

一个计划版本车型具有多天、多工序的计划明细。

---

# 7. 完整 SQL 建表脚本

以下 SQL 以 MySQL 8.x 为参考。

```sql
CREATE TABLE process (
    uid BIGINT PRIMARY KEY AUTO_INCREMENT,
    process_name VARCHAR(100) NOT NULL UNIQUE
);


CREATE TABLE wagon_model (
    uid BIGINT PRIMARY KEY AUTO_INCREMENT,
    model_name VARCHAR(100) NOT NULL UNIQUE
);


CREATE TABLE model_process (
    model_uid BIGINT NOT NULL,
    process_uid BIGINT NOT NULL,
    sequence_no INT NOT NULL,

    PRIMARY KEY (model_uid, process_uid),

    CONSTRAINT uk_model_process_sequence
        UNIQUE (model_uid, sequence_no),

    CONSTRAINT fk_model_process_model
        FOREIGN KEY (model_uid)
        REFERENCES wagon_model(uid),

    CONSTRAINT fk_model_process_process
        FOREIGN KEY (process_uid)
        REFERENCES process(uid)
);


CREATE TABLE production_project (
    uid BIGINT PRIMARY KEY AUTO_INCREMENT,

    project_code VARCHAR(50) NOT NULL,
    project_name VARCHAR(200) NOT NULL,

    status VARCHAR(30) NOT NULL DEFAULT 'ACTIVE',

    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT uk_production_project_code
        UNIQUE (project_code)
);


CREATE TABLE project_model (
    uid BIGINT PRIMARY KEY AUTO_INCREMENT,

    project_uid BIGINT NOT NULL,
    model_uid BIGINT NOT NULL,

    project_quantity INT NOT NULL,

    CONSTRAINT uk_project_model
        UNIQUE (project_uid, model_uid),

    CONSTRAINT fk_project_model_project
        FOREIGN KEY (project_uid)
        REFERENCES production_project(uid),

    CONSTRAINT fk_project_model_model
        FOREIGN KEY (model_uid)
        REFERENCES wagon_model(uid),

    CONSTRAINT chk_project_model_quantity
        CHECK (project_quantity >= 0)
);


CREATE TABLE plan_version (
    uid BIGINT PRIMARY KEY AUTO_INCREMENT,

    project_uid BIGINT NOT NULL,

    version_no INT NOT NULL,
    version_name VARCHAR(100) NULL,

    parent_version_uid BIGINT NULL,

    status VARCHAR(30) NOT NULL DEFAULT 'DRAFT',

    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    published_at DATETIME NULL,

    remark VARCHAR(500) NULL,

    CONSTRAINT uk_plan_version
        UNIQUE (project_uid, version_no),

    CONSTRAINT fk_plan_version_project
        FOREIGN KEY (project_uid)
        REFERENCES production_project(uid),

    CONSTRAINT fk_plan_version_parent
        FOREIGN KEY (parent_version_uid)
        REFERENCES plan_version(uid)
);


CREATE TABLE plan_version_model (
    uid BIGINT PRIMARY KEY AUTO_INCREMENT,

    plan_version_uid BIGINT NOT NULL,
    project_model_uid BIGINT NOT NULL,

    plan_quantity INT NOT NULL,

    CONSTRAINT uk_plan_version_model
        UNIQUE (plan_version_uid, project_model_uid),

    CONSTRAINT fk_plan_version_model_version
        FOREIGN KEY (plan_version_uid)
        REFERENCES plan_version(uid),

    CONSTRAINT fk_plan_version_model_project_model
        FOREIGN KEY (project_model_uid)
        REFERENCES project_model(uid),

    CONSTRAINT chk_plan_version_model_quantity
        CHECK (plan_quantity >= 0)
);


CREATE TABLE plan_daily_detail (
    plan_version_model_uid BIGINT NOT NULL,

    plan_date DATE NOT NULL,

    process_uid BIGINT NOT NULL,

    plan_quantity INT NOT NULL DEFAULT 0,

    PRIMARY KEY (
        plan_version_model_uid,
        plan_date,
        process_uid
    ),

    CONSTRAINT fk_plan_daily_detail_version_model
        FOREIGN KEY (plan_version_model_uid)
        REFERENCES plan_version_model(uid),

    CONSTRAINT fk_plan_daily_detail_process
        FOREIGN KEY (process_uid)
        REFERENCES process(uid),

    CONSTRAINT chk_plan_daily_detail_quantity
        CHECK (plan_quantity >= 0)
);
```

---

# 8. 索引设计建议

主键和唯一约束已经自动形成部分索引。

为满足项目查询、版本查询及日期范围查询，建议补充以下索引。

```sql
CREATE INDEX idx_project_model_project
ON project_model(project_uid);


CREATE INDEX idx_project_model_model
ON project_model(model_uid);


CREATE INDEX idx_plan_version_project_status
ON plan_version(project_uid, status);


CREATE INDEX idx_plan_version_model_version
ON plan_version_model(plan_version_uid);


CREATE INDEX idx_plan_version_model_project_model
ON plan_version_model(project_model_uid);


CREATE INDEX idx_plan_daily_detail_date
ON plan_daily_detail(plan_date);


CREATE INDEX idx_plan_daily_detail_process_date
ON plan_daily_detail(process_uid, plan_date);
```

实际项目上线后，应根据真实 SQL 查询和执行计划再调整索引，不建议在初始阶段过度建立索引。

---

# 9. 典型业务查询

## 9.1 查询某个项目包含的车型

```sql
SELECT
    pm.uid AS project_model_uid,
    vm.uid AS model_uid,
    vm.model_name,
    pm.project_quantity
FROM project_model pm
JOIN wagon_model vm
    ON vm.uid = pm.model_uid
WHERE pm.project_uid = ?;
```

---

## 9.2 查询某项目的全部计划版本

```sql
SELECT
    uid,
    version_no,
    version_name,
    status,
    created_at,
    published_at
FROM plan_version
WHERE project_uid = ?
ORDER BY version_no DESC;
```

---

## 9.3 查询某计划版本中的车型

```sql
SELECT
    pvm.uid AS plan_version_model_uid,
    vm.model_name,
    pvm.plan_quantity
FROM plan_version_model pvm
JOIN project_model pm
    ON pm.uid = pvm.project_model_uid
JOIN wagon_model vm
    ON vm.uid = pm.model_uid
WHERE pvm.plan_version_uid = ?;
```

---

## 9.4 查询某版本车型的日计划

```sql
SELECT
    pdd.plan_date,
    p.uid AS process_uid,
    p.process_name,
    pdd.plan_quantity
FROM plan_daily_detail pdd
JOIN process p
    ON p.uid = pdd.process_uid
WHERE pdd.plan_version_model_uid = ?
ORDER BY
    pdd.plan_date,
    p.uid;
```

实际展示时，工序排序应优先关联 `model_process.sequence_no`。

---

# 10. 前端计划维护方式

数据库底层采用长表：

```text
plan_date
process_uid
plan_quantity
```

前端建议转换为：

```text
日期 | 工序A | 工序B | 工序C | 工序D
```

用户编辑完成后，再转换成多条 `plan_daily_detail` 数据保存。

例如用户维护：

| 日期 | 底架 | 钢结构 | 喷漆 | 交车 |
|---|---:|---:|---:|---:|
| 8月1日 | 10 | 8 | 6 | 5 |
| 8月2日 | 12 | 10 | 8 | 8 |

后端实际保存为：

```text
8月1日 + 底架   + 10
8月1日 + 钢结构 + 8
8月1日 + 喷漆   + 6
8月1日 + 交车   + 5

8月2日 + 底架   + 12
8月2日 + 钢结构 + 10
8月2日 + 喷漆   + 8
8月2日 + 交车   + 8
```

这样新增工序时只需增加 `process` 和 `model_process` 数据，无需修改 `plan_daily_detail` 表结构。

---

# 11. 版本维护原则

建议计划版本采用“复制后修改”的方式管理。

例如当前正式版本为 V2，需要形成 V3：

1. 创建新的 `plan_version`；
2. `parent_version_uid` 指向 V2；
3. 将 V2 的 `plan_version_model` 复制到 V3；
4. 将对应 `plan_daily_detail` 一并复制；
5. 在 V3 中进行调整；
6. V3 发布后，将 V2 状态修改为 `OBSOLETE`；
7. V2 数据仍永久保留。

原则上不要直接修改已正式发布并用于执行的旧版本计划。

---

# 12. 数据完整性规则

除数据库外键和唯一约束外，应用层还应实现以下校验。

## 12.1 项目车型一致性

`plan_version_model.project_model_uid` 所属项目必须与 `plan_version.project_uid` 一致。

---

## 12.2 车型工序一致性

保存 `plan_daily_detail` 时，应校验：

```text
process_uid
```

是否属于当前车型的 `model_process`。

原则上不允许给某车型录入其工艺路线之外的工序计划。

---

## 12.3 数量非负

以下字段原则上均不得小于 0：

```text
project_model.project_quantity
plan_version_model.plan_quantity
plan_daily_detail.plan_quantity
```

---

## 12.4 版本数量关系

通常应满足：

```text
计划版本车型数量
=
该版本车型最终计划生产数量
```

至于各工序累计数量是否必须等于 `plan_quantity`，应根据实际业务规则在应用层校验，不建议直接通过数据库 CHECK 强制约束。

---

# 13. 主键策略汇总

| 表 | 主键 | 业务唯一约束 |
|---|---|---|
| `process` | `uid` | `process_name` |
| `wagon_model` | `uid` | `model_name` |
| `model_process` | `(model_uid, process_uid)` | `(model_uid, sequence_no)` |
| `production_project` | `uid` | `project_code` |
| `project_model` | `uid` | `(project_uid, model_uid)` |
| `plan_version` | `uid` | `(project_uid, version_no)` |
| `plan_version_model` | `uid` | `(plan_version_uid, project_model_uid)` |
| `plan_daily_detail` | `(plan_version_model_uid, plan_date, process_uid)` | 主键本身 |

---

# 14. 最终确定的数据链路

最终业务数据链路为：

```text
生产项目
production_project
        │
        ↓
项目车型
project_model
        │
        ├────────────── wagon_model
        │
        ↓
计划版本
plan_version
        │
        ↓
计划版本车型
plan_version_model
        │
        ↓
日计划明细
plan_daily_detail
        │
        ├── 日期
        ├── 工序
        └── 计划数量
```

车型对应工序通过以下关系独立维护：

```text
wagon_model
        │
        ↓
model_process
        │
        ↓
process
```

---

# 15. 设计结论

本方案当前确定：

1. `project_model` 保留独立 `uid`；
2. `project_model` 同时通过 `(project_uid, model_uid)` 保证业务唯一；
3. 项目直接拥有多个 `plan_version`，不增加独立计划类型或计划主表；
4. `plan_version_model` 保留独立 `uid`；
5. `plan_version_model` 不增加 `plan_uid`；
6. `plan_version_model` 不重复保存 `project_uid`、`model_uid`；
7. `plan_daily_detail` 使用 `(plan_version_model_uid, plan_date, process_uid)` 作为联合主键；
8. 数据库底层使用长表保存日计划；
9. 前端通过透视方式呈现“日期为行、工序为列”的生产计划维护表；
10. 本阶段只解决生产计划基础维护与版本管理问题，不扩展至计划类型、实际进度、异常管理及动态排产领域。

该结构能够满足当前生产计划系统的核心开发需求，同时保持表结构清晰、关系稳定，并为后续必要扩展保留空间。
