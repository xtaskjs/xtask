import type { Container } from "../di";
import type { HttpAdapter } from "../http/types";
import type { ApplicationLifeCycle } from "../server";
import type { XTaskIntegration, XTaskIntegrationShutdownStage } from "./types";

/** Runs an application's integrations, already sorted in initialization order. */
export class IntegrationRuntime {
  private readonly integrations: readonly XTaskIntegration[];

  constructor(integrations: readonly XTaskIntegration[]) {
    this.integrations = Object.freeze([...integrations]);
  }

  /** The integrations in initialization order. */
  list(): readonly XTaskIntegration[] {
    return this.integrations;
  }

  async initialize(container: Container, lifecycle: ApplicationLifeCycle): Promise<void> {
    for (const integration of this.integrations) {
      await integration.initialize(container, lifecycle);
    }
  }

  async afterListen(container: Container, lifecycle: ApplicationLifeCycle, adapter: HttpAdapter): Promise<void> {
    for (const integration of this.integrations) {
      if (integration.afterListen) {
        await integration.afterListen(container, lifecycle, adapter);
      }
    }
  }

  /** Shuts down, in reverse initialization order, the integrations of one stage. */
  async shutdown(stage: XTaskIntegrationShutdownStage): Promise<void> {
    for (const integration of [...this.integrations].reverse()) {
      if ((integration.shutdownStage ?? "afterStop") === stage && integration.shutdown) {
        await integration.shutdown();
      }
    }
  }
}
