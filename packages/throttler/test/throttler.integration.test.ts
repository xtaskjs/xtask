import { describe, expect, test, beforeEach, afterEach, vi } from "vitest";
import { ApplicationLifeCycle, Container, resolveHttpClientIdentity } from "@xtaskjs/core";
import { Controller, Get, GuardLike } from "@xtaskjs/common";
import {
  configureThrottler,
  getThrottlerConfiguration,
  type ThrottleKeyGenerator,
  type ThrottleRedisClient,
  getThrottlerServiceToken,
  getThrottlerLifecycleToken,
  initializeThrottlerIntegration,
  resetThrottlerIntegration,
  shutdownThrottlerIntegration,
  Throttle,
  ThrottlerService,
  ThrottlerLifecycleManager,
  MemoryThrottleStore,
  throttlerGuard,
} from "../src";

// ── Helpers ──────────────────────────────────────────────────────────────────

const buildContext = (overrides: Record<string, any> = {}): any => ({
  method: "GET",
  path: "/",
  args: [],
  state: {},
  auth: { isAuthenticated: false, roles: [] },
  request: { headers: {}, socket: { remoteAddress: "127.0.0.1" } },
  ...overrides,
});

const invokeGuard = async (guard: GuardLike, context: any): Promise<boolean> => {
  if (typeof guard === "function") {
    return guard(context);
  }
  return guard.canActivate(context);
};

// ── MemoryThrottleStore ───────────────────────────────────────────────────────

describe("MemoryThrottleStore", () => {
  let store: MemoryThrottleStore;

  beforeEach(() => {
    store = new MemoryThrottleStore();
  });

  test("increments count from 1 on first call", async () => {
    const result = await store.increment("user:1", 60_000);
    expect(result.count).toBe(1);
    expect(result.ttlMs).toBeGreaterThan(0);
    expect(result.resetAt).toBeGreaterThan(Date.now() - 1);
  });

  test("increments subsequent calls for the same key", async () => {
    await store.increment("user:1", 60_000);
    await store.increment("user:1", 60_000);
    const result = await store.increment("user:1", 60_000);
    expect(result.count).toBe(3);
  });

  test("resets count after TTL expires", async () => {
    const ttlMs = 50;
    await store.increment("user:2", ttlMs);
    await new Promise((resolve) => setTimeout(resolve, ttlMs + 20));
    const result = await store.increment("user:2", ttlMs);
    expect(result.count).toBe(1);
  });

  test("reset() removes the key", async () => {
    await store.increment("user:3", 60_000);
    await store.reset("user:3");
    const result = await store.increment("user:3", 60_000);
    expect(result.count).toBe(1);
  });

  test("different keys are tracked independently", async () => {
    await store.increment("a", 60_000);
    await store.increment("a", 60_000);
    const b = await store.increment("b", 60_000);
    expect(b.count).toBe(1);
  });
});

// ── ThrottlerService ──────────────────────────────────────────────────────────

describe("ThrottlerService", () => {
  let service: ThrottlerService;

  beforeEach(() => {
    service = new ThrottlerService(new MemoryThrottleStore());
  });

  test("allows requests within the limit", async () => {
    const result = await service.check("ip:1", 3, 60_000);
    expect(result.allowed).toBe(true);
    expect(result.count).toBe(1);
    expect(result.limit).toBe(3);
  });

  test("blocks the request exceeding the limit", async () => {
    await service.check("ip:2", 2, 60_000);
    await service.check("ip:2", 2, 60_000);
    const result = await service.check("ip:2", 2, 60_000);
    expect(result.allowed).toBe(false);
    expect(result.count).toBe(3);
  });

  test("reset() re-allows requests", async () => {
    await service.check("ip:3", 1, 60_000);
    await service.reset("ip:3");
    const result = await service.check("ip:3", 1, 60_000);
    expect(result.allowed).toBe(true);
  });
});

// ── @Throttle decorator + throttlerGuard ──────────────────────────────────────

@Controller("/")
@Throttle(2, "1m")
class ThrottledController {
  @Get("/hello")
  hello() {
    return { message: "hello" };
  }

  @Get("/strict")
  @Throttle(1, "30s")
  strict() {
    return { message: "strict" };
  }
}

describe("throttlerGuard + @Throttle", () => {
  let lifecycle: ThrottlerLifecycleManager;

  beforeEach(async () => {
    resetThrottlerIntegration();
    const container = new Container();
    const appLifecycle = new ApplicationLifeCycle();
    await initializeThrottlerIntegration(container, appLifecycle);
    const lm: ThrottlerLifecycleManager | undefined = (container as any).getByName?.(
      getThrottlerLifecycleToken()
    );
    lifecycle = lm!;
  });

  afterEach(async () => {
    await shutdownThrottlerIntegration();
    resetThrottlerIntegration();
  });

  test("allows first request within class-level throttle", async () => {
    const context = buildContext({
      controller: new ThrottledController(),
      handler: "hello",
    });

    const result = await invokeGuard(throttlerGuard, context);
    expect(result).toBe(true);
  });

  test("blocks request exceeding class-level throttle", async () => {
    const ip = "10.0.0.1";
    for (let i = 0; i < 2; i++) {
      const ctx = buildContext({
        controller: new ThrottledController(),
        handler: "hello",
        request: { headers: {}, socket: { remoteAddress: ip } },
      });
      await invokeGuard(throttlerGuard, ctx);
    }

    const ctx = buildContext({
      controller: new ThrottledController(),
      handler: "hello",
      request: { headers: {}, socket: { remoteAddress: ip } },
    });

    await expect(invokeGuard(throttlerGuard, ctx)).rejects.toMatchObject({
      statusCode: 429,
    });
  });

  test("method-level @Throttle overrides class-level for that route", async () => {
    const ip = "10.0.0.2";
    const ctx1 = buildContext({
      controller: new ThrottledController(),
      handler: "strict",
      request: { headers: {}, socket: { remoteAddress: ip } },
    });
    await invokeGuard(throttlerGuard, ctx1);

    const ctx2 = buildContext({
      controller: new ThrottledController(),
      handler: "strict",
      request: { headers: {}, socket: { remoteAddress: ip } },
    });
    await expect(invokeGuard(throttlerGuard, ctx2)).rejects.toMatchObject({
      statusCode: 429,
    });
  });

  test("uses the direct socket even when forwarding metadata is present", async () => {
    const request = {
      ip: "198.51.100.20",
      headers: { "x-forwarded-for": "198.51.100.20" },
      socket: { remoteAddress: "192.0.2.10" },
    };
    const check = vi.spyOn(lifecycle.getService()!, "check");
    try {
      await invokeGuard(throttlerGuard, buildContext({
        controller: new ThrottledController(), handler: "hello", request,
      }));
      expect(check).toHaveBeenCalledExactlyOnceWith("192.0.2.10", 2, 60_000);
    } finally {
      check.mockRestore();
    }
  });

  test("uses the adapter identity without changing the proxy's socket bucket", async () => {
    const proxyIp = "192.0.2.10";
    const trust = { trustProxy: (ip: string) => ip === proxyIp };
    const byClient = (ip: string) => buildContext({
      controller: new ThrottledController(),
      handler: "strict",
      request: {
        clientIdentity: resolveHttpClientIdentity(proxyIp, ip, trust),
        socket: { remoteAddress: proxyIp },
      },
    });

    await expect(invokeGuard(throttlerGuard, byClient("198.51.100.10"))).resolves.toBe(true);
    await expect(invokeGuard(throttlerGuard, byClient("198.51.100.11"))).resolves.toBe(true);
    await expect(invokeGuard(throttlerGuard, byClient("198.51.100.10"))).rejects.toMatchObject({
      statusCode: 429,
    });
  });

  test("uses the raw socket for legacy Fastify requests and groups requests without a peer", async () => {
    const { keyGenerator } = getThrottlerConfiguration();
    expect(await keyGenerator({ request: { raw: { socket: { remoteAddress: "192.0.2.15" } } } }))
      .toBe("192.0.2.15");
    expect(await keyGenerator({ request: { socket: { remoteAddress: "not-an-address" } } })).toBe("unknown");
    expect(await keyGenerator({})).toBe("unknown");
  });

  test("preserves synchronous global and asynchronous decorator key generators", async () => {
    const globalKey = vi.fn<ThrottleKeyGenerator>().mockReturnValue("global:user-42");
    const routeKey = vi.fn<ThrottleKeyGenerator>().mockResolvedValue("route:user-42");
    class CustomController {
      @Throttle(3, "30s", { keyGenerator: routeKey })
      route() {}

      @Throttle(3, "30s")
      ordinary() {}
    }

    const check = vi.spyOn(lifecycle.getService()!, "check");
    configureThrottler({ keyGenerator: globalKey });
    const request = {
      user: { id: 42 },
      clientIdentity: { ip: "198.51.100.10", peerIp: "198.51.100.10", source: "socket" },
    };
    const controller = new CustomController();
    const method = "GET";
    const path = "/account";

    await invokeGuard(throttlerGuard, buildContext({ controller, handler: "route", request, method, path }));
    expect(routeKey).toHaveBeenCalledExactlyOnceWith({ request, method, path });
    expect(routeKey.mock.calls[0][0].request).toBe(request);
    expect(globalKey).not.toHaveBeenCalled();
    expect(check).toHaveBeenNthCalledWith(1, "route:user-42", 3, 30_000);

    await invokeGuard(throttlerGuard, buildContext({ controller, handler: "ordinary", request, method, path }));
    expect(globalKey).toHaveBeenCalledExactlyOnceWith({ request, method, path });
    expect(globalKey.mock.calls[0][0].request).toBe(request);
    expect(check).toHaveBeenNthCalledWith(2, "global:user-42", 3, 30_000);
    check.mockRestore();
  });

  test("skipIf bypasses throttle check", async () => {
    resetThrottlerIntegration();
    configureThrottler({ skipIf: () => true });
    const container = new Container();
    const appLifecycle = new ApplicationLifeCycle();
    await initializeThrottlerIntegration(container, appLifecycle);

    const ip = "10.0.0.3";
    for (let i = 0; i < 10; i++) {
      const ctx = buildContext({
        controller: new ThrottledController(),
        handler: "hello",
        request: { headers: {}, socket: { remoteAddress: ip } },
      });
      const result = await invokeGuard(throttlerGuard, ctx);
      expect(result).toBe(true);
    }
  });
});

// ── ThrottlerLifecycleManager ─────────────────────────────────────────────────

describe("Custom keys across throttler storage drivers", () => {
  afterEach(async () => {
    await shutdownThrottlerIntegration();
    resetThrottlerIntegration();
  });

  test.each(["memory", "redis"] as const)("preserves the custom bucket and reset behavior with %s", async (driver) => {
    const key = "tenant:A / user:42";
    const resetAt = Date.now() + 30_000;
    const evaluate = vi.fn<ThrottleRedisClient["eval"]>()
      .mockResolvedValueOnce([1, resetAt])
      .mockResolvedValueOnce([2, resetAt])
      .mockResolvedValueOnce(1)
      .mockResolvedValueOnce([1, resetAt]);
    const client = {
      eval: evaluate,
      connect: vi.fn().mockResolvedValue(undefined),
      quit: vi.fn().mockResolvedValue(undefined),
    };
    const keyGenerator = vi.fn<ThrottleKeyGenerator>().mockResolvedValue(key);
    configureThrottler({ driver, keyGenerator, ...(driver === "redis" ? { redis: { client } } : {}) });

    const container = new Container();
    await initializeThrottlerIntegration(container);
    const service = container.getByName<ThrottlerService>(getThrottlerServiceToken());
    expect(service).toBeInstanceOf(ThrottlerService);
    if (!service) throw new Error("Missing throttler service");
    expect(service.getStore().kind).toBe(driver);

    const request = {
      user: { id: 42 },
      clientIdentity: { ip: "198.51.100.10", peerIp: "192.0.2.10", source: "proxy" },
    };
    const controller = new ThrottledController();
    const context = () => buildContext({ controller, handler: "strict", request, path: "/strict" });
    await expect(invokeGuard(throttlerGuard, context())).resolves.toBe(true);
    await expect(invokeGuard(throttlerGuard, context())).rejects.toMatchObject({ statusCode: 429 });
    await service.reset(key);
    await expect(invokeGuard(throttlerGuard, context())).resolves.toBe(true);
    expect(keyGenerator).toHaveBeenCalledTimes(3);
    expect(keyGenerator.mock.calls[0][0].request).toBe(request);

    if (driver === "redis") {
      expect(client.connect).toHaveBeenCalledTimes(1);
      expect(evaluate).toHaveBeenCalledTimes(4);
      for (const index of [1, 2, 4]) {
        expect(evaluate).toHaveBeenNthCalledWith(index, expect.any(String), 1, key, "30000", expect.any(String));
      }
      expect(evaluate).toHaveBeenNthCalledWith(3, expect.any(String), 2, key, key + ":reset");
      await shutdownThrottlerIntegration();
      expect(client.quit).not.toHaveBeenCalled();
    } else {
      expect(evaluate).not.toHaveBeenCalled();
    }
  });
});

describe("ThrottlerLifecycleManager", () => {
  afterEach(async () => {
    await shutdownThrottlerIntegration();
    resetThrottlerIntegration();
  });

  test("initializes and registers DI bindings", async () => {
    const container = new Container();
    const appLifecycle = new ApplicationLifeCycle();
    await initializeThrottlerIntegration(container, appLifecycle);

    const lm: ThrottlerLifecycleManager | undefined = (container as any).getByName?.(getThrottlerLifecycleToken());

    expect(lm).toBeDefined();
    expect(lm!.isInitialized()).toBe(true);
    expect(lm!.getService()).toBeDefined();
    expect(lm!.getStore()).toBeDefined();
  });

  test("registers ThrottlerService token", async () => {
    const container = new Container();
    await initializeThrottlerIntegration(container);

    const service: ThrottlerService | undefined = (container as any).getByName?.(getThrottlerServiceToken());

    expect(service).toBeInstanceOf(ThrottlerService);
  });

  test("uses memory store by default", async () => {
    const container = new Container();
    await initializeThrottlerIntegration(container);

    const lm: ThrottlerLifecycleManager = (container as any).getByName(getThrottlerLifecycleToken());

    expect(lm.getStore()?.kind).toBe("memory");
  });

  test("destroy() clears the lifecycle manager", async () => {
    const container = new Container();
    await initializeThrottlerIntegration(container);

    const lm: ThrottlerLifecycleManager = (container as any).getByName(getThrottlerLifecycleToken());

    await shutdownThrottlerIntegration();
    expect(lm.isInitialized()).toBe(false);
    expect(lm.getService()).toBeUndefined();
  });
});
