import type { Container } from "../di";
import type { HttpAdapter } from "../http/types";
import type { ApplicationLifeCycle } from "../server";

/**
 * When an integration's `shutdown()` runs while the application closes.
 *
 * - `afterStop` (default): after the HTTP server is closed and the lifecycle
 *   has stopped. Use it for databases, brokers, schedulers, caches...
 * - `beforeServerClose`: before the HTTP server is closed. Use it for
 *   integrations attached to the HTTP server itself (e.g. WebSockets), so open
 *   connections do not keep the server from closing.
 */
export type XTaskIntegrationShutdownStage = "beforeServerClose" | "afterStop";

/**
 * Contract a package implements to plug into the application's startup and
 * shutdown. Core discovers it from the `integration` export of any declared
 * `@xtaskjs/*` package, from `registerIntegration()` or from
 * `CreateApplicationOptions.integrations`.
 */
export interface XTaskIntegration {
  /** Unique name, usually the package name (e.g. "@xtaskjs/typeorm"). */
  readonly name: string;
  /**
   * Tie-breaker among integrations whose dependencies are satisfied: lower
   * runs first. Defaults to `DEFAULT_INTEGRATION_ORDER`, after the built-in
   * integrations. See `XTASK_INTEGRATION_ORDER` for the built-in values.
   */
  readonly order?: number;
  /**
   * Names of integrations that must initialize before this one (and shut down
   * after it). A name that is not present in the application is ignored, so an
   * integration can order itself after an optional package.
   */
  readonly dependsOn?: readonly string[];
  /** Stage in which `shutdown()` runs. Defaults to `"afterStop"`. */
  readonly shutdownStage?: XTaskIntegrationShutdownStage;
  /** Runs once the DI container is ready, before lifecycle listeners are registered. */
  initialize(container: Container, lifecycle: ApplicationLifeCycle): Promise<void> | void;
  /** Runs after the HTTP server starts listening. */
  afterListen?(
    container: Container,
    lifecycle: ApplicationLifeCycle,
    adapter: HttpAdapter
  ): Promise<void> | void;
  /** Runs while the application closes, in reverse initialization order. */
  shutdown?(): Promise<void> | void;
}

/** Order assigned to integrations that do not declare one. */
export const DEFAULT_INTEGRATION_ORDER = 10_000;

/**
 * `order` of the integrations shipped with xtaskjs. They keep the startup order
 * core used before the integration contract existed. A third-party integration
 * can pick a value between two of them to run in between.
 */
export const XTASK_INTEGRATION_ORDER = Object.freeze({
  config: 100,
  socketIo: 200,
  typeorm: 300,
  cqrs: 400,
  eventSource: 500,
  security: 600,
  mailer: 700,
  cache: 800,
  scheduler: 900,
  queues: 1000,
  internationalization: 1100,
  throttler: 1200,
  validation: 1300,
  mcp: 1400,
});
