import type { XTaskIntegration } from "@xtaskjs/core";
import { initializeValidationIntegration, shutdownValidationIntegration } from "./lifecycle";

/**
 * Plugs @xtaskjs/validation into the application's startup and shutdown.
 * Core discovers it when the application declares the package.
 */
export const integration: XTaskIntegration = {
  name: "@xtaskjs/validation",
  // XTASK_INTEGRATION_ORDER.validation in @xtaskjs/core
  order: 1300,
  initialize: (container, lifecycle) => initializeValidationIntegration(container, lifecycle),
  shutdown: () => shutdownValidationIntegration(),
};
