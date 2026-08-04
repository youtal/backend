/**
 * @fileoverview HTTP 健康检查路由模块。
 * @description
 * 位于接口层，通过 Fastify 插件暴露存活检查和就绪检查。存活检查只判断 Node.js
 * 进程能否响应请求；就绪检查额外执行无副作用 SQL 来确认 MySQL 可用，供 Docker、
 * 反向代理或负载均衡器决定实例是否应接收业务流量。
 */

// TypeBox 的 Type 工厂用于创建运行时 JSON Schema，同时保留静态 TypeScript 类型。
import { Type } from "@sinclair/typebox";
// FastifyPluginAsyncTypebox 表示一个支持 TypeBox 类型推导的异步 Fastify 插件。
import type { FastifyPluginAsyncTypebox } from "@fastify/type-provider-typebox";

// LiveResponse 定义存活检查成功响应：status 只能是字面量 "ok"。
const LiveResponse = Type.Object({
  status: Type.Literal("ok"),
});

// ReadyResponse 只描述 HTTP 200 的依赖正常状态。
const ReadyResponse = Type.Object({
  status: Type.Literal("ready"),
});

// NotReadyResponse 只描述 HTTP 503 的依赖异常状态，避免响应码和状态语义交叉。
const NotReadyResponse = Type.Object({
  status: Type.Literal("not_ready"),
});

/**
 * @description
 * 向当前 Fastify 作用域注册两个健康检查 GET 路由。实现时为每个响应声明 TypeBox
 * Schema，使运行时序列化规则与 TypeScript 返回类型保持一致；该函数自身不监听端口。
 *
 * @param fastify 当前插件作用域中的 Fastify 实例；由 fastify.register 自动传入。
 * @returns Promise 在两个路由完成注册后解决，不产生业务响应数据。
 */
export const healthRoutes: FastifyPluginAsyncTypebox = async (fastify) => {
  // fastify.get(path, options, handler) 注册一个只响应 GET 方法的路由。
  fastify.get(
    // path 会与 app.ts 注册插件时提供的 /api/v1 前缀拼接。
    "/health/live",
    {
      schema: {
        // tags 是接口分类元数据，未来可供 OpenAPI 文档插件使用。
        tags: ["health"],
        // response[200] 指定成功响应的序列化和校验 Schema。
        response: { 200: LiveResponse },
      },
    },
    /**
     * @description
     * 处理存活检查请求。该回调不访问数据库或其他外部依赖，只要事件循环能够执行到此处
     * 就返回固定成功状态，因此可用于判断进程本身是否存活。
     *
     * @returns 固定的 `{ status: "ok" }` 响应。
     */
    async () => ({ status: "ok" }) as const,
  );

  // 就绪检查用于判断服务是否具备接收业务流量的条件。
  fastify.get(
    "/health/ready",
    {
      schema: {
        tags: ["health"],
        // 200 表示依赖正常，503 表示服务暂时不能处理业务请求。
        response: { 200: ReadyResponse, 503: NotReadyResponse },
      },
    },
    /**
     * @description
     * 处理就绪检查请求。实现时通过共享连接池执行 `SELECT 1`：查询成功返回 HTTP 200，
     * 查询失败则记录完整服务端日志并返回 HTTP 503，且不会把数据库异常暴露给客户端。
     *
     * @param _request 当前 Fastify 请求对象；路由无需读取请求内容，以下划线标记未使用。
     * @param reply Fastify 响应对象，用于在依赖异常时设置 HTTP 503 并发送响应。
     * @returns 数据库可用时返回 ready；不可用时返回由 reply.send 生成的 503 响应。
     */
    async (_request, reply) => {
      try {
        // mysql2 Pool.query(sql) 从连接池借用连接执行 SQL；SELECT 1 是无副作用探活语句。
        await fastify.database.query("SELECT 1");
        // as const 保留 "ready" 字面量类型，以匹配 TypeBox 推导的响应类型。
        return { status: "ready" } as const;
      } catch (error) {
        // Fastify/Pino 的 log.error 会以结构化 JSON 记录原始异常，便于服务端排障。
        fastify.log.error({ err: error }, "MySQL readiness check failed");
        // reply.code(503) 设置状态码，send(body) 立即发送符合 Schema 的响应体。
        return reply.code(503).send({ status: "not_ready" });
      }
    },
  );
};
