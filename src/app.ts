/**
 * @fileoverview Fastify 应用装配入口。
 * @description
 * 位于服务启动层与各功能插件之间，负责创建 Fastify 实例并集中注册日志策略、
 * 错误处理器、数据库插件和业务路由。该文件只完成应用装配，不监听端口，
 * 因而既可由 server.ts 用于生产启动，也可被测试代码直接构造和注入请求。
 */

// Fastify 是本项目的 HTTP 框架；FastifyInstance 是应用实例的 TypeScript 类型。
import Fastify, { type FastifyInstance } from "fastify";
// TypeBoxTypeProvider 只参与类型检查，让 Fastify 根据 TypeBox 路由 Schema 推导类型。
import type { TypeBoxTypeProvider } from "@fastify/type-provider-typebox";

// config 是启动时完成校验的只读运行配置。
import { config } from "./config/env";
// healthRoutes 封装存活检查和就绪检查路由。
import { healthRoutes } from "./modules/health/health.routes";
// databasePlugin 负责创建、验证以及关闭 MySQL 连接池。
import { databasePlugin } from "./plugins/database";
// registerErrorHandlers 注册统一的 404 和异常响应规则。
import { registerErrorHandlers } from "./shared/errors/error-handler";

/**
 * @description
 * 构造并配置一个 Fastify 应用，但不在这里监听网络端口。实现时先根据集中配置
 * 创建启用结构化日志的实例，再依次注册错误处理、数据库和健康检查路由。
 *
 * 将“构造应用”和“启动进程”分离后，测试代码可以直接获得应用实例，
 * 使用 Fastify 的 inject 方法发起内存内请求，而不必真正占用端口。
 *
 * @returns 已完成插件和路由注册、但尚未调用 listen 的 Fastify 应用实例。
 */
export function buildApp(): FastifyInstance {
  // Fastify(options) 创建应用实例。options 用于配置日志和代理信任策略。
  const app = Fastify({
    logger: {
      // level 控制最低日志级别，例如 info、warn 或 error。
      level: config.server.logLevel,
      // redact 指定需要从结构化日志中遮盖的字段，防止令牌和 Cookie 泄漏。
      redact: ["req.headers.authorization", "req.headers.cookie"],
    },
    // 本服务仅允许内部网络通过受信反向代理访问；生产环境据此信任 X-Forwarded-* 请求头。
    // 部署时不得把应用监听端口直接暴露到公网，具体安全边界见 README.md。
    trustProxy: config.environment === "production",
    // withTypeProvider 仅增强编译期类型推导，不改变 Fastify 的运行时行为。
  }).withTypeProvider<TypeBoxTypeProvider>();

  // 错误处理器应在路由开始处理请求前完成注册。
  registerErrorHandlers(app);
  // register(plugin) 把数据库插件加入 Fastify 生命周期；启动失败会阻止服务监听。
  app.register(databasePlugin);
  // prefix 会把插件中的 /health/* 路由统一挂载到 /api/v1/health/*。
  app.register(healthRoutes, { prefix: "/api/v1" });

  // 返回完成配置但尚未 listen 的应用实例。
  return app;
}
