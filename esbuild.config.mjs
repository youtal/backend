/**
 * @fileoverview 后端服务生产构建配置。
 * @description
 * 位于项目构建工具层，使用 esbuild 把 src/server.ts 及全部项目内部模块合并为单个
 * ESM 文件，并生成独立 Source Map。第三方 npm 包保持为运行时依赖，避免 Fastify、
 * mysql2 等 Node.js 包的动态行为在打包时被错误改写。
 */

// build 是 esbuild 的异步构建函数，接收入口、目标平台和输出策略等配置。
import { build } from "esbuild";
// rm 是 Node.js Promise 文件 API，用于在构建前删除旧的产物目录。
import { rm } from "node:fs/promises";

// rm(path, options) 仅清理项目内的 dist；recursive 删除目录内容，force 允许目录不存在。
await rm("dist", { recursive: true, force: true });

// build(options) 执行一次生产构建；发生解析或转换错误时会拒绝 Promise 并使脚本失败。
await build({
  // entryPoints 指定模块依赖图的唯一入口，esbuild 会从这里递归发现项目内部模块。
  entryPoints: ["src/server.ts"],
  // outdir 是所有构建产物的目标目录。
  outdir: "dist",
  // entryNames 固定入口产物名称，使启动命令始终可以运行 dist/server.js。
  entryNames: "server",
  // bundle 把入口引用的项目内部模块合并到入口产物中。
  bundle: true,
  // platform=node 启用 Node.js 内置模块和包解析规则。
  platform: "node",
  // format=esm 保留现代 ECMAScript Module 输出，与 package.json 的 type=module 一致。
  format: "esm",
  // target 控制语法降级范围，并与 package.json 声明的最低 Node.js 版本保持一致。
  target: "node20",
  // packages=external 保留第三方包导入；生产环境仍需安装 dependencies。
  packages: "external",
  // sourcemap=external 生成独立的 server.js.map，便于生产堆栈映射且不增大 JS 本体。
  sourcemap: "external",
  // sourcesContent 把原始 TypeScript 内容写入 Source Map，支持完整源码定位。
  sourcesContent: true,
  // treeShaking 删除确定未使用的内部导出，但不会压缩变量名或日志内容。
  treeShaking: true,
  // logLevel=info 输出产物名称、大小及构建失败信息。
  logLevel: "info",
});
