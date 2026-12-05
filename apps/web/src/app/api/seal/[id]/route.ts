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
    "cache-control": "public, max-age=30, s-maxage=30, stale-while-revalidate=60",
    "access-control-allow-origin": "*",
  };
  const check = await siteSealCheck(id, { contents });
  if (!check) return Response.json({ error: "This deployment runs the simulated demo: its vaults aren't on a chain." }, { status: 404, headers });
  return Response.json(check, { status: check.exists === false ? 404 : 200, headers });
}
