import type { VaultView } from "@bearervault/sdk";
import { CHAIN_TAGS } from "@bearervault/sdk";
import { Check } from "lucide-react";
import Link from "next/link";
import { CopyButton } from "@/components/ui/copy-button";
import { BEARER_CONTRACT, CODE_HASH, IS_SIMULATED, REPO_URL, SIGNER_CONTRACT, SITE_URL } from "@/lib/config";
import type { ContractFacts } from "@/lib/vault/contract-facts";
import { truncateMiddle } from "@/lib/vault/format";

function Row({ term, children }: { term: string; children: React.ReactNode }) {
  return (
    <>
      <dt className="text-fg-3">{term}</dt>
      <dd className="m-0 min-w-0">{children}</dd>
    </>
  );
}

export function TechnicalDetails({ vault, facts }: { vault: VaultView; facts?: ContractFacts }) {
  const hash = CODE_HASH.match(/.{1,4}/g) ?? [];
  const snippet = `import { contracts, chainAdapters } from "chainsig.js";

const mpc = new contracts.ChainSignatureContract({ networkId: "testnet", contractId: "${SIGNER_CONTRACT}" });
for (const [chain, path] of Object.entries(${JSON.stringify(vault.paths)})) {
  const key = await mpc.getDerivedPublicKey({ path, predecessor: "${BEARER_CONTRACT}", IsEd25519: chain === "sol" });
  console.log(chain, key); // compare with this vault's addresses
}`;
  return (
    <section className="overflow-hidden rounded-panel border border-line bg-surface">
      <h2 className="border-b border-line px-5 py-[18px] text-[16px] font-semibold tracking-[-0.01em]">Technical details</h2>
      <div className="px-5 pb-6 pt-5">
        <dl className="grid grid-cols-1 gap-x-6 gap-y-1 text-[13.5px] leading-relaxed sm:grid-cols-[minmax(140px,200px)_minmax(0,1fr)] sm:gap-y-3.5 [&_dd]:mb-3 sm:[&_dd]:mb-0">
          <Row term="Token">NEP-171 NFT, token {vault.token_id}</Row>
          <Row term="Contract">
            <span className="font-mono">{BEARER_CONTRACT}</span>
          </Row>
          <Row term="Code hash">
            {IS_SIMULATED ? (
              <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <span className="break-all font-mono">
                  {hash.slice(0, 3).join(" ")} … {hash.slice(-2).join(" ")}
                </span>
                <span className="inline-flex items-center gap-1 text-[12.5px] text-ok">
                  <Check aria-hidden className="size-3.5" strokeWidth={2.5} />
                  Matches the reproducible build
                </span>
              </span>
            ) : facts?.codeHash ? (
              <span className="flex flex-col gap-1">
                <span className="break-all font-mono">{facts.codeHash}</span>
                {facts.codeHash === CODE_HASH ? (
                  <span className="inline-flex items-center gap-1 text-[12.5px] text-ok">
                    <Check aria-hidden className="size-3.5" strokeWidth={2.5} />
                    Read from NEAR testnet: matches the reproducible build
                  </span>
                ) : (
                  <span className="text-[12.5px] text-fg-3">
                    Read from NEAR testnet. This isn&apos;t the published reproducible build, so it&apos;s a test deployment.
                  </span>
                )}
              </span>
            ) : (
              <span className="text-fg-3">Reading from NEAR testnet…</span>
            )}
          </Row>
          <Row term="MPC signer">
            <span className="font-mono">{SIGNER_CONTRACT}</span>
          </Row>
          <Row term="Derivation paths">
            <span className="flex flex-col gap-1 font-mono">
              {CHAIN_TAGS.map((c) => (
                <span key={c}>{vault.paths[c]}</span>
              ))}
            </span>
          </Row>
          <Row term="Derived keys">
            {vault.keys ? (
              <span className="flex flex-col gap-1 font-mono">
                {CHAIN_TAGS.map((c) => (
                  <span key={c} title={vault.keys?.[c]}>
                    {c}: {truncateMiddle(vault.keys?.[c] ?? "", 18, 6)}
                  </span>
                ))}
              </span>
            ) : (
              <span className="text-fg-3">Waiting for the signer</span>
            )}
          </Row>
          <Row term="Signatures requested">
            <span className="font-mono">{vault.signatures_requested}</span>
          </Row>
          <Row term="Threat model">
            {REPO_URL ? (
              <a href={`${REPO_URL}/blob/main/docs/THREAT_MODEL.md`} target="_blank" rel="noreferrer" className="font-mono text-accent hover:underline">
                docs/THREAT_MODEL.md
              </a>
            ) : (
              <Link href="/how#trust" className="text-accent hover:underline">
                What you&apos;re trusting
              </Link>
            )}
          </Row>
        </dl>

        {IS_SIMULATED ? null : <SealAnywhere tokenId={vault.token_id} />}

        <div className="mt-6">
          <div className="flex items-center justify-between">
            <p className="text-[13.5px] font-medium">
              Derive the addresses yourself{" "}
              {/* A simulated vault's keys are made up and it isn't on testnet, so send people to a real one. */}
              <a href={IS_SIMULATED ? "/derive" : `/derive?vault=${vault.token_id}`} className="ml-1 font-normal text-accent hover:underline">
                {IS_SIMULATED ? "or check a real testnet vault in your browser →" : "or in your browser →"}
              </a>
            </p>
            <CopyButton value={snippet} label="Copy the derivation snippet" size="sm" />
          </div>
          <pre className="mt-2 overflow-x-auto rounded-control border border-line bg-[#0b0b0f] p-4 font-mono text-[12px] leading-relaxed text-[#d4d4d8]">
            <code>{snippet}</code>
          </pre>
        </div>
      </div>
    </section>
  );
}

/**
 * The seal, portable: a live badge for a listing, a README or a prize page, and the same check as
 * JSON for an app or an agent (lib/seal, @bearervault/sdk/seal).
 */
function SealAnywhere({ tokenId }: { tokenId: string }) {
  const page = `${SITE_URL}/v/${tokenId}`;
  const badge = `${SITE_URL}/badge/${tokenId}.svg`;
  const api = `${SITE_URL}/api/seal/${tokenId}`;
  const markdown = `[![Bearer vault No. ${tokenId.padStart(4, "0")}: live seal](${badge})](${page})`;
  const rows: [string, string, string][] = [
    ["Markdown", markdown, "Copy the badge as Markdown"],
    ["HTML", `<a href="${page}"><img src="${badge}" alt="Bearer vault No. ${tokenId.padStart(4, "0")}: live seal" height="20"></a>`, "Copy the badge as HTML"],
    ["JSON", api, "Copy the seal check's URL"],
  ];
  return (
    <div className="mt-6">
      <p className="text-[13.5px] font-medium">Show this seal anywhere</p>
      <p className="mt-1 text-[13px] leading-relaxed text-fg-2">
        A badge that reads the seal live, for a listing, a README or a prize page, and the same check as JSON for an app or an agent. It
        never shows more than the chain does, and it turns red the moment the seal is broken.
      </p>
      {/* eslint-disable-next-line @next/next/no-img-element -- a live SVG from this site's own route */}
      <img src={`/badge/${tokenId}.svg`} alt={`Bearer vault No. ${tokenId.padStart(4, "0")}: live seal`} height={20} className="mt-3 h-5 w-auto" />
      <dl className="mt-3 flex flex-col gap-2 text-[12.5px]">
        {rows.map(([term, value, label]) => (
          <div key={term} className="flex min-w-0 items-center gap-2">
            <dt className="w-[72px] shrink-0 text-fg-3">{term}</dt>
            <dd className="m-0 min-w-0 flex-1 truncate font-mono text-fg-2" title={value}>
              {value}
            </dd>
            <CopyButton value={value} label={label} size="sm" />
          </div>
        ))}
      </dl>
    </div>
  );
}
