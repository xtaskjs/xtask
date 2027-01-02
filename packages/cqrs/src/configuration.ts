import { MemoryIdempotencyStore } from "./idempotency";
import { type CqrsOptions, type CqrsResolvedOptions } from "./types";

const DEFAULT_READ_DATA_SOURCE_NAME = "read";
const DEFAULT_WRITE_DATA_SOURCE_NAME = "write";

let configuration: CqrsResolvedOptions = {
  readDataSourceName: DEFAULT_READ_DATA_SOURCE_NAME,
  writeDataSourceName: DEFAULT_WRITE_DATA_SOURCE_NAME,
  idempotencyStore: new MemoryIdempotencyStore(),
};

const normalizeName = (value: string | undefined, fallback: string): string => {
  if (typeof value === "string" && value.trim().length > 0) {
    return value.trim();
  }

  return fallback;
};

export const configureCqrs = (options: CqrsOptions = {}): CqrsResolvedOptions => {
  configuration = {
    readDataSourceName: normalizeName(options.readDataSourceName, configuration.readDataSourceName),
    writeDataSourceName: normalizeName(options.writeDataSourceName, configuration.writeDataSourceName),
    idempotencyStore: options.idempotencyStore || configuration.idempotencyStore,
    persistence: options.persistence !== undefined ? options.persistence : configuration.persistence,
  };

  return getCqrsConfiguration();
};

export const getCqrsConfiguration = (): CqrsResolvedOptions => ({
  ...configuration,
});

export const resetCqrsConfiguration = (): void => {
  configuration = {
    readDataSourceName: DEFAULT_READ_DATA_SOURCE_NAME,
    writeDataSourceName: DEFAULT_WRITE_DATA_SOURCE_NAME,
    idempotencyStore: new MemoryIdempotencyStore(),
  };
};

export const Cqrs = (options: CqrsOptions = {}): ClassDecorator => {
  return () => {
    configureCqrs(options);
  };
};