# busy-caoch backend

基于 Fastify、TypeScript 和 MySQL 的后端服务。当前提供存活检查与数据库就绪检查接口。

## 运行

复制 `.env.example` 为 `.env`，填写数据库凭据后执行：

```bash
npm install
npm run dev
```

常用验证命令：

```bash
npm test
npm run build
npm audit
```

## 网络安全边界

本服务仅供内部网络访问，不面向公网直接提供服务。生产环境必须由受信任的内部反向代理
转发请求，并通过防火墙、安全组或容器网络阻止客户端直接访问应用监听端口。

生产模式会信任反向代理提供的 `X-Forwarded-*` 请求头。该设置以“所有请求均来自受信内部
代理”为前提；如果未来需要直接对外暴露服务，必须先将 `trustProxy` 改为明确的代理地址或
网段白名单，并重新评估认证、限流和传输加密策略。
