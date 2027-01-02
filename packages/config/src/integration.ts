import type { XTaskIntegration } from "@xtaskjs/core";
import { initializeConfigIntegration, shutdownConfigIntegration } from "./lifecycle";

/**
 * Plugs @xtaskjs/config into the application's startup and shutdown.
 * Core discovers it when the application declares the package.
 */
export const integration: XTaskIntegration = {
  name: "@xtaskjs/config",
  // XTASK_INTEGRATION_ORDER.config in @xtaskjs/core
  order: 100,
  initialize: (container, lifecycle) => initializeConfigIntegration(container, lifecycle),
  shutdown: () => shutdownConfigIntegration(),
};
