import type { BearerClient } from "@bearervault/sdk";
import { BASE_RPC, BEARER_CONTRACT, ESPLORA_API, LEND_CONTRACT, MARKET_CONTRACT, NEAR_RPC, NETWORK, SCHEDULE_CONTRACT, SOLANA_RPC, STANDING_CONTRACT, SWITCH_CONTRACT, NAMES_CONTRACT, TLA_REGISTRY, TLA_ROOT, EARN_CONTRACT } from "@/lib/config";

let client: BearerClient | null = null;

export async function getVaultClient(): Promise<BearerClient> {
  if (client) return client;
  if (NETWORK === "mock") {
    const { MockBearerClient } = await import("./mock-client");
    client = new MockBearerClient();
  } else {
    // The live adapter: public RPCs for reads, the near-connect wallet for writes.
    const [{ TestnetBearerClient }, { appWallet }, { RECORDED_ATTACKS }] = await Promise.all([
      import("@bearervault/sdk"),
      import("./wallet-bridge"),
      import("./recorded-attacks"),
    ]);
    client = new TestnetBearerClient({
      contractId: BEARER_CONTRACT,
      marketId: MARKET_CONTRACT,
      scheduleId: SCHEDULE_CONTRACT,
      lendId: LEND_CONTRACT,
      switchId: SWITCH_CONTRACT,
      standingId: STANDING_CONTRACT,
      namesId: NAMES_CONTRACT,
      tlaId: TLA_ROOT,
      tlaRegistryId: TLA_REGISTRY,
      earnId: EARN_CONTRACT,
      recordedAttacks: RECORDED_ATTACKS,
      wallet: appWallet,
      endpoints: { near: NEAR_RPC, esplora: ESPLORA_API, evm: BASE_RPC, solana: SOLANA_RPC },
    });
  }
  return client;
}
