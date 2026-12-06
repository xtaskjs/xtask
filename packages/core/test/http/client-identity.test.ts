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

const contractCases = [
  { label: "default policy", trust: undefined, forwarded: clientIp, source: "socket" },
  { label: "explicitly trusted peer", trust: true, forwarded: clientIp, source: "proxy" },
  { label: "untrusted peer", trust: false, forwarded: clientIp, source: "socket" },
  { label: "no forwarding metadata", trust: true, forwarded: undefined, source: "socket" },
  { label: "invalid forwarding metadata", trust: true, forwarded: "not-an-address", source: "socket" },
  { label: "canonical IPv6 from a trusted peer", trust: true, forwarded: "2001:0DB8:0:0:0:0:0:20",
    client: "2001:db8::20", source: "proxy" },
] as const;

const expectedIdentity = (
  row: (typeof contractCases)[number],
  socketAddress: string,
): HttpClientIdentity => ({
  ip: row.source === "proxy" ? ("client" in row ? row.client : clientIp) : socketAddress,
  peerIp: socketAddress,
  source: row.source,
});

const forwardedHeaders = (value: string | undefined): Record<string, string> =>
  value === undefined ? {} : { "x-forwarded-for": value };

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

  it.each(contractCases)("node-http: $label", async (row) => {
    const socketAddress = "127.0.0.1";
    const options: HttpClientIdentityOptions = row.trust === undefined ? {} :
      { trustProxy: (ip) => row.trust === true && ip === socketAddress };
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
        headers: forwardedHeaders(row.forwarded),
      });
      expect(response.status).toBe(200);
      expect(await response.json()).toEqual(expectedIdentity(row, socketAddress));
    } finally {
      await adapter.close();
    }
  });

  const delegatedCases = (["express", "fastify"] as const).flatMap((kind) => [
    ...contractCases.map((row) => ({ kind, label: row.label, row, hasPeer: true })),
    { kind, label: "missing transport peer", row: contractCases[1], hasPeer: false },
  ]);

  it.each(delegatedCases)("$kind: $label", async ({ kind, row, hasPeer }) => {
    let dispatch: HttpRequestHandler | undefined;
    class Delegate {
      readonly type = kind;
      registerRequestHandler(handler: HttpRequestHandler) { dispatch = handler; }
      getNativeApp() { return this; }
      listen() { return Promise.resolve(); }
      close() { return Promise.resolve(); }
    }
    setHttpIntegrationResolverOverridesForTesting({ expressAdapter: Delegate, fastifyAdapter: Delegate });
    const socket = hasPeer ? { remoteAddress: proxyIp } : undefined;
    const native = kind === "express" ? { socket } : { raw: { socket } };
    const options: HttpClientIdentityOptions = row.trust === undefined ? {} :
      { trustProxy: (ip) => row.trust === true && trustProxy(ip) };
    const adapter = createHttpAdapter(kind, {}, options);
    const handler = vi.fn<HttpRequestHandler>().mockResolvedValue(undefined);
    adapter.registerRequestHandler(handler);
    const headers = forwardedHeaders(row.forwarded);
    const request = Object.create({
      ...native, headers,
      get ip() { throw new Error("Framework IP getter must not be used"); },
    });

    if (!dispatch) throw new Error("No delegate handler");
    await dispatch("GET", "/identity", request, {});
    expect(handler.mock.calls[0][2]).toBe(request);
    expect(request.clientIdentity).toEqual(hasPeer ? expectedIdentity(row, proxyIp) : undefined);
    expect(request.headers).toBe(headers);
    expect(adapter.getNativeApp?.()).toBe(adapter);
  });
});
