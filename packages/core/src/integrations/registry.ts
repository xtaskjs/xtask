import type { XTaskIntegration } from "./types";

const registeredIntegrations = new Map<string, XTaskIntegration>();

/** Throws a TypeError unless `value` satisfies the `XTaskIntegration` contract. */
export function assertValidIntegration(value: unknown, source: string): asserts value is XTaskIntegration {
  const candidate = value as Partial<XTaskIntegration> | undefined;
  const problems: string[] = [];

  if (!candidate || typeof candidate !== "object") {
    throw new TypeError(`Invalid xtaskjs integration from ${source}: expected an object.`);
  }
  if (typeof candidate.name !== "string" || candidate.name.trim() === "") {
    problems.push("'name' must be a non-empty string");
  }
  if (typeof candidate.initialize !== "function") {
    problems.push("'initialize' must be a function");
  }
  if (candidate.shutdown !== undefined && typeof candidate.shutdown !== "function") {
    problems.push("'shutdown' must be a function");
  }
  if (candidate.afterListen !== undefined && typeof candidate.afterListen !== "function") {
    problems.push("'afterListen' must be a function");
  }
  if (candidate.order !== undefined && (typeof candidate.order !== "number" || !Number.isFinite(candidate.order))) {
    problems.push("'order' must be a finite number");
  }
  if (
    candidate.dependsOn !== undefined &&
    (!Array.isArray(candidate.dependsOn) || candidate.dependsOn.some((name) => typeof name !== "string"))
  ) {
    problems.push("'dependsOn' must be an array of integration names");
  }
  if (
    candidate.shutdownStage !== undefined &&
    candidate.shutdownStage !== "afterStop" &&
    candidate.shutdownStage !== "beforeServerClose"
  ) {
    problems.push("'shutdownStage' must be 'afterStop' or 'beforeServerClose'");
  }

  if (problems.length > 0) {
    throw new TypeError(`Invalid xtaskjs integration from ${source}: ${problems.join("; ")}.`);
  }
}

/**
 * Registers an integration for every application created afterwards in this
 * process. It replaces a discovered integration with the same name.
 */
export const registerIntegration = (integration: XTaskIntegration): void => {
  assertValidIntegration(integration, "registerIntegration()");
  registeredIntegrations.set(integration.name, integration);
};

/** Removes an integration added with `registerIntegration()`. */
export const unregisterIntegration = (name: string): boolean => registeredIntegrations.delete(name);

export const getRegisteredIntegrations = (): XTaskIntegration[] => Array.from(registeredIntegrations.values());

export const clearRegisteredIntegrationsForTesting = (): void => {
  registeredIntegrations.clear();
};
