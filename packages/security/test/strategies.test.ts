import { describe, expect, test } from "vitest";
import { defaultBearerTokenExtractor } from "../src/strategies";

describe("defaultBearerTokenExtractor", () => {
  test("extracts a non-empty bearer token case-insensitively", () => {
    expect(
      defaultBearerTokenExtractor({
        headers: { authorization: "bEaReR \t valid-token" },
      })
    ).toBe("valid-token");
  });

  test("rejects missing tokens and malformed headers", () => {
    expect(defaultBearerTokenExtractor({ headers: { authorization: "Bearer " } })).toBeNull();
    expect(
      defaultBearerTokenExtractor({
        headers: { authorization: ["Bearer", " ".repeat(20_000), "\n\n"].join("") },
      })
    ).toBeNull();
    expect(defaultBearerTokenExtractor({ headers: { authorization: 42 } })).toBeNull();
  });
});
