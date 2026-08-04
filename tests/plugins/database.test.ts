/**
 * @fileoverview 数据库连接探测函数测试。
 * @description
 * 通过最小连接池替身验证探测 SQL、返回数据和空结果防御分支，不访问外部数据库。
 */

import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { Pool } from "mysql2/promise";

import { checkDatabaseConnection } from "../../src/plugins/database";

describe("checkDatabaseConnection", () => {
  it("returns the first row produced by the connection metadata query", async () => {
    let statement = "";
    const expected = {
      databaseName: "busy_caoch",
      mysqlVersion: "8.4.0",
      user: "busy_caoch@%",
    };
    const database = {
      query: async (sql: string) => {
        statement = sql;
        return [[expected], []];
      },
    } as unknown as Pool;

    const result = await checkDatabaseConnection(database);

    assert.deepEqual(result, expected);
    assert.match(statement, /VERSION\(\)/);
    assert.match(statement, /CURRENT_USER\(\)/);
    assert.match(statement, /DATABASE\(\)/);
  });

  it("rejects an unexpected empty query result", async () => {
    const database = {
      query: async () => [[], []],
    } as unknown as Pool;

    await assert.rejects(
      checkDatabaseConnection(database),
      /MySQL connection check returned no rows/,
    );
  });
});
