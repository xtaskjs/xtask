import { DEFAULT_INTEGRATION_ORDER } from "./types";
import type { XTaskIntegration } from "./types";

/** Thrown when integrations depend on each other in a cycle. */
export class IntegrationDependencyCycleError extends Error {
  readonly cycle: readonly string[];

  constructor(cycle: readonly string[]) {
    super(
      `Circular dependency between xtaskjs integrations: ${cycle.join(" -> ")} ` +
        "(each one lists the next in 'dependsOn'). " +
        "Remove one of those entries to break the cycle."
    );
    this.name = "IntegrationDependencyCycleError";
    this.cycle = cycle;
  }
}

const orderOf = (integration: XTaskIntegration): number =>
  typeof integration.order === "number" && Number.isFinite(integration.order)
    ? integration.order
    : DEFAULT_INTEGRATION_ORDER;

const findCycle = (
  remaining: ReadonlySet<string>,
  dependenciesOf: (name: string) => string[]
): string[] => {
  const visiting: string[] = [];
  const done = new Set<string>();

  const visit = (name: string): string[] | undefined => {
    const index = visiting.indexOf(name);
    if (index >= 0) {
      return [...visiting.slice(index), name];
    }
    if (done.has(name)) {
      return undefined;
    }

    visiting.push(name);
    for (const dependency of dependenciesOf(name)) {
      if (remaining.has(dependency)) {
        const cycle = visit(dependency);
        if (cycle) {
          return cycle;
        }
      }
    }
    visiting.pop();
    done.add(name);
    return undefined;
  };

  for (const name of remaining) {
    const cycle = visit(name);
    if (cycle) {
      return cycle;
    }
  }

  return Array.from(remaining);
};

/**
 * Sorts integrations so each one comes after everything it `dependsOn`.
 * Among integrations that are ready at the same time, the lowest `order` goes
 * first, then the one given first. Dependencies on absent integrations are
 * ignored. Throws `IntegrationDependencyCycleError` on a cycle.
 */
export const sortIntegrations = (integrations: readonly XTaskIntegration[]): XTaskIntegration[] => {
  const byName = new Map<string, { integration: XTaskIntegration; index: number }>();
  integrations.forEach((integration, index) => {
    if (byName.has(integration.name)) {
      throw new Error(`Duplicate xtaskjs integration '${integration.name}'.`);
    }
    byName.set(integration.name, { integration, index });
  });

  const dependenciesOf = (name: string): string[] =>
    Array.from(new Set(byName.get(name)?.integration.dependsOn || [])).filter((dependency) =>
      byName.has(dependency)
    );

  const pendingDependencies = new Map<string, number>();
  const dependants = new Map<string, string[]>();
  for (const name of byName.keys()) {
    const dependencies = dependenciesOf(name);
    pendingDependencies.set(name, dependencies.length);
    for (const dependency of dependencies) {
      dependants.set(dependency, [...(dependants.get(dependency) || []), name]);
    }
  }

  const compare = (left: string, right: string): number => {
    const a = byName.get(left);
    const b = byName.get(right);
    return orderOf(a.integration) - orderOf(b.integration) || a.index - b.index;
  };

  const ready = Array.from(byName.keys()).filter((name) => pendingDependencies.get(name) === 0);
  const sorted: XTaskIntegration[] = [];

  while (ready.length > 0) {
    ready.sort(compare);
    const name = ready.shift();
    sorted.push(byName.get(name).integration);

    for (const dependant of dependants.get(name) || []) {
      const pending = pendingDependencies.get(dependant) - 1;
      pendingDependencies.set(dependant, pending);
      if (pending === 0) {
        ready.push(dependant);
      }
    }
  }

  if (sorted.length !== byName.size) {
    const sortedNames = new Set(sorted.map((integration) => integration.name));
    const remaining = new Set(Array.from(byName.keys()).filter((name) => !sortedNames.has(name)));
    throw new IntegrationDependencyCycleError(findCycle(remaining, dependenciesOf));
  }

  return sorted;
};
