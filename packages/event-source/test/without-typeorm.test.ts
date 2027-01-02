import "reflect-metadata";
import { afterEach, describe, expect, test, vi } from "vitest";
import { Container } from "@xtaskjs/core";
import {
  createTypeOrmEventStore,
  getEventSourceLifecycleManager,
  InMemoryEventStore,
  initializeEventSourceIntegration,
  resetEventSourceIntegration,
} from "../src";

// The main entry point must work without TypeORM: loading it fails the test.
vi.mock("typeorm", () => {
  throw new Error("typeorm must not be loaded by the main entry point");
});
vi.mock("@xtaskjs/typeorm", () => {
  throw new Error("@xtaskjs/typeorm must not be loaded by the main entry point");
});

describe("@xtaskjs/event-source without TypeORM", () => {
  afterEach(async () => {
    await resetEventSourceIntegration();
  });

  test("stores and loads streams with the default in-memory store", async () => {
    await initializeEventSourceIntegration(new Container());
    const store = getEventSourceLifecycleManager().getStore();

    await store.append({
      stream: "users",
      streamId: "u1",
      aggregateName: "User",
      events: [{ eventName: "UserRegistered", payload: { email: "ada@example.com" } }],
    });

    expect(store).toBeInstanceOf(InMemoryEventStore);
    expect((await store.load("users", "u1")).map((event) => event.payload)).toEqual([
      { email: "ada@example.com" },
    ]);
  });

  test("creates the deprecated TypeORM store without loading TypeORM until it is used", () => {
    expect(() => createTypeOrmEventStore({ dataSourceName: "events" })).not.toThrow();
  });
});
