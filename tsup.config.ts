import { defineConfig } from "tsup";

/**
 * Dual ESM + CommonJS build.
 *
 * Nodemailer itself ships both, and a large share of the applications that call
 * `nodemailer.createTransport()` are CommonJS and `require()` their transport. So the package ships
 * both, and `package.json`'s `exports` map routes each caller to the matching entry.
 *
 * `dts` emits **both** `index.d.ts` and `index.d.cts`. One shared declaration file would fail the
 * `attw` gate as "masquerading as ESM": under `"type": "module"`, a `.d.ts` describes an ESM
 * module, so pairing it with the `require` entry tells TypeScript the wrong thing about `index.cjs`.
 */
export default defineConfig({
  entry: ["src/index.ts"],
  format: ["esm", "cjs"],
  target: "es2022",
  dts: true,
  sourcemap: true,
  clean: true,
  // `dependencies` and `peerDependencies` stay external (tsup's default), so the SDK and
  // Nodemailer resolve from the application's own install; nothing of theirs is bundled in.
  splitting: false,
  treeshake: true,
});
