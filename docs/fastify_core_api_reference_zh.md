# 核心 API

> **适用范围**：Fastify v5，依据 Fastify 官方 `latest` Reference 编制。  
> **文档定位**：面向已经熟悉 TypeScript 语法、了解 Node.js 基础的开发者。  
> **说明**：本文重点整理日常项目中最常使用的核心 API，而不是逐项复制全部底层配置。部分高级 API 仅在自定义路由器、序列化器、约束策略或底层 HTTP 行为时使用。

---

## Fastify(options)

### 作用

创建 Fastify 应用实例。返回的 `FastifyInstance` 是路由注册中心、插件容器、生命周期管理器、Schema 注册中心和日志入口。

### 参数

`options` 为可选配置对象。常用字段如下：

| 参数 | 说明 |
|---|---|
| `logger` | 是否启用日志，或传入 Pino 日志配置。默认关闭。 |
| `loggerInstance` | 直接提供已经创建的日志实例。不能与 `logger` 同时使用。 |
| `bodyLimit` | 默认请求体大小上限，单位为字节。默认值为 `1048576`，即 1 MiB。 |
| `connectionTimeout` | HTTP 连接超时时间，单位为毫秒。默认 `0`，表示不主动设置超时。 |
| `keepAliveTimeout` | HTTP/1 Keep-Alive 超时时间，单位为毫秒。 |
| `requestTimeout` | 接收完整请求数据的超时时间，单位为毫秒。 |
| `pluginTimeout` | 插件启动超时时间，单位为毫秒。 |
| `trustProxy` | 是否信任反向代理，也可配置受信任代理范围或判断函数。 |
| `genReqId` | 自定义请求 ID 生成函数。 |
| `requestIdHeader` | 指定从哪个请求头读取请求 ID。 |
| `disableRequestLogging` | 是否关闭 Fastify 自动生成的请求开始和请求完成日志。 |
| `exposeHeadRoutes` | 是否自动为 `GET` 路由生成对应的 `HEAD` 路由。 |
| `return503OnClosing` | 服务关闭期间是否对新请求返回 `503`。 |
| `https` | 配置 TLS/HTTPS。 |
| `http2` | 是否使用 Node.js HTTP/2 服务器。 |
| `ajv` | 配置 Fastify 内置 Ajv 校验器。 |
| `serializerOpts` | 配置响应序列化器。 |
| `routerOptions` | 配置底层路由器，例如大小写、尾斜杠和参数长度等规则。 |

### 返回值

返回 `FastifyInstance`。

### 示例

```ts
import Fastify from 'fastify'

const app = Fastify({
  logger: true,
  bodyLimit: 2 * 1024 * 1024,
  requestTimeout: 30_000,
  trustProxy: true
})
```

### 注意事项

- Fastify 日志在创建实例时决定是否启用，实例创建后不能再把已关闭的日志动态开启。
- 容器环境中通常需要让 `listen()` 监听 `0.0.0.0`。
- 不要因为 TypeScript 类型存在，就省略运行时 Schema 校验。

---

## route(options)

### 作用

使用完整声明方式注册一条路由。该方法能够配置 HTTP 方法、路径、请求与响应 Schema、路由级 Hook、日志、超时和自定义元数据。

### 参数

| 参数 | 说明 |
|---|---|
| `method` | HTTP 方法，可为 `GET`、`HEAD`、`TRACE`、`DELETE`、`OPTIONS`、`PATCH`、`PUT`、`POST` 等，也可以是方法数组。 |
| `url` / `path` | 路由路径，支持 `/users/:id` 这样的路径参数以及 `*` 通配符。 |
| `schema` | 声明 `params`、`querystring`、`headers`、`body`、`response` 的 JSON Schema。 |
| `handler` | 真正执行业务处理的函数，接收 `request` 和 `reply`。 |
| `onRequest` | 路由级最早期 Hook。此时 `request.body` 尚未解析。 |
| `preParsing` | 请求体解析前执行，可转换原始请求流。 |
| `preValidation` | Schema 校验前执行，可转换或补充待校验数据。 |
| `preHandler` | handler 前执行，常用于认证、权限、幂等和业务前置检查。 |
| `preSerialization` | 响应序列化前执行，可调整对象型响应。 |
| `onSend` | 响应发送前执行，此时 payload 通常已经序列化。 |
| `onResponse` | 响应完成后执行，适合统计、审计和监控。 |
| `onTimeout` | 请求处理超时时触发。 |
| `onError` | 当前路由发生错误时触发，用于附加日志或监控，不用于替代错误处理器。 |
| `errorHandler` | 当前路由专用错误处理器，优先级高于作用域级 `setErrorHandler()`。 |
| `attachValidation` | 为 `true` 时，校验错误写入 `request.validationError`，而不是立即交给错误处理器。 |
| `exposeHeadRoute` | 是否为当前 `GET` 路由自动创建 `HEAD` 路由。 |
| `bodyLimit` | 当前路由请求体大小上限，单位为字节。 |
| `handlerTimeout` | 当前路由完整生命周期的超时时间，单位为毫秒。 |
| `config` | 自定义路由元数据，可供 Hook、插件或日志逻辑读取。 |
| `logLevel` | 当前路由使用的日志级别。 |
| `logSerializers` | 当前路由使用的日志序列化器。 |
| `constraints` | 路由匹配约束，例如 `version`、`host` 或自定义约束。 |
| `version` | 兼容 semver 的接口版本配置。新代码更推荐通过 `constraints.version` 表达。 |
| `prefixTrailingSlash` | 在带前缀插件中处理 `/` 路由，可为 `both`、`slash`、`no-slash`。 |
| `validatorCompiler` | 当前路由专用请求校验编译器。 |
| `serializerCompiler` | 当前路由专用响应序列化编译器。 |
| `schemaErrorFormatter` | 当前路由专用 Schema 校验错误格式化函数。 |
| `childLoggerFactory` | 当前路由专用请求子日志工厂。 |

### `schema` 常用字段

| 字段 | 说明 |
|---|---|
| `params` | 路径参数 Schema。 |
| `querystring` / `query` | 查询字符串 Schema。 |
| `headers` | 请求头 Schema。 |
| `body` | 请求体 Schema。 |
| `response` | 响应 Schema，通常按 HTTP 状态码声明。 |

### 返回值

返回当前 `FastifyInstance`，可以继续链式注册。

### 示例

```ts
app.route({
  method: 'POST',
  url: '/users',
  schema: {
    body: {
      type: 'object',
      required: ['name', 'email'],
      additionalProperties: false,
      properties: {
        name: { type: 'string', minLength: 1 },
        email: { type: 'string', minLength: 3 }
      }
    },
    response: {
      201: {
        type: 'object',
        required: ['id', 'name', 'email'],
        properties: {
          id: { type: 'integer' },
          name: { type: 'string' },
          email: { type: 'string' }
        }
      }
    }
  },
  preHandler: [app.authenticate],
  handler: async (request, reply) => {
    const user = await app.userService.create(request.body)
    return reply.code(201).send(user)
  }
})
```

### 注意事项

- 普通函数形式的 `handler` 中，`this` 会绑定到当前 Fastify 实例；箭头函数没有该绑定。
- `response` Schema 不只是文档，还会参与字段过滤和响应序列化。
- `onResponse` 执行时响应已经发送，不能再修改响应内容。
- `attachValidation: true` 后，必须自行检查并处理 `request.validationError`。

---

## get(path, options?, handler)

## post(path, options?, handler)

## put(path, options?, handler)

## patch(path, options?, handler)

## delete(path, options?, handler)

## head(path, options?, handler)

## options(path, options?, handler)

### 作用

使用简写方式注册对应 HTTP 方法的路由。其本质仍然是调用完整的路由注册模型。

### 参数

| 参数 | 说明 |
|---|---|
| `path` | 路由路径。 |
| `options` | 可选路由配置，字段与 `route(options)` 基本一致，但不再需要填写 `method` 和 `url`。 |
| `handler` | 路由处理函数。也可以直接写入 `options.handler`。 |

### 返回值

返回当前 `FastifyInstance`。

### 示例

```ts
app.get('/users/:id', {
  schema: {
    params: {
      type: 'object',
      required: ['id'],
      properties: {
        id: { type: 'integer', minimum: 1 }
      }
    }
  }
}, async request => {
  return app.userService.findById(request.params.id)
})
```

### 注意事项

- 不要同时在 `options.handler` 和第三个参数中声明 handler，否则会产生重复 handler 错误。
- 动态路径参数使用 `:name`，通配符使用 `*`。
- 静态路由的匹配优先级高于参数路由和通配路由。

---

## all(path, options?, handler)

### 作用

为 Fastify 支持的全部 HTTP 方法注册相同处理逻辑。

### 参数

与路由简写方法一致。

### 返回值

返回当前 `FastifyInstance`。

### 示例

```ts
app.all('/maintenance', async (_request, reply) => {
  return reply.code(503).send({
    code: 'SERVICE_UNAVAILABLE',
    message: '系统维护中'
  })
})
```

### 注意事项

通常只适用于统一拦截、维护页或特殊网关逻辑，不建议在普通业务接口中大量使用。

---

## register(plugin, options?)

### 作用

注册插件。插件可以包含路由、Hook、Decorator、Schema、数据库连接、缓存连接或其他插件。

默认情况下，每次 `register()` 都会创建新的封装作用域。

### 参数

| 参数 | 说明 |
|---|---|
| `plugin` | 插件函数。可使用 `async` 函数返回 Promise，也可使用回调风格并调用 `done()`。 |
| `options` | 传给插件的配置对象。 |
| `options.prefix` | 为插件内注册的路由统一添加前缀。 |
| `options.logLevel` | 设置插件作用域中的日志级别。 |
| `options.logSerializers` | 设置插件作用域中的日志序列化器。 |

### 返回值

返回当前 `FastifyInstance`，注册过程由 Fastify 启动系统管理。

### 示例

```ts
import type { FastifyPluginAsync } from 'fastify'

const usersPlugin: FastifyPluginAsync = async app => {
  app.get('/users', async () => {
    return []
  })
}

app.register(usersPlugin, {
  prefix: '/api'
})
```

最终路由为：

```text
GET /api/users
```

### 注意事项

- 父作用域注册的能力对子作用域可见，子作用域注册的能力不会自动反向污染父作用域。
- 插件加载顺序会影响依赖可见性。
- 不要在同一个插件函数中混用 `async` 返回 Promise 和 `done()` 回调。
- 使用 `fastify-plugin` 包装插件后，默认封装行为和 `prefix` 等选项的处理方式会发生变化。

---

## after(callback?)

### 作用

在当前插件加载队列执行完成后运行回调，常用于检查插件启动错误或执行依赖于前序插件的逻辑。

### 参数

| 参数 | 说明 |
|---|---|
| `callback` | 可选回调，通常接收插件启动过程中产生的错误。 |

### 返回值

返回当前 Fastify 实例或可等待对象，具体取决于调用方式和类型定义。

### 示例

```ts
app.register(databasePlugin)

app.after(error => {
  if (error) {
    app.log.error(error)
  }
})
```

### 注意事项

普通应用更常通过插件注册顺序和 `ready()` 管理启动过程。只有需要明确插入启动阶段逻辑时才使用 `after()`。

---

## ready(callback?)

### 作用

等待所有已注册插件完成加载和启动。常用于启动前检查、测试准备和读取完整路由信息。

### 参数

| 参数 | 说明 |
|---|---|
| `callback` | 可选回调。省略时返回 Promise。 |

### 返回值

- 不传回调：返回 `Promise<void>`。
- 传入回调：完成后调用回调。

### 示例

```ts
await app.ready()

app.log.info('all plugins are ready')
```

### 注意事项

- `listen()` 内部会等待 `ready()`，通常无需在 `listen()` 前手动调用。
- 测试中可先 `await app.ready()`，再检查 Decorator、插件和路由状态。

---

## listen(options, callback?)

### 作用

启动 HTTP 服务器并监听端口、主机或 Unix Socket。调用时会先完成插件启动阶段。

### 参数

| 参数 | 说明 |
|---|---|
| `port` | 监听端口。省略或设为 `0` 时，系统自动选择可用端口。 |
| `host` | 监听地址。默认通常为 `localhost`。 |
| `listenTextResolver` | 自定义启动完成日志文本。 |
| 其他字段 | 支持 Node.js `server.listen()` 相关字段，例如 `exclusive`、`ipv6Only` 等。 |
| `callback` | 可选回调，形式通常为 `(error, address) => void`。 |

### 返回值

- 不传回调：返回 `Promise<string>`，解析值为监听地址。
- 传入回调：通过回调返回错误和监听地址。

### 示例

```ts
const address = await app.listen({
  port: 3000,
  host: '0.0.0.0'
})

app.log.info({ address }, 'server started')
```

### 注意事项

- Docker 或其他容器环境通常应监听 `0.0.0.0`。
- 服务启动失败时，应记录错误并退出进程。
- `listen()` 不应放入用于单元测试的 `buildApp()` 中。

---

## addresses()

### 作用

获取服务器当前正在监听的全部地址。

### 参数

无。

### 返回值

返回地址对象数组。若尚未调用 `listen()`，或者已经调用 `close()`，返回空数组。

### 示例

```ts
await app.listen({ port: 3000 })

console.log(app.addresses())
```

---

## close(callback?)

### 作用

优雅关闭 Fastify 服务，停止接收新请求，并执行 `preClose`、`onClose` 等关闭阶段 Hook。

### 参数

| 参数 | 说明 |
|---|---|
| `callback` | 可选回调。省略时返回 Promise。 |

### 返回值

- 不传回调：返回 `Promise<void>`。
- 传回调：关闭完成后调用回调。

### 示例

```ts
process.on('SIGTERM', async () => {
  try {
    await app.close()
    process.exit(0)
  } catch (error) {
    app.log.error(error)
    process.exit(1)
  }
})
```

### 注意事项

- 关闭期间新请求默认会得到 `503`，具体行为受 `return503OnClosing` 配置影响。
- WebSocket 等升级连接不会被普通 HTTP Server 自动跟踪，应在 `preClose` 中显式关闭。
- 数据库、Redis 和消息队列连接应在 `onClose` Hook 中释放。

---

## hasRoute(options)

### 作用

判断指定路由是否已经注册。

### 参数

| 参数 | 说明 |
|---|---|
| `method` | 必填，HTTP 方法。 |
| `url` | 必填，注册时使用的路由路径。 |
| `constraints` | 可选，版本、Host 或自定义约束。 |

### 返回值

返回 `boolean`。

### 示例

```ts
const exists = app.hasRoute({
  method: 'GET',
  url: '/users/:id'
})
```

---

## findRoute(options)

### 作用

从底层路由器中查找已经注册的路由。

### 参数

与 `hasRoute(options)` 基本一致。

### 返回值

找到时返回路由信息对象，未找到时返回 `null`。

### 示例

```ts
const route = app.findRoute({
  method: 'GET',
  url: '/users/:id'
})

if (route) {
  console.log(route.params)
}
```

---

## addHook(name, handler)

### 作用

注册请求生命周期 Hook 或应用生命周期 Hook。

### 参数

#### 请求与响应 Hook

| Hook 名称 | 执行时机 | 常见用途 |
|---|---|---|
| `onRequest` | 收到请求后最早阶段 | 请求日志、黑白名单、快速认证。 |
| `preParsing` | 请求体解析前 | 解压、转换原始请求流。 |
| `preValidation` | Schema 校验前 | 参数规范化、补充字段。 |
| `preHandler` | handler 前 | 认证、授权、数据库业务前置检查。 |
| `preSerialization` | 响应序列化前 | 包装对象响应、转换结果。 |
| `onError` | 请求生命周期出现错误后 | 错误日志、监控上报。 |
| `onSend` | 响应发送前 | 设置响应头、调整最终 payload。 |
| `onResponse` | 响应发送完成后 | 耗时统计、审计和指标上报。 |
| `onTimeout` | 请求超时、Socket 已断开时 | 超时监控和资源清理。 |
| `onRequestAbort` | 客户端中止请求时 | 取消业务任务、记录中断。 |

#### 应用 Hook

| Hook 名称 | 执行时机 | 常见用途 |
|---|---|---|
| `onReady` | 应用启动完成、开始监听前 | 最终启动检查。 |
| `onListen` | 监听成功后 | 启动通知、注册服务发现。 |
| `preClose` | 服务关闭早期 | 主动停止长连接、消费循环。 |
| `onClose` | 服务关闭阶段 | 释放数据库、Redis 等资源。 |
| `onRoute` | 每次注册路由时 | 读取或修改路由配置。 |
| `onRegister` | 创建新的插件封装作用域时 | 插件级初始化和作用域观察。 |

### 返回值

返回当前 `FastifyInstance`。

### 示例

```ts
app.addHook('preHandler', async (request, reply) => {
  if (!request.headers.authorization) {
    return reply.code(401).send({
      code: 'UNAUTHORIZED',
      message: '缺少认证信息'
    })
  }
})
```

### 注意事项

- 使用 `async`/Promise 风格时，不要再声明或调用 `done()`。
- `onRequest` 和 `preParsing` 阶段的 `request.body` 为 `undefined`。
- Hook 受封装作用域影响，只会应用于当前作用域及其子作用域。
- `onResponse` 中不能重新发送响应。
- `onError` 不能替代 `setErrorHandler()`。

---

## decorate(name, value, dependencies?)

### 作用

向当前 `FastifyInstance` 添加自定义属性或方法，适合暴露数据库、Service、Repository、认证函数或工具方法。

### 参数

| 参数 | 说明 |
|---|---|
| `name` | Decorator 名称。 |
| `value` | 要添加的值、对象或函数。 |
| `dependencies` | 可选，当前 Decorator 依赖的其他 Decorator 名称数组。 |

### 返回值

返回当前 `FastifyInstance`。

### 示例

```ts
app.decorate('math', {
  add(a: number, b: number) {
    return a + b
  }
})

const result = app.math.add(1, 2)
```

TypeScript 声明合并：

```ts
declare module 'fastify' {
  interface FastifyInstance {
    math: {
      add(a: number, b: number): number
    }
  }
}
```

### 注意事项

- Decorator API 是同步 API。异步初始化应放到插件中，并通过 `fastify-plugin` 管理。
- 同一封装作用域内不能重复声明同名 Decorator。
- 普通函数中的 `this` 可以绑定 Fastify 实例；箭头函数没有此绑定。
- 依赖 Decorator 不存在时，应用会在启动阶段失败，而不是运行到请求时才失败。

---

## decorateRequest(name, value?, dependencies?)

### 作用

向每个 `FastifyRequest` 预声明自定义字段或方法，例如 `currentUser`、`traceContext`。

### 参数

与 `decorate()` 类似。

### 返回值

返回当前 `FastifyInstance`。

### 示例

```ts
interface CurrentUser {
  id: number
  role: string
}

declare module 'fastify' {
  interface FastifyRequest {
    currentUser: CurrentUser | null
  }
}

app.decorateRequest('currentUser', null)

app.addHook('preHandler', async request => {
  request.currentUser = {
    id: 1,
    role: 'admin'
  }
})
```

### 注意事项

- 不要把对象或数组实例直接作为所有请求共享的初始值。
- 对象类型通常先初始化为 `null`，再在 `onRequest` 或 `preHandler` 中为每个请求创建新对象。
- 使用方法型 Decorator 时，普通函数中的 `this` 绑定到当前 Request；箭头函数不会绑定。

---

## decorateReply(name, value?, dependencies?)

### 作用

向每个 `FastifyReply` 添加属性或辅助方法，例如统一成功响应方法。

### 参数

与 `decorate()` 类似。

### 返回值

返回当前 `FastifyInstance`。

### 示例

```ts
declare module 'fastify' {
  interface FastifyReply {
    success(data: unknown): FastifyReply
  }
}

app.decorateReply('success', function (data: unknown) {
  return this.send({
    success: true,
    data
  })
})
```

### 注意事项

- 依赖 `this` 的 Reply Decorator 不应使用箭头函数。
- 不要使用共享的可变对象作为初始值。
- 统一响应包装还可以使用 `preSerialization`，两种方式应根据项目规范选择其一。

---

## hasDecorator(name)

## hasRequestDecorator(name)

## hasReplyDecorator(name)

### 作用

分别检查 Fastify 实例、Request 或 Reply 上是否存在指定 Decorator。

### 参数

| 参数 | 说明 |
|---|---|
| `name` | Decorator 名称。 |

### 返回值

返回 `boolean`。

### 示例

```ts
if (!app.hasDecorator('database')) {
  throw new Error('database decorator is missing')
}
```

---

## getDecorator(name)

### 作用

读取 Fastify 实例、Request 或 Reply 上已经声明的 Decorator。

### 参数

| 参数 | 说明 |
|---|---|
| `name` | Decorator 名称。 |

### 返回值

返回 Decorator 值。若不存在，会抛出 `FST_ERR_DEC_UNDECLARED`。

### 示例

```ts
const repository =
  app.getDecorator<UserRepository>('userRepository')

const currentUser =
  request.getDecorator<CurrentUser>('currentUser')
```

---

## setDecorator(name, value)

### 作用

安全更新 Request 上已经声明的 Decorator 值。

### 参数

| 参数 | 说明 |
|---|---|
| `name` | 已声明的 Request Decorator 名称。 |
| `value` | 新值。 |

### 返回值

通常无业务返回值；Decorator 不存在时抛出 `FST_ERR_DEC_UNDECLARED`。

### 示例

```ts
app.decorateRequest('currentUser', null)

app.addHook('preHandler', async request => {
  request.setDecorator('currentUser', {
    id: 1,
    role: 'admin'
  })
})
```

### 注意事项

该方法能够避免因 Decorator 名称拼写错误而悄悄创建新字段。

---

## addSchema(schema)

### 作用

向当前 Fastify 封装作用域注册可复用 JSON Schema，之后可通过 `$ref` 引用。

### 参数

`schema` 必须包含可识别的 `$id`。

| 字段 | 说明 |
|---|---|
| `$id` | Schema 唯一标识。 |
| `type` | 数据类型，例如 `object`、`array`、`string`。 |
| `properties` | 对象字段定义。 |
| `required` | 必填字段数组。 |
| 其他字段 | 支持标准 JSON Schema 关键字。 |

### 返回值

返回当前 `FastifyInstance`。

### 示例

```ts
app.addSchema({
  $id: 'User',
  type: 'object',
  required: ['id', 'name'],
  properties: {
    id: { type: 'integer' },
    name: { type: 'string' }
  }
})

app.get('/users/:id', {
  schema: {
    response: {
      200: { $ref: 'User#' }
    }
  }
}, async () => {
  return {
    id: 1,
    name: 'Alice'
  }
})
```

### 注意事项

- `addSchema()` 受封装作用域影响。
- Schema 应视为受信任的应用代码，不应直接编译用户提交的任意 Schema。
- 若完全替换 Fastify 的校验器和序列化器，需自行决定如何使用已注册 Schema。

---

## getSchemas()

### 作用

获取当前作用域可见的全部共享 Schema。

### 参数

无。

### 返回值

返回以 `$id` 为键的 Schema 对象。

### 示例

```ts
const schemas = app.getSchemas()
console.log(schemas)
```

---

## getSchema(id)

### 作用

按 `$id` 获取一个已经注册的共享 Schema。

### 参数

| 参数 | 说明 |
|---|---|
| `id` | Schema 的 `$id`。 |

### 返回值

找到时返回 Schema，未找到时返回 `undefined`。

### 示例

```ts
const userSchema = app.getSchema('User')
```

---

## setValidatorCompiler(compiler)

### 作用

为当前作用域设置自定义请求校验编译器。

### 参数

`compiler` 接收包含以下字段的对象：

| 字段 | 说明 |
|---|---|
| `schema` | 当前请求部分使用的 Schema。 |
| `method` | HTTP 方法。 |
| `url` | 路由 URL。 |
| `httpPart` | 校验部分，如 `body`、`params`、`querystring`、`headers`。 |

编译器应返回一个校验函数。

### 返回值

返回当前 `FastifyInstance`。

### 示例

```ts
app.setValidatorCompiler(({ schema }) => {
  return data => {
    const valid = customValidate(schema, data)

    if (valid) {
      return { value: data }
    }

    return {
      error: new Error('validation failed')
    }
  }
})
```

### 注意事项

- 自定义校验函数应遵循 Fastify 期望的返回协议。
- 与异步 `preValidation` 一起使用时，校验器应返回 `{ error }`，不要直接抛出异常。
- 不建议在基础 Schema 校验中访问数据库。

---

## setSerializerCompiler(compiler)

### 作用

设置自定义响应 Schema 序列化编译器。

### 参数

`compiler` 接收以下主要字段：

| 字段 | 说明 |
|---|---|
| `schema` | 响应 Schema。 |
| `method` | HTTP 方法。 |
| `url` | 路由 URL。 |
| `httpStatus` | HTTP 状态码。 |
| `contentType` | 响应内容类型。 |

编译器应返回一个同步序列化函数。

### 返回值

返回当前 `FastifyInstance`。

### 示例

```ts
app.setSerializerCompiler(({ schema }) => {
  return data => customSerialize(schema, data)
})
```

### 注意事项

`setReplySerializer()` 的优先级高于 Schema 序列化编译器。

---

## setSchemaErrorFormatter(formatter)

### 作用

设置 Schema 校验失败时的错误格式化函数。

### 参数

| 参数 | 说明 |
|---|---|
| `errors` | 校验器返回的错误数组。 |
| `dataVar` | 校验失败的数据位置，例如 `body`、`params`。 |

格式化函数必须同步返回一个 `Error` 对象。

### 返回值

返回当前 `FastifyInstance`。

### 示例

```ts
app.setSchemaErrorFormatter((errors, dataVar) => {
  return new Error(
    `${dataVar} 校验失败：${errors.length} 个错误`
  )
})
```

### 注意事项

该方法负责创建错误对象；最终 HTTP 响应格式仍可由 `setErrorHandler()` 决定。

---

## setReplySerializer(serializer)

### 作用

设置当前作用域中所有成功响应的默认序列化函数。

### 参数

| 参数 | 说明 |
|---|---|
| `payload` | 待序列化数据。 |
| `statusCode` | HTTP 状态码。 |

### 返回值

返回当前 `FastifyInstance`。

### 示例

```ts
app.setReplySerializer((payload, statusCode) => {
  return JSON.stringify({
    statusCode,
    data: payload
  })
})
```

### 注意事项

- 该函数只用于成功状态范围的默认序列化。
- 路由或 Reply 级 `serializer()` 可覆盖它。
- 设置后会优先于 `setSerializerCompiler()`。

---

## setErrorHandler(handler)

### 作用

设置当前封装作用域的错误处理器。请求生命周期中抛出的异常或被传递的错误会进入该处理器。

### 参数

| 参数 | 说明 |
|---|---|
| `error` | 错误对象。 |
| `request` | 当前 `FastifyRequest`。 |
| `reply` | 当前 `FastifyReply`。 |

### 返回值

返回当前 `FastifyInstance`。

### 示例

```ts
app.setErrorHandler(async (error, request, reply) => {
  request.log.error({ err: error }, 'request failed')

  if (error.validation) {
    return reply.code(400).send({
      code: 'VALIDATION_ERROR',
      message: '请求参数不符合要求',
      details: error.validation,
      requestId: request.id
    })
  }

  return reply.code(error.statusCode ?? 500).send({
    code: error.code ?? 'INTERNAL_SERVER_ERROR',
    message:
      error.statusCode && error.statusCode < 500
        ? error.message
        : '服务器内部错误',
    requestId: request.id
  })
})
```

### 注意事项

`setErrorHandler()` 不处理以下情况：

- 404 路由未匹配，应使用 `setNotFoundHandler()`。
- `onResponse` Hook 中抛出的异常，因为响应已经发送。
- 响应流已经开始传输后的底层 Stream 错误。

同一封装作用域中应只设置一次错误处理器。

---

## setNotFoundHandler(options?, handler)

### 作用

设置当前封装作用域的 404 路由处理器。

### 参数

可使用两种形式：

```ts
app.setNotFoundHandler(handler)
```

或：

```ts
app.setNotFoundHandler(
  {
    preValidation,
    preHandler
  },
  handler
)
```

| 参数 | 说明 |
|---|---|
| `options.preValidation` | 404 handler 前的校验前 Hook。 |
| `options.preHandler` | 404 handler 前的处理 Hook。 |
| `handler` | 404 响应处理函数。 |

### 返回值

返回当前 `FastifyInstance`。

### 示例

```ts
app.setNotFoundHandler(async (request, reply) => {
  return reply.code(404).send({
    code: 'ROUTE_NOT_FOUND',
    message: `接口不存在：${request.method} ${request.url}`,
    requestId: request.id
  })
})
```

### 注意事项

- 404 不会进入普通 `setErrorHandler()`。
- 该 API 受封装作用域和路由前缀影响。
- 404 请求中的部分 `request.routeOptions` 字段可能为 `undefined`。

---

## inject(options)

### 作用

在不真正监听网络端口的情况下模拟 HTTP 请求，适合路由测试和插件测试。

### 参数

| 参数 | 说明 |
|---|---|
| `method` | HTTP 方法。 |
| `url` | 请求 URL。 |
| `query` | 查询参数对象。 |
| `headers` | 请求头。 |
| `payload` | 请求体。 |
| `cookies` | Cookie 数据。 |
| `remoteAddress` | 模拟客户端地址。 |
| 其他字段 | 由 `light-my-request` 支持的注入配置。 |

### 返回值

返回 Promise，解析为模拟响应对象。常用属性和方法：

| 成员 | 说明 |
|---|---|
| `statusCode` | HTTP 状态码。 |
| `headers` | 响应头。 |
| `payload` / `body` | 响应字符串。 |
| `json()` | 解析 JSON 响应。 |

### 示例

```ts
import test from 'node:test'
import assert from 'node:assert/strict'

test('GET /health', async () => {
  const response = await app.inject({
    method: 'GET',
    url: '/health'
  })

  assert.equal(response.statusCode, 200)
  assert.deepEqual(response.json(), {
    status: 'ok'
  })
})
```

### 注意事项

- `inject()` 会确保插件已经启动，无需真正调用 `listen()`。
- 测试结束后应调用 `app.close()` 释放资源。
- 建议把 `buildApp()` 与 `server.listen()` 分离。

---

## printRoutes(options?)

### 作用

以文本形式输出路由树，适合调试路由注册结果。

### 参数

可传入格式化选项，例如是否显示公共前缀、Hook 和路由元数据。具体字段随 Fastify 版本可能扩展。

### 返回值

返回字符串。

### 示例

```ts
await app.ready()
console.log(app.printRoutes())
```

### 注意事项

必须在路由注册完成后使用，通常应先 `await app.ready()`。

---

## printPlugins()

### 作用

输出插件注册树和启动层级，适合排查插件顺序和封装关系。

### 参数

通常无。

### 返回值

返回字符串。

### 示例

```ts
await app.ready()
console.log(app.printPlugins())
```

---

## addContentTypeParser(contentType, options?, parser)

### 作用

为指定 `Content-Type` 注册自定义请求体解析器。Fastify 原生支持 JSON 和纯文本，其他格式通常通过此 API 或插件实现。

### 参数

| 参数 | 说明 |
|---|---|
| `contentType` | 字符串、字符串数组或正则表达式。 |
| `options.parseAs` | 可为 `string` 或 `buffer`，指定 Fastify 如何收集请求体。 |
| `options.bodyLimit` | 当前解析器可接受的最大请求体字节数。 |
| `parser` | 解析函数，可使用回调或 async 风格。 |

### 返回值

返回当前 `FastifyInstance`。

### 示例

```ts
app.addContentTypeParser(
  'application/custom+json',
  { parseAs: 'string' },
  async (_request, body) => {
    return JSON.parse(body)
  }
)
```

### 注意事项

- 自定义解析器受封装作用域影响。
- `GET` 和 `HEAD` 请求体不会被解析。
- 使用正则匹配 MIME 类型时，要避免过宽或不安全的表达式。
- 使用按内容类型区分的 `schema.body.content` 时，解析器接受的 MIME 类型也应在 Schema 中有精确对应项。
- 文件上传通常应使用 `@fastify/multipart`，不要自行把大文件完整读入内存。

---

## hasContentTypeParser(contentType)

### 作用

检查指定内容类型解析器是否存在。

### 参数

`contentType` 为字符串。

### 返回值

返回 `boolean`。

---

## removeContentTypeParser(contentType)

### 作用

移除一个或多个内容类型解析器。

### 参数

可以传入字符串、正则表达式或数组。

### 返回值

返回当前 `FastifyInstance`。

---

## removeAllContentTypeParsers()

### 作用

移除当前作用域中的全部内容类型解析器，常用于准备注册统一的 `*` 通配解析器。

### 参数

无。

### 返回值

返回当前 `FastifyInstance`。

### 注意事项

移除内置 JSON 解析器后，必须自行处理 JSON 请求体，否则常规 JSON 请求将无法按原方式解析。

---

## getDefaultJsonParser(onProtoPoisoning, onConstructorPoisoning)

### 作用

获取 Fastify 默认 JSON 解析函数，可复用于自定义 MIME 类型。

### 参数

| 参数 | 说明 |
|---|---|
| `onProtoPoisoning` | 遇到 `__proto__` 时的处理方式。 |
| `onConstructorPoisoning` | 遇到 `constructor` 时的处理方式。 |

常用值包括 `error`、`remove`、`ignore`，应根据当前版本类型定义确认。

### 返回值

返回 JSON 解析函数。

### 示例

```ts
app.addContentTypeParser(
  'text/json',
  { parseAs: 'string' },
  app.getDefaultJsonParser('error', 'error')
)
```

---

## addHttpMethod(method, options?)

### 作用

向 Fastify 添加非标准 HTTP 方法。

### 参数

| 参数 | 说明 |
|---|---|
| `method` | 新的 HTTP 方法名称，例如 `MKCOL`。 |
| `options.hasBody` | 该方法是否允许请求体。 |

### 返回值

返回当前 `FastifyInstance`。

### 示例

```ts
app.addHttpMethod('MKCOL', {
  hasBody: true
})

app.route({
  method: 'MKCOL',
  url: '/collections',
  handler: async () => {
    return { created: true }
  }
})
```

### 注意事项

`addHttpMethod()` 会覆盖同名已有方法，应谨慎使用。

---

## withTypeProvider<Provider>()

### 作用

为当前 Fastify 实例作用域设置 Type Provider，使路由 Schema 能够推断 `request.params`、`request.query`、`request.body` 和响应类型。

### 参数

通过 TypeScript 泛型指定 Type Provider，例如 `TypeBoxTypeProvider`。

### 返回值

返回带有指定类型提供器的 Fastify 实例类型。

### 示例

```ts
import Fastify from 'fastify'
import { Type } from 'typebox'
import {
  TypeBoxTypeProvider
} from '@fastify/type-provider-typebox'

const app = Fastify()
  .withTypeProvider<TypeBoxTypeProvider>()

const ParamsSchema = Type.Object({
  id: Type.Integer({ minimum: 1 })
})

app.get('/users/:id', {
  schema: {
    params: ParamsSchema
  }
}, async request => {
  // request.params.id 被推断为 number
  return {
    id: request.params.id
  }
})
```

### 注意事项

- Type Provider 的类型能力不会自动传播到所有新的封装作用域。
- 在 `register()` 创建的插件作用域中，往往需要再次调用 `withTypeProvider()`。
- TypeScript 推断不能替代运行时 Schema 校验。

---

# Request API

## request.params

### 作用

读取路由动态路径参数。

### 返回值

返回当前路由匹配得到的参数对象。

### 示例

```ts
app.get('/users/:id', async request => {
  return {
    id: request.params.id
  }
})
```

---

## request.query

### 作用

读取已经解析的 URL 查询参数。

### 返回值

返回查询参数对象。其具体类型可由路由泛型或 Type Provider 推断。

### 示例

```ts
app.get('/users', async request => {
  const page = request.query.page
  return { page }
})
```

---

## request.body

### 作用

读取已经由内容类型解析器处理的请求体。

### 返回值

返回解析后的请求体。具体类型取决于 Schema、类型声明和解析器。

### 注意事项

- 在 `onRequest` 和 `preParsing` 中为 `undefined`。
- 只有受支持或已注册解析器的内容类型才能正确解析。
- `GET` 和 `HEAD` 请求体不会被解析。

---

## request.headers

### 作用

读取或追加请求头。

### 返回值

返回请求头对象。

### 示例

```ts
const authorization =
  request.headers.authorization
```

### 注意事项

- Schema 校验可能修改请求头对象。
- `request.raw.headers` 可读取 Node.js 原始请求头。
- 请求头属于不可信输入，不能未经校验直接用于安全决策。

---

## request.raw

### 作用

访问 Node.js 原生 `IncomingMessage`。

### 返回值

返回原生请求对象。

### 注意事项

直接操作 `raw` 可能绕过 Fastify 的抽象和部分生命周期，只有在确实需要底层能力时使用。

---

## request.server

### 作用

访问当前请求所在封装作用域的 Fastify 实例。

### 返回值

返回 `FastifyInstance`。

### 注意事项

它不是简单的“永远返回根实例”，而是与当前路由封装上下文对应的实例。

---

## request.id

### 作用

获取当前请求的唯一标识。

### 返回值

返回字符串或自定义请求 ID 类型。

### 示例

```ts
request.log.info({
  requestId: request.id
}, 'processing request')
```

---

## request.log

### 作用

获取当前请求的子日志实例。

### 返回值

返回 Pino 兼容日志实例。

### 示例

```ts
request.log.info({
  userId: request.params.id
}, 'query user')
```

---

## request.ip

## request.ips

### 作用

读取客户端 IP 地址或代理链地址。

### 返回值

- `request.ip`：一个 IP 地址字符串。
- `request.ips`：地址数组，仅在启用 `trustProxy` 后有意义。

### 注意事项

这些值可能来自转发请求头，属于不可信输入。涉及权限、风控和安全规则时必须正确配置受信任代理并再次校验。

---

## request.host

## request.hostname

## request.port

## request.protocol

### 作用

读取请求的 Host、主机名、端口和协议。

### 返回值

返回相应字符串或端口信息。

### 注意事项

启用 `trustProxy` 后，部分值可能来自 `X-Forwarded-*` 请求头，应按不可信输入处理。

---

## request.method

## request.url

## request.originalUrl

### 作用

读取 HTTP 方法、当前 URL 和原始 URL。

### 返回值

均返回字符串。

### 说明

`originalUrl` 在发生内部重路由时仍保留原始 URL。

---

## request.mediaType

### 作用

读取从 `Content-Type` 请求头提取的媒体类型。

### 返回值

返回媒体类型字符串；未提供 `Content-Type` 时返回 `undefined`。

---

## request.is404

### 作用

判断当前请求是否正在由 404 handler 处理。

### 返回值

返回 `boolean`。

---

## request.socket

### 作用

访问请求底层 Socket 连接。

### 返回值

返回 Node.js Socket 对象。

---

## request.routeOptions

### 作用

读取当前匹配路由的配置摘要。

### 常用字段

| 字段 | 说明 |
|---|---|
| `method` | 路由 HTTP 方法。 |
| `url` | 注册时的路由路径。 |
| `handler` | 当前 handler。 |
| `schema` | 当前路由 Schema。 |
| `config` | 当前路由自定义配置。 |
| `logLevel` | 当前路由日志级别。 |
| `bodyLimit` | 当前路由请求体限制。 |
| `handlerTimeout` | 当前路由超时配置。 |
| `attachValidation` | 是否将校验错误附加到请求。 |
| `constraints` | 当前路由匹配约束。 |

### 注意事项

在 404 handler 中，部分字段可能为 `undefined`。

---

## request.validationError

### 作用

当路由配置 `attachValidation: true` 时，读取 Schema 校验错误。

### 返回值

无校验错误时为 `undefined`，有错误时为校验错误对象。

### 示例

```ts
app.post('/users', {
  attachValidation: true,
  schema: {
    body: {
      type: 'object',
      required: ['name'],
      properties: {
        name: { type: 'string' }
      }
    }
  }
}, async (request, reply) => {
  if (request.validationError) {
    return reply.code(400).send({
      code: 'VALIDATION_ERROR',
      details: request.validationError.validation
    })
  }

  return { ok: true }
})
```

---

## request.signal

### 作用

提供请求取消和路由处理超时信号，可传递给支持 `AbortSignal` 的数据库或网络调用。

### 返回值

返回 `AbortSignal`。

### 示例

```ts
const result = await fetch(upstreamUrl, {
  signal: request.signal
})
```

---

## request.getValidationFunction(schemaOrHttpPart)

### 作用

获取已经缓存或已配置的请求校验函数。

### 参数

可传入具体 Schema，或 `body`、`params`、`querystring`、`headers` 等 HTTP 部分名称。

### 返回值

找到时返回校验函数，否则返回 `undefined`。

---

## request.compileValidationSchema(schema, httpPart?)

### 作用

使用当前作用域的校验编译器编译一个 Schema。

### 返回值

返回校验函数。

### 注意事项

适合高级插件或动态校验场景。普通业务路由应优先直接声明 `schema`。

---

## request.validateInput(data, schemaOrHttpPart, httpPart?)

### 作用

使用指定 Schema 或当前路由某个 HTTP 部分的校验器验证数据。

### 返回值

验证成功返回 `true`，失败返回 `false`；错误详情通常保存在校验函数相关属性中。

---

# Reply API

## reply.code(statusCode)

## reply.status(statusCode)

### 作用

设置 HTTP 响应状态码。`status()` 是 `code()` 的别名。

### 参数

| 参数 | 说明 |
|---|---|
| `statusCode` | 合法 HTTP 状态码。 |

### 返回值

返回当前 `FastifyReply`，支持链式调用。

### 示例

```ts
return reply
  .code(201)
  .send(user)
```

---

## reply.statusCode

### 作用

读取或直接设置 HTTP 状态码。

### 返回值

读取时返回数字。

### 示例

```ts
reply.statusCode = 204
return reply.send()
```

### 建议

通常优先使用链式方法 `reply.code()`，可读性更好。

---

## reply.header(name, value)

### 作用

设置一个响应头。

### 参数

| 参数 | 说明 |
|---|---|
| `name` | 响应头名称。 |
| `value` | 响应头值。 |

### 返回值

返回当前 `FastifyReply`。

### 示例

```ts
return reply
  .header('location', '/users/1')
  .code(201)
  .send(user)
```

---

## reply.headers(object)

### 作用

批量设置响应头。

### 参数

传入键值对象。

### 返回值

返回当前 `FastifyReply`。

### 示例

```ts
reply.headers({
  'x-request-id': request.id,
  'cache-control': 'no-store'
})
```

---

## reply.getHeader(name)

### 作用

获取一个已经设置的响应头。

### 返回值

返回响应头值，未设置时返回 `undefined`。

---

## reply.getHeaders()

### 作用

获取当前全部响应头的浅拷贝。

### 返回值

返回响应头对象。

---

## reply.hasHeader(name)

### 作用

判断响应头是否已经设置。

### 返回值

返回 `boolean`。

---

## reply.removeHeader(name)

### 作用

移除已经设置的响应头。

### 返回值

返回当前 `FastifyReply`。

---

## reply.type(contentType)

### 作用

设置 `Content-Type` 响应头。

### 参数

`contentType` 为 MIME 类型，例如 `application/json`、`text/html; charset=utf-8`。

### 返回值

返回当前 `FastifyReply`。

### 示例

```ts
return reply
  .type('text/plain; charset=utf-8')
  .send('ok')
```

---

## reply.send(payload?)

### 作用

发送响应数据，并结束 Fastify 的正常响应处理流程。

### 参数

支持的常见 payload 类型：

| 类型 | 说明 |
|---|---|
| 普通对象或数组 | 按响应 Schema 或默认 JSON 规则序列化。 |
| 字符串 | 按字符串发送，Content-Type 取决于已设置类型或默认判断。 |
| `Buffer` / `TypedArray` | 按二进制数据发送。 |
| Node.js Stream | 按流发送。 |
| Web `ReadableStream` | 作为预序列化流发送。 |
| Web `Response` | 使用其中的状态码、响应头和 Body。 |
| `Error` | 进入错误响应处理逻辑。 |
| `undefined` | 发送空响应。 |

### 返回值

返回当前 `FastifyReply`。

### 示例

```ts
return reply.send({
  id: 1,
  name: 'Alice'
})
```

### 注意事项

- `async` handler 中普通成功响应通常可直接 `return payload`，不必显式调用 `send()`。
- 不要调用 `reply.send()` 后又继续返回另一个 payload。
- 发送对象时，定义了 `response` Schema 就会按 Schema 序列化和过滤字段。
- 发送 Stream、Buffer、ReadableStream 或原生 Response 时，通常视为预序列化内容，不再进行普通响应 Schema 校验。

---

## reply.redirect(destination, code?)

### 作用

返回 HTTP 重定向响应。

### 参数

| 参数 | 说明 |
|---|---|
| `destination` | 目标 URL。 |
| `code` | 可选状态码，默认 `302`。 |

### 返回值

返回当前 `FastifyReply`。

### 示例

```ts
return reply.redirect('/login')
```

或：

```ts
return reply.redirect('/new-location', 301)
```

---

## reply.callNotFound()

### 作用

主动调用当前作用域的 404 handler。

### 参数

无。

### 返回值

返回当前 `FastifyReply`。

### 示例

```ts
if (!resource) {
  return reply.callNotFound()
}
```

### 注意事项

手动调用时，不会完全等同于路由未匹配流程，尤其要注意 404 handler 配置的 Hook 执行差异。

---

## reply.serialize(payload)

### 作用

使用当前默认序列化器或 Reply 自定义序列化器序列化数据。

### 参数

`payload` 为待序列化数据。

### 返回值

返回序列化后的字符串或序列化器返回结果。

---

## reply.getSerializationFunction(schemaOrStatus, contentType?)

### 作用

获取已经缓存的响应序列化函数。

### 参数

可以传入 Schema 或 HTTP 状态码，并可指定 Content-Type。

### 返回值

找到时返回序列化函数，否则返回 `undefined`。

---

## reply.compileSerializationSchema(schema, statusCode?, contentType?)

### 作用

使用当前作用域的响应序列化编译器编译 Schema。

### 返回值

返回序列化函数。

### 注意事项

主要面向高级插件和动态响应 Schema 场景。

---

## reply.serializeInput(data, schemaOrStatus?, statusCode?, contentType?)

### 作用

使用指定 Schema 或当前状态码对应的响应 Schema 序列化数据。

### 返回值

返回序列化结果。

---

## reply.serializer(function)

### 作用

为当前响应指定自定义序列化函数。

### 参数

传入同步序列化函数。

### 返回值

返回当前 `FastifyReply`。

### 示例

```ts
reply.serializer(payload => {
  return JSON.stringify({
    data: payload
  })
})

return reply.send(result)
```

### 注意事项

该设置仅影响当前 Reply，并会覆盖实例级默认序列化逻辑。

---

## reply.raw

### 作用

访问 Node.js 原生 `ServerResponse`。

### 返回值

返回原生响应对象。

### 注意事项

直接使用 `reply.raw.write()`、`reply.raw.end()` 可能绕过 Fastify 的响应 Schema、Hook、日志和错误处理。普通业务代码不应优先使用。

---

## reply.sent

### 作用

判断响应是否已经发送或被接管。

### 返回值

返回 `boolean`。

### 示例

```ts
if (!reply.sent) {
  return reply.send({ ok: true })
}
```

---

## reply.hijack()

### 作用

接管底层响应处理，阻止 Fastify 继续执行正常的响应生命周期。

### 参数

无。

### 返回值

返回当前 `FastifyReply`。

### 示例

```ts
app.get('/raw', async (_request, reply) => {
  reply.hijack()
  reply.raw.writeHead(200, {
    'content-type': 'text/plain'
  })
  reply.raw.end('raw response')
})
```

### 注意事项

这是高级 API。调用后需要自行负责状态码、响应头、结束响应以及底层错误处理。

---

## reply.elapsedTime

### 作用

读取从 Fastify 接收到请求到当前时刻已经经过的时间。

### 返回值

返回毫秒数。

### 示例

```ts
app.addHook('onResponse', async (request, reply) => {
  request.log.info({
    elapsedTime: reply.elapsedTime
  }, 'request completed')
})
```

---

## reply.server

### 作用

访问当前 Reply 对应的 Fastify 实例。

### 返回值

返回 `FastifyInstance`。

---

## reply.then(fulfilled, rejected)

### 作用

使 Reply 具备 Thenable 行为。`await reply` 会等待响应完全发送。

### 参数

| 参数 | 说明 |
|---|---|
| `fulfilled` | 响应完全发送后调用。 |
| `rejected` | 底层响应流发生错误时调用。 |

### 返回值

返回 Promise 风格结果。

### 示例

```ts
app.get('/example', async (_request, reply) => {
  reply.send({ ok: true })
  await reply
})
```

---

# 工程使用建议

## 路由层

路由层只处理：

- HTTP 输入和输出；
- 状态码与响应头；
- Schema；
- 调用认证 Hook；
- 调用 Service；
- 将业务结果转换为响应。

不建议在 handler 中直接堆积数据库查询、跨服务调用、事务控制和复杂业务判断。

## Service 层

Service 负责：

- 业务规则；
- 业务流程；
- 事务边界；
- 多 Repository 协作；
- 对外部系统的业务级封装。

## Plugin 层

Plugin 负责：

- 数据库和缓存初始化；
- 认证能力；
- Decorator 注入；
- Hook 注册；
- 路由模块组装；
- 资源关闭。

## Schema

建议同时定义：

- `params`；
- `querystring`；
- `headers`；
- `body`；
- `response`。

其中 `response` Schema 应被视为数据安全边界，而不是可选文档。

## 错误处理

建议统一错误结构，例如：

```ts
interface ErrorResponse {
  code: string
  message: string
  requestId: string
  details?: unknown
}
```

常用状态码：

| 状态码 | 典型含义 |
|---|---|
| `400` | 请求结构或参数错误。 |
| `401` | 未认证。 |
| `403` | 已认证但无权限。 |
| `404` | 资源或路由不存在。 |
| `409` | 资源冲突。 |
| `422` | 请求结构正确，但不符合业务规则。 |
| `429` | 请求过多。 |
| `500` | 服务内部错误。 |
| `502` / `503` | 上游服务或当前服务不可用。 |

---

# 官方参考链接

- Fastify Reference 总目录：<https://fastify.dev/docs/latest/Reference/>
- Server / FastifyInstance：<https://fastify.dev/docs/latest/Reference/Server/>
- Routes：<https://fastify.dev/docs/latest/Reference/Routes/>
- Request：<https://fastify.dev/docs/latest/Reference/Request/>
- Reply：<https://fastify.dev/docs/latest/Reference/Reply/>
- Hooks：<https://fastify.dev/docs/latest/Reference/Hooks/>
- Plugins：<https://fastify.dev/docs/latest/Reference/Plugins/>
- Encapsulation：<https://fastify.dev/docs/latest/Reference/Encapsulation/>
- Decorators：<https://fastify.dev/docs/latest/Reference/Decorators/>
- Validation and Serialization：<https://fastify.dev/docs/latest/Reference/Validation-and-Serialization/>
- Content-Type Parser：<https://fastify.dev/docs/latest/Reference/ContentTypeParser/>
- Type Providers：<https://fastify.dev/docs/latest/Reference/Type-Providers/>
- TypeScript：<https://fastify.dev/docs/latest/Reference/TypeScript/>
- Errors：<https://fastify.dev/docs/latest/Reference/Errors/>
