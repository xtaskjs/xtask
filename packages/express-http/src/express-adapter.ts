import { resolveHttpClientIdentity } from "@xtaskjs/core";
import { type HttpMethod } from "@xtaskjs/common";
import {
  type ExpressAdapterOptions,
  type HttpAdapter,
  type HttpRequestHandler,
  type HttpRequestLike,
  type HttpResponseLike,
  type HttpServerOptions,
  type HttpViewResult,
} from "./types";
import { createFileViewRenderer } from "./file-views";
import path from "path";

const SUPPORTED_METHODS: HttpMethod[] = ["GET", "POST", "PATCH", "DELETE"];
const DEFAULT_VIEWS_FOLDER = "views";
const DEFAULT_PUBLIC_FOLDER = "public";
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

const createNormalizedRequest = (req: any, path: string, parsedUrl: URL): HttpRequestLike => {
  const normalizedRequest = Object.create(req);
  Object.defineProperties(normalizedRequest, {
    path: {
      value: path,
      enumerable: true,
      configurable: true,
      writable: true,
    },
    query: {
      value: req.query || toQueryObject(parsedUrl),
      enumerable: true,
      configurable: true,
      writable: true,
    },
    params: {
      value: req.params || {},
      enumerable: true,
      configurable: true,
      writable: true,
    },
    body: {
      value: req.body,
      enumerable: true,
      configurable: true,
      writable: true,
    },
    url: {
      value: req.url,
      enumerable: true,
      configurable: true,
      writable: true,
    },
    method: {
      value: req.method,
      enumerable: true,
      configurable: true,
      writable: true,
    },
    headers: {
      value: req.headers,
      enumerable: true,
      configurable: true,
      writable: true,
    },
  });
  return normalizedRequest;
};

type ExpressProxyPolicy = (ip: string, hop: number) => boolean;

const attachClientIdentity = (
  request: HttpRequestLike,
  remoteAddress: string | undefined,
  forwardedFor: unknown,
  trustProxy: ExpressProxyPolicy | undefined,
): void => {
  // Core's named-adapter wrapper can replace this field with its own policy without running Express's policy.
  Object.defineProperty(request, "clientIdentity", {
    configurable: true,
    enumerable: true,
    get: () => {
      // Core visits the immediate peer first, then each nearer-to-farther hop, matching Express's hop indexes.
      let hop = 0;
      const identity = resolveHttpClientIdentity(remoteAddress, forwardedFor, trustProxy ?
        { trustProxy: (ip) => trustProxy(ip, hop++) === true } : undefined);
      const value = identity && Object.freeze(identity);
      Object.defineProperty(request, "clientIdentity", { configurable: true, enumerable: true, value });
      return value;
    },
  });
};

const withLeadingDot = (value: string): string => (value.startsWith(".") ? value : `.${value}`);

const isExpressNativeApp = (app: any): boolean => {
  return typeof app === "function" && typeof app.handle === "function";
};

let cachedExpressModule: any;
const getExpressModule = (): any => {
  if (!cachedExpressModule) {
    cachedExpressModule = require("express");
  }
  return cachedExpressModule;
};

export class ExpressAdapter implements HttpAdapter {
  public readonly type = "express" as const;
  private readonly app: any;
  private readonly viewsPath: string;
  private readonly renderFileView: ReturnType<typeof createFileViewRenderer>;
  private readonly templateRenderer?: (
    template: string,
    model: Record<string, any>,
    context: { req: HttpRequestLike; res: HttpResponseLike }
  ) => string | Promise<string>;
  private readonly hasNativeViewEngine: boolean;
  private closeServer?: { close: (cb?: (error?: Error) => void) => void };

  constructor(app: any, options?: ExpressAdapterOptions) {
    if (!app || typeof app.use !== "function" || typeof app.listen !== "function") {
      throw new Error("ExpressAdapter requires a valid express app instance");
    }

    const templateEngine = options?.templateEngine;
    const expressNativeApp = isExpressNativeApp(app);

    if (expressNativeApp) {
      const expressModule = getExpressModule();

      if (typeof expressModule.json === "function") {
        app.use(expressModule.json());
      }

      if (typeof expressModule.urlencoded === "function") {
        app.use(expressModule.urlencoded({ extended: true }));
      }
    }

    this.viewsPath = templateEngine?.viewsPath || path.join(process.cwd(), DEFAULT_VIEWS_FOLDER);
    this.renderFileView = createFileViewRenderer(
      this.viewsPath, withLeadingDot(templateEngine?.fileExtension || DEFAULT_FILE_EXTENSION), templateEngine?.views
    );
    if (typeof app.set === "function") {
      app.set("views", this.viewsPath);
    }

    if (templateEngine?.engine && templateEngine.extension && typeof app.engine === "function") {
      app.engine(templateEngine.extension, templateEngine.engine);
    }

    if (templateEngine?.viewEngine && typeof app.set === "function") {
      app.set("view engine", templateEngine.viewEngine);
    }

    const staticFiles = options?.staticFiles;
    if (staticFiles?.enabled !== false) {
      const publicPath = staticFiles?.publicPath || path.join(process.cwd(), DEFAULT_PUBLIC_FOLDER);
      const urlPrefix = staticFiles?.urlPrefix || "/";

      const staticMiddleware = expressNativeApp
        ? getExpressModule().static(publicPath)
        : ((_req: any, _res: any, next?: () => void) => next?.());

      if (urlPrefix === "/") {
        app.use(staticMiddleware);
      } else {
        app.use(urlPrefix, staticMiddleware);
      }
    }

    this.templateRenderer = templateEngine?.render;
    this.hasNativeViewEngine = Boolean(templateEngine?.viewEngine || templateEngine?.engine);
    this.app = app;
  }

  registerRequestHandler(handler: HttpRequestHandler): void {
    this.app.use(async (req: any, res: any) => {
      const method = (req.method || "GET").toUpperCase() as HttpMethod;
      if (!SUPPORTED_METHODS.includes(method)) {
        res.status(405).send("Method Not Allowed");
        return;
      }
      const parsedUrl = new URL(req.url || req.path || "/", "http://localhost");
      const path = req.path || parsedUrl.pathname || "/";
      const request = createNormalizedRequest(req, path, parsedUrl);
      const trustProxy: unknown = typeof this.app.get === "function" ? this.app.get("trust proxy fn") : undefined;
      attachClientIdentity(request, req.socket?.remoteAddress, request.headers?.["x-forwarded-for"],
        typeof trustProxy === "function" ? trustProxy as ExpressProxyPolicy : undefined);
      await handler(method, path, request, res);
    });
  }

  getHttpServer(): any {
    return this.closeServer;
  }

  getNativeApp(): any {
    return this.app;
  }

  async listen(options: Required<HttpServerOptions>): Promise<void> {
    await new Promise<void>((resolve, reject) => {
      this.closeServer = this.app.listen(options.port, options.host, (error?: Error) => {
        if (error) {
          reject(error);
          return;
        }
        resolve();
      });
    });
  }

  async renderView(req: HttpRequestLike, res: HttpResponseLike, payload: HttpViewResult): Promise<void> {
    if (payload.statusCode && typeof res.status === "function") {
      res.status(payload.statusCode);
    } else if (payload.statusCode) {
      res.statusCode = payload.statusCode;
    }

    if (this.templateRenderer) {
      const html = await this.templateRenderer(payload.template, payload.model || {}, { req, res });
      if (typeof res.send === "function") {
        res.send(html);
        return;
      }
      res.setHeader?.("content-type", "text/html; charset=utf-8");
      res.end?.(html);
      return;
    }

    if (this.hasNativeViewEngine && typeof res.render === "function") {
      await new Promise<void>((resolve, reject) => {
        res.render(payload.template, payload.model || {}, (error, html) => {
          if (error) {
            reject(error);
            return;
          }
          if (html !== undefined) {
            if (typeof res.send === "function") {
              res.send(html);
            } else {
              res.setHeader?.("content-type", "text/html; charset=utf-8");
              res.end?.(html);
            }
          }
          resolve();
        });
      });
      return;
    }

    const html = await this.renderFileView(payload.template, payload.model || {});
    if (typeof res.send === "function") {
      res.send(html);
      return;
    }
    res.setHeader?.("content-type", "text/html; charset=utf-8");
    res.end?.(html);
    return;

  }

  async close(): Promise<void> {
    if (!this.closeServer) {
      return;
    }
    await new Promise<void>((resolve, reject) => {
      this.closeServer.close((error?: Error) => {
        if (error) {
          reject(error);
          return;
        }
        resolve();
      });
    });
    this.closeServer = undefined;
  }
}
