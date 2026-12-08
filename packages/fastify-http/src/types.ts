import { type HttpMethod } from "@xtaskjs/common";

export type HttpAdapterType = "fastify";

export interface HttpServerOptions {
  port?: number;
  host?: string;
}

export interface HttpRequestLike {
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
  code?: (code: number) => HttpResponseLike;
  header?: (name: string, value: string) => HttpResponseLike;
  view?: (template: string, locals?: Record<string, any>) => any;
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
  renderView?(req: HttpRequestLike, res: HttpResponseLike, payload: HttpViewResult): Promise<void>;
  getHttpServer?(): any;
  getNativeApp?(): any;
  listen(options: Required<HttpServerOptions>): Promise<void>;
  close(): Promise<void>;
}

export interface FastifyTemplateEngineOptions {
  viewsPath?: string;
  /** Explicit view ID to template filename map for the built-in HTML renderer. */
  views?: Readonly<Record<string, string>>;
  fileExtension?: string;
  render?: (
    template: string,
    model: Record<string, any>,
    context: { req: HttpRequestLike; res: HttpResponseLike }
  ) => string | Promise<string>;
  nativeRender?: (res: HttpResponseLike, template: string, model: Record<string, any>) => Promise<any>;
}

export interface FastifyStaticRateLimitOptions {
  /** Requests allowed per socket peer in a window. Defaults to 300. */
  max?: number;
  /** Window in milliseconds. Defaults to 60,000. */
  timeWindowMs?: number;
}

/** Static files are disabled unless an asset root and URL mount are supplied. */
export type FastifyStaticFilesOptions =
  | { enabled: false; publicPath?: string; urlPrefix?: string }
  | {
      enabled?: true;
      /** Absolute directory containing only intentionally public assets. */
      publicPath: string;
      /** Absolute URL mount, for example "/assets". */
      urlPrefix: string;
      /** Dedicated mounts limit requests by default. Use false when an upstream limiter owns this policy. */
      rateLimit?: false | FastifyStaticRateLimitOptions;
    };

export interface FastifyAdapterOptions {
  templateEngine?: FastifyTemplateEngineOptions;
  staticFiles?: FastifyStaticFilesOptions;
}
