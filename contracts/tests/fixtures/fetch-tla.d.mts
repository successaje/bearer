/** Types for fetch-tla.mjs, which names.test.ts imports for the pinned hashes. */
export type TlaFile = "tla_registrar.wasm" | "tla_registry.wasm" | "tla_extension.wasm" | "tla_recovery.wasm" | "tla_wallet.wasm";
export declare const TLA_CODE: Record<TlaFile, { account: string; hash: string; global?: boolean }>;
export declare function codeHash(code: Uint8Array): string;
