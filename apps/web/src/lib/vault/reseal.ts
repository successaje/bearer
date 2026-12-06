/**
 * Reseal, on the site: an opened vault's coins moved into a new sealed vault (SDK: testnet/reseal.ts).
 * The old vault stays opened; nothing here calls it resealed.
 *
 * Nothing is kept in the browser. A reseal in flight is read back from the chain: its legs are
 * withdrawals on the old vault, and the new vault is the one of the holder's whose addresses they
 * pay. A new vault made for it is named after the old one, so the link reads from both sides.
 */
import type { VaultView, Withdrawal } from "@bearervault/sdk";
import { vaultNumber } from "./format";

/** The name a vault made for a reseal gets: "From No. 0006". */
export const resealName = (fromId: string) => `From ${vaultNumber(fromId)}`;

/** Where a withdrawal pays. */
export const withdrawalTo = (w: Withdrawal) => (w.params.chain === "btc" ? w.params.to_address : w.params.to);

const same = (a: string, b: string | null) => !!b && (a.startsWith("0x") ? a.toLowerCase() === b.toLowerCase() : a === b);

/**
 * The newest vault among `held` that `from`'s withdrawals paid into, and those withdrawals: a
 * reseal, read from the chain. Null if none of them went to a vault this holder has.
 */
export function findReseal(from: VaultView, withdrawals: Withdrawal[], held: VaultView[]): { target: VaultView; legs: Withdrawal[] } | null {
  const newestFirst = held.filter((v) => v.token_id !== from.token_id).sort((a, b) => Number(BigInt(b.token_id) - BigInt(a.token_id)));
  for (const target of newestFirst) {
    const legs = withdrawals.filter((w) => {
      const to = withdrawalTo(w);
      return same(to, target.btc_address) || same(to, target.evm_address) || same(to, target.sol_address);
    });
    if (legs.length) return { target, legs };
  }
  return null;
}
