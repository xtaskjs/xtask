import type { Server } from "node:http";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  clearHttpIntegrationResolverOverridesForTesting,
  createHttpAdapter,
  setHttpIntegrationResolverOverridesForTesting,
} from "../../src/http/application";
import { resolveHttpClientIdentity } from "../../src/http/client-identity";
import type { HttpClientIdentity, HttpClientIdentityOptions, HttpRequestHandler } from "../../src/http/types";

const proxyIp = "192.0.2.10";
const clientIp = "198.51.100.20";
const trustProxy = (ip: string): boolean => ip === proxyIp;
const peer = { ip: proxyIp, peerIp: proxyIp, source: "socket" } satisfies HttpClientIdentity;

describe("HTTP client identity policy", () => {
  it("uses only the socket when trust is not configured", () => {
    expect(resolveHttpClientIdentity(proxyIp, clientIp)).toEqual(peer);
  });

  it("uses only the socket when the policy does not trust that peer", () => {
    expect(resolveHttpClientIdentity(proxyIp, clientIp, { trustProxy: () => false })).toEqual(peer);
  });

  it("walks trusted proxy addresses and stops at the first untrusted address", () => {
    const secondProxy = "192.0.2.11";
    const options = { trustProxy: (ip: string) => ip === proxyIp || ip === secondProxy };
    expect(resolveHttpClientIdentity(proxyIp, clientIp + ", " + secondProxy, options))
      .toEqual({ ip: clientIp, peerIp: proxyIp, source: "proxy" });
    expect(resolveHttpClientIdentity(proxyIp, "203.0.113.40, " + clientIp + ", " + secondProxy, options))
      .toEqual({ ip: clientIp, peerIp: proxyIp, source: "proxy" });
  });

  it("falls back to the socket when metadata is missing, malformed, array-valued or too long", () => {
    for (const header of [undefined, "", "not-an-address", [clientIp, clientIp], "x".repeat(8193),
      Array.from({ length: 65 }, () => clientIp).join(",")]) {
      expect(resolveHttpClientIdentity(proxyIp, header, { trustProxy })).toEqual(peer);
    }
    expect(resolveHttpClientIdentity(undefined, clientIp, { trustProxy })).toBeUndefined();
  });

  it("normalizes IPv6 and maps IPv4-mapped IPv6 before checking the policy", () => {
    expect(resolveHttpClientIdentity("::ffff:192.0.2.10", "2001:0DB8:0:0:0:0:0:20", { trustProxy }))
      .toEqual({ ip: "2001:db8::20", peerIp: proxyIp, source: "proxy" });
  });
});

describe("Core HTTP adapter client identity contract", () => {
  afterEach(clearHttpIntegrationResolverOverridesForTesting);

  it.each(["default", "trusted", "untrusted"] as const)("uses the %s policy on a native HTTP socket", async (mode) => {
    const spy = vi.fn((ip: string) => ip === "127.0.0.1" && mode === "trusted");
    const options = mode === "default" ? {} : { trustProxy: spy };
    const adapter = createHttpAdapter("node-http", undefined, options);
    adapter.registerRequestHandler((_method, _path, req, res) => {
      res.setHeader?.("content-type", "application/json");
      res.end?.(JSON.stringify(req.clientIdentity));
      return Promise.resolve();
    });
    try {
      await adapter.listen({ host: "127.0.0.1", port: 0 });
      const server = adapter.getHttpServer?.() as Server | undefined;
      const address = server?.address();
      if (!address || typeof address === "string") throw new Error("Missing HTTP address");
      const response = await fetch("http://127.0.0.1:" + address.port, {
        headers: { "x-forwarded-for": clientIp },
      });
      expect(response.status).toBe(200);
      expect(await response.json()).toEqual({
        ip: mode === "trusted" ? clientIp : "127.0.0.1",
        peerIp: "127.0.0.1",
        source: mode === "trusted" ? "proxy" : "socket",
      });
      if (mode !== "default") expect(spy).toHaveBeenCalledWith("127.0.0.1");
    } finally {
      await adapter.close();
    }
  });

  it.each(["express", "fastify"] as const)("normalizes the %s delegate request without using its IP getter", async (kind) => {
    let dispatch: HttpRequestHandler | undefined;
    class Delegate {
      readonly type = kind;
      registerRequestHandler(handler: HttpRequestHandler) { dispatch = handler; }
      getNativeApp() { return this; }
      listen() { return Promise.resolve(); }
      close() { return Promise.resolve(); }
    }
    setHttpIntegrationResolverOverridesForTesting({ expressAdapter: Delegate, fastifyAdapter: Delegate });
    const native = kind === "express" ? { socket: { remoteAddress: proxyIp } } :
      { raw: { socket: { remoteAddress: proxyIp } } };
    const cases: { options: HttpClientIdentityOptions; expected: HttpClientIdentity }[] = [
      { options: {}, expected: peer },
      { options: { trustProxy: () => false }, expected: peer },
      { options: { trustProxy }, expected: { ip: clientIp, peerIp: proxyIp, source: "proxy" } },
    ];
    for (const { options, expected } of cases) {
      const adapter = createHttpAdapter(kind, {}, options);
      const handler = vi.fn<HttpRequestHandler>().mockResolvedValue(undefined);
      adapter.registerRequestHandler(handler);
      const forwarded = { "x-forwarded-for": clientIp };
      const request = Object.create({
        ...native, headers: forwarded,
        get ip() { throw new Error("Framework IP getter must not be used"); },
      });
      if (!dispatch) throw new Error("No delegate handler");
      await dispatch("GET", "/identity", request, {});
      expect(handler.mock.calls[0][2]).toBe(request);
      expect(request.clientIdentity).toEqual(expected);
      expect(request.headers).toBe(forwarded);
      expect(adapter.getNativeApp?.()).toBe(adapter);
    }
  });
});
