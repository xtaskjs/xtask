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
import { constants } from "fs";
import { open, readFile, realpath } from "fs/promises";
import path from "path";

const SUPPORTED_METHODS: HttpMethod[] = ["GET", "POST", "PATCH", "DELETE"];
const DEFAULT_VIEWS_FOLDER = "views";
const DEFAULT_FILE_EXTENSION = ".html";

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

const interpolateTemplate = (template: string, model: Record<string, any>): string => {
  return template.replace(/{{\s*([\w.]+)\s*}}/g, (_match, key: string) => {
    const value = key.split(".").reduce<any>((acc, segment) => acc?.[segment], model);
    return value === undefined || value === null ? "" : String(value);
  });
};

const getContentType = (filePath: string): string => {
  const extension = path.extname(filePath).toLowerCase();
  const contentTypes: Record<string, string> = {
    ".css": "text/css; charset=utf-8",
    ".js": "application/javascript; charset=utf-8",
    ".json": "application/json; charset=utf-8",
    ".html": "text/html; charset=utf-8",
    ".png": "image/png",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".svg": "image/svg+xml",
    ".ico": "image/x-icon",
    ".webp": "image/webp",
  };
  return contentTypes[extension] || "application/octet-stream";
};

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
  private readonly staticConfig?: { root: string; mount: string };
  private readonly viewsPath: string;
  private readonly fileExtension: string;
  private readonly resolvedViewsPath: string;

  constructor(app: any, options?: FastifyAdapterOptions) {
    if (!app || typeof app.route !== "function" || typeof app.listen !== "function") {
      throw new Error("FastifyAdapter requires a valid fastify instance");
    }

    const templateEngine = options?.templateEngine;
    const staticFiles = options?.staticFiles;

    this.templateRenderer = templateEngine?.render;
    this.nativeTemplateRenderer = templateEngine?.nativeRender;

    this.viewsPath = templateEngine?.viewsPath || path.join(process.cwd(), DEFAULT_VIEWS_FOLDER);
    this.fileExtension = withLeadingDot(templateEngine?.fileExtension || DEFAULT_FILE_EXTENSION);
    this.resolvedViewsPath = path.resolve(this.viewsPath);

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
      this.staticConfig = { root: path.resolve(publicPath), mount: urlPrefix.replace(/\/$/, "") || "/" };
    }

    this.app = app;
  }

  private async renderFileTemplate(template: string, model: Record<string, any>): Promise<string> {
    const fullTemplateName = path.extname(template) ? template : `${template}${this.fileExtension}`;
    const templatePath = path.resolve(path.join(this.viewsPath, fullTemplateName));
    if (!templatePath.startsWith(this.resolvedViewsPath)) {
      throw new Error("Template path is outside configured views directory");
    }
    const templateFile = await readFile(templatePath, "utf-8");
    return interpolateTemplate(templateFile, model);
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

    const notFound = (): boolean => {
      if (mount === "/") return false;
      reply.code(404).send("Not Found");
      return true;
    };

    const suffix = mount === "/" ? pathname.slice(1) : pathname.slice(mount.length + 1);
    const segments = pathname.startsWith("/") && assetPathSegments(suffix);
    if (!segments) return notFound();

    let content: Buffer;
    let asset: string;
    try {
      const root = await realpath(config.root);
      if (root === path.parse(root).root) return notFound();
      asset = await realpath(path.join(root, ...segments));
      if (!isAssetPathWithin(root, asset)) return notFound();

      const file = await open(asset, constants.O_RDONLY | (constants.O_NONBLOCK || 0) | (constants.O_NOFOLLOW || 0));
      try {
        if (!(await file.stat()).isFile()) return notFound();
        content = await file.readFile();
      } finally {
        await file.close();
      }
    } catch {
      return notFound();
    }

    if (typeof reply.header === "function") {
      reply.header("content-type", getContentType(asset));
    }
    reply.send(content);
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
    this.app.route({
      method: ["GET", "POST", "PATCH", "DELETE"],
      url: "*",
      handler: async (request: any, reply: any) => {
        if (await this.tryServeStatic(request, reply)) {
          return;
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

    const html = await this.renderFileTemplate(payload.template, payload.model || {});
    if (typeof res.header === "function") {
      res.header("content-type", "text/html; charset=utf-8");
    }
    res.send?.(html);
  }

  async close(): Promise<void> {
    await this.app.close();
  }
}
