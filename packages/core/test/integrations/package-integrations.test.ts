import { BUILTIN_INTEGRATIONS } from "../../src/integrations/builtin";

vi.mock("../../../config/src/lifecycle", () => ({
  initializeConfigIntegration: vi.fn(async () => {}),
  shutdownConfigIntegration: vi.fn(async () => {}),
}));
vi.mock("../../../socket-io/src/lifecycle", () => ({
  initializeSocketIoIntegration: vi.fn(async () => {}),
  shutdownSocketIoIntegration: vi.fn(async () => {}),
}));
vi.mock("../../../typeorm/src/lifecycle", () => ({
  initializeTypeOrmIntegration: vi.fn(async () => {}),
  shutdownTypeOrmIntegration: vi.fn(async () => {}),
}));
vi.mock("../../../cqrs/src/lifecycle", () => ({
  initializeCqrsIntegration: vi.fn(async () => {}),
  shutdownCqrsIntegration: vi.fn(async () => {}),
}));
vi.mock("../../../event-source/src/lifecycle", () => ({
  initializeEventSourceIntegration: vi.fn(async () => {}),
  shutdownEventSourceIntegration: vi.fn(async () => {}),
}));
vi.mock("../../../security/src/lifecycle", () => ({
  initializeSecurityIntegration: vi.fn(async () => {}),
  shutdownSecurityIntegration: vi.fn(async () => {}),
}));
vi.mock("../../../mailer/src/lifecycle", () => ({
  initializeMailerIntegration: vi.fn(async () => {}),
  shutdownMailerIntegration: vi.fn(async () => {}),
}));
vi.mock("../../../cache/src/lifecycle", () => ({
  initializeCacheIntegration: vi.fn(async () => {}),
  shutdownCacheIntegration: vi.fn(async () => {}),
}));
vi.mock("../../../scheduler/src/lifecycle", () => ({
  initializeSchedulerIntegration: vi.fn(async () => {}),
  shutdownSchedulerIntegration: vi.fn(async () => {}),
}));
vi.mock("../../../queues/src/lifecycle", () => ({
  initializeQueueIntegration: vi.fn(async () => {}),
  shutdownQueueIntegration: vi.fn(async () => {}),
}));
vi.mock("../../../internationalization/src/lifecycle", () => ({
  initializeInternationalizationIntegration: vi.fn(async () => {}),
  shutdownInternationalizationIntegration: vi.fn(async () => {}),
}));
vi.mock("../../../throttler/src/lifecycle", () => ({
  initializeThrottlerIntegration: vi.fn(async () => {}),
  shutdownThrottlerIntegration: vi.fn(async () => {}),
}));
vi.mock("../../../validation/src/lifecycle", () => ({
  initializeValidationIntegration: vi.fn(async () => {}),
  shutdownValidationIntegration: vi.fn(async () => {}),
}));
vi.mock("../../../mcp/src/lifecycle", () => ({
  initializeMcpIntegration: vi.fn(async () => {}),
  shutdownMcpIntegration: vi.fn(async () => {}),
}));

const packages: Record<string, () => Promise<{ module: { integration: any }; lifecycle: any }>> = {
  "@xtaskjs/config": async () => ({ module: await import("../../../config/src/integration"), lifecycle: await import("../../../config/src/lifecycle") as any }),
  "@xtaskjs/socket-io": async () => ({ module: await import("../../../socket-io/src/integration"), lifecycle: await import("../../../socket-io/src/lifecycle") as any }),
  "@xtaskjs/typeorm": async () => ({ module: await import("../../../typeorm/src/integration"), lifecycle: await import("../../../typeorm/src/lifecycle") as any }),
  "@xtaskjs/cqrs": async () => ({ module: await import("../../../cqrs/src/integration"), lifecycle: await import("../../../cqrs/src/lifecycle") as any }),
  "@xtaskjs/event-source": async () => ({ module: await import("../../../event-source/src/integration"), lifecycle: await import("../../../event-source/src/lifecycle") as any }),
  "@xtaskjs/security": async () => ({ module: await import("../../../security/src/integration"), lifecycle: await import("../../../security/src/lifecycle") as any }),
  "@xtaskjs/mailer": async () => ({ module: await import("../../../mailer/src/integration"), lifecycle: await import("../../../mailer/src/lifecycle") as any }),
  "@xtaskjs/cache": async () => ({ module: await import("../../../cache/src/integration"), lifecycle: await import("../../../cache/src/lifecycle") as any }),
  "@xtaskjs/scheduler": async () => ({ module: await import("../../../scheduler/src/integration"), lifecycle: await import("../../../scheduler/src/lifecycle") as any }),
  "@xtaskjs/queues": async () => ({ module: await import("../../../queues/src/integration"), lifecycle: await import("../../../queues/src/lifecycle") as any }),
  "@xtaskjs/internationalization": async () => ({ module: await import("../../../internationalization/src/integration"), lifecycle: await import("../../../internationalization/src/lifecycle") as any }),
  "@xtaskjs/throttler": async () => ({ module: await import("../../../throttler/src/integration"), lifecycle: await import("../../../throttler/src/lifecycle") as any }),
  "@xtaskjs/validation": async () => ({ module: await import("../../../validation/src/integration"), lifecycle: await import("../../../validation/src/lifecycle") as any }),
  "@xtaskjs/mcp": async () => ({ module: await import("../../../mcp/src/integration"), lifecycle: await import("../../../mcp/src/lifecycle") as any }),
};

describe("integration exported by each built-in package", () => {
  it("covers every built-in package", () => {
    expect(Object.keys(packages).sort()).toEqual(
      BUILTIN_INTEGRATIONS.map((descriptor) => descriptor.packageName).sort()
    );
  });

  it.each(BUILTIN_INTEGRATIONS.map((descriptor) => [descriptor.packageName, descriptor] as const))(
    "%s keeps the legacy order, dependencies and calls",
    async (packageName, descriptor) => {
      const { module, lifecycle } = await packages[packageName]();
      const { integration } = module;
      const initialize = lifecycle[descriptor.initializeExport];
      const shutdown = lifecycle[descriptor.shutdownExport];

      expect(integration.name).toBe(descriptor.packageName);
      expect(integration.order).toBe(descriptor.order);
      expect(integration.dependsOn ?? []).toEqual(descriptor.dependsOn ?? []);
      expect(integration.shutdownStage ?? "afterStop").toBe(descriptor.shutdownStage ?? "afterStop");
      expect(Boolean(integration.afterListen)).toBe(Boolean(descriptor.initializeAfterListen));

      const container = { getRegisteredTypes: () => [] } as any;
      const lifecycleStub = {} as any;
      await integration.initialize(container, lifecycleStub);
      if (descriptor.passLifecycle) {
        expect(initialize).toHaveBeenCalledWith(container, lifecycleStub);
      } else {
        expect(initialize).toHaveBeenCalledWith(container);
      }

      await integration.shutdown();
      expect(shutdown).toHaveBeenCalledTimes(1);
    }
  );

  it("event-source skips containers that cannot list registered types", async () => {
    const { module, lifecycle } = await packages["@xtaskjs/event-source"]();
    lifecycle.initializeEventSourceIntegration.mockClear();

    await module.integration.initialize({} as any, {} as any);

    expect(lifecycle.initializeEventSourceIntegration).not.toHaveBeenCalled();
  });

  it("socket-io attaches to the adapter after listen", async () => {
    const { module, lifecycle } = await packages["@xtaskjs/socket-io"]();
    const adapter = { type: "node-http" } as any;

    await module.integration.afterListen({} as any, {} as any, adapter);

    expect(lifecycle.initializeSocketIoIntegration).toHaveBeenLastCalledWith({}, {}, adapter);
  });
});
