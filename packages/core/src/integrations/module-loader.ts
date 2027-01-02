import { createRequire } from "module";
import { join } from "path";

type ApplicationPackageJson = {
  dependencies?: Record<string, string>;
  devDependencies?: Record<string, string>;
  peerDependencies?: Record<string, string>;
  optionalDependencies?: Record<string, string>;
};

const isTestEnvironment = (): boolean =>
  process.env.NODE_ENV === "test" || Boolean(process.env.JEST_WORKER_ID);

const getApplicationRequire = (): NodeRequire | undefined => {
  try {
    return createRequire(join(process.cwd(), "package.json"));
  } catch {
    return undefined;
  }
};

const readApplicationPackage = (): ApplicationPackageJson | undefined => {
  const applicationRequire = getApplicationRequire();
  if (!applicationRequire) {
    return undefined;
  }

  try {
    return applicationRequire("./package.json") as ApplicationPackageJson;
  } catch {
    return undefined;
  }
};

const getDependencyMaps = (pkg: ApplicationPackageJson): Array<Record<string, string> | undefined> => [
  pkg.dependencies,
  pkg.devDependencies,
  pkg.peerDependencies,
  pkg.optionalDependencies,
];

/**
 * Whether the application (the package.json in the working directory) declares
 * the module. Always true under test runners, where the workspace resolves it.
 */
export const isPackageDeclaredInApplication = (moduleName: string): boolean => {
  if (isTestEnvironment()) {
    return true;
  }

  const applicationPackage = readApplicationPackage();
  if (!applicationPackage) {
    return false;
  }

  return getDependencyMaps(applicationPackage).some((dependencyMap) => Boolean(dependencyMap?.[moduleName]));
};

/** Dependency names declared by the application whose name starts with `prefix`. */
export const getApplicationDependencyNames = (prefix: string): string[] => {
  const applicationPackage = readApplicationPackage();
  if (!applicationPackage) {
    return [];
  }

  const names = new Set<string>();
  for (const dependencyMap of getDependencyMaps(applicationPackage)) {
    for (const name of Object.keys(dependencyMap || {})) {
      if (name.startsWith(prefix)) {
        names.add(name);
      }
    }
  }

  return Array.from(names).sort();
};

/** Requires a module from core's location, falling back to the application's. */
export const requireFromApplication = <T = any>(moduleName: string): T => {
  try {
    return require(moduleName) as T;
  } catch (error: any) {
    const isMissingCurrentModule =
      error?.code === "MODULE_NOT_FOUND" &&
      String(error?.message || "").includes(`'${moduleName}'`);

    if (!isMissingCurrentModule) {
      throw error;
    }

    const applicationRequire = getApplicationRequire();
    if (!applicationRequire) {
      throw error;
    }

    return applicationRequire(moduleName) as T;
  }
};

/**
 * Loads a module the application declares. Returns undefined when it is not
 * declared or cannot be found; rethrows any other error raised while loading it.
 */
export const loadDeclaredModule = <T = any>(moduleName: string): T | undefined => {
  if (!isPackageDeclaredInApplication(moduleName)) {
    return undefined;
  }

  try {
    return requireFromApplication<T>(moduleName);
  } catch (error: any) {
    const missingPackage =
      error?.code === "MODULE_NOT_FOUND" || String(error?.message || "").includes(moduleName);

    if (!missingPackage) {
      throw error;
    }
  }

  return undefined;
};
