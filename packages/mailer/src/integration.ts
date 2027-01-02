import type { XTaskIntegration } from "@xtaskjs/core";
import { initializeMailerIntegration, shutdownMailerIntegration } from "./lifecycle";

/**
 * Plugs @xtaskjs/mailer into the application's startup and shutdown.
 * Core discovers it when the application declares the package.
 */
export const integration: XTaskIntegration = {
  name: "@xtaskjs/mailer",
  // XTASK_INTEGRATION_ORDER.mailer in @xtaskjs/core
  order: 700,
  initialize: (container) => initializeMailerIntegration(container),
  shutdown: () => shutdownMailerIntegration(),
};
