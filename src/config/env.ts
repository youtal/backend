/**
 * @fileoverview 应用环境变量读取与校验中心。
 * @description
 * 位于基础配置层，在首次导入时加载 .env，将分散的 process.env 转换为经过校验、
 * 分组并冻结的 config 对象。其他模块只依赖该对象，不直接解析环境变量；任何必填项
 * 缺失或数值越界都会让进程在启动早期失败，避免服务带着无效配置继续运行。
 */

// 导入 dotenv/config 会在模块加载时读取项目根目录的 .env，并写入 process.env。
import "dotenv/config";

// NodeEnvironment 限制应用只接受三种明确的运行环境名称。
type NodeEnvironment = "development" | "test" | "production";

// Set 用于高效判断 NODE_ENV 是否属于允许值；泛型确保集合内容符合联合类型。
const nodeEnvironments = new Set<NodeEnvironment>([
  "development",
  "test",
  "production",
]);

/**
 * @description
 * 读取一个必填环境变量，并移除值两端的空白字符。实现时通过变量名称动态访问
 * process.env，再把 undefined、空字符串和纯空白统一视为无效配置。
 *
 * @param name 环境变量名称，例如 DB_USER。
 * @returns 校验后的非空字符串。
 * @throws 当变量未定义、为空或只有空白字符时抛出异常，使应用快速启动失败。
 */
function required(name: string): string {
  // process.env[name] 按名称动态读取变量；可选链兼容变量不存在的情况。
  const value = process.env[name]?.trim();

  // 空字符串和 undefined 都不能用于必填配置。
  if (!value) {
    throw new Error(`Missing required environment variable: ${name}`);
  }

  return value;
}

/**
 * @description
 * 读取并校验端口、连接数等整数配置。变量未设置时返回调用方给定的默认值；
 * 变量存在时则执行数值转换、整数检查和范围检查，不用默认值掩盖错误输入。
 *
 * @param name 环境变量名称。
 * @param fallback 变量未配置时采用的默认值。
 * @param minimum 允许的最小值。
 * @returns 位于 minimum 到 65535 之间的整数。
 * @throws 当配置值不是整数或超出允许范围时抛出异常。
 */
function integer(name: string, fallback: number, minimum: number): number {
  // rawValue 保留环境变量最初的字符串形式，用于区分“未设置”和“设置错误”。
  const rawValue = process.env[name];

  // 只有完全未设置时才使用默认值；无效字符串不会被静默替换。
  if (rawValue === undefined) {
    return fallback;
  }

  // Number 将字符串转换为数值，非法字符串会得到 NaN。
  const value = Number(rawValue);

  // Number.isInteger 排除 NaN、小数和无穷值，同时限制可接受范围。
  if (!Number.isInteger(value) || value < minimum || value > 65_535) {
    throw new Error(`${name} must be an integer between ${minimum} and 65535`);
  }

  return value;
}

/**
 * @description
 * 读取并校验 NODE_ENV。实现时以 development 作为缺省值，并通过预先构造的 Set
 * 执行白名单判断，确保下游代码只会收到受联合类型约束的环境名称。
 *
 * @returns 合法的运行环境；未配置时默认为 development。
 * @throws 当 NODE_ENV 不属于 development、test、production 时抛出异常。
 */
function nodeEnvironment(): NodeEnvironment {
  // value 是环境变量中的值，开发环境是本地运行时的安全默认值。
  const value = process.env.NODE_ENV ?? "development";

  // Set.has(value) 判断配置是否在预定义白名单中。
  if (!nodeEnvironments.has(value as NodeEnvironment)) {
    throw new Error("NODE_ENV must be development, test, or production");
  }

  return value as NodeEnvironment;
}

// Object.freeze 防止其他模块在运行过程中替换配置字段。
export const config = Object.freeze({
  // environment 决定生产专用行为，例如是否信任反向代理请求头。
  environment: nodeEnvironment(),
  // server 保存 HTTP 服务相关配置，并单独冻结嵌套对象。
  server: Object.freeze({
    // host 是监听网卡地址；0.0.0.0 表示监听所有 IPv4 网络接口。
    host: process.env.HOST?.trim() || "0.0.0.0",
    // port 是 HTTP 监听端口，默认 3746。
    port: integer("PORT", 3_746, 1),
    // logLevel 控制 Fastify/Pino 输出的最低日志级别。
    logLevel: process.env.LOG_LEVEL?.trim() || "info",
  }),
  // database 保存 MySQL 连接池所需的全部配置。
  database: Object.freeze({
    // host 是 MySQL 主机地址，默认连接本机。
    host: process.env.DB_HOST?.trim() || "127.0.0.1",
    // port 是 MySQL TCP 端口，默认 3306。
    port: integer("DB_PORT", 3_306, 1),
    // user 是业务数据库用户，不应使用 root。
    user: required("DB_USER"),
    // password 是数据库密码；只存在于环境配置中，不应写入日志。
    password: required("DB_PASSWORD"),
    // name 是连接建立后默认选中的数据库名称。
    name: required("DB_DATABASE"),
    // connectionLimit 限制连接池最多同时维护的数据库连接数。
    connectionLimit: integer("DB_CONNECTION_LIMIT", 10, 1),
  }),
});
