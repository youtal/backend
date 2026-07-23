/**
 * @fileoverview Fastify 统一错误响应注册器。
 * @description
 * 位于 HTTP 接口层的公共边界，负责把未匹配路由、Schema 校验异常、业务异常和未知异常
 * 转换为一致的 JSON 响应。该文件确保客户端获得稳定错误码和 requestId，同时只在服务端
 * 日志中保留未知异常细节，避免泄漏堆栈、SQL 或其他内部信息。
 */

// FastifyInstance 是 Fastify 应用实例类型；type-only 导入不会生成运行时代码。
import type { FastifyInstance } from "fastify";

// AppError 用于识别业务代码主动抛出的、允许公开错误信息的异常。
import { AppError } from "./app-error";

/**
 * @description
 * 为 Fastify 实例注册统一的 404 和全局异常处理器。实现时分别调用
 * setNotFoundHandler 和 setErrorHandler；函数只修改传入实例的处理规则，不启动服务。
 *
 * @param fastify 需要安装错误处理规则的 Fastify 应用实例。
 * @returns 无返回值；处理器会立即注册到传入实例。
 */
export function registerErrorHandlers(fastify: FastifyInstance): void {
  // setNotFoundHandler(handler) 覆盖 Fastify 默认的未匹配路由响应。
  fastify.setNotFoundHandler(
    /**
     * @description
     * 处理没有匹配路由的请求。回调固定返回 HTTP 404，并附带 Fastify 请求 ID，
     * 使客户端报告可以与服务端访问日志关联；它不回显用户请求路径或内部路由信息。
     *
     * @param request 当前 Fastify 请求，用于读取唯一 request.id。
     * @param reply 当前 Fastify 响应，用于设置 404 状态并发送 JSON。
     * @returns Fastify 响应对象，由框架负责完成发送。
     */
    (request, reply) =>
      // reply.code(404) 设置 HTTP 状态，send(body) 发送统一 JSON 错误结构。
      reply.code(404).send({
        error: {
          // code 是供调用方稳定判断的机器可读错误码。
          code: "ROUTE_NOT_FOUND",
          // message 是面向调用方的简短说明，不泄漏服务器内部信息。
          message: "Route not found",
          // request.id 是 Fastify 为每个请求生成的追踪标识，可用于关联服务端日志。
          requestId: request.id,
        },
      }),
  );

  // setErrorHandler(handler) 捕获路由、Hook 和请求处理过程中抛出的异常。
  // error 是捕获到的异常，request 是当前请求，reply 用于设置响应。
  fastify.setErrorHandler(
    /**
     * @description
     * 把请求处理异常分类为校验错误、AppError 和未知异常。前两类返回可公开信息；
     * 未知异常先写入结构化日志，再统一返回不含内部细节的 HTTP 500 响应。
     *
     * @param error Fastify 捕获的异常，可能来自 Schema、路由、Hook 或业务代码。
     * @param request 当前 Fastify 请求，用于记录日志和提供 requestId。
     * @param reply 当前 Fastify 响应，用于选择状态码并发送统一错误结构。
     * @returns Fastify 响应对象，由框架继续完成序列化和发送。
     */
    (error, request, reply) => {
      // Fastify 的 Schema 校验错误带有 validation 属性；以下检查同时兼容 unknown 类型。
      if (
        typeof error === "object" &&
        error !== null &&
        "validation" in error &&
        error.validation
      ) {
        // 参数、查询字符串或请求体不符合 Schema 时返回 HTTP 400。
        return reply.code(400).send({
          error: {
            code: "VALIDATION_ERROR",
            message: "Request validation failed",
            requestId: request.id,
          },
        });
      }

      // instanceof 用于判断异常是否是业务层明确创建的 AppError。
      if (error instanceof AppError) {
        // AppError 中的状态码、错误码和消息都由业务代码显式指定，可安全返回。
        return reply.code(error.statusCode).send({
          error: {
            code: error.code,
            message: error.message,
            requestId: request.id,
          },
        });
      }

      // 未知异常只写入服务端结构化日志，不把具体异常内容发送给客户端。
      request.log.error({ err: error }, "Unhandled request error");

      // 对未知异常统一返回不包含内部细节的 HTTP 500 响应。
      return reply.code(500).send({
        error: {
          code: "INTERNAL_SERVER_ERROR",
          message: "Internal server error",
          requestId: request.id,
        },
      });
    },
  );
}
