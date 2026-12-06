import { isIP } from "node:net";
import type { HttpClientIdentity, HttpClientIdentityOptions, HttpRequestHandler, HttpRequestLike } from "./types";

const MAX_FORWARDED_LENGTH = 8192;
const MAX_FORWARDED_HOPS = 64;

const normalizeAddress = (value: string | undefined): string | undefined => {
  if (!value || value.includes("%")) return undefined;
  const family = isIP(value);
  if (family === 4) return value;
  if (family !== 6) return undefined;
  const canonical = new URL("http://[" + value + "]/").hostname.slice(1, -1);
  const mapped = /^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/.exec(canonical);
  if (!mapped) return canonical;
  const high = Number.parseInt(mapped[1], 16);
  const low = Number.parseInt(mapped[2], 16);
  return [high >> 8, high & 255, low >> 8, low & 255].join(".");
};

export const resolveHttpClientIdentity = (
  remoteAddress: string | undefined,
  forwardedFor: unknown,
  options: HttpClientIdentityOptions = {},
): HttpClientIdentity | undefined => {
  const peerIp = normalizeAddress(remoteAddress);
  if (!peerIp) return undefined;
  const socketIdentity: HttpClientIdentity = { ip: peerIp, peerIp, source: "socket" };
  const trustProxy = options.trustProxy;
  if (typeof trustProxy !== "function" || typeof forwardedFor !== "string" ||
      forwardedFor.length > MAX_FORWARDED_LENGTH || trustProxy(peerIp) !== true) return socketIdentity;

  const values = forwardedFor.split(",");
  if (values.length > MAX_FORWARDED_HOPS) return socketIdentity;
  const chain: string[] = [];
  for (const value of values) {
    const address = normalizeAddress(value.trim());
    if (!address) return socketIdentity;
    chain.push(address);
  }

  let ip = peerIp;
  for (let index = chain.length - 1; index >= 0; index--) {
    ip = chain[index];
    if (index === 0 || trustProxy(ip) !== true) break;
  }
  return { ip, peerIp, source: "proxy" };
};

export const setHttpClientIdentity = (
  request: HttpRequestLike,
  remoteAddress: string | undefined,
  options: HttpClientIdentityOptions,
): void => {
  const identity = resolveHttpClientIdentity(
    remoteAddress,
    typeof options.trustProxy === "function" ? request.headers?.["x-forwarded-for"] : undefined,
    options,
  );
  Object.defineProperty(request, "clientIdentity", {
    value: identity && Object.freeze(identity),
    enumerable: true,
    configurable: true,
  });
};

type RequestWithTransport = HttpRequestLike & {
  socket?: { remoteAddress?: string };
  raw?: { socket?: { remoteAddress?: string } };
};

export const withHttpClientIdentity = (
  handler: HttpRequestHandler,
  transport: "express" | "fastify",
  options: HttpClientIdentityOptions,
): HttpRequestHandler => (method, path, request: RequestWithTransport, response) => {
  const socket = transport === "fastify" ? request.raw?.socket : request.socket;
  setHttpClientIdentity(request, socket?.remoteAddress, options);
  return handler(method, path, request, response);
};
