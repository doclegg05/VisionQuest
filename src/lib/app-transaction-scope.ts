import { AsyncLocalStorage } from "node:async_hooks";

/**
 * Marks the async work inside an app-client transaction callback, so the RLS
 * wrapper in src/lib/db.ts can tell that a query on the global `prisma` was
 * issued while a transaction was open. Such a query runs on another pooled
 * connection, outside the transaction: it does not roll back with it, and it
 * can wait for a connection the transaction itself is holding.
 *
 * The scope closes when the callback settles. Work the callback started and
 * left running (a fire-and-forget promise) inherits the store, and must not
 * be refused after the transaction has ended, so the flag is read at query
 * time rather than at scope entry.
 */
interface AppTransactionScope {
  open: boolean;
}

const storage = new AsyncLocalStorage<AppTransactionScope>();

export async function runInAppTransactionScope<T>(fn: () => Promise<T>): Promise<T> {
  const scope: AppTransactionScope = { open: true };
  try {
    return await storage.run(scope, fn);
  } finally {
    scope.open = false;
  }
}

export function isInsideAppTransaction(): boolean {
  return storage.getStore()?.open === true;
}
