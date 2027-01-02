import type { XTaskIntegration } from "@xtaskjs/core";
import { initializeThrottlerIntegration, shutdownThrottlerIntegration } from "./lifecycle";

/**
 * Plugs @xtaskjs/throttler into the application's startup and shutdown.
 * Core discovers it when the application declares the package.
 */
export const integration: XTaskIntegration = {
  name: "@xtaskjs/throttler",
  // XTASK_INTEGRATION_ORDER.throttler in @xtaskjs/core
  order: 1200,
  initialize: (container, lifecycle) => initializeThrottlerIntegration(container, lifecycle),
  shutdown: () => shutdownThrottlerIntegration(),
};
