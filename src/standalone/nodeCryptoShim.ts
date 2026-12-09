/**
 * Lightweight browser Web Crypto compatibility shim replacing `node:crypto`
 * when bundling domain engines into a standalone single-file HTML build.
 */
export function randomUUID(): string {
  return globalThis.crypto.randomUUID();
}

export default {
  randomUUID,
};
