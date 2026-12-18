import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { version } from "../src/index.js";

const manifest = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8")) as {
  version: string;
};

describe("version", () => {
  it("reports the version package.json carries, never a literal", () => {
    expect(version).toBe(manifest.version);
  });

  it("is a bare semantic version, never a `v`-prefixed tag", () => {
    expect(version).toMatch(/^\d+\.\d+\.\d+/);
  });
});
