import type { XTaskIntegration } from "@xtaskjs/core";
import { initializeTypeOrmIntegration, shutdownTypeOrmIntegration } from "./lifecycle";

/**
 * Plugs @xtaskjs/typeorm into the application's startup and shutdown.
 * Core discovers it when the application declares the package.
 */
export const integration: XTaskIntegration = {
  name: "@xtaskjs/typeorm",
  // XTASK_INTEGRATION_ORDER.typeOrm in @xtaskjs/core
  order: 300,
  initialize: (container) => initializeTypeOrmIntegration(container),
  shutdown: () => shutdownTypeOrmIntegration(),
};
