import { sealBadge } from "@/lib/seal/badge";
import { siteSealCheck } from "@/lib/seal/check";

/**
 * GET /badge/46.svg: a live seal badge for vault No. 0046, to embed anywhere. It reads the chain
 * (the seal and the contract's lock, not the balances) and is cached for 30 seconds.
 */
export async function GET(_req: Request, { params }: { params: Promise<{ file: string }> }) {
  const { file } = await params;
  const id = file.replace(/\.svg$/, "");
  const check = await siteSealCheck(id, { contents: false });
  return new Response(sealBadge(check, id), {
    headers: {
      "content-type": "image/svg+xml; charset=utf-8",
      "cache-control": "public, max-age=30, s-maxage=30, stale-while-revalidate=60",
      "access-control-allow-origin": "*",
    },
  });
}
