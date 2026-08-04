/**
 * @fileoverview 健康检查路由测试。
 * @description
 * 使用可控的数据库替身和 Fastify 内存请求验证存活、就绪及依赖故障响应，不建立真实
 * MySQL 连接，保证测试快速且可重复。
 */

import assert from "node:assert/strict";
import { describe, it } from "node:test";
import Fastify from "fastify";
import type { Pool } from "mysql2/promise";

import { healthRoutes } from "../../src/modules/health/health.routes";

/**
 * @description
 * 创建只实现健康路由所需 query 方法的数据库连接池替身，并将路由注册到独立应用。
 *
 * @param query 数据库探活时调用的可控异步函数。
 * @returns 已完成初始化的 Fastify 测试应用。
 */
async function buildHealthApp(query: (sql: string) => Promise<unknown>) {
  const app = Fastify({ logger: false });
  app.decorate("database", { query } as unknown as Pool);
  await app.register(healthRoutes, { prefix: "/api/v1" });
  await app.ready();
  return app;
}

describe("health routes", () => {
  it("reports process liveness without querying the database", async () => {
    let queryCount = 0;
    const app = await buildHealthApp(async () => {
      queryCount += 1;
    });

    try {
      const response = await app.inject({ method: "GET", url: "/api/v1/health/live" });
      assert.equal(response.statusCode, 200);
      assert.deepEqual(response.json(), { status: "ok" });
      assert.equal(queryCount, 0);
    } finally {
      await app.close();
    }
  });

  it("reports readiness after a successful database probe", async () => {
    const statements: string[] = [];
    const app = await buildHealthApp(async (sql) => {
      statements.push(sql);
    });

    try {
      const response = await app.inject({ method: "GET", url: "/api/v1/health/ready" });
      assert.equal(response.statusCode, 200);
      assert.deepEqual(response.json(), { status: "ready" });
      assert.deepEqual(statements, ["SELECT 1"]);
    } finally {
      await app.close();
    }
  });

  it("returns 503 without leaking details when the database probe fails", async () => {
    const app = await buildHealthApp(async () => {
      throw new Error("sensitive database failure");
    });

    try {
      const response = await app.inject({ method: "GET", url: "/api/v1/health/ready" });
      assert.equal(response.statusCode, 503);
      assert.deepEqual(response.json(), { status: "not_ready" });
      assert.doesNotMatch(response.body, /sensitive/);
    } finally {
      await app.close();
    }
  });
});
