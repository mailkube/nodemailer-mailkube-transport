/**
 * The one config module: transport options to the SDK client.
 *
 * Nothing else builds a client. An unset option is omitted rather than passed as `undefined`, so
 * the SDK's own environment fallbacks (`MAILKUBE_API_KEY`, `MAILKUBE_BASE_URL`) and validation
 * apply unchanged; this package re-validates nothing the SDK validates.
 */
import { Mailkube, type ClientOptions } from "@mailkube/mailkube-node";

import { version } from "./version.js";

/** The options this transport passes through to the SDK. */
const OPTION_KEYS = ["apiKey", "baseUrl", "timeoutMs", "fetch", "logger"] as const;

/**
 * Options for `mailkubeTransport()`: the SDK client's own, with the SDK's documentation.
 *
 * Two accounts are two transports. The User-Agent suffix is the transport's own and cannot be set.
 */
export type MailkubeTransportOptions = Pick<ClientOptions, (typeof OPTION_KEYS)[number]>;

/**
 * Build the SDK client a transport sends through.
 * @param options - The transport options.
 * @returns The client.
 * @throws {MailkubeError} When no API key is set, from the option or `MAILKUBE_API_KEY`.
 */
export function createClient(options: MailkubeTransportOptions = {}): Mailkube {
  const set = OPTION_KEYS.filter((key) => options[key] !== undefined).map((key) => [
    key,
    options[key],
  ]);
  return new Mailkube({
    ...(Object.fromEntries(set) as MailkubeTransportOptions),
    userAgentSuffix: `nodemailer-mailkube-transport/${version}`,
  });
}
