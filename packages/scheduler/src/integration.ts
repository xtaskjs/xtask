import type { XTaskIntegration } from "@xtaskjs/core";
import { initializeSchedulerIntegration, shutdownSchedulerIntegration } from "./lifecycle";

/**
 * Plugs @xtaskjs/scheduler into the application's startup and shutdown.
 * Core discovers it when the application declares the package.
 */
export const integration: XTaskIntegration = {
  name: "@xtaskjs/scheduler",
  // XTASK_INTEGRATION_ORDER.scheduler in @xtaskjs/core
  order: 900,
  initialize: (container, lifecycle) => initializeSchedulerIntegration(container, lifecycle),
  shutdown: () => shutdownSchedulerIntegration(),
};
