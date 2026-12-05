import { loadVault } from "@/lib/nft/load";
import { FanArt, VaultCard, previewImage } from "./preview";

/**
 * A preview for one of a vault's own pages (pay, certificate, hand-over, holders): the words for that
 * page, and the vault's card as it is now, read live. A vault that doesn't exist gets the
 * illustrative cards instead, and words that don't name it.
 */
export async function vaultPreview(id: string, o: { kicker: string; title: (no: string) => string; subtitle: string; missing: string }) {
  const vault = await loadVault(id);
  // A no-break space, so a line never ends between "No." and the number.
  const no = `No.\u00a0${id.padStart(4, "0")}`;
  return previewImage({
    kicker: o.kicker,
    title: vault ? o.title(no) : o.missing,
    subtitle: o.subtitle,
    art: vault ? <VaultCard vault={vault} /> : <FanArt />,
  });
}
