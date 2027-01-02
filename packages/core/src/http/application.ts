import { ValidationPipe } from "@xtaskjs/common";
import type { HttpMethod } from "@xtaskjs/common";
import type { LoggerOptions } from "@xtaskjs/common";
import { clearCurrentContainer, setCurrentContainer } from "../di";
import type { Container, ContainerOptions } from "../di";
import type { Kernel } from "../kernel";
import type { ApplicationLifeCycle } from "../server";
import { IntegrationRuntime, resolveIntegrations } from "../integrations";
import type { XTaskIntegration } from "../integrations";
import { loadDeclaredModule } from "../integrations/module-loader";
import { withHttpClientIdentity } from "./client-identity";
import { HttpError } from "./errors";
import { NodeHttpAdapter } from "./node-http-adapter";
import type {
  HttpAdapter,
  HttpAdapterType,
  HttpClientIdentityOptions,
  HttpRequestLike,
  HttpResponseLike,
  HttpServerOptions,
  HttpViewResult,
} from "./types";

export interface CreateApplicationOptions {
  adapter?: HttpAdapter | HttpAdapterType;
  adapterInstance?: any;
  /** Identity policy for adapters selected by name. */
  clientIdentity?: HttpClientIdentityOptions;
  server?: HttpServerOptions;
  autoListen?: boolean;
  container?: ContainerOptions;
  logger?: LoggerOptions;
  prebuiltManifest?: {
    enabled?: boolean;
  };
  hotManifestWatcher?: {
    enabled?: boolean;
    debounceMs?: number;
  };
  /**
   * Integrations to run besides those discovered from the declared `@xtaskjs/*`
   * packages. One with the same name as a discovered integration replaces it.
   */
  integrations?: XTaskIntegration[];
}

const defaultServerOptions: Required<HttpServerOptions> = {
  host: "127.0.0.1",
  port: 3000,
};

const normalizeServerOptions = (
  options: HttpServerOptions | undefined
): Required<HttpServerOptions> => ({
  host: options?.host || defaultServerOptions.host,
  port: options?.port || defaultServerOptions.port,
});

const toDisplayHost = (host: string): string => {
  if (host === "0.0.0.0" || host === "::") {
    return "localhost";
  }
  return host;
};

const normalizePath = (value: string): string => {
  if (!value || value === "/") {
    return "/";
  }
  return value.endsWith("/") && value.length > 1 ? value.slice(0, -1) : value;
};

const isRouteNotFoundError = (error: any) => {
  return typeof error?.message === "string" && error.message.startsWith("No route registered for");
};

const isViewResult = (payload: any): payload is HttpViewResult => {
  return payload?.__xtaskView === true && typeof payload?.template === "string";
};

type ExpressAdapterConstructor = new (app: any) => HttpAdapter;
type FastifyAdapterConstructor = new (app: any) => HttpAdapter;

type InternationalizationContextRunnerFn = <T>(
  request: any,
  callback: () => Promise<T> | T
) => Promise<T>;
type CreateDefaultValidationPipeFn = () => { transform: (value: unknown, context: unknown) => unknown | Promise<unknown> };
type IntegrationFn = (...args: any[]) => Promise<void> | void;

/**
 * Replacements used by tests. The `<key>Initialize` / `<key>Shutdown` entries
 * stand in for the legacy functions of the matching built-in package.
 */
type HttpIntegrationResolverOverrides = {
  expressAdapter?: ExpressAdapterConstructor;
  fastifyAdapter?: FastifyAdapterConstructor;
  socketIoInitialize?: IntegrationFn;
  socketIoShutdown?: IntegrationFn;
  cqrsInitialize?: IntegrationFn;
  cqrsShutdown?: IntegrationFn;
  mailerInitialize?: IntegrationFn;
  mailerShutdown?: IntegrationFn;
  cacheInitialize?: IntegrationFn;
  cacheShutdown?: IntegrationFn;
  internationalizationInitialize?: IntegrationFn;
  internationalizationShutdown?: IntegrationFn;
  internationalizationContextRunner?: InternationalizationContextRunnerFn;
  configInitialize?: IntegrationFn;
  configShutdown?: IntegrationFn;
  validationInitialize?: IntegrationFn;
  validationShutdown?: IntegrationFn;
  mcpInitialize?: IntegrationFn;
  mcpShutdown?: IntegrationFn;
  validationCreateGlobalPipe?: CreateDefaultValidationPipeFn;
};

let httpIntegrationResolverOverrides: HttpIntegrationResolverOverrides | undefined;

export const setHttpIntegrationResolverOverridesForTesting = (
  overrides?: HttpIntegrationResolverOverrides
): void => {
  httpIntegrationResolverOverrides = overrides;
};

export const clearHttpIntegrationResolverOverridesForTesting = (): void => {
  httpIntegrationResolverOverrides = undefined;
};

/** Sorted integrations of the application; see `XTaskIntegration`. */
export const createIntegrationRuntime = (
  integrations?: readonly XTaskIntegration[]
): IntegrationRuntime =>
  new IntegrationRuntime(
    resolveIntegrations({
      integrations,
      testingOverrides: httpIntegrationResolverOverrides,
    })
  );

const resolveExpressAdapter = (): ExpressAdapterConstructor => {
  if (httpIntegrationResolverOverrides?.expressAdapter) {
    return httpIntegrationResolverOverrides.expressAdapter;
  }

  try {
    const expressHttpPackage = require("@xtaskjs/express-http") as {
      ExpressAdapter?: ExpressAdapterConstructor;
    };

    if (typeof expressHttpPackage.ExpressAdapter !== "function") {
      throw new Error("@xtaskjs/express-http does not export ExpressAdapter");
    }

    return expressHttpPackage.ExpressAdapter;
  } catch (error: any) {
    const missingPackage =
      error?.code === "MODULE_NOT_FOUND" ||
      String(error?.message || "").includes("@xtaskjs/express-http");

    if (missingPackage) {
      throw new Error(
        "express adapter requires @xtaskjs/express-http. Install it with: npm install @xtaskjs/express-http"
      );
    }

    throw error;
  }
};

const resolveFastifyAdapter = (): FastifyAdapterConstructor => {
  if (httpIntegrationResolverOverrides?.fastifyAdapter) {
    return httpIntegrationResolverOverrides.fastifyAdapter;
  }

  try {
    const fastifyHttpPackage = require("@xtaskjs/fastify-http") as {
      FastifyAdapter?: FastifyAdapterConstructor;
    };

    if (typeof fastifyHttpPackage.FastifyAdapter !== "function") {
      throw new Error("@xtaskjs/fastify-http does not export FastifyAdapter");
    }

    return fastifyHttpPackage.FastifyAdapter;
  } catch (error: any) {
    const missingPackage =
      error?.code === "MODULE_NOT_FOUND" ||
      String(error?.message || "").includes("@xtaskjs/fastify-http");

    if (missingPackage) {
      throw new Error(
        "fastify adapter requires @xtaskjs/fastify-http. Install it with: npm install @xtaskjs/fastify-http"
      );
    }

    throw error;
  }
};

const resolveInternationalizationContextRunner = (): InternationalizationContextRunnerFn | undefined => {
  const override = httpIntegrationResolverOverrides?.internationalizationContextRunner;
  if (typeof override === "function") {
    return override;
  }

  const runner = loadDeclaredModule<{
    runWithInternationalizationContext?: InternationalizationContextRunnerFn;
  }>("@xtaskjs/internationalization")?.runWithInternationalizationContext;

  return typeof runner === "function" ? runner : undefined;
};

const resolveDefaultValidationPipeFactory = (): CreateDefaultValidationPipeFn | undefined => {
  if (httpIntegrationResolverOverrides?.validationCreateGlobalPipe) {
    return httpIntegrationResolverOverrides.validationCreateGlobalPipe;
  }

  const factory = loadDeclaredModule<{
    createDefaultValidationPipe?: CreateDefaultValidationPipeFn;
  }>("@xtaskjs/validation")?.createDefaultValidationPipe;

  return typeof factory === "function" ? factory : undefined;
};


export const createGlobalValidationPipe = (): { transform: (value: unknown, context: unknown) => unknown | Promise<unknown> } => {
  const createDefaultValidationPipe = resolveDefaultValidationPipeFactory();
  if (createDefaultValidationPipe) {
    return createDefaultValidationPipe();
  }

  return new ValidationPipe();
};

export class XTaskHttpApplication {
  private readonly adapter: HttpAdapter;
  private readonly lifecycle: ApplicationLifeCycle;
  private readonly kernel: Kernel;
  private integrations?: IntegrationRuntime;

  constructor(params: {
    adapter: HttpAdapter;
    lifecycle: ApplicationLifeCycle;
    kernel: Kernel;
    /** Integrations started by `registerContainerInLifecycle`; resolved on demand when omitted. */
    integrations?: IntegrationRuntime;
  }) {
    this.adapter = params.adapter;
    this.lifecycle = params.lifecycle;
    this.kernel = params.kernel;
    this.integrations = params.integrations;
    this.adapter.registerRequestHandler(this.dispatchRequest.bind(this));
  }

  private getIntegrations(): IntegrationRuntime {
    if (!this.integrations) {
      this.integrations = createIntegrationRuntime();
    }
    return this.integrations;
  }

  private async dispatchRequest(
    method: HttpMethod,
    path: string,
    req: HttpRequestLike,
    res: HttpResponseLike
  ): Promise<void> {
    const runWithInternationalizationContext = resolveInternationalizationContextRunner();
    if (runWithInternationalizationContext) {
      await runWithInternationalizationContext(req, () =>
        this.dispatchRequestInternal(method, path, req, res)
      );
      return;
    }

    await this.dispatchRequestInternal(method, path, req, res);
  }

  private async dispatchRequestInternal(
    method: HttpMethod,
    path: string,
    req: HttpRequestLike,
    res: HttpResponseLike
  ): Promise<void> {
    try {
      const result = await this.lifecycle.dispatchControllerRoute(method, normalizePath(path), req, res);
      if (res.headersSent) {
        return;
      }

      if (result === undefined) {
        res.statusCode = 204;
        res.end?.();
        return;
      }

      if (isViewResult(result)) {
        if (this.adapter.renderView) {
          await this.adapter.renderView(req, res, result);
          return;
        }

        throw new Error(
          `Adapter '${this.adapter.type}' does not support view rendering. Configure a template engine in the selected adapter.`
        );
      }

      if (typeof result === "object") {
        if (typeof res.json === "function") {
          res.json(result);
          return;
        }
        res.statusCode = res.statusCode || 200;
        res.setHeader?.("content-type", "application/json");
        res.end?.(JSON.stringify(result));
        return;
      }

      res.statusCode = res.statusCode || 200;
      if (typeof res.send === "function") {
        res.send(result);
        return;
      }
      res.end?.(String(result));
    } catch (error) {
      if (res.headersSent) {
        return;
      }

      if (isRouteNotFoundError(error)) {
        if (typeof res.status === "function" && typeof res.send === "function") {
          res.status(404).send("Not Found");
          return;
        }
        res.statusCode = 404;
        res.end?.("Not Found");
        return;
      }

      if (error instanceof HttpError || typeof error?.statusCode === "number") {
        const statusCode = error instanceof HttpError ? error.statusCode : error.statusCode;
        const payload =
          error?.payload !== undefined
            ? error.payload
            : { message: error?.message || "Request failed" };

        if (typeof res.status === "function" && typeof res.json === "function") {
          res.status(statusCode).json(payload);
          return;
        }

        res.statusCode = statusCode;
        res.setHeader?.("content-type", "application/json");
        res.end?.(JSON.stringify(payload));
        return;
      }

      if (typeof res.status === "function" && typeof res.json === "function") {
        res.status(500).json({ message: "Internal Server Error", error: error?.message });
        return;
      }

      res.statusCode = 500;
      res.setHeader?.("content-type", "application/json");
      res.end?.(JSON.stringify({ message: "Internal Server Error", error: error?.message }));
    }
  }

  async listen(options?: HttpServerOptions): Promise<void> {
    const serverOptions = normalizeServerOptions(options);
    await this.adapter.listen(serverOptions);

    const integrations = this.getIntegrations();
    const needsListenHook = integrations.list().some((integration) => typeof integration.afterListen === "function");
    if (needsListenHook && this.kernel && typeof (this.kernel as any).getContainer === "function") {
      const container = await (this.kernel as any).getContainer();
      await integrations.afterListen(container, this.lifecycle, this.adapter);
    }

    if (process.env.NODE_ENV !== "test") {
      const displayHost = toDisplayHost(serverOptions.host);
      const url = `http://${displayHost}:${serverOptions.port}`;
      console.log(`[HTTP] Server started | adapter=${this.adapter.type} | url=${url}`);
    }
  }

  async close(): Promise<void> {
    if (typeof (this.lifecycle as any).emit === "function") {
      await (this.lifecycle as any).emit("stopping");
    }

    const integrations = this.getIntegrations();
    await integrations.shutdown("beforeServerClose");

    await this.adapter.close();

    if (typeof (this.lifecycle as any).stop === "function") {
      await (this.lifecycle as any).stop();
    }

    await integrations.shutdown("afterStop");

    if (this.kernel && typeof (this.kernel as any).getContainer === "function") {
      const container = await (this.kernel as any).getContainer();
      if (container && typeof container.destroy === "function") {
        container.destroy();
      }
      clearCurrentContainer();
    }

    if (typeof (this.lifecycle as any).emit === "function") {
      await (this.lifecycle as any).emit("stopped");
    }
  }

  getKernel(): Kernel {
    return this.kernel;
  }

  getLifecycle(): ApplicationLifeCycle {
    return this.lifecycle;
  }
}

const normalizeDelegatedIdentity = (
  adapter: HttpAdapter,
  transport: "express" | "fastify",
  options: HttpClientIdentityOptions,
): HttpAdapter => {
  const register = adapter.registerRequestHandler.bind(adapter);
  adapter.registerRequestHandler = (handler) => register(withHttpClientIdentity(handler, transport, options));
  return adapter;
};

export function createHttpAdapter(
  adapter: HttpAdapter | HttpAdapterType = "node-http",
  adapterInstance?: any,
  clientIdentity: HttpClientIdentityOptions = {},
): HttpAdapter {
  if (typeof adapter !== "string") {
    return adapter;
  }

  if (adapter === "node-http") {
    return new NodeHttpAdapter(clientIdentity);
  }

  if (!adapterInstance) {
    throw new Error(`${adapter} adapter requires 'adapterInstance' in CreateApplicationOptions`);
  }

  if (adapter === "express") {
    const ExpressAdapter = resolveExpressAdapter();
    return normalizeDelegatedIdentity(new ExpressAdapter(adapterInstance), "express", clientIdentity);
  }

  if (adapter === "fastify") {
    const FastifyAdapter = resolveFastifyAdapter();
    return normalizeDelegatedIdentity(new FastifyAdapter(adapterInstance), "fastify", clientIdentity);
  }

  throw new Error(`Unsupported adapter type: ${adapter}`);
}

/**
 * Makes the kernel's container current, initializes every integration in
 * dependency order and registers the container's lifecycle listeners. Returns
 * the integrations so the application can shut them down later.
 */
export async function registerContainerInLifecycle(
  kernel: Kernel,
  lifecycle: ApplicationLifeCycle,
  options: { integrations?: readonly XTaskIntegration[] } = {}
): Promise<IntegrationRuntime> {
  const container: Container = await kernel.getContainer();
  setCurrentContainer(container);

  const integrations = createIntegrationRuntime(options.integrations);
  await integrations.initialize(container, lifecycle);

  container.registerLifeCycleListeners(lifecycle);
  return integrations;
}
