/**
 * @fileoverview 可公开业务异常定义。
 * @description
 * 位于共享错误层，为 Service、路由或其他业务代码提供统一的预期异常类型。
 * 统一错误处理器依据该类型决定哪些状态码和消息可以安全返回客户端；未知异常不会
 * 经由本类型包装，从而仍会被隐藏为通用的 HTTP 500 响应。
 */

/**
 * @description
 * 表示业务代码主动产生、可以安全返回给客户端的预期异常。实例同时保存 HTTP 状态码、
 * 稳定业务错误码和公开消息，由全局错误处理器转换成统一 JSON 结构。
 *
 * 未包装成 AppError 的未知异常会由统一错误处理器转换为通用 500 响应，
 * 从而避免把内部堆栈、SQL 或其他敏感实现细节暴露给客户端。
 */
export class AppError extends Error {
  /**
   * @description
   * 创建业务异常。实现时使用原生 Error 初始化消息、堆栈和可选原因链，再把错误名称
   * 设为 AppError，便于日志、调试器和 instanceof 检查准确识别。
   *
   * @param statusCode 返回给客户端的 HTTP 状态码，例如 404 或 409。
   * @param code 稳定、可供客户端程序判断的业务错误码。
   * @param message 可以安全展示给客户端的错误说明。
   * @param options 原生 ErrorOptions，可通过 cause 保存底层异常原因。
   * @returns 新创建的 AppError 实例。
   */
  constructor(
    // public readonly 参数属性会自动创建同名只读实例字段。
    public readonly statusCode: number,
    public readonly code: string,
    message: string,
    options?: ErrorOptions,
  ) {
    // super(message, options) 调用原生 Error 构造器，初始化消息、堆栈和可选 cause。
    super(message, options);
    // 显式名称让日志和调试器能够区分业务异常与普通 Error。
    this.name = "AppError";
  }
}
