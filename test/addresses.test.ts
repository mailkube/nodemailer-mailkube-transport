import type { Address } from "nodemailer";
import { describe, expect, it } from "vitest";

import { formatAddress, formatAddresses } from "../src/addresses.js";
import { normalized } from "./helpers.js";

describe("formatAddress", () => {
  it("leaves an address with no name bare", () => {
    expect(formatAddress({ name: "", address: "hello@example.test" })).toBe("hello@example.test");
    expect(formatAddress({ address: "hello@example.test" })).toBe("hello@example.test");
  });

  it("quotes a display name", () => {
    expect(formatAddress({ name: "Acme", address: "hello@example.test" })).toBe(
      '"Acme" <hello@example.test>',
    );
  });

  it("escapes a quote and a backslash in the display name", () => {
    expect(formatAddress({ name: 'Ann "The" B\\C', address: "a@example.test" })).toBe(
      '"Ann \\"The\\" B\\\\C" <a@example.test>',
    );
  });

  it("keeps a comma inside the quotes, so the name is not read as two addresses", () => {
    expect(formatAddress({ name: "Doe, Jane", address: "jane@example.test" })).toBe(
      '"Doe, Jane" <jane@example.test>',
    );
  });

  it("keeps a non-ASCII display name as written", () => {
    expect(formatAddress({ name: "Zoë Ünal", address: "zoe@example.test" })).toBe(
      '"Zoë Ünal" <zoe@example.test>',
    );
  });

  it("sends a name with no address as written, for the API to refuse", async () => {
    const { data } = await normalized({ to: "John Doe" });

    expect(formatAddress((data.to as Address[])[0]!)).toBe('"John Doe" <>');
    expect(formatAddress({ name: "Ann" })).toBe('"Ann" <>');
  });

  it("refuses an address group, which the API has no syntax for", async () => {
    const { data } = await normalized({ to: "Team: a@example.test, b@example.test;" });
    const [group] = data.to as Address[];

    expect(() => formatAddress(group!)).toThrow(
      expect.objectContaining({
        code: "EMESSAGE",
        permanent: true,
        message: expect.stringMatching(/address group/) as string,
      }),
    );
  });
});

describe("formatAddresses", () => {
  it("formats a list in order", () => {
    expect(
      formatAddresses([
        { name: "A", address: "a@example.test" },
        { name: "", address: "b@example.test" },
      ]),
    ).toEqual(['"A" <a@example.test>', "b@example.test"]);
  });

  it("gives undefined for a missing or empty list, so the field stays off the wire", () => {
    expect(formatAddresses(undefined)).toBeUndefined();
    expect(formatAddresses(null)).toBeUndefined();
    expect(formatAddresses([])).toBeUndefined();
  });
});
