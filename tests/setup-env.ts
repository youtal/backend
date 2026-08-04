/**
 * @fileoverview 测试进程环境初始化器。
 * @description
 * 在测试文件加载前提供不会连接真实服务的数据库配置占位值，使全新检出的项目无需
 * 本地 .env 也能导入应用模块。具体数据库行为均由各测试中的内存替身控制。
 */

// 空值合并只补充缺失项，允许 CI 显式提供自己的测试配置。
process.env.NODE_ENV ??= "test";
process.env.DB_USER ??= "test";
process.env.DB_PASSWORD ??= "test";
process.env.DB_DATABASE ??= "test";
