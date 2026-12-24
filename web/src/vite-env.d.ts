/// <reference types="vite/client" />

declare module "*?worker" {
  const workerConstructor: new () => Worker;
  export default workerConstructor;
}

declare const __BUILD_INFO__: { version: string; builtAt: string; commit: string };
