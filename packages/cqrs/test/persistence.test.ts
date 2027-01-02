import "reflect-metadata";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { ApplicationLifeCycle, Container, Service } from "@xtaskjs/core";
import {
  CommandBus,
  CommandHandler,
  configureCqrs,
  createInMemoryCqrsPersistence,
  CqrsPersistenceAdapter,
  getCqrsLifecycleManager,
  getReadDataSourceToken,
  getReadRepositoryToken,
  getWriteRepositoryToken,
  InjectCommandBus,
  InjectQueryBus,
  InjectReadRepository,
  InjectWriteRepository,
  InMemoryCqrsPersistence,
  InMemoryCqrsRepository,
  initializeCqrsIntegration,
  QueryBus,
  QueryHandler,
  resetCqrsIntegration,
} from "../src";

// The main entry point must work without TypeORM: loading it fails the test.
vi.mock("typeorm", () => {
  throw new Error("typeorm must not be loaded by the main entry point");
});
vi.mock("@xtaskjs/typeorm", () => {
  throw new Error("@xtaskjs/typeorm must not be loaded by the main entry point");
});

class Account {
  id!: string;
  owner!: string;
  balance = 0;
}

class OpenAccount {
  constructor(
    public readonly id: string,
    public readonly owner: string
  ) {}
}

class GetAccount {
  constructor(public readonly id: string) {}
}

@Service()
@CommandHandler(OpenAccount)
class OpenAccountHandler {
  constructor(
    @InjectWriteRepository(Account)
    private readonly accounts: InMemoryCqrsRepository<Account>
  ) {}

  async execute(command: OpenAccount): Promise<string> {
    await this.accounts.save(this.accounts.create({ id: command.id, owner: command.owner }));
    return command.id;
  }
}

@Service()
@QueryHandler(GetAccount)
class GetAccountHandler {
  constructor(
    @InjectReadRepository(Account)
    private readonly accounts: InMemoryCqrsRepository<Account>
  ) {}

  execute(query: GetAccount): Promise<Account | null> {
    return this.accounts.findOneBy({ id: query.id });
  }
}

@Service()
class Bank {
  constructor(
    @InjectCommandBus() public readonly commands: CommandBus,
    @InjectQueryBus() public readonly queries: QueryBus
  ) {}
}

const createContainer = (...types: Array<new (...args: any[]) => any>): Container => {
  const container = new Container();
  for (const type of types) {
    container.registerWithName(type, { scope: "singleton" }, type.name);
  }
  return container;
};

describe("CQRS persistence adapters", () => {
  beforeEach(async () => {
    await resetCqrsIntegration();
  });

  afterEach(async () => {
    await resetCqrsIntegration();
  });

  test("runs commands and queries on the in-memory adapter, with repositories injected per side", async () => {
    const persistence = createInMemoryCqrsPersistence({ entities: [Account], shareSides: true });
    configureCqrs({ persistence });
    const container = createContainer(OpenAccountHandler, GetAccountHandler, Bank);

    await initializeCqrsIntegration(container, new ApplicationLifeCycle());
    const bank = container.get(Bank);

    await expect(bank.commands.execute(new OpenAccount("a1", "Ada"))).resolves.toBe("a1");
    const account = await bank.queries.execute<Account | null>(new GetAccount("a1"));

    expect(account).toBeInstanceOf(Account);
    expect(account).toMatchObject({ id: "a1", owner: "Ada", balance: 0 });
    expect(container.getByName(getReadRepositoryToken(Account))).toBe(persistence.getRepository("read", Account));
    expect(container.getByName(getReadDataSourceToken())).toBe(persistence.getConnection("read"));
    expect(getCqrsLifecycleManager().getPersistence()).toBe(persistence);
  });

  test("keeps read and write sides apart unless shareSides is set", async () => {
    const persistence = new InMemoryCqrsPersistence();
    const writes = persistence.getRepository("write", Account);

    await writes.save({ id: "a1", owner: "Ada" });

    expect(await persistence.getRepository("read", Account).count()).toBe(0);
    expect(await writes.count()).toBe(1);
    await persistence.clear();
    expect(await writes.count()).toBe(0);
  });

  test("in-memory repositories store copies and filter by partial objects", async () => {
    const repository = new InMemoryCqrsRepository<Account>("Account", Account);
    const account = repository.create({ id: "a1", owner: "Ada" });
    await repository.save([account, repository.create({ id: "a2", owner: "Bob" })]);

    account.owner = "changed";

    expect((await repository.findOneBy({ id: "a1" }))?.owner).toBe("Ada");
    expect(await repository.find({ where: { owner: "Bob" } })).toHaveLength(1);
    await repository.delete({ owner: "Bob" });
    await repository.delete("a1");
    expect(await repository.count()).toBe(0);
    await expect(repository.save({ owner: "nobody" } as Account)).rejects.toThrow("requires 'id'");
  });

  test("passes the configured names to a factory and destroys the adapter on shutdown", async () => {
    const destroy = vi.fn();
    const adapter: CqrsPersistenceAdapter = {
      name: "custom",
      initialize: vi.fn(),
      getConnection: (side) => ({ side }),
      getRepository: (side, entity) => ({ side, entity }),
      listEntities: () => ["Account"],
      destroy,
    };
    const factory = vi.fn(() => adapter);
    configureCqrs({ readDataSourceName: "replica", writeDataSourceName: "primary", persistence: factory });
    const container = createContainer();

    await initializeCqrsIntegration(container);

    expect(factory).toHaveBeenCalledWith(
      expect.objectContaining({ container, readDataSourceName: "replica", writeDataSourceName: "primary" })
    );
    expect(adapter.initialize).toHaveBeenCalledWith(
      expect.objectContaining({ readDataSourceName: "replica", writeDataSourceName: "primary" })
    );
    expect(container.getByName(getWriteRepositoryToken("Account"))).toEqual({ side: "write", entity: "Account" });
    expect(getCqrsLifecycleManager().getReadDataSource()).toEqual({ side: "read" });

    await resetCqrsIntegration();
    expect(destroy).toHaveBeenCalledTimes(1);
  });

  test("runs the buses without persistence when it is disabled", async () => {
    configureCqrs({ persistence: false });
    const container = createContainer(Bank);

    await initializeCqrsIntegration(container);

    expect(container.get(Bank).commands).toBeInstanceOf(CommandBus);
    expect(getCqrsLifecycleManager().getPersistence()).toBeUndefined();
    expect(() => getCqrsLifecycleManager().getReadRepository(Account)).toThrow(
      "CQRS persistence is not configured"
    );
  });
});
