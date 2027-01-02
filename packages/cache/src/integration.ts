import type { XTaskIntegration } from "@xtaskjs/core";
import { initializeCacheIntegration, shutdownCacheIntegration } from "./lifecycle";

/**
 * Plugs @xtaskjs/cache into the application's startup and shutdown.
 * Core discovers it when the application declares the package.
 */
export const integration: XTaskIntegration = {
  name: "@xtaskjs/cache",
  // XTASK_INTEGRATION_ORDER.cache in @xtaskjs/core
  order: 800,
  initialize: (container, lifecycle) => initializeCacheIntegration(container, lifecycle),
  shutdown: () => shutdownCacheIntegration(),
};
