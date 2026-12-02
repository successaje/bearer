import type { ChainObservation, VaultView } from "@bearer/sdk";
import { LEND_CONTRACT, MARKET_CONTRACT, SCHEDULE_CONTRACT, STANDING_CONTRACT, SWITCH_CONTRACT } from "@/lib/config";
import { toUsd } from "@/lib/vault/format";
import type { Contents } from "./rosette";

/**
 * What the card draws from a vault: its rosette's seed, what's inside, and which contract holds it.
 * Shared by the web card and the token's SVG, so a wallet and the site show the same picture.
 */

/** The vault's derived keys when known (nobody picks them), else its number. */
export function cardSeed(vault: Pick<VaultView, "keys" | "token_id">) {
  return vault.keys ? `${vault.keys.btc}|${vault.keys.evm}|${vault.keys.sol}` : `vault:${vault.token_id}`;
}

/** USD per chain, confirmed only; `null` until the addresses have been read. */
export function contentsOf(observations: ChainObservation[] | undefined): Contents {
  if (!observations) return null;
  return Object.fromEntries(observations.map((o) => [o.chain, toUsd(o.chain, o.confirmed)]));
}

export type Escrow = "market" | "lend" | "schedule" | "switch" | "standing";

/** The paper band wrapped round a vault that one of Bearer's contracts holds. */
export const ESCROW_BAND: Record<Escrow, string> = {
  market: "Held by the market",
  lend: "Pledged for a loan",
  schedule: "Scheduled gift",
  switch: "In a switch",
  standing: "Standing payments",
};

/** Which of Bearer's contracts holds the vault, if one does. */
export function escrowOf(ownerId: string | null | undefined): Escrow | null {
  if (!ownerId) return null;
  const by: [string | null, Escrow][] = [
    [MARKET_CONTRACT, "market"],
    [LEND_CONTRACT, "lend"],
    [SCHEDULE_CONTRACT, "schedule"],
    [SWITCH_CONTRACT, "switch"],
    [STANDING_CONTRACT, "standing"],
  ];
  return by.find(([id]) => id === ownerId)?.[1] ?? null;
}
