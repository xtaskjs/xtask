import type { XTaskIntegration } from "@xtaskjs/core";
import { initializeSocketIoIntegration, shutdownSocketIoIntegration } from "./lifecycle";

/**
 * Plugs @xtaskjs/socket-io into the application's startup and shutdown.
 * Core discovers it when the application declares the package.
 */
export const integration: XTaskIntegration = {
  name: "@xtaskjs/socket-io",
  // XTASK_INTEGRATION_ORDER.socketIo in @xtaskjs/core
  order: 200,
  // Close WebSocket connections before the HTTP server, so they do not keep it open.
  shutdownStage: "beforeServerClose",
  initialize: (container, lifecycle) => initializeSocketIoIntegration(container, lifecycle),
  // Attach the Socket.IO server to the HTTP server once it listens.
  afterListen: (container, lifecycle, adapter) => initializeSocketIoIntegration(container, lifecycle, adapter),
  shutdown: () => shutdownSocketIoIntegration(),
};
