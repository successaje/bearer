/**
 * A small in-memory limit for the routes that spend Bearer's credits on requests it can't read (the
 * encrypted relay) or forward to NVIDIA. Per server instance, so it's a brake, not a guarantee.
 */
export function rateLimit(perVisitor: number, perInstance: number, windowMs = 10 * 60_000) {
  const visitors = new Map<string, number[]>();
  let all: number[] = [];
  return (request: Request): boolean => {
    const now = Date.now();
    const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || request.headers.get("x-real-ip") || "unknown";
    all = all.filter((t) => now - t < windowMs);
    const mine = (visitors.get(ip) ?? []).filter((t) => now - t < windowMs);
    if (mine.length >= perVisitor || all.length >= perInstance) return false;
    mine.push(now);
    all.push(now);
    visitors.set(ip, mine);
    if (visitors.size > 5_000) visitors.clear();
    return true;
  };
}
