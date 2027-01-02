import type { XTaskIntegration } from "@xtaskjs/core";
import { initializeMcpIntegration, shutdownMcpIntegration } from "./lifecycle";

/**
 * Plugs @xtaskjs/mcp into the application's startup and shutdown.
 * Core discovers it when the application declares the package.
 */
export const integration: XTaskIntegration = {
  name: "@xtaskjs/mcp",
  // XTASK_INTEGRATION_ORDER.mcp in @xtaskjs/core
  order: 1400,
  initialize: (container, lifecycle) => initializeMcpIntegration(container, lifecycle),
  shutdown: () => shutdownMcpIntegration(),
};
