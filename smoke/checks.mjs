// The smoke checks, shared by the ESM and CommonJS entry points.
//
// These run against the PACKED TARBALL installed into a scratch project, not against `src/`, so
// they exercise exactly what an application installs: the exports map and the built output.
//
//   - `version`  the build baked in the version instead of reading package.json at runtime
//   - `send`     one `sendMail()` through a real `createTransport()` reaches the API as the
//                README says: URL, method, key, User-Agent and body, over a stub fetch

/**
 * Throw unless the condition holds.
 * @param {unknown} condition - What must be true.
 * @param {string} message - What went wrong if it is not.
 */
export function assert(condition, message) {
  if (!condition) {
    throw new Error(`smoke check failed: ${message}`);
  }
}

/**
 * A fetch that records the one request it receives and answers like the API.
 * @returns {{ fetch: typeof fetch, requests: { url: string, init: RequestInit }[] }} The stub.
 */
function stubFetch() {
  const requests = [];
  const fetch = async (url, init) => {
    requests.push({ url: String(url), init });
    return new Response(JSON.stringify({ id: "em_smoke", message_id: "<smoke@mailkube>" }), {
      status: 200,
      headers: { "content-type": "application/json" },
    });
  };
  return { fetch, requests };
}

/**
 * Send one message through Nodemailer and check the request and the result.
 * @param {Record<string, any>} pkg - The module namespace of the installed package.
 * @param {Record<string, any>} nodemailer - The installed Nodemailer.
 */
async function checkSend(pkg, nodemailer) {
  const stub = stubFetch();
  const transporter = nodemailer.createTransport(
    pkg.mailkubeTransport({ apiKey: "mk_smoke", fetch: stub.fetch }),
  );
  const info = await transporter.sendMail({
    from: "Acme <hello@example.com>",
    to: "customer@example.com",
    subject: "Your order shipped",
    html: "<p>It is on its way.</p>",
  });

  assert(stub.requests.length === 1, `${stub.requests.length} requests, expected 1`);
  const [{ url, init }] = stub.requests;
  const headers = new Headers(init.headers);
  assert(url === "https://api.mailkube.com/mta/v1/emails", `request went to ${url}`);
  assert(init.method === "POST", `method ${init.method}`);
  assert(headers.get("authorization") === "Bearer mk_smoke", "the key was not sent");
  assert(
    headers.get("user-agent")?.endsWith(` nodemailer-mailkube-transport/${pkg.version}`),
    `User-Agent ${headers.get("user-agent")} does not name the transport`,
  );
  const body = JSON.parse(init.body);
  const expected = {
    from: '"Acme" <hello@example.com>',
    to: ["customer@example.com"],
    subject: "Your order shipped",
    html: "<p>It is on its way.</p>",
  };
  assert(JSON.stringify(body) === JSON.stringify(expected), `body ${init.body}`);
  assert(info.id === "em_smoke", `info.id ${info.id}`);
  assert(info.messageId === "<smoke@mailkube>", `info.messageId ${info.messageId}`);
}

/**
 * Run every check against an installed copy of the package.
 * @param {Record<string, any>} pkg - The module namespace of the installed package.
 * @param {Record<string, any>} nodemailer - The installed Nodemailer.
 * @param {string} expectedVersion - The version the installed package.json declares.
 * @returns {Promise<string>} A one-line summary, for the CI log.
 */
export async function runChecks(pkg, nodemailer, expectedVersion) {
  assert(
    pkg.version === expectedVersion,
    `reported version ${pkg.version} is not the installed version ${expectedVersion}`,
  );
  await checkSend(pkg, nodemailer);
  return `nodemailer-mailkube-transport ${pkg.version}: all smoke checks passed`;
}
