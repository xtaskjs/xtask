import { XTASK_INTEGRATION_ORDER } from "./types";
import type { XTaskIntegrationShutdownStage } from "./types";

/**
 * How to drive a built-in package that predates the `integration` export,
 * through its `initializeXxxIntegration` / `shutdownXxxIntegration` functions.
 * Current releases export `integration`; this table keeps older ones working.
 */
export interface LegacyIntegrationDescriptor {
  readonly packageName: string;
  readonly initializeExport: string;
  readonly shutdownExport: string;
  readonly order: number;
  readonly dependsOn?: readonly string[];
  /** Whether the legacy initializer receives the lifecycle as second argument. */
  readonly passLifecycle: boolean;
  readonly shutdownStage?: XTaskIntegrationShutdownStage;
  /** The legacy initializer is also called with the HTTP adapter after listen(). */
  readonly initializeAfterListen?: boolean;
  /** Skip initialization when the container cannot list its registered types. */
  readonly requiresRegisteredTypes?: boolean;
  /** Prefix of the `<key>Initialize` / `<key>Shutdown` testing overrides. */
  readonly overrideKey?: string;
}

const TYPEORM = "@xtaskjs/typeorm";

export const BUILTIN_INTEGRATIONS: readonly LegacyIntegrationDescriptor[] = [
  {
    packageName: "@xtaskjs/config",
    initializeExport: "initializeConfigIntegration",
    shutdownExport: "shutdownConfigIntegration",
    order: XTASK_INTEGRATION_ORDER.config,
    passLifecycle: true,
    overrideKey: "config",
  },
  {
    packageName: "@xtaskjs/socket-io",
    initializeExport: "initializeSocketIoIntegration",
    shutdownExport: "shutdownSocketIoIntegration",
    order: XTASK_INTEGRATION_ORDER.socketIo,
    passLifecycle: true,
    shutdownStage: "beforeServerClose",
    initializeAfterListen: true,
    overrideKey: "socketIo",
  },
  {
    packageName: TYPEORM,
    initializeExport: "initializeTypeOrmIntegration",
    shutdownExport: "shutdownTypeOrmIntegration",
    order: XTASK_INTEGRATION_ORDER.typeorm,
    passLifecycle: false,
  },
  {
    packageName: "@xtaskjs/cqrs",
    initializeExport: "initializeCqrsIntegration",
    shutdownExport: "shutdownCqrsIntegration",
    order: XTASK_INTEGRATION_ORDER.cqrs,
    dependsOn: [TYPEORM],
    passLifecycle: true,
    overrideKey: "cqrs",
  },
  {
    packageName: "@xtaskjs/event-source",
    initializeExport: "initializeEventSourceIntegration",
    shutdownExport: "shutdownEventSourceIntegration",
    order: XTASK_INTEGRATION_ORDER.eventSource,
    dependsOn: [TYPEORM],
    passLifecycle: true,
    requiresRegisteredTypes: true,
  },
  {
    packageName: "@xtaskjs/security",
    initializeExport: "initializeSecurityIntegration",
    shutdownExport: "shutdownSecurityIntegration",
    order: XTASK_INTEGRATION_ORDER.security,
    passLifecycle: false,
  },
  {
    packageName: "@xtaskjs/mailer",
    initializeExport: "initializeMailerIntegration",
    shutdownExport: "shutdownMailerIntegration",
    order: XTASK_INTEGRATION_ORDER.mailer,
    passLifecycle: false,
    overrideKey: "mailer",
  },
  {
    packageName: "@xtaskjs/cache",
    initializeExport: "initializeCacheIntegration",
    shutdownExport: "shutdownCacheIntegration",
    order: XTASK_INTEGRATION_ORDER.cache,
    passLifecycle: true,
    overrideKey: "cache",
  },
  {
    packageName: "@xtaskjs/scheduler",
    initializeExport: "initializeSchedulerIntegration",
    shutdownExport: "shutdownSchedulerIntegration",
    order: XTASK_INTEGRATION_ORDER.scheduler,
    passLifecycle: true,
  },
  {
    packageName: "@xtaskjs/queues",
    initializeExport: "initializeQueueIntegration",
    shutdownExport: "shutdownQueueIntegration",
    order: XTASK_INTEGRATION_ORDER.queues,
    passLifecycle: true,
  },
  {
    packageName: "@xtaskjs/internationalization",
    initializeExport: "initializeInternationalizationIntegration",
    shutdownExport: "shutdownInternationalizationIntegration",
    order: XTASK_INTEGRATION_ORDER.internationalization,
    passLifecycle: false,
    overrideKey: "internationalization",
  },
  {
    packageName: "@xtaskjs/throttler",
    initializeExport: "initializeThrottlerIntegration",
    shutdownExport: "shutdownThrottlerIntegration",
    order: XTASK_INTEGRATION_ORDER.throttler,
    passLifecycle: true,
  },
  {
    packageName: "@xtaskjs/validation",
    initializeExport: "initializeValidationIntegration",
    shutdownExport: "shutdownValidationIntegration",
    order: XTASK_INTEGRATION_ORDER.validation,
    passLifecycle: true,
    overrideKey: "validation",
  },
  {
    packageName: "@xtaskjs/mcp",
    initializeExport: "initializeMcpIntegration",
    shutdownExport: "shutdownMcpIntegration",
    order: XTASK_INTEGRATION_ORDER.mcp,
    passLifecycle: true,
    overrideKey: "mcp",
  },
];

/**
 * Declared `@xtaskjs/*` packages that are never integrations, so discovery does
 * not load them.
 */
export const NON_INTEGRATION_PACKAGES: ReadonlySet<string> = new Set([
  "@xtaskjs/core",
  "@xtaskjs/common",
  "@xtaskjs/express-http",
  "@xtaskjs/fastify-http",
  "@xtaskjs/testing",
  "@xtaskjs/value-objects",
  "@xtaskjs/bots",
  "@xtaskjs/cli",
]);
