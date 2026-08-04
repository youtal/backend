/**
 * @fileoverview 统一 HTTP 错误处理器测试。
 * @description
 * 使用 Fastify 内存注入覆盖 404、Schema 校验、业务异常和未知异常，确认公开响应结构
 * 稳定且未知内部错误不会泄漏给客户端。
 */

import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import Fastify, { type FastifyInstance } from "fastify";

import { AppError } from "../../src/shared/errors/app-error";
import { registerErrorHandlers } from "../../src/shared/errors/error-handler";

describe("registerErrorHandlers", () => {
  let app: FastifyInstance;

  before(async () => {
    app = Fastify({ logger: false });
    registerErrorHandlers(app);
    app.post(
      "/validated",
      {
        schema: {
          body: {
            type: "object",
            required: ["name"],
            properties: { name: { type: "string" } },
          },
        },
      },
      async () => ({ ok: true }),
    );
    app.get("/business-error", async () => {
      throw new AppError(409, "RESOURCE_CONFLICT", "Resource already exists");
    });
    app.get("/unknown-error", async () => {
      throw new Error("database password accidentally appeared here");
    });
    await app.ready();
  });

  after(async () => app.close());

  it("returns the unified response for an unknown route", async () => {
    const response = await app.inject({ method: "GET", url: "/missing" });
    const body = response.json();

    assert.equal(response.statusCode, 404);
    assert.equal(body.error.code, "ROUTE_NOT_FOUND");
    assert.equal(body.error.message, "Route not found");
    assert.equal(typeof body.error.requestId, "string");
  });

  it("normalizes Fastify schema validation errors", async () => {
    const response = await app.inject({
      method: "POST",
      url: "/validated",
      payload: {},
    });

    assert.equal(response.statusCode, 400);
    assert.equal(response.json().error.code, "VALIDATION_ERROR");
  });

  it("exposes explicitly safe AppError details", async () => {
    const response = await app.inject({ method: "GET", url: "/business-error" });
    const error = response.json().error;

    assert.equal(response.statusCode, 409);
    assert.deepEqual(error, {
      code: "RESOURCE_CONFLICT",
      message: "Resource already exists",
      requestId: error.requestId,
    });
  });

  it("hides unknown error details behind a generic 500 response", async () => {
    const response = await app.inject({ method: "GET", url: "/unknown-error" });

    assert.equal(response.statusCode, 500);
    assert.equal(response.json().error.code, "INTERNAL_SERVER_ERROR");
    assert.doesNotMatch(response.body, /database password/);
  });
});
