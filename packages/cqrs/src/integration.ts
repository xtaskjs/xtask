import type { XTaskIntegration } from "@xtaskjs/core";
import { initializeCqrsIntegration, shutdownCqrsIntegration } from "./lifecycle";

/**
 * Plugs @xtaskjs/cqrs into the application's startup and shutdown.
 * Core discovers it when the application declares the package.
 */
export const integration: XTaskIntegration = {
  name: "@xtaskjs/cqrs",
  // XTASK_INTEGRATION_ORDER.cqrs in @xtaskjs/core
  order: 400,
  dependsOn: ["@xtaskjs/typeorm"],
  initialize: (container, lifecycle) => initializeCqrsIntegration(container, lifecycle),
  shutdown: () => shutdownCqrsIntegration(),
};
