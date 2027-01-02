import type { CqrsPersistenceAdapter, CqrsSide } from "./persistence";
import type { MessageReference } from "./types";

type EntityConstructor<T> = new (...args: any[]) => T;

const entityNameOf = (entity: MessageReference): string => {
  const name = typeof entity === "string" ? entity.trim() : entity?.name?.trim();
  if (!name) {
    throw new Error("CQRS in-memory persistence requires a named entity class or a non-empty entity name");
  }
  return name;
};

const copyOf = <T extends object>(value: T): T =>
  Object.assign(Object.create(Object.getPrototypeOf(value) as object) as T, value);

const matches = <T extends object>(item: T, where: Partial<T> = {}): boolean =>
  Object.entries(where).every(([key, expected]) => (item as Record<string, unknown>)[key] === expected);

/**
 * Minimal repository kept in memory, for tests and prototypes. Its method names
 * follow the common ORM ones (`create`, `save`, `find`, `findOneBy`...) so a
 * handler can switch to a real adapter without changes for simple cases.
 * Entities are identified by `idField` (default "id") and stored as copies.
 */
export class InMemoryCqrsRepository<T extends object = Record<string, any>> {
  private readonly rows = new Map<unknown, T>();

  constructor(
    readonly entityName: string,
    private readonly entityType?: EntityConstructor<T>,
    private readonly idField = "id"
  ) {}

  create(data: Partial<T> = {}): T {
    const target = this.entityType ? new this.entityType() : ({} as T);
    return Object.assign(target, data);
  }

  async save<E extends T | T[]>(entity: E): Promise<E> {
    const items = (Array.isArray(entity) ? entity : [entity]) as T[];
    for (const item of items) {
      const id = (item as Record<string, unknown>)[this.idField];
      if (id === undefined || id === null) {
        throw new Error(
          `CQRS in-memory repository '${this.entityName}' requires '${this.idField}' on saved entities`
        );
      }
      this.rows.set(id, copyOf(item));
    }
    return entity;
  }

  async find(options: { where?: Partial<T> } = {}): Promise<T[]> {
    return this.findBy(options.where);
  }

  async findBy(where?: Partial<T>): Promise<T[]> {
    return Array.from(this.rows.values())
      .filter((item) => matches(item, where))
      .map(copyOf);
  }

  async findOneBy(where: Partial<T>): Promise<T | null> {
    const found = Array.from(this.rows.values()).find((item) => matches(item, where));
    return found ? copyOf(found) : null;
  }

  async count(where?: Partial<T>): Promise<number> {
    return (await this.findBy(where)).length;
  }

  /** Deletes by id, or every entity matching a partial object. */
  async delete(criteria: unknown): Promise<void> {
    if (criteria !== null && typeof criteria === "object") {
      for (const [id, item] of this.rows) {
        if (matches(item, criteria as Partial<T>)) {
          this.rows.delete(id);
        }
      }
      return;
    }
    this.rows.delete(criteria);
  }

  async clear(): Promise<void> {
    this.rows.clear();
  }
}

/** Repositories of one side, returned as that side's connection. */
export class InMemoryCqrsStore {
  private readonly repositories = new Map<string, InMemoryCqrsRepository<any>>();

  constructor(private readonly idField = "id") {}

  getRepository<T extends object = Record<string, any>>(entity: MessageReference<T>): InMemoryCqrsRepository<T> {
    const name = entityNameOf(entity);
    let repository = this.repositories.get(name);
    if (!repository) {
      const entityType = typeof entity === "function" ? (entity as EntityConstructor<T>) : undefined;
      repository = new InMemoryCqrsRepository<T>(name, entityType, this.idField);
      this.repositories.set(name, repository);
    }
    return repository as InMemoryCqrsRepository<T>;
  }

  async clear(): Promise<void> {
    for (const repository of this.repositories.values()) {
      await repository.clear();
    }
  }
}

export interface InMemoryCqrsPersistenceOptions {
  /** Entities whose repositories are registered in the container at startup. */
  entities?: MessageReference[];
  /** Property that identifies an entity. Default "id". */
  idField?: string;
  /** Use a single store for both sides, so writes are visible to reads. Default false. */
  shareSides?: boolean;
}

/**
 * CQRS persistence kept in memory, with no ORM. Useful for tests and for
 * applications that only need the buses. Data survives CQRS restarts in the
 * same process; call `clear()` to drop it.
 */
export class InMemoryCqrsPersistence implements CqrsPersistenceAdapter {
  readonly name = "memory";
  private readonly read: InMemoryCqrsStore;
  private readonly write: InMemoryCqrsStore;

  constructor(private readonly options: InMemoryCqrsPersistenceOptions = {}) {
    this.write = new InMemoryCqrsStore(options.idField);
    this.read = options.shareSides ? this.write : new InMemoryCqrsStore(options.idField);
  }

  getConnection(side: CqrsSide): InMemoryCqrsStore {
    return side === "read" ? this.read : this.write;
  }

  getRepository(side: CqrsSide, entity: MessageReference): InMemoryCqrsRepository<any> {
    return this.getConnection(side).getRepository(entity);
  }

  listEntities(): MessageReference[] {
    return [...(this.options.entities || [])];
  }

  async clear(): Promise<void> {
    await this.read.clear();
    if (this.write !== this.read) {
      await this.write.clear();
    }
  }
}

export const createInMemoryCqrsPersistence = (
  options: InMemoryCqrsPersistenceOptions = {}
): InMemoryCqrsPersistence => new InMemoryCqrsPersistence(options);
