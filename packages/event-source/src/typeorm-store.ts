import type { AppendEventsRequest, EventEnvelope, IEventStore } from "./types";

/**
 * Options of the TypeORM event store, typed without TypeORM so that the main
 * entry point does not need it. `dataSource` takes a TypeORM `DataSource`.
 * @deprecated Import `TypeOrmEventStoreOptions` from "@xtaskjs/event-source/typeorm".
 */
export interface LegacyTypeOrmEventStoreOptions {
  dataSource?: unknown;
  dataSourceName?: string;
  tableName?: string;
}

type TypeOrmAdapterModule = typeof import("./typeorm");

const loadTypeOrmAdapter = async (): Promise<TypeOrmAdapterModule> => {
  try {
    return await import("./typeorm");
  } catch (error: any) {
    if (error?.code === "MODULE_NOT_FOUND" || error?.code === "ERR_MODULE_NOT_FOUND") {
      throw new Error(
        `TypeOrmEventStore requires @xtaskjs/typeorm and typeorm. Install them, or configure another event store. (${error.message})`
      );
    }
    throw error;
  }
};

/**
 * Event store on TypeORM, loaded on first use so this entry point works
 * without TypeORM installed.
 * @deprecated Import `TypeOrmEventStore` from "@xtaskjs/event-source/typeorm".
 */
export class TypeOrmEventStore implements IEventStore {
  private store?: Promise<IEventStore>;

  constructor(private readonly options: LegacyTypeOrmEventStoreOptions = {}) {}

  async append<T = any>(request: AppendEventsRequest<T>): Promise<EventEnvelope<T>[]> {
    return (await this.getStore()).append(request);
  }

  async load<T = any>(stream: string, streamId: string): Promise<EventEnvelope<T>[]> {
    return (await this.getStore()).load<T>(stream, streamId);
  }

  async destroy(): Promise<void> {
    if (this.store) {
      await (await this.store).destroy?.();
    }
  }

  private getStore(): Promise<IEventStore> {
    if (!this.store) {
      this.store = loadTypeOrmAdapter().then(
        (adapter) => new adapter.TypeOrmEventStore(this.options as import("./typeorm").TypeOrmEventStoreOptions)
      );
      this.store.catch(() => {
        this.store = undefined;
      });
    }
    return this.store;
  }
}

/** @deprecated Import `createTypeOrmEventStore` from "@xtaskjs/event-source/typeorm". */
export const createTypeOrmEventStore = (options: LegacyTypeOrmEventStoreOptions = {}): TypeOrmEventStore =>
  new TypeOrmEventStore(options);
