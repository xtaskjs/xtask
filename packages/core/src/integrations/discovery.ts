import type { Container } from "../di";
import type { ApplicationLifeCycle } from "../server";
import { BUILTIN_INTEGRATIONS, NON_INTEGRATION_PACKAGES } from "./builtin";
import type { LegacyIntegrationDescriptor } from "./builtin";
import { getApplicationDependencyNames, loadDeclaredModule } from "./module-loader";
import { sortIntegrations } from "./ordering";
import { assertValidIntegration, getRegisteredIntegrations } from "./registry";
import type { XTaskIntegration } from "./types";

type AnyFn = (...args: any[]) => any;

/** Functions that replace a built-in package's legacy exports under test. */
export type IntegrationTestingOverrides = Partial<Record<string, AnyFn | unknown>>;

export interface ResolveIntegrationsOptions {
  /** Integrations given explicitly by the application; they win over any other source. */
  integrations?: readonly XTaskIntegration[];
  /** @internal Testing overrides for built-in legacy functions. */
  testingOverrides?: IntegrationTestingOverrides;
}

const SCOPE_PREFIX = "@xtaskjs/";

const asFunction = (value: unknown): AnyFn | undefined =>
  typeof value === "function" ? (value as AnyFn) : undefined;

const fromLegacyFunctions = (
  descriptor: LegacyIntegrationDescriptor,
  initialize: AnyFn | undefined,
  shutdown: AnyFn | undefined
): XTaskIntegration | undefined => {
  if (!initialize && !shutdown) {
    return undefined;
  }

  const callInitialize = (container: Container, lifecycle: ApplicationLifeCycle) =>
    descriptor.passLifecycle ? initialize(container, lifecycle) : initialize(container);

  return {
    name: descriptor.packageName,
    order: descriptor.order,
    dependsOn: descriptor.dependsOn,
    shutdownStage: descriptor.shutdownStage,
    initialize: async (container, lifecycle) => {
      if (!initialize) {
        return;
      }
      if (
        descriptor.requiresRegisteredTypes &&
        typeof (container as any)?.getRegisteredTypes !== "function"
      ) {
        return;
      }
      await callInitialize(container, lifecycle);
    },
    afterListen:
      descriptor.initializeAfterListen && initialize
        ? async (container, lifecycle, adapter) => {
            await initialize(container, lifecycle, adapter);
          }
        : undefined,
    shutdown: shutdown ? async () => void (await shutdown()) : undefined,
  };
};

const readIntegrationExport = (packageName: string, moduleExports: any): XTaskIntegration | undefined => {
  const exported = moduleExports?.integration;
  if (exported === undefined) {
    return undefined;
  }

  assertValidIntegration(exported, `'${packageName}' (export 'integration')`);
  return exported;
};

const resolveBuiltinIntegration = (
  descriptor: LegacyIntegrationDescriptor,
  overrides: IntegrationTestingOverrides | undefined
): XTaskIntegration | undefined => {
  const initializeOverride = descriptor.overrideKey
    ? asFunction(overrides?.[`${descriptor.overrideKey}Initialize`])
    : undefined;
  const shutdownOverride = descriptor.overrideKey
    ? asFunction(overrides?.[`${descriptor.overrideKey}Shutdown`])
    : undefined;

  // Overrides only need the package for the function they do not replace.
  if (initializeOverride && shutdownOverride) {
    return fromLegacyFunctions(descriptor, initializeOverride, shutdownOverride);
  }

  const moduleExports = loadDeclaredModule(descriptor.packageName);
  if (!initializeOverride && !shutdownOverride) {
    const integration = readIntegrationExport(descriptor.packageName, moduleExports);
    if (integration) {
      return integration;
    }
  }

  return fromLegacyFunctions(
    descriptor,
    initializeOverride ?? asFunction(moduleExports?.[descriptor.initializeExport]),
    shutdownOverride ?? asFunction(moduleExports?.[descriptor.shutdownExport])
  );
};

/** Integrations exported by the `@xtaskjs/*` packages the application declares. */
export const discoverPackageIntegrations = (
  overrides?: IntegrationTestingOverrides
): XTaskIntegration[] => {
  const discovered: XTaskIntegration[] = [];
  const builtinNames = new Set<string>();

  for (const descriptor of BUILTIN_INTEGRATIONS) {
    builtinNames.add(descriptor.packageName);
    const integration = resolveBuiltinIntegration(descriptor, overrides);
    if (integration) {
      discovered.push(integration);
    }
  }

  for (const packageName of getApplicationDependencyNames(SCOPE_PREFIX)) {
    if (builtinNames.has(packageName) || NON_INTEGRATION_PACKAGES.has(packageName)) {
      continue;
    }

    const integration = readIntegrationExport(packageName, loadDeclaredModule(packageName));
    if (integration) {
      discovered.push(integration);
    }
  }

  return discovered;
};

/**
 * Every integration of the application, in initialization order. Explicit
 * integrations replace registered ones, which replace discovered ones, when
 * they share a name.
 */
export const resolveIntegrations = (options: ResolveIntegrationsOptions = {}): XTaskIntegration[] => {
  const byName = new Map<string, XTaskIntegration>();

  for (const integration of discoverPackageIntegrations(options.testingOverrides)) {
    byName.set(integration.name, integration);
  }
  for (const integration of getRegisteredIntegrations()) {
    byName.set(integration.name, integration);
  }
  (options.integrations || []).forEach((integration, index) => {
    assertValidIntegration(integration, `CreateApplicationOptions.integrations[${index}]`);
    byName.set(integration.name, integration);
  });

  return sortIntegrations(Array.from(byName.values()));
};
