import { siteSealCheck } from "@/lib/seal/check";

/**
 * GET /api/seal/46: the seal check for vault No. 0046 as JSON, for apps that don't use the SDK.
 * Public facts only, from public endpoints, so anyone may call it from anywhere. `?contents=0`
 * skips the three balance reads. Cached for 30 seconds.
 */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const contents = new URL(req.url).searchParams.get("contents") !== "0";
  const headers = {
    // Short: during an nft_transfer_call the receiver shows as holder for a block or two even if the
    // vault then goes back (internal audit A1), so a stale answer must not outlive that by much.
    "cache-control": "public, max-age=5, s-maxage=5",
    "access-control-allow-origin": "*",
  };
  const check = await siteSealCheck(id, { contents });
  if (!check) return Response.json({ error: "This deployment runs the simulated demo: its vaults aren't on a chain." }, { status: 404, headers });
  return Response.json(check, { status: check.exists === false ? 404 : 200, headers });
}
