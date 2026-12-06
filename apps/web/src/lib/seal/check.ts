/**
 * The seal check as this site serves it, at /api/seal/<id> and /badge/<id>.svg: the SDK's
 * `checkSeal`, pointed at this deployment's contracts and endpoints. Server only.
 */
import { TESTNET_HOLDING_CONTRACTS, checkSeal, type HoldingContract, type SealCheck } from "@bearervault/sdk/seal";
import {
  BASE_RPC,
  BEARER_CONTRACT,
  ESPLORA_API,
  IS_SIMULATED,
  LEND_CONTRACT,
  MARKET_CONTRACT,
  NEAR_RPC,
  SCHEDULE_CONTRACT,
  SITE_URL,
  SOLANA_RPC,
  STANDING_CONTRACT,
  SWITCH_CONTRACT,
} from "@/lib/config";

const LABEL = Object.fromEntries(Object.values(TESTNET_HOLDING_CONTRACTS).map((h) => [h.kind, h.label])) as Record<HoldingContract["kind"], string>;

/** This deployment's holding contracts, whatever their account names. */
const HOLDING: Record<string, HoldingContract> = Object.fromEntries(
  (
    [
      [MARKET_CONTRACT, "market"],
      [LEND_CONTRACT, "lend"],
      [SCHEDULE_CONTRACT, "schedule"],
      [SWITCH_CONTRACT, "switch"],
      [STANDING_CONTRACT, "standing"],
    ] as const
  )
    .filter(([id]) => id)
    .map(([id, kind]) => [id as string, { kind, label: LABEL[kind] }]),
);

/** `null` in the simulated demo: its vaults live in a browser, not on a chain anyone can check. */
export function siteSealCheck(id: string, { contents = true }: { contents?: boolean } = {}): Promise<SealCheck> | null {
  if (IS_SIMULATED) return null;
  return checkSeal(id, {
    contractId: BEARER_CONTRACT,
    endpoints: { near: NEAR_RPC, esplora: ESPLORA_API, evm: BASE_RPC, solana: SOLANA_RPC },
    holdingContracts: HOLDING,
    siteUrl: SITE_URL,
    contents,
  });
}
