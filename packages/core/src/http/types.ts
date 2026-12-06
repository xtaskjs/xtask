import { type HttpMethod } from "@xtaskjs/common";

export type HttpAdapterType = "node-http" | "express" | "fastify";

export interface HttpServerOptions {
  port?: number;
  host?: string;
}

export interface HttpClientIdentity {
  /** Normalized client IP according to the adapter's trust policy. */
  readonly ip: string;
  /** Normalized IP of the immediate socket peer, even behind a trusted proxy. */
  readonly peerIp: string;
  readonly source: "socket" | "proxy";
}

export interface HttpClientIdentityOptions {
  /** Return true only for known proxy IPs. Omit to use the socket peer exclusively. */
  trustProxy?: (address: string) => boolean;
}

export interface HttpRequestLike {
  /** Identity derived by the adapter, never a raw forwarding header. */
  readonly clientIdentity?: HttpClientIdentity;
  method?: string;
  url?: string;
  path?: string;
  body?: any;
  params?: Record<string, any>;
  query?: Record<string, any>;
  headers?: Record<string, any>;
  rawBody?: string;
}

export interface HttpViewResult {
  readonly __xtaskView: true;
  template: string;
  model?: Record<string, any>;
  statusCode?: number;
}

export const view = (
  template: string,
  model?: Record<string, any>,
  statusCode?: number
): HttpViewResult => ({
  __xtaskView: true,
  template,
  model,
  statusCode,
});

export interface HttpResponseLike {
  statusCode?: number;
  headersSent?: boolean;
  setHeader?: (name: string, value: string) => void;
  end?: (chunk?: any) => void;
  json?: (payload: any) => void;
  send?: (payload: any) => void;
  status?: (code: number) => HttpResponseLike;
}

export type HttpRequestHandler = (
  method: HttpMethod,
  path: string,
  req: HttpRequestLike,
  res: HttpResponseLike
) => Promise<void>;

export interface HttpAdapter {
  readonly type: HttpAdapterType;
  registerRequestHandler(handler: HttpRequestHandler): void;
  renderView?(
    req: HttpRequestLike,
    res: HttpResponseLike,
    payload: HttpViewResult
  ): Promise<void>;
  getHttpServer?(): any;
  getNativeApp?(): any;
  listen(options: Required<HttpServerOptions>): Promise<void>;
  close(): Promise<void>;
}
