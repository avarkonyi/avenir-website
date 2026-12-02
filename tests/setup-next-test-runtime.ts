import { AsyncLocalStorage } from "node:async_hooks";

// Next installs this before loading its cache modules in the server runtime.
const runtime = globalThis as typeof globalThis & {
  AsyncLocalStorage?: typeof AsyncLocalStorage;
};
runtime.AsyncLocalStorage ??= AsyncLocalStorage;
