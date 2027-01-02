import { getTypeOrmLifecycleManager } from "@xtaskjs/typeorm";
import type { DataSource, ObjectLiteral, ObjectType, Repository } from "typeorm";
import type { CqrsPersistenceAdapter, CqrsPersistenceContext, CqrsSide } from "../persistence";
import type { MessageReference } from "../types";

export interface TypeOrmCqrsPersistenceOptions {
  /** Data source of the read side. Defaults to `CqrsOptions.readDataSourceName`. */
  readDataSourceName?: string;
  /** Data source of the write side. Defaults to `CqrsOptions.writeDataSourceName`. */
  writeDataSourceName?: string;
}

/**
 * CQRS persistence on TypeORM data sources registered with @xtaskjs/typeorm.
 * The data sources belong to the TypeORM integration: this adapter neither
 * opens nor closes them.
 */
export class TypeOrmCqrsPersistence implements CqrsPersistenceAdapter {
  readonly name = "typeorm";
  private names: Record<CqrsSide, string>;

  constructor(private readonly options: TypeOrmCqrsPersistenceOptions = {}) {
    this.names = { read: options.readDataSourceName || "read", write: options.writeDataSourceName || "write" };
  }

  initialize(context: CqrsPersistenceContext): void {
    this.names = {
      read: this.options.readDataSourceName || context.readDataSourceName,
      write: this.options.writeDataSourceName || context.writeDataSourceName,
    };
  }

  getConnection(side: CqrsSide): DataSource {
    const name = this.names[side];
    try {
      return getTypeOrmLifecycleManager().getDataSource(name);
    } catch {
      throw new Error(
        `CQRS ${side} datasource '${name}' is not initialized. Register it with @xtaskjs/typeorm and ensure initializeTypeOrmIntegration() runs before initializeCqrsIntegration().`
      );
    }
  }

  getRepository<T extends ObjectLiteral>(side: CqrsSide, entity: MessageReference<T>): Repository<T> {
    return this.getConnection(side).getRepository(entity);
  }

  listEntities(side: CqrsSide): MessageReference[] {
    return this.getConnection(side)
      .entityMetadatas.map((metadata) => metadata.target)
      .filter((target): target is MessageReference => typeof target === "function" || typeof target === "string");
  }
}

export const createTypeOrmCqrsPersistence = (
  options: TypeOrmCqrsPersistenceOptions = {}
): TypeOrmCqrsPersistence => new TypeOrmCqrsPersistence(options);
