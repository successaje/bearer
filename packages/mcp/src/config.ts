/**
 * The server's settings, read once at start. A setting that can't work stops the server there, with
 * the reason on stderr, rather than failing on an agent's first call.
 */
import { NETWORKS, type Network } from "@bearervault/sdk";

export interface ServerConfig {
  /** `testnet` unless BEARER_NETWORK says `mainnet`. */
  network: Network;
  /** BEARER_CONTRACT, or the network's own: `bearer.testnet` or `bearervault.near`. */
  contractId: string;
  /** BEARER_NEAR_RPC, in place of the network's public NEAR RPC. */
  endpoints?: { near: string };
}

export function configFromEnv(env: NodeJS.ProcessEnv): ServerConfig {
  const raw = (env.BEARER_NETWORK ?? "").trim().toLowerCase() || "testnet";
  if (raw !== "testnet" && raw !== "mainnet") throw new Error(`BEARER_NETWORK must be testnet or mainnet, not "${raw.slice(0, 40)}".`);
  const network: Network = raw;
  // The tools that send exist for testnet accounts only. Refusing here, rather than quietly turning
  // them off, means nobody believes they're acting on mainnet when they aren't.
  if (network === "mainnet" && env.BEARER_ACCOUNT_ID?.trim()) {
    throw new Error(
      "The tools that send are testnet only. To check mainnet vaults, unset BEARER_ACCOUNT_ID; to act for a testnet account, set BEARER_NETWORK=testnet.",
    );
  }
  const near = env.BEARER_NEAR_RPC?.trim();
  return { network, contractId: env.BEARER_CONTRACT?.trim() || NETWORKS[network].contractId, endpoints: near ? { near } : undefined };
}
