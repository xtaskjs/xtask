import type { XTaskIntegration } from "@xtaskjs/core";
import { initializeInternationalizationIntegration, shutdownInternationalizationIntegration } from "./lifecycle";

/**
 * Plugs @xtaskjs/internationalization into the application's startup and shutdown.
 * Core discovers it when the application declares the package.
 */
export const integration: XTaskIntegration = {
  name: "@xtaskjs/internationalization",
  // XTASK_INTEGRATION_ORDER.internationalization in @xtaskjs/core
  order: 1100,
  initialize: (container) => initializeInternationalizationIntegration(container),
  shutdown: () => shutdownInternationalizationIntegration(),
};
