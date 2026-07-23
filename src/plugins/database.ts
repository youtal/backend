/**
 * @fileoverview MySQL 连接池 Fastify 插件。
 * @description
 * 位于基础设施层，负责根据集中配置创建 mysql2 连接池、在 HTTP 服务启动前验证连接、
 * 把连接池装饰到 Fastify 实例，并在应用关闭时释放所有连接。上层路由和 Repository
 * 通过 fastify.database 使用连接池，不需要自行管理连接生命周期。
 */

// fastify-plugin 的 fp 包装器用于声明插件元数据，并让装饰器对后续插件可见。
import fp from "fastify-plugin";
// mysql2/promise 提供基于 Promise 的 MySQL 客户端；Pool 和 RowDataPacket 仅用于类型检查。
import mysql, { type Pool, type RowDataPacket } from "mysql2/promise";

// config 提供已经校验并冻结的数据库连接参数。
import { config } from "../config/env";

// 模块扩充把 database 属性加入 FastifyInstance 的全局类型定义。
declare module "fastify" {
  interface FastifyInstance {
    // database 是共享的 mysql2 连接池，路由可通过 fastify.database 使用它。
    database: Pool;
  }
}

// ConnectionInfo 描述数据库连接验证 SQL 返回的一行数据。
interface ConnectionInfo extends RowDataPacket {
  // databaseName 是当前连接默认使用的数据库。
  databaseName: string;
  // mysqlVersion 是服务端 MySQL 版本字符串。
  mysqlVersion: string;
  // user 是 MySQL 实际完成认证的 user@host 账户。
  user: string;
}

/**
 * @description
 * 执行一条只读查询，确认连接池可以完成认证并访问目标数据库。实现时一次性读取
 * MySQL 版本、实际认证账户和当前数据库，以便启动日志准确反映连接目标。
 *
 * @param database mysql2 创建的连接池。
 * @returns MySQL 版本、认证账户和当前数据库信息。
 * @throws 当查询失败或 MySQL 未返回预期结果行时抛出异常。
 */
export async function checkDatabaseConnection(
  database: Pool,
): Promise<ConnectionInfo> {
  // Pool.query<T>(sql) 执行 SQL；泛型指定结果行数组的类型。
  // 解构赋值只取 mysql2 返回元组中的 rows，忽略第二项字段元数据。
  const [rows] = await database.query<ConnectionInfo[]>(
    `SELECT
       VERSION() AS mysqlVersion,
       CURRENT_USER() AS user,
       DATABASE() AS databaseName`,
  );

  // connectionInfo 取查询结果第一行；正常情况下该 SELECT 必定返回一行。
  const connectionInfo = rows[0];

  // 防御性检查避免把 undefined 当作有效连接结果返回。
  if (!connectionInfo) {
    throw new Error("MySQL connection check returned no rows");
  }

  return connectionInfo;
}

/**
 * @description
 * Fastify 数据库插件。fastify-plugin 的 fp 函数接收插件回调和元数据，将其包装成
 * 对后续插件可见的具名插件；插件初始化失败会阻止 Fastify 完成启动。
 */
export const databasePlugin = fp(
  /**
   * @description
   * 初始化应用级 MySQL 连接池。实现顺序为：按配置创建连接池、执行启动查询、
   * 将连接池挂载到 Fastify，再注册 onClose 清理 Hook；任一步验证失败都会先释放资源。
   *
   * @param fastify 当前 Fastify 应用实例，由插件系统自动传入。
   * @returns Promise 在连接池验证、装饰器和关闭 Hook 全部注册后解决。
   * @throws 当 MySQL 连接或验证查询失败时抛出带原始 cause 的启动异常。
   */
  async (fastify) => {
    // mysql.createPool(options) 创建按需复用 TCP 连接的 MySQL 连接池。
    const database = mysql.createPool({
      // host：MySQL 服务的主机名或 IP 地址。
      host: config.database.host,
      // port：MySQL 监听的 TCP 端口。
      port: config.database.port,
      // user/password：用于 MySQL 身份认证的业务账户凭据。
      user: config.database.user,
      password: config.database.password,
      // database：每个新连接默认选中的数据库。
      database: config.database.name,
      // connectionLimit：池内允许同时存在的最大连接数量。
      connectionLimit: config.database.connectionLimit,
      // enableKeepAlive：启用 TCP Keep-Alive，帮助发现失效的长连接。
      enableKeepAlive: true,
    });

    try {
      // connection 保存启动检查结果，用于记录实际连接目标，不包含密码。
      const connection = await checkDatabaseConnection(database);
      // log.info(data, message) 把连接信息作为结构化字段输出。
      fastify.log.info(connection, "MySQL connection established");
    } catch (error) {
      // 若启动检查失败，立即释放连接池，避免失败启动时遗留资源。
      await database.end();
      // cause 保留底层 mysql2 异常，便于日志显示完整原因链。
      throw new Error("Unable to connect to MySQL", { cause: error });
    }

    // decorate(name, value) 把连接池挂载为 fastify.database。
    fastify.decorate("database", database);
    // addHook("onClose", handler) 在 app.close 时关闭池内所有 MySQL 连接。
    /**
     * @description
     * Fastify 应用关闭回调。调用 mysql2 Pool.end，等待池内连接释放，确保进程退出前
     * 不再保留数据库套接字。
     *
     * @returns 连接池完全关闭后解决的 Promise。
     */
    fastify.addHook("onClose", async () => database.end());
  },
  // name 是插件标识，可供 Fastify 处理依赖关系和诊断信息。
  { name: "database" },
);
