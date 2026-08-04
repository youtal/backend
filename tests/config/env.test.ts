/**
 * @fileoverview 环境配置模块测试。
 * @description
 * 通过纯配置加载函数验证默认值、显式配置和失败分支，不修改测试进程的全局环境。
 */

import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { loadConfig } from "../../src/config/env";

describe("environment configuration", () => {
  it("applies documented defaults while preserving required database settings", () => {
    const config = loadConfig({
      DB_USER: "app",
      DB_PASSWORD: "secret",
      DB_DATABASE: "busy_caoch",
    });

    assert.deepEqual(config, {
      environment: "development",
      server: { host: "0.0.0.0", port: 3746, logLevel: "info" },
      database: {
        host: "127.0.0.1",
        port: 3306,
        user: "app",
        password: "secret",
        name: "busy_caoch",
        connectionLimit: 10,
      },
    });
  });

  it("trims strings and parses valid integer overrides", () => {
    const config = loadConfig({
      NODE_ENV: "test",
      HOST: " 127.0.0.1 ",
      PORT: "8080",
      LOG_LEVEL: "warn",
      DB_HOST: " db.internal ",
      DB_PORT: "3307",
      DB_USER: " app ",
      DB_PASSWORD: " secret ",
      DB_DATABASE: " service ",
      DB_CONNECTION_LIMIT: "25",
    });

    assert.deepEqual(config, {
      environment: "test",
      server: { host: "127.0.0.1", port: 8080, logLevel: "warn" },
      database: {
        host: "db.internal",
        port: 3307,
        user: "app",
        password: "secret",
        name: "service",
        connectionLimit: 25,
      },
    });
  });

  it("fails fast when a required setting is missing", () => {
    assert.throws(
      () => loadConfig({ DB_USER: "app", DB_DATABASE: "busy_caoch" }),
      /Missing required environment variable: DB_PASSWORD/,
    );
  });

  it("rejects invalid integer and environment values", () => {
    const databaseEnvironment = {
      DB_USER: "app",
      DB_PASSWORD: "secret",
      DB_DATABASE: "busy_caoch",
    };
    assert.throws(
      () => loadConfig({ ...databaseEnvironment, PORT: "12.5" }),
      /PORT must be an integer between 1 and 65535/,
    );
    assert.throws(
      () => loadConfig({ ...databaseEnvironment, NODE_ENV: "staging" }),
      /NODE_ENV must be development, test, or production/,
    );
    assert.throws(
      () => loadConfig({ ...databaseEnvironment, LOG_LEVEL: "verbose" }),
      /LOG_LEVEL must be trace, debug, info, warn, error, fatal, or silent/,
    );
  });
});
