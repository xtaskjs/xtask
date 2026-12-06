"use strict";

const assert = require("node:assert/strict");
const test = require("node:test");
const { inferReleaseVersion, section } = require("./release-notes");

test("the largest package bump wins and does not change package versions", () => {
  const versions = [
    { name: "@xtaskjs/core", previous: "1.0.49", version: "1.0.50" },
    { name: "@xtaskjs/mailer", previous: "1.0.33", version: "2.0.0" },
  ];
  assert.equal(inferReleaseVersion("3.4.5", versions), "4.0.0");
  assert.equal(versions[0].version, "1.0.50");
  assert.equal(inferReleaseVersion("3.4.5", versions.slice(0, 1)), "3.4.6");
  assert.equal(inferReleaseVersion("3.4.5", [{ name: "@xtaskjs/web", version: "1.0.0" }]), "3.5.0");
  assert.equal(inferReleaseVersion("3.4.5", [{ name: "@xtaskjs/core", previous: "1.4.3", version: "1.5.0" }]), "3.5.0");
  assert.throws(() => inferReleaseVersion("3.4.5", [{ previous: "2.0.0", version: "1.0.0" }]), /did not increase/);
  assert.throws(() => inferReleaseVersion("3.4.5", [{ previous: "1.0.0", version: "1.0.1-rc.1" }]), /prerelease/);
});

test("reads only the requested changelog section", () => {
  const file = "# Changelog\r\n\r\n## Unreleased\r\n\r\n- New notes\r\n\r\n## [2.0.0] - 2026-12-06\r\n\r\n- Breaking change";
  assert.equal(section(file, "2.0.0"), "- Breaking change");
  assert.equal(section(file, "Unreleased"), "- New notes");
  assert.equal(section(file, "1.0.0"), "");
});
