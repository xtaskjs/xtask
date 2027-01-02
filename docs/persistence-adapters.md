# Writing a persistence adapter for CQRS and event sourcing

`@xtaskjs/cqrs` and `@xtaskjs/event-source` do not depend on an ORM. Each
defines a small storage interface; TypeORM is one adapter among others. This
guide shows how to write an adapter for another ORM (MikroORM, Prisma,
Drizzle...) or for any other storage.

| Package | Interface | Built-in adapters |
| --- | --- | --- |
| `@xtaskjs/cqrs` | `CqrsPersistenceAdapter` | `InMemoryCqrsPersistence`, `TypeOrmCqrsPersistence` (`@xtaskjs/cqrs/typeorm`) |
| `@xtaskjs/event-source` | `IEventStore` | `InMemoryEventStore`, `TypeOrmEventStore` (`@xtaskjs/event-source/typeorm`) |

Both main entry points work without TypeORM installed. `typeorm` and
`@xtaskjs/typeorm` are optional peer dependencies, needed only by the
`/typeorm` subpaths.

## CQRS: `CqrsPersistenceAdapter`

CQRS keeps a read side and a write side. An adapter gives each side a
connection and a repository per entity; CQRS registers them in the container
for `@InjectReadDataSource()`, `@InjectWriteDataSource()`,
`@InjectReadRepository(Entity)` and `@InjectWriteRepository(Entity)`.

```ts
import type { CqrsPersistenceAdapter, CqrsPersistenceContext, CqrsSide, MessageReference } from "@xtaskjs/cqrs";
import type { EntityManager } from "@mikro-orm/core";

export class MikroOrmCqrsPersistence implements CqrsPersistenceAdapter {
  readonly name = "mikro-orm";
  private managers?: Record<CqrsSide, EntityManager>;

  constructor(private readonly resolve: (name: string) => EntityManager) {}

  initialize(context: CqrsPersistenceContext): void {
    this.managers = {
      read: this.resolve(context.readDataSourceName),
      write: this.resolve(context.writeDataSourceName),
    };
  }

  getConnection(side: CqrsSide): EntityManager {
    if (!this.managers) throw new Error("MikroORM CQRS persistence is not initialized");
    return this.managers[side];
  }

  getRepository(side: CqrsSide, entity: MessageReference) {
    return this.getConnection(side).getRepository(entity as any);
  }

  listEntities(side: CqrsSide): MessageReference[] {
    return Object.values(this.getConnection(side).getMetadata().getAll())
      .map((meta) => meta.class)
      .filter(Boolean);
  }
}
```

| Member | Required | Called |
| --- | --- | --- |
| `name` | yes | In error messages. |
| `initialize(context)` | no | Once per CQRS startup, before anything else. `context` has the container, the lifecycle and the configured `readDataSourceName` / `writeDataSourceName`. |
| `getConnection(side)` | yes | At startup, to register the read and write connections. Throw a clear error if the connection is not ready. |
| `getRepository(side, entity)` | yes | At startup for each entity of `listEntities`, and from `getReadRepository()` / `getWriteRepository()`. |
| `listEntities(side)` | no | At startup. Entities whose repositories are registered in the container. Without it, inject connections, or call `getReadRepository()`. |
| `destroy()` | no | When CQRS shuts down. Do not close connections that another integration owns (the TypeORM adapter leaves data sources to `@xtaskjs/typeorm`). |

Register the adapter, or a factory that receives the same context as
`initialize`:

```ts
import { configureCqrs } from "@xtaskjs/cqrs";

configureCqrs({
  readDataSourceName: "replica",
  writeDataSourceName: "primary",
  // `orms` maps a connection name to a MikroORM instance you created.
  persistence: () => new MikroOrmCqrsPersistence((name) => orms[name].em.fork()),
});
```

When `persistence` is omitted, CQRS uses the TypeORM adapter if
`@xtaskjs/typeorm` and `typeorm` are installed, and no persistence otherwise.
`persistence: false` turns it off explicitly.

CQRS starts after the ORM integrations shipped with xtaskjs (TypeORM), so
their connections are ready in `initialize()`. An ORM integration of your own
must start before CQRS as well.

## Event sourcing: `IEventStore`

An event store appends events to a stream with optimistic concurrency and
loads a stream in version order.

```ts
import type { AppendEventsRequest, EventEnvelope, IEventStore } from "@xtaskjs/event-source";

export class PrismaEventStore implements IEventStore {
  constructor(private readonly prisma: PrismaClient) {}

  async append<T>(request: AppendEventsRequest<T>): Promise<EventEnvelope<T>[]> {
    return this.prisma.$transaction(async (tx) => {
      const current = await tx.event.count({ where: { stream: request.stream, streamId: request.streamId } });
      const expected = request.expectedVersion ?? current;
      if (current !== expected) {
        throw new Error(`Concurrency conflict on ${request.stream}:${request.streamId}: expected ${expected}, found ${current}`);
      }
      // Insert one row per event with version current + index + 1, then return the envelopes.
    });
  }

  async load<T>(stream: string, streamId: string): Promise<EventEnvelope<T>[]> {
    // Select the stream's rows ordered by version and map them to EventEnvelope.
  }
}
```

Rules every store must follow:

- `append` is atomic: either all events of the request are stored or none.
- When `expectedVersion` is set and differs from the stream's current version,
  reject without storing anything. When it is omitted, append after the current
  version.
- Versions start at 1 and grow by one per event within a stream.
- Back the version check with a unique constraint on (stream, streamId,
  version), so two concurrent appends cannot both succeed.
- `load` returns the envelopes in ascending version order, with `metadata` and
  `payload` as they were appended and `occurredAt` as a `Date`.

Optional members: `initialize(context)` runs at startup with the container and
lifecycle; `destroy()` and `clear()` run when event sourcing shuts down or is
reset.

Configure it like any other store:

```ts
import { EventSource } from "@xtaskjs/event-source";

@EventSource({ store: (context) => new PrismaEventStore(prisma) })
class EventSourceConfiguration {}
```

## Testing an adapter

Run your adapter through the same scenarios as the built-in ones:

- CQRS: the in-memory adapter tests in
  `packages/cqrs/test/persistence.test.ts` show the expected bindings and
  errors.
- Event sourcing: append several events, reload the stream, and check that a
  stale `expectedVersion` is rejected without storing anything. The TypeORM
  store is exercised in `packages/event-source/test/event-source.integration.test.ts`.
