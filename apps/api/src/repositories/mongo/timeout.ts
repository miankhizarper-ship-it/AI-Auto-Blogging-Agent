import { StorageError } from '../../lib/errors';

export const MONGODB_CONNECT_TIMEOUT_MS = 5_000;
export const MONGODB_OPERATION_TIMEOUT_MS = 8_000;

export const MONGODB_CONNECTION_TIMEOUT_MESSAGE =
  'MongoDB connection timed out. Check MONGODB_URI, the Hyperdrive binding, and network connectivity.';
export const MONGODB_OPERATION_TIMEOUT_MESSAGE =
  'MongoDB operation timed out. Please try again.';
export const MONGODB_DATA_API_TIMEOUT_MESSAGE =
  'MongoDB Atlas Data API timed out. Please try again.';

/**
 * Bound both the caller-visible wait and the underlying operation. The signal
 * is passed to fetch/MongoDB so aborting the deadline also closes hung I/O
 * where the driver supports cancellation.
 *
 * A parent signal lets an outer query deadline cancel a nested connection
 * wait. Late rejections are observed by Promise.race, so an operation that
 * ignores cancellation cannot cause an unhandled rejection after the timeout.
 */
export async function withMongoTimeout<T>(
  operation: (signal: AbortSignal) => Promise<T>,
  timeoutMs: number,
  message: string,
  parentSignal?: AbortSignal,
): Promise<T> {
  const controller = new AbortController();
  let deadlineError: StorageError | undefined;
  let rejectDeadline: (error: StorageError) => void = () => undefined;
  const deadline = new Promise<never>((_, reject) => {
    rejectDeadline = reject;
  });

  const abortAtDeadline = () => {
    if (deadlineError) return;
    deadlineError = new StorageError(message);
    controller.abort(deadlineError);
    rejectDeadline(deadlineError);
  };
  const onParentAbort = () => abortAtDeadline();
  if (parentSignal?.aborted) onParentAbort();
  else parentSignal?.addEventListener('abort', onParentAbort, { once: true });

  const timer = setTimeout(abortAtDeadline, timeoutMs);
  try {
    const pending = Promise.resolve().then(() => {
      if (deadlineError) throw deadlineError;
      return operation(controller.signal);
    });
    return await Promise.race([pending, deadline]);
  } catch (error) {
    if (deadlineError) throw deadlineError;
    // Cancel driver work after an ordinary failure as well, without replacing
    // the safe error that the caller should receive.
    controller.abort();
    throw error;
  } finally {
    clearTimeout(timer);
    parentSignal?.removeEventListener('abort', onParentAbort);
  }
}
