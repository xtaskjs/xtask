import type { XTaskIntegration } from "@xtaskjs/core";
import { initializeQueueIntegration, shutdownQueueIntegration } from "./lifecycle";

/**
 * Plugs @xtaskjs/queues into the application's startup and shutdown.
 * Core discovers it when the application declares the package.
 */
export const integration: XTaskIntegration = {
  name: "@xtaskjs/queues",
  // XTASK_INTEGRATION_ORDER.queues in @xtaskjs/core
  order: 1000,
  initialize: (container, lifecycle) => initializeQueueIntegration(container, lifecycle),
  shutdown: () => shutdownQueueIntegration(),
};
