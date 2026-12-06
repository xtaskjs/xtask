import { once } from "node:events";
import { createServer, get, type Server } from "node:http";
import { Container, createHttpAdapter, HttpError } from "@xtaskjs/core";
import { afterEach, describe, expect, it } from "vitest";
import {
  configureThrottler,
  initializeThrottlerIntegration,
  resetThrottlerIntegration,
  setThrottleMetadata,
  shutdownThrottlerIntegration,
  throttlerGuard,
} from "../src";

const loopback = "127.0.0.1";

class TestController { limited() {} }
setThrottleMetadata(TestController, "limited", { limit: 1, ttlMs: 30_000, options: {} });

function listeningPort(server?: Server): number {
  const address = server?.address();
  if (!address || typeof address === "string") throw new Error("Missing HTTP address");
  return address.port;
}

async function startBackend(trustLocalProxy: boolean) {
  configureThrottler({ driver: "memory" });
  await initializeThrottlerIntegration(new Container());
  const adapter = createHttpAdapter("node-http", undefined,
    trustLocalProxy ? { trustProxy: (ip) => ip === loopback } : {});
  const controller = new TestController();
  adapter.registerRequestHandler(async (method, path, request, response) => {
    try {
      const context = {
        method, path, request, response, controller, handler: "limited",
        state: {}, args: [], auth: { isAuthenticated: false, roles: [] },
      };
      if (typeof throttlerGuard === "function") await throttlerGuard(context);
      else await throttlerGuard.canActivate(context);
      response.end?.("ok");
    } catch (error) {
      response.statusCode = error instanceof HttpError ? error.statusCode : 500;
      response.end?.("request stopped");
    }
  });
  await adapter.listen({ host: loopback, port: 0 });
  return { port: listeningPort(adapter.getHttpServer?.() as Server | undefined), close: () => adapter.close() };
}

function reverseProxy(backendPort: number, observedClientIp: string): Server {
  // A test network's observed client IP is represented by a fixed fixture per
  // listener. The caller cannot set or pass through forwarding metadata.
  return createServer((incoming, outgoing) => {
    get({
      host: loopback,
      port: backendPort,
      path: incoming.url,
      headers: { "x-forwarded-for": observedClientIp },
      signal: AbortSignal.timeout(2_000),
    }, (upstream) => {
      outgoing.writeHead(upstream.statusCode ?? 502);
      upstream.pipe(outgoing);
    }).on("error", () => {
      outgoing.statusCode = 502;
      outgoing.end("test proxy failed");
    });
  });
}

async function requestStatus(port: number): Promise<number> {
  const response = await fetch("http://" + loopback + ":" + port + "/limited", {
    signal: AbortSignal.timeout(2_000),
  });
  await response.text();
  return response.status;
}

describe("Throttler HTTP deployments", () => {
  afterEach(async () => {
    await shutdownThrottlerIntegration();
    resetThrottlerIntegration();
  });

  it("uses the socket bucket for ordinary direct requests", async () => {
    const backend = await startBackend(false);
    try {
      expect(await requestStatus(backend.port)).toBe(200);
      expect(await requestStatus(backend.port)).toBe(429);
    } finally {
      await backend.close();
    }
  });

  it.each([
    { mode: "without trust", trust: false, secondClient: 429 },
    { mode: "with explicit trust", trust: true, secondClient: 200 },
  ])("separates proxy clients only $mode", async ({ trust, secondClient }) => {
    const backend = await startBackend(trust);
    const proxies = [
      reverseProxy(backend.port, "198.51.100.10"),
      reverseProxy(backend.port, "198.51.100.11"),
    ];
    try {
      await Promise.all(proxies.map(async (proxy) => {
        proxy.listen(0, loopback);
        await once(proxy, "listening");
      }));
      const [first, second] = proxies.map(listeningPort);
      expect(await requestStatus(first)).toBe(200);
      expect(await requestStatus(second)).toBe(secondClient);
      expect(await requestStatus(first)).toBe(429);
      expect(await requestStatus(second)).toBe(429);
    } finally {
      await Promise.all(proxies.map((proxy) => new Promise<void>((resolve) => proxy.close(() => resolve()))));
      await backend.close();
    }
  });
});
