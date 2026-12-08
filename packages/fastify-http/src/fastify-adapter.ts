import { type HttpMethod } from "@xtaskjs/common";
import {
  type FastifyAdapterOptions,
  type HttpAdapter,
  type HttpRequestHandler,
  type HttpRequestLike,
  type HttpResponseLike,
  type HttpServerOptions,
  type HttpViewResult,
} from "./types";
import { createFileViewRenderer } from "./file-views";
import send from "@fastify/send";
import rateLimit from "@fastify/rate-limit";
import fastify, { type FastifyInstance, type FastifyRequest } from "fastify";
import { lstatSync, realpathSync } from "node:fs";
import { lstat, realpath } from "node:fs/promises";
import path from "path";

const SUPPORTED_METHODS: HttpMethod[] = ["GET", "POST", "PATCH", "DELETE"];
const DEFAULT_VIEWS_FOLDER = "views";
const DEFAULT_FILE_EXTENSION = ".html";
const DEFAULT_STATIC_RATE_LIMIT = { max: 300, timeWindowMs: 60_000 };

const appendQueryValue = (
  target: Record<string, any>,
  key: string,
  value: string
) => {
  const existingValue = target[key];
  if (existingValue === undefined) {
    target[key] = value;
    return;
  }

  if (Array.isArray(existingValue)) {
    existingValue.push(value);
    return;
  }

  target[key] = [existingValue, value];
};

const toQueryObject = (url: URL): Record<string, any> => {
  const query: Record<string, any> = {};
  for (const [key, value] of url.searchParams.entries()) {
    appendQueryValue(query, key, value);
  }
  return query;
};

const createNormalizedRequest = (request: any, path: string, parsedUrl: URL): HttpRequestLike => {
  const normalizedRequest = Object.create(request);
  Object.defineProperties(normalizedRequest, {
    path: {
      value: path,
      enumerable: true,
      configurable: true,
      writable: true,
    },
    query: {
      value: request.query || toQueryObject(parsedUrl),
      enumerable: true,
      configurable: true,
      writable: true,
    },
    params: {
      value: request.params || {},
      enumerable: true,
      configurable: true,
      writable: true,
    },
    body: {
      value: request.body,
      enumerable: true,
      configurable: true,
      writable: true,
    },
    url: {
      value: request.url,
      enumerable: true,
      configurable: true,
      writable: true,
    },
    method: {
      value: request.method,
      enumerable: true,
      configurable: true,
      writable: true,
    },
    headers: {
      value: request.headers,
      enumerable: true,
      configurable: true,
      writable: true,
    },
  });
  return normalizedRequest;
};

const isAssetPathWithin = (root: string, candidate: string): boolean => {
  const relative = path.relative(root, candidate);
  return relative !== "" && relative !== ".." &&
    !relative.startsWith(".." + path.sep) && !path.isAbsolute(relative) &&
    relative.split(path.sep).every((segment) => !segment.startsWith("."));
};

const assetPathSegments = (suffix: string): string[] | undefined => {
  try {
    const segments = suffix.split("/").map(decodeURIComponent);
    return segments.every((segment) => segment &&
      !segment.startsWith(".") && !/[. ]$/.test(segment) &&
      !/[/\\:\x00-\x1f\x7f]/.test(segment)) ? segments : undefined;
  } catch {
    return undefined;
  }
};

const withLeadingDot = (value: string): string => (value.startsWith(".") ? value : `.${value}`);

export class FastifyAdapter implements HttpAdapter {
  public readonly type = "fastify" as const;
  private readonly app: any;
  private readonly templateRenderer?: (
    template: string,
    model: Record<string, any>,
    context: { req: HttpRequestLike; res: HttpResponseLike }
  ) => string | Promise<string>;
  private readonly nativeTemplateRenderer?: (
    res: HttpResponseLike,
    template: string,
    model: Record<string, any>
  ) => Promise<any>;
  private readonly staticConfig?: {
    configuredRoot: string;
    root: string;
    device: number;
    inode: number;
    mount: string;
    rateLimit?: { max: number; timeWindowMs: number };
  };
  private checkStaticRateLimit?: ReturnType<FastifyInstance["createRateLimit"]>;
  private readonly renderFileView: ReturnType<typeof createFileViewRenderer>;

  constructor(app: any, options?: FastifyAdapterOptions) {
    if (!app || typeof app.route !== "function" || typeof app.listen !== "function") {
      throw new Error("FastifyAdapter requires a valid fastify instance");
    }

    const templateEngine = options?.templateEngine;
    const staticFiles = options?.staticFiles;

    this.templateRenderer = templateEngine?.render;
    this.nativeTemplateRenderer = templateEngine?.nativeRender;

    const viewsPath = templateEngine?.viewsPath || path.join(process.cwd(), DEFAULT_VIEWS_FOLDER);
    this.renderFileView = createFileViewRenderer(
      viewsPath, withLeadingDot(templateEngine?.fileExtension || DEFAULT_FILE_EXTENSION), templateEngine?.views
    );

    if (staticFiles && staticFiles.enabled !== false) {
      const { publicPath, urlPrefix } = staticFiles;
      if (typeof publicPath !== "string" || !path.isAbsolute(publicPath) ||
        path.parse(path.resolve(publicPath)).root === path.resolve(publicPath)) {
        throw new Error("Fastify staticFiles.publicPath must be an absolute asset directory, not a filesystem root");
      }
      if (typeof urlPrefix !== "string" || !/^\/(?:[A-Za-z0-9._~-]+(?:\/[A-Za-z0-9._~-]+)*\/?)?$/.test(urlPrefix) ||
        urlPrefix.split("/").some((segment) => segment === "." || segment === "..")) {
        throw new Error("Fastify staticFiles.urlPrefix must be an explicit absolute URL mount");
      }
      const mount = urlPrefix.replace(/\/$/, "") || "/";
      const policy = staticFiles.rateLimit;
      let staticRateLimit: { max: number; timeWindowMs: number } | undefined;
      if (policy !== false && (mount !== "/" || policy !== undefined)) {
        if (mount === "/") {
          throw new Error('Fastify staticFiles.rateLimit requires a dedicated URL mount, not "/"');
        }
        if (policy !== undefined && (!policy || typeof policy !== "object" || Array.isArray(policy))) {
          throw new Error("Fastify staticFiles.rateLimit must be an options object or false");
        }
        const { max = DEFAULT_STATIC_RATE_LIMIT.max, timeWindowMs = DEFAULT_STATIC_RATE_LIMIT.timeWindowMs } = policy ?? {};
        if (!Number.isSafeInteger(max) || max <= 0 ||
          !Number.isSafeInteger(timeWindowMs) || timeWindowMs <= 0) {
          throw new Error("Fastify staticFiles.rateLimit max and timeWindowMs must be positive integers");
        }
        staticRateLimit = { max, timeWindowMs };
      }
      const configuredRoot = path.resolve(publicPath);
      try {
        const directory = lstatSync(configuredRoot);
        const root = realpathSync(configuredRoot);
        if (!directory.isDirectory() || root === path.parse(root).root) {
          throw new Error("not a dedicated directory");
        }
        this.staticConfig = {
          configuredRoot,
          root,
          device: directory.dev,
          inode: directory.ino,
          mount,
          rateLimit: staticRateLimit,
        };
      } catch {
        throw new Error("Fastify staticFiles.publicPath must be an existing directory, not a symbolic link");
      }
    }

    this.app = app;
  }

  private async tryServeStatic(request: any, reply: any): Promise<boolean> {
    const config = this.staticConfig;
    if (!config || String(request?.method || "GET").toUpperCase() !== "GET") {
      return false;
    }

    const pathname = String(request?.url || "/").split(/[?#]/, 1)[0];
    const { mount } = config;
    if (mount !== "/" && pathname !== mount && !pathname.startsWith(mount + "/")) {
      return false;
    }

    if (this.checkStaticRateLimit) {
      const result = await this.checkStaticRateLimit(request);
      if (result.isAllowed === false && result.isExceeded) {
        reply.header("Retry-After", String(Math.max(1, result.ttlInSeconds)));
        reply.header("Cache-Control", "no-store");
        reply.code(429).send("Too Many Requests");
        return true;
      }
    }

    const notFound = (): boolean => {
      if (mount === "/") return false;
      reply.code(404).send("Not Found");
      return true;
    };

    const suffix = mount === "/" ? pathname.slice(1) : pathname.slice(mount.length + 1);
    const segments = pathname.startsWith("/") && assetPathSegments(suffix);
    if (!segments) return notFound();

    let result: Awaited<ReturnType<typeof send>>;
    try {
      const directory = await lstat(config.configuredRoot);
      if (!directory.isDirectory() || directory.dev !== config.device || directory.ino !== config.inode ||
        path.relative(config.root, await realpath(config.configuredRoot)) !== "") {
        return notFound();
      }

      result = await send(request.raw, segments.map(encodeURIComponent).join("/"), {
        root: config.root,
        dotfiles: "ignore",
        index: false,
        extensions: false,
        acceptRanges: false,
        cacheControl: false,
        etag: false,
        lastModified: false,
        onFile: async (selected, stat) => {
          let current = config.root;
          for (const [index, segment] of segments.entries()) {
            current = path.join(current, segment);
            const entry = await lstat(current);
            const isLast = index === segments.length - 1;
            if (isLast
              ? !entry.isFile() || entry.dev !== stat.dev || entry.ino !== stat.ino
              : !entry.isDirectory()) {
              throw new Error("Asset is not a regular file below the configured root");
            }
          }
          if (path.relative(current, selected) !== "" ||
            path.relative(current, await realpath(current)) !== "" ||
            !isAssetPathWithin(config.root, current)) {
            throw new Error("Asset is outside the configured root");
          }
        },
      });
    } catch {
      return notFound();
    }

    if (result.type !== "file") {
      result.stream.destroy();
      return notFound();
    }

    reply.code(result.statusCode);
    for (const [name, value] of Object.entries(result.headers)) {
      reply.header(name, value);
    }
    reply.send(result.stream);
    return true;
  }

  private createResponseProxy(reply: any): HttpResponseLike {
    const proxy: HttpResponseLike = {
      get statusCode() {
        return reply.statusCode;
      },
      set statusCode(code: number | undefined) {
        if (typeof code === "number") {
          reply.code(code);
        }
      },
      get headersSent() {
        return Boolean(reply.sent);
      },
      setHeader(name: string, value: string) {
        reply.header(name, value);
      },
      end(chunk?: any) {
        reply.send(chunk);
      },
      json(payload: any) {
        reply.send(payload);
      },
      send(payload: any) {
        reply.send(payload);
      },
      status(code: number) {
        reply.code(code);
        return proxy;
      },
      code(code: number) {
        reply.code(code);
        return proxy;
      },
      header(name: string, value: string) {
        reply.header(name, value);
        return proxy;
      },
    };

    if (typeof reply.view === "function") {
      proxy.view = (template: string, locals?: Record<string, any>) => {
        return reply.view(template, locals);
      };
    }

    return proxy;
  }

  registerRequestHandler(handler: HttpRequestHandler): void {
    const policy = this.staticConfig?.rateLimit;
    if (policy) {
      // A private, non-listening instance prevents an application's own plugin
      // decorators and quotas from leaking into the static policy.
      const limiter = fastify();
      limiter.register(rateLimit, {
        global: false,
        max: policy.max,
        timeWindow: policy.timeWindowMs,
        keyGenerator: (request: FastifyRequest) => request.raw.socket.remoteAddress || "unknown",
      });
      this.app.addHook("onReady", async () => {
        await limiter.ready();
        this.checkStaticRateLimit = limiter.createRateLimit();
      });
      this.app.addHook("onClose", async () => {
        await limiter.close();
      });
    }
    this.app.route({
      method: ["GET", "POST", "PATCH", "DELETE"],
      url: "*",
      handler: async (request: any, reply: any) => {
        if (await this.tryServeStatic(request, reply)) {
          return reply;
        }

        const method = (request.method || "GET").toUpperCase() as HttpMethod;
        if (!SUPPORTED_METHODS.includes(method)) {
          reply.code(405).send("Method Not Allowed");
          return;
        }
        const parsedUrl = new URL(request.url || request.path || "/", "http://localhost");
        const path = request.path || parsedUrl.pathname || "/";
        const normalizedRequest = createNormalizedRequest(request, path, parsedUrl);
        const response = this.createResponseProxy(reply);
        await handler(method, path, normalizedRequest, response);
      },
    });
  }

  getHttpServer(): any {
    return this.app.server;
  }

  getNativeApp(): any {
    return this.app;
  }

  async listen(options: Required<HttpServerOptions>): Promise<void> {
    await this.app.listen({ port: options.port, host: options.host });
  }

  async renderView(req: HttpRequestLike, res: HttpResponseLike, payload: HttpViewResult): Promise<void> {
    if (payload.statusCode && typeof res.code === "function") {
      res.code(payload.statusCode);
    } else if (payload.statusCode && typeof res.status === "function") {
      res.status(payload.statusCode);
    } else if (payload.statusCode) {
      res.statusCode = payload.statusCode;
    }

    if (this.templateRenderer) {
      const html = await this.templateRenderer(payload.template, payload.model || {}, { req, res });
      if (typeof res.header === "function") {
        res.header("content-type", "text/html; charset=utf-8");
      }
      res.send?.(html);
      return;
    }

    if (this.nativeTemplateRenderer) {
      const output = await this.nativeTemplateRenderer(res, payload.template, payload.model || {});
      if (typeof output === "string") {
        if (typeof res.header === "function") {
          res.header("content-type", "text/html; charset=utf-8");
        }
        res.send?.(output);
      }
      return;
    }

    if (typeof res.view === "function") {
      const output = await res.view(payload.template, payload.model || {});
      if (typeof output === "string") {
        if (typeof res.header === "function") {
          res.header("content-type", "text/html; charset=utf-8");
        }
        res.send?.(output);
      }
      return;
    }

    const html = await this.renderFileView(payload.template, payload.model || {});
    if (typeof res.header === "function") {
      res.header("content-type", "text/html; charset=utf-8");
    }
    res.send?.(html);
  }

  async close(): Promise<void> {
    await this.app.close();
  }
}
