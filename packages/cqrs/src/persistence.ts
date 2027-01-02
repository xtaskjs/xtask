import type { ApplicationLifeCycle, Container } from "@xtaskjs/core";
import type { MessageReference } from "./types";

/** The two sides CQRS keeps apart: commands write, queries and projections read. */
export type CqrsSide = "read" | "write";

export interface CqrsPersistenceContext {
  container?: Container;
  lifecycle?: ApplicationLifeCycle;
  /** Connection name configured for the read side (`CqrsOptions.readDataSourceName`). */
  readDataSourceName: string;
  /** Connection name configured for the write side (`CqrsOptions.writeDataSourceName`). */
  writeDataSourceName: string;
}

/**
 * Storage behind the read and write sides of CQRS, independent of any ORM.
 * An adapter hands out a connection per side (a TypeORM `DataSource`, a
 * MikroORM `EntityManager`, a Prisma client...) and a repository per entity.
 */
export interface CqrsPersistenceAdapter {
  /** Short name used in error messages, e.g. "typeorm" or "memory". */
  readonly name: string;
  /** Runs when CQRS initializes, before any connection or repository is requested. */
  initialize?(context: CqrsPersistenceContext): Promise<void> | void;
  /** Connection of one side, injected with `@InjectReadDataSource()` / `@InjectWriteDataSource()`. */
  getConnection(side: CqrsSide): unknown;
  /** Repository of an entity on one side, injected with `@InjectReadRepository()` / `@InjectWriteRepository()`. */
  getRepository(side: CqrsSide, entity: MessageReference): unknown;
  /** Entities whose repositories are registered in the container at startup. */
  listEntities?(side: CqrsSide): MessageReference[];
  /** Runs when CQRS shuts down. Connections owned by another integration should stay open. */
  destroy?(): Promise<void> | void;
}

export type CqrsPersistenceFactory = (
  context: CqrsPersistenceContext
) => CqrsPersistenceAdapter | Promise<CqrsPersistenceAdapter>;
