import type { XTaskIntegration } from "@xtaskjs/core";
import { initializeEventSourceIntegration, shutdownEventSourceIntegration } from "./lifecycle";

/**
 * Plugs @xtaskjs/event-source into the application's startup and shutdown.
 * Core discovers it when the application declares the package.
 */
export const integration: XTaskIntegration = {
  name: "@xtaskjs/event-source",
  // XTASK_INTEGRATION_ORDER.eventSource in @xtaskjs/core
  order: 500,
  dependsOn: ["@xtaskjs/typeorm"],
  initialize: async (container, lifecycle) => {
    // Projections and handlers are discovered from the registered types.
    if (typeof (container as any)?.getRegisteredTypes !== "function") {
      return;
    }
    await initializeEventSourceIntegration(container, lifecycle);
  },
  shutdown: () => shutdownEventSourceIntegration(),
};
