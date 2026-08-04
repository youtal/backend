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

// LogLevel 限制 Pino 只接收内置日志等级，silent 用于显式关闭日志输出。
type LogLevel =
  | "trace"
  | "debug"
  | "info"
  | "warn"
  | "error"
  | "fatal"
  | "silent";

// Set 用于高效判断 NODE_ENV 是否属于允许值；泛型确保集合内容符合联合类型。
const nodeEnvironments = new Set<NodeEnvironment>([
  "development",
  "test",
  "production",
]);

// logLevels 是 Pino 默认支持的日志等级白名单。
const logLevels = new Set<LogLevel>([
  "trace",
  "debug",
  "info",
  "warn",
  "error",
  "fatal",
  "silent",
]);

/**
 * @description
 * 读取一个必填环境变量，并移除值两端的空白字符。实现时通过变量名称动态访问
 * 环境变量集合，再把 undefined、空字符串和纯空白统一视为无效配置。
 *
 * @param environment 要读取的环境变量集合。
 * @param name 环境变量名称，例如 DB_USER。
 * @returns 校验后的非空字符串。
 * @throws 当变量未定义、为空或只有空白字符时抛出异常，使应用快速启动失败。
 */
function required(environment: NodeJS.ProcessEnv, name: string): string {
  // environment[name] 按名称动态读取变量；可选链兼容变量不存在的情况。
  const value = environment[name]?.trim();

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
 * @param environment 要读取的环境变量集合。
 * @param name 环境变量名称。
 * @param fallback 变量未配置时采用的默认值。
 * @param minimum 允许的最小值。
 * @returns 位于 minimum 到 65535 之间的整数。
 * @throws 当配置值不是整数或超出允许范围时抛出异常。
 */
function integer(
  environment: NodeJS.ProcessEnv,
  name: string,
  fallback: number,
  minimum: number,
): number {
  // rawValue 保留环境变量最初的字符串形式，用于区分“未设置”和“设置错误”。
  const rawValue = environment[name];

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
 * @param environment 要读取的环境变量集合。
 * @returns 合法的运行环境；未配置时默认为 development。
 * @throws 当 NODE_ENV 不属于 development、test、production 时抛出异常。
 */
function nodeEnvironment(environment: NodeJS.ProcessEnv): NodeEnvironment {
  // value 是环境变量中的值，开发环境是本地运行时的安全默认值。
  const value = environment.NODE_ENV ?? "development";

  // Set.has(value) 判断配置是否在预定义白名单中。
  if (!nodeEnvironments.has(value as NodeEnvironment)) {
    throw new Error("NODE_ENV must be development, test, or production");
  }

  return value as NodeEnvironment;
}

/**
 * @description
 * 读取并校验 LOG_LEVEL。未配置或仅包含空白时采用 info；显式配置则必须属于 Pino
 * 内置日志等级，避免应用构造阶段才产生含义不清晰的日志器错误。
 *
 * @param environment 要读取的环境变量集合。
 * @returns 合法的 Pino 日志等级。
 * @throws 当 LOG_LEVEL 不属于支持的日志等级时抛出异常。
 */
function logLevel(environment: NodeJS.ProcessEnv): LogLevel {
  const value = environment.LOG_LEVEL?.trim() || "info";

  if (!logLevels.has(value as LogLevel)) {
    throw new Error(
      "LOG_LEVEL must be trace, debug, info, warn, error, fatal, or silent",
    );
  }

  return value as LogLevel;
}

/**
 * @description
 * 从指定的环境变量集合构造完整配置。解析过程校验必填项、整数范围和运行环境，
 * 并冻结根对象及分组对象；显式接收环境对象使测试无需修改全局 process.env。
 *
 * @param environment 要解析的环境变量集合，默认使用当前进程环境。
 * @returns 完成校验并冻结的应用配置。
 * @throws 当必填变量缺失，或环境名称、数值配置无效时抛出异常。
 */
export function loadConfig(environment: NodeJS.ProcessEnv = process.env) {
  // Object.freeze 防止其他模块在运行过程中替换配置字段。
  return Object.freeze({
    // environment 决定生产专用行为，例如是否信任反向代理请求头。
    environment: nodeEnvironment(environment),
    // server 保存 HTTP 服务相关配置，并单独冻结嵌套对象。
    server: Object.freeze({
      // host 是监听网卡地址；0.0.0.0 表示监听所有 IPv4 网络接口。
      host: environment.HOST?.trim() || "0.0.0.0",
      // port 是 HTTP 监听端口，默认 3746。
      port: integer(environment, "PORT", 3_746, 1),
      // logLevel 控制 Fastify/Pino 输出的最低日志级别。
      logLevel: logLevel(environment),
    }),
    // database 保存 MySQL 连接池所需的全部配置。
    database: Object.freeze({
      // host 是 MySQL 主机地址，默认连接本机。
      host: environment.DB_HOST?.trim() || "127.0.0.1",
      // port 是 MySQL TCP 端口，默认 3306。
      port: integer(environment, "DB_PORT", 3_306, 1),
      // user 是业务数据库用户，不应使用 root。
      user: required(environment, "DB_USER"),
      // password 是数据库密码；只存在于环境配置中，不应写入日志。
      password: required(environment, "DB_PASSWORD"),
      // name 是连接建立后默认选中的数据库名称。
      name: required(environment, "DB_DATABASE"),
      // connectionLimit 限制连接池最多同时维护的数据库连接数。
      connectionLimit: integer(environment, "DB_CONNECTION_LIMIT", 10, 1),
    }),
  });
}

// config 在模块首次加载时从进程环境生成，是应用运行期间共享的只读配置。
export const config = loadConfig();
