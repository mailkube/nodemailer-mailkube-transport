/**
 * Cancellation of one send through `mail.data.signal`, under Nodemailer's transport contract.
 *
 * The transport declares `supportsAbortSignal`, so Nodemailer stops watching the signal once it
 * calls `send()` and the transport owns the abort from there: the listener is registered before
 * `send()` returns, a signal already aborted settles at once, and the listener is removed when the
 * send settles, whichever way: by itself on abort (`once`), by `dispose()` otherwise.
 */

/** A registered abort listener. */
export interface AbortWatch {
  /** Remove the listener. Safe to call more than once. */
  dispose(): void;
}

/** The watch of a send with nothing left to remove: no signal, or one that had already aborted. */
const NOTHING_TO_REMOVE: AbortWatch = {
  dispose: () => undefined,
};

/**
 * The error Nodemailer reports for a cancelled send: its own `createAbortError`, which it does not
 * export.
 * @param signal - The aborted signal.
 * @returns An error named `AbortError`, code `EABORT`, with the signal's reason as its `cause`.
 */
export function abortError(signal: AbortSignal): Error {
  const error = new Error("Message sending aborted", { cause: signal.reason }) as Error & {
    code: string;
  };
  error.name = "AbortError";
  error.code = "EABORT";
  return error;
}

/**
 * Call `onAbort` once when the signal aborts, or at once when it already has.
 * @param signal - The send's signal, if any.
 * @param onAbort - Called with the abort error.
 * @returns The watch, to dispose of when the send settles.
 */
export function watchAbort(
  signal: AbortSignal | undefined,
  onAbort: (error: Error) => void,
): AbortWatch {
  if (!signal) {
    return NOTHING_TO_REMOVE;
  }
  const listener = (): void => {
    onAbort(abortError(signal));
  };
  if (signal.aborted) {
    listener();
    return NOTHING_TO_REMOVE;
  }
  signal.addEventListener("abort", listener, { once: true });
  return {
    dispose: () => {
      signal.removeEventListener("abort", listener);
    },
  };
}
