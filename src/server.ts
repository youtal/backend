/**
 * @fileoverview 后端服务进程入口。
 * @description
 * 位于最外层运行时边界，负责构造 Fastify 应用、监听配置的 HTTP 地址，并响应操作系统
 * 关闭信号。该文件协调服务启动和优雅退出，不定义路由或业务逻辑；数据库等资源通过
 * Fastify 生命周期 Hook 间接启动和释放。
 */

// buildApp 创建已经注册配置、数据库和路由的 Fastify 应用实例。
import { buildApp } from "./app";
// config 提供经过启动校验的监听地址和端口。
import { config } from "./config/env";

// app 是本进程唯一的 Fastify 应用实例；此时尚未开始监听端口。
const app = buildApp();
// shuttingDown 防止 SIGINT 和 SIGTERM 几乎同时到达时重复执行关闭流程。
let shuttingDown = false;

/**
 * @description
 * 优雅停止 HTTP 服务和应用依赖。实现时先用状态标记保证幂等，再启动 10 秒强制退出
 * 保护定时器，随后调用 app.close 停止接收请求并运行所有关闭 Hook；成功以 0 退出，
 * 超时或关闭失败则以 1 退出，便于进程管理器识别异常终止。
 *
 * @param signal 触发关闭的 Node.js 进程信号名称，例如 SIGINT 或 SIGTERM。
 * @returns 正常流程最终会终止进程；在重复调用时返回已解决的 Promise。
 */
async function shutdown(signal: NodeJS.Signals): Promise<void> {
  // 如果关闭流程已经启动，后续信号无需再次关闭相同资源。
  if (shuttingDown) {
    return;
  }

  // 在任何异步操作前设置标记，消除并发进入关闭流程的窗口。
  shuttingDown = true;
  // log.info(data, message) 记录触发关闭的信号，方便追踪进程退出原因。
  app.log.info({ signal }, "Shutting down server");

  // setTimeout(callback, delay) 创建最终保护：优雅关闭超过 10 秒时强制退出。
  const forceShutdown = setTimeout(
    /**
     * @description
     * 处理优雅关闭超时。若 app.close 在限定时间内没有结束，则记录错误并强制退出，
     * 避免容器或进程管理器无限等待一个无法完成资源清理的实例。
     *
     * @returns 无返回值；该回调会直接终止当前进程。
     */
    () => {
      app.log.error("Graceful shutdown timed out");
      // process.exit(1) 立即以失败状态退出；只在资源无法按时关闭时执行。
      process.exit(1);
    },
    // delay 参数以毫秒计，10_000 表示等待十秒。
    10_000,
  );
  // unref() 让这个保护定时器本身不会阻止已正常完成工作的 Node.js 进程退出。
  forceShutdown.unref();

  try {
    // app.close() 停止接收新请求、等待现有请求结束，并触发包括数据库在内的 onClose Hook。
    await app.close();
    // 正常关闭后取消强制退出定时器。
    clearTimeout(forceShutdown);
    // 以状态码 0 告知进程管理器本次退出是正常的。
    process.exit(0);
  } catch (error) {
    // err 是 Pino 识别异常对象的约定字段，会输出堆栈等诊断信息。
    app.log.error({ err: error }, "Failed to shut down cleanly");
    process.exit(1);
  }
}

/**
 * @description
 * 处理终端产生的 SIGINT（通常是 Ctrl+C）。回调把信号交给统一 shutdown 流程，
 * `void` 明确表示事件系统不消费异步返回值；process.once 保证监听器只执行一次。
 *
 * @returns 无返回值。
 */
function handleSigint(): void {
  void shutdown("SIGINT");
}

/**
 * @description
 * 处理 Docker、systemd 或编排平台通常发送的 SIGTERM。该方法与 SIGINT 共用同一个
 * 幂等关闭流程，确保部署停止和本地停止具有一致的资源清理行为。
 *
 * @returns 无返回值。
 */
function handleSigterm(): void {
  void shutdown("SIGTERM");
}

// process.once(event, listener) 注册仅执行一次的进程信号监听器。
process.once("SIGINT", handleSigint);
process.once("SIGTERM", handleSigterm);

try {
  // app.listen(options) 启动 HTTP 服务；host 决定监听网卡，port 决定 TCP 端口。
  await app.listen({ host: config.server.host, port: config.server.port });
} catch (error) {
  // fatal 表示服务无法启动的致命日志；err 字段保存原始异常。
  app.log.fatal({ err: error }, "Failed to start server");
  try {
    // 即使启动只完成了一部分，也执行 close 释放已经创建的插件资源。
    await app.close();
  } catch (closeError) {
    // 单独记录清理异常，避免它覆盖上方已经记录的原始启动失败原因。
    app.log.error(
      { err: closeError },
      "Failed to clean up after server startup failure",
    );
  }
  // 无论清理是否成功，都以失败状态退出，便于进程管理器执行既定重启策略。
  process.exit(1);
}
