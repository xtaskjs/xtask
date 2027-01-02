import {
  DEFAULT_INTEGRATION_ORDER,
  IntegrationDependencyCycleError,
  IntegrationRuntime,
  XTASK_INTEGRATION_ORDER,
  clearRegisteredIntegrationsForTesting,
  registerIntegration,
  resolveIntegrations,
  sortIntegrations,
  unregisterIntegration,
} from "../../src/integrations";
import type { XTaskIntegration } from "../../src/integrations";
import { BUILTIN_INTEGRATIONS } from "../../src/integrations/builtin";

const loader = vi.hoisted(() => ({
  modules: {} as Record<string, unknown>,
  dependencies: [] as string[],
  loaded: [] as string[],
}));

vi.mock("../../src/integrations/module-loader", () => ({
  loadDeclaredModule: (name: string) => {
    loader.loaded.push(name);
    const found = loader.modules[name];
    if (found instanceof Error) {
      throw found;
    }
    return found;
  },
  getApplicationDependencyNames: (prefix: string) =>
    loader.dependencies.filter((name) => name.startsWith(prefix)),
}));

const make = (name: string, extra: Partial<XTaskIntegration> = {}): XTaskIntegration => ({
  name,
  initialize: vi.fn(),
  ...extra,
});

const names = (integrations: readonly XTaskIntegration[]) => integrations.map((integration) => integration.name);

beforeEach(() => {
  loader.modules = {};
  loader.dependencies = [];
  loader.loaded = [];
  clearRegisteredIntegrationsForTesting();
});

describe("sortIntegrations", () => {
  it("orders by 'order', then by position, with a default order after the built-ins", () => {
    const sorted = sortIntegrations([
      make("late"),
      make("b", { order: 20 }),
      make("a", { order: 10 }),
      make("c", { order: 20 }),
    ]);

    expect(names(sorted)).toEqual(["a", "b", "c", "late"]);
    expect(DEFAULT_INTEGRATION_ORDER).toBeGreaterThan(Math.max(...Object.values(XTASK_INTEGRATION_ORDER)));
  });

  it("puts dependencies first even when their order is higher", () => {
    const sorted = sortIntegrations([
      make("orm", { order: 500 }),
      make("cqrs", { order: 100, dependsOn: ["orm"] }),
      make("config", { order: 50 }),
    ]);

    expect(names(sorted)).toEqual(["config", "orm", "cqrs"]);
  });

  it("ignores dependencies on integrations that are not present", () => {
    const sorted = sortIntegrations([make("cqrs", { dependsOn: ["@xtaskjs/typeorm"] })]);

    expect(names(sorted)).toEqual(["cqrs"]);
  });

  it("throws a clear error naming the cycle", () => {
    const integrations = [
      make("a", { dependsOn: ["b"] }),
      make("b", { dependsOn: ["c"] }),
      make("c", { dependsOn: ["a"] }),
      make("free"),
    ];

    let error: unknown;
    try {
      sortIntegrations(integrations);
    } catch (caught) {
      error = caught;
    }

    expect(error).toBeInstanceOf(IntegrationDependencyCycleError);
    expect((error as IntegrationDependencyCycleError).cycle).toEqual(["a", "b", "c", "a"]);
    expect((error as Error).message).toContain("a -> b -> c -> a");
  });

  it("treats a self dependency as a cycle", () => {
    expect(() => sortIntegrations([make("a", { dependsOn: ["a"] })])).toThrow(IntegrationDependencyCycleError);
  });

  it("rejects two integrations with the same name", () => {
    expect(() => sortIntegrations([make("a"), make("a")])).toThrow("Duplicate xtaskjs integration 'a'");
  });

  it("keeps the historical startup order of the built-in packages", () => {
    const builtins = BUILTIN_INTEGRATIONS.map((descriptor) =>
      make(descriptor.packageName, { order: descriptor.order, dependsOn: descriptor.dependsOn })
    );

    expect(names(sortIntegrations([...builtins].reverse()))).toEqual([
      "@xtaskjs/config",
      "@xtaskjs/socket-io",
      "@xtaskjs/typeorm",
      "@xtaskjs/cqrs",
      "@xtaskjs/event-source",
      "@xtaskjs/security",
      "@xtaskjs/mailer",
      "@xtaskjs/cache",
      "@xtaskjs/scheduler",
      "@xtaskjs/queues",
      "@xtaskjs/internationalization",
      "@xtaskjs/throttler",
      "@xtaskjs/validation",
      "@xtaskjs/mcp",
    ]);
  });
});

describe("IntegrationRuntime", () => {
  const recorder = () => {
    const calls: string[] = [];
    const integration = (name: string, extra: Partial<XTaskIntegration> = {}): XTaskIntegration => ({
      name,
      initialize: () => void calls.push(`init:${name}`),
      afterListen: () => void calls.push(`listen:${name}`),
      shutdown: () => void calls.push(`shutdown:${name}`),
      ...extra,
    });
    return { calls, integration };
  };

  it("initializes in order and shuts down in reverse order, stage by stage", async () => {
    const { calls, integration } = recorder();
    const runtime = new IntegrationRuntime([
      integration("config"),
      integration("ws", { shutdownStage: "beforeServerClose" }),
      integration("orm"),
      integration("cqrs"),
    ]);

    await runtime.initialize({} as any, {} as any);
    await runtime.shutdown("beforeServerClose");
    await runtime.shutdown("afterStop");

    expect(calls).toEqual([
      "init:config",
      "init:ws",
      "init:orm",
      "init:cqrs",
      "shutdown:ws",
      "shutdown:cqrs",
      "shutdown:orm",
      "shutdown:config",
    ]);
  });

  it("runs afterListen hooks with the adapter and skips integrations without them", async () => {
    const afterListen = vi.fn();
    const runtime = new IntegrationRuntime([make("a"), make("b", { afterListen })]);
    const container = {} as any;
    const lifecycle = {} as any;
    const adapter = { type: "node-http" } as any;

    await runtime.afterListen(container, lifecycle, adapter);

    expect(afterListen).toHaveBeenCalledWith(container, lifecycle, adapter);
  });

  it("stops at the first failing initializer", async () => {
    const later = make("later");
    const runtime = new IntegrationRuntime([
      make("broken", { initialize: () => Promise.reject(new Error("boom")) }),
      later,
    ]);

    await expect(runtime.initialize({} as any, {} as any)).rejects.toThrow("boom");
    expect(later.initialize).not.toHaveBeenCalled();
  });
});

describe("resolveIntegrations", () => {
  it("uses the 'integration' export of a declared built-in package", () => {
    const integration = make("@xtaskjs/typeorm", { order: 300 });
    loader.modules["@xtaskjs/typeorm"] = { integration, initializeTypeOrmIntegration: vi.fn() };

    expect(resolveIntegrations()).toEqual([integration]);
  });

  it("wraps the legacy functions of a package without 'integration'", async () => {
    const initializeMailerIntegration = vi.fn(async () => {});
    const shutdownMailerIntegration = vi.fn(async () => {});
    loader.modules["@xtaskjs/mailer"] = { initializeMailerIntegration, shutdownMailerIntegration };
    const container = {} as any;

    const [integration] = resolveIntegrations();
    await integration.initialize(container, {} as any);
    await integration.shutdown?.();

    expect(integration).toMatchObject({ name: "@xtaskjs/mailer", order: XTASK_INTEGRATION_ORDER.mailer });
    expect(initializeMailerIntegration).toHaveBeenCalledWith(container);
    expect(shutdownMailerIntegration).toHaveBeenCalledTimes(1);
  });

  it("keeps the legacy socket-io hooks and the event-source guard", async () => {
    const initializeSocketIoIntegration = vi.fn(async () => {});
    const initializeEventSourceIntegration = vi.fn(async () => {});
    loader.modules["@xtaskjs/socket-io"] = { initializeSocketIoIntegration };
    loader.modules["@xtaskjs/event-source"] = { initializeEventSourceIntegration };
    const adapter = { type: "node-http" } as any;

    const [socketIo, eventSource] = resolveIntegrations();
    await socketIo.afterListen?.({} as any, {} as any, adapter);
    await eventSource.initialize({} as any, {} as any);

    expect(socketIo.shutdownStage).toBe("beforeServerClose");
    expect(initializeSocketIoIntegration).toHaveBeenCalledWith({}, {}, adapter);
    expect(initializeEventSourceIntegration).not.toHaveBeenCalled();
  });

  it("discovers other declared @xtaskjs packages and skips the ones that are never integrations", () => {
    const integration = make("@xtaskjs/mikro-orm", { order: 310 });
    loader.dependencies = ["@xtaskjs/common", "@xtaskjs/express-http", "@xtaskjs/mikro-orm", "@xtaskjs/helpers"];
    loader.modules["@xtaskjs/mikro-orm"] = { integration };
    loader.modules["@xtaskjs/helpers"] = { somethingElse: true };

    expect(resolveIntegrations()).toEqual([integration]);
    expect(loader.loaded).not.toContain("@xtaskjs/common");
    expect(loader.loaded).not.toContain("@xtaskjs/express-http");
  });

  it("rejects a malformed 'integration' export", () => {
    loader.modules["@xtaskjs/cache"] = { integration: { name: "@xtaskjs/cache" } };

    expect(() => resolveIntegrations()).toThrow(
      "Invalid xtaskjs integration from '@xtaskjs/cache' (export 'integration'): 'initialize' must be a function."
    );
  });

  it("lets registered and explicit integrations replace discovered ones with the same name", () => {
    loader.modules["@xtaskjs/cache"] = { integration: make("@xtaskjs/cache", { order: 800 }) };
    const registered = make("@xtaskjs/cache", { order: 1 });
    const explicit = make("@xtaskjs/cache", { order: 2 });
    const extra = make("my-app/search", { dependsOn: ["@xtaskjs/cache"] });

    registerIntegration(registered);
    expect(resolveIntegrations()).toEqual([registered]);

    expect(resolveIntegrations({ integrations: [extra, explicit] })).toEqual([explicit, extra]);

    expect(unregisterIntegration("@xtaskjs/cache")).toBe(true);
    expect(resolveIntegrations()).not.toContain(registered);
  });

  it("validates registered and explicit integrations", () => {
    expect(() => registerIntegration({ name: "", initialize: vi.fn() })).toThrow("'name' must be a non-empty string");
    expect(() =>
      resolveIntegrations({ integrations: [{ name: "x", initialize: vi.fn(), shutdownStage: "never" as any }] })
    ).toThrow("CreateApplicationOptions.integrations[0]");
  });

  it("reports a cycle between discovered and explicit integrations", () => {
    loader.modules["@xtaskjs/cqrs"] = {
      integration: make("@xtaskjs/cqrs", { order: 400, dependsOn: ["app/audit"] }),
    };

    expect(() =>
      resolveIntegrations({ integrations: [make("app/audit", { dependsOn: ["@xtaskjs/cqrs"] })] })
    ).toThrow(IntegrationDependencyCycleError);
  });

  it("uses testing overrides without loading the package when both functions are replaced", async () => {
    const cacheInitialize = vi.fn(async () => {});
    const cacheShutdown = vi.fn(async () => {});

    const [integration] = resolveIntegrations({ testingOverrides: { cacheInitialize, cacheShutdown } });
    await integration.initialize({} as any, {} as any);

    expect(integration.name).toBe("@xtaskjs/cache");
    expect(cacheInitialize).toHaveBeenCalledTimes(1);
    expect(loader.loaded).not.toContain("@xtaskjs/cache");
  });
});
