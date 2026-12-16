import { ArrowRight, ArrowUpRight } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import { CopyButton } from "@/components/ui/copy-button";
import { Eyebrow } from "@/components/ui/primitives";
import { AGENT_TOOLS, INSTALLS, TOOL_GROUPS } from "@/lib/agents";
import { REPO_URL, SITE_URL } from "@/lib/config";
import { pageMeta } from "@/lib/meta";

export const metadata: Metadata = pageMeta({
  title: "For agents",
  description: "Bearer's MCP server: an AI agent checks a vault before it accepts one, finds vaults for sale on mainnet, and hands vaults over on testnet.",
  path: "/agents",
  previewTitle: "Money an agent can check",
});

const SEAL_API = `${SITE_URL}/api/seal/46`;
const SDK_SNIPPET = `import { checkSeal } from "@bearervault/sdk/seal";

const c = await checkSeal("46");
if (c.verdict !== "pass") throw new Error(c.summary);`;

export default function AgentsPage() {
  return (
    <div className="mx-auto max-w-[1100px] px-5 pb-24 pt-14 md:px-8 md:pt-20">
      <div className="max-w-[780px]">
        <Eyebrow>For agents</Eyebrow>
        <h1 className="text-balance mt-3 text-[clamp(38px,5.4vw,60px)] font-semibold leading-[1.0] tracking-[-0.045em]">
          Money an agent can check <span className="text-fg-3">before it takes it.</span>
        </h1>
        <p className="text-pretty mt-5 text-[17px] leading-relaxed text-fg-2">
          When one agent pays another with a Bearer vault, the receiver doesn&apos;t have to trust the sender. One tool call reads the
          chain: is it sealed, and how many withdrawal signatures were ever requested for it. Sealed with 0 means nobody who held it
          before can take its coins out.
        </p>
      </div>

      <Section id="install" title="Add it to your agent" sub="An MCP server, run with npx. Needs Node 20 or later. In the MCP Registry as io.github.successaje/bearer.">
        <ul className="flex flex-col gap-3">
          {INSTALLS.map((r) => (
            <li key={r.cmd} className="rounded-panel border border-line bg-surface p-4">
              <p className="text-[13.5px] text-fg-2">{r.label}</p>
              <div className="mt-2.5 flex items-center gap-2 rounded-[10px] border border-line bg-bg px-3 py-2">
                <code className="min-w-0 flex-1 truncate font-mono text-[12.5px]">{r.cmd}</code>
                <CopyButton value={r.cmd} label="Copy command" size="sm" />
              </div>
            </li>
          ))}
        </ul>
        <p className="mt-3 text-[13.5px] text-fg-3">
          Other clients take the same command in their JSON config: <span className="font-mono">npx -y @bearervault/mcp</span>.
        </p>
      </Section>

      <Section id="tools" title="Seven tools" sub="Four read public data only. Three act, and only for a testnet account you give the server.">
        <div className="grid gap-4 lg:grid-cols-3">
          {TOOL_GROUPS.map((g) => (
            <div key={g.id} className="flex flex-col rounded-panel border border-line bg-surface p-5">
              <h3 className="text-[16px] font-semibold tracking-[-0.01em]">{g.title}</h3>
              <p className="mt-1 text-[13px] leading-relaxed text-fg-3">{g.when}</p>
              <ul className="mt-4 flex flex-col gap-4">
                {AGENT_TOOLS.filter((t) => t.group === g.id).map((t) => (
                  <li key={t.name}>
                    <p className="font-mono text-[13px] text-accent">{t.name}</p>
                    <p className="mt-1 text-[14px] leading-relaxed text-fg-2">{t.what}</p>
                  </li>
                ))}
              </ul>
              {g.note && <p className="mt-auto pt-4 text-[12.5px] text-fg-3">{g.note}</p>}
            </div>
          ))}
        </div>
      </Section>

      <Section id="rules" title="What it won't do" sub="Written into the server, not left to the agent's judgement.">
        <ul className="grid gap-3 md:grid-cols-2">
          {[
            "Move anything on mainnet. With BEARER_NETWORK=mainnet it refuses to start if it's also given an account to act for.",
            "Buy or sell. It finds and checks offers; a person signs the purchase at the vault's page, in their own wallet, up to 10 USDC per offer before the independent audit.",
            "Hand over an opened vault, or one its account doesn't hold. It checks first, and refuses before signing.",
            "Tell anyone to send Bitcoin to a mainnet vault. Bitcoin isn't supported on mainnet yet, and the server says so in every mainnet check.",
          ].map((t) => (
            <li key={t} className="text-pretty rounded-panel border border-line bg-surface p-4 text-[14.5px] leading-relaxed text-fg-2">
              {t}
            </li>
          ))}
        </ul>
      </Section>

      <Section id="without-mcp" title="Without MCP" sub="The same check, from code or from anywhere that can fetch a URL.">
        <div className="grid gap-4 lg:grid-cols-2">
          <div className="rounded-panel border border-line bg-surface p-5">
            <p className="text-[14.5px] font-semibold">The SDK</p>
            <div className="mt-3 flex items-center gap-2 rounded-[10px] border border-line bg-bg px-3 py-2">
              <code className="min-w-0 flex-1 truncate font-mono text-[12.5px]">npm i @bearervault/sdk</code>
              <CopyButton value="npm i @bearervault/sdk" label="Copy command" size="sm" />
            </div>
            <pre className="mt-3 overflow-x-auto rounded-[10px] border border-line bg-bg p-3 font-mono text-[12.5px] leading-relaxed">{SDK_SNIPPET}</pre>
          </div>
          <div className="rounded-panel border border-line bg-surface p-5">
            <p className="text-[14.5px] font-semibold">A JSON endpoint</p>
            <p className="mt-1 text-[13.5px] leading-relaxed text-fg-2">Public facts from public endpoints, for any app or agent. Testnet vault No. 46:</p>
            <div className="mt-3 flex items-center gap-2 rounded-[10px] border border-line bg-bg px-3 py-2">
              <code className="min-w-0 flex-1 truncate font-mono text-[12.5px]">{SEAL_API}</code>
              <CopyButton value={SEAL_API} label="Copy URL" size="sm" />
            </div>
            <a href="/api/seal/46" target="_blank" rel="noreferrer" className="mt-3 inline-flex items-center gap-1 text-[13.5px] font-medium text-accent hover:underline">
              Open it <ArrowUpRight aria-hidden className="size-3.5" />
            </a>
          </div>
        </div>
      </Section>

      <div className="mt-16 flex flex-wrap gap-x-6 gap-y-3 text-[15px] font-medium">
        <a href="https://www.npmjs.com/package/@bearervault/mcp" target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-accent hover:underline">
          @bearervault/mcp on npm <ArrowUpRight aria-hidden className="size-4" />
        </a>
        {REPO_URL && (
          <a href={`${REPO_URL}/tree/main/packages/mcp`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-accent hover:underline">
            The server&apos;s source <ArrowUpRight aria-hidden className="size-4" />
          </a>
        )}
        <Link href="/mainnet" className="inline-flex items-center gap-1.5 text-accent hover:underline">
          Vaults on mainnet <ArrowRight aria-hidden className="size-4" />
        </Link>
      </div>
    </div>
  );
}

function Section({ id, title, sub, children }: { id: string; title: string; sub: string; children: ReactNode }) {
  return (
    <section id={id} aria-labelledby={`${id}-title`} className="mt-16 scroll-mt-24 md:mt-20">
      <div className="mb-5 max-w-[760px]">
        <h2 id={`${id}-title`} className="text-balance text-[clamp(24px,2.8vw,32px)] font-semibold leading-[1.1] tracking-[-0.03em]">
          {title}
        </h2>
        <p className="mt-2 text-[15px] leading-relaxed text-fg-2">{sub}</p>
      </div>
      {children}
    </section>
  );
}
