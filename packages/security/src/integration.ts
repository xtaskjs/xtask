import type { XTaskIntegration } from "@xtaskjs/core";
import { initializeSecurityIntegration, shutdownSecurityIntegration } from "./lifecycle";

/**
 * Plugs @xtaskjs/security into the application's startup and shutdown.
 * Core discovers it when the application declares the package.
 */
export const integration: XTaskIntegration = {
  name: "@xtaskjs/security",
  // XTASK_INTEGRATION_ORDER.security in @xtaskjs/core
  order: 600,
  initialize: (container) => initializeSecurityIntegration(container),
  shutdown: () => shutdownSecurityIntegration(),
};
