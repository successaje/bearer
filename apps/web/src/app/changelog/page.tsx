import { ArrowUpRight } from "lucide-react";
import type { Metadata } from "next";
import { Eyebrow } from "@/components/ui/primitives";
import { CHANGELOG, changelogDate, type Area } from "@/lib/changelog";
import { REPO_URL } from "@/lib/config";
import { pageMeta } from "@/lib/meta";

export const metadata: Metadata = pageMeta({
  title: "Changelog",
  description: "What's new in Bearer, newest first: each change, the day it shipped, and the commits behind it.",
  path: "/changelog",
});

const AREA_STYLE: Record<Area, string> = {
  Mainnet: "border-accent/40 text-accent",
  Agents: "border-line text-fg-2",
  Security: "border-line text-fg-2",
  Site: "border-line text-fg-2",
  Contracts: "border-line text-fg-2",
  Developers: "border-line text-fg-2",
};

export default function ChangelogPage() {
  const first = CHANGELOG[CHANGELOG.length - 1];
  return (
    <div className="mx-auto max-w-[1000px] px-5 pb-24 pt-14 md:px-8 md:pt-20">
      <div className="max-w-[760px]">
        <Eyebrow>Changelog</Eyebrow>
        <h1 className="text-balance mt-3 text-[clamp(38px,5.4vw,60px)] font-semibold leading-[1.0] tracking-[-0.045em]">
          What&apos;s new in Bearer.
        </h1>
        <p className="text-pretty mt-5 text-[17px] leading-relaxed text-fg-2">
          Every day something shipped since the first sealed vault on {changelogDate(first.date)}, newest first, with the commits
          behind it{REPO_URL ? " so you can read the change itself" : ""}.
        </p>
      </div>

      <ol className="mt-14 border-l border-line">
        {CHANGELOG.map((e) => (
          <li key={e.date} id={e.date} className="relative scroll-mt-24 pb-12 pl-6 last:pb-0 md:pl-10">
            <span aria-hidden className="absolute -left-[5px] top-[7px] size-[9px] rounded-full border border-line bg-surface" />
            <div className="md:grid md:grid-cols-[150px_1fr] md:gap-8">
              <p className="font-mono text-[12.5px] text-fg-3">
                <a href={`#${e.date}`} className="hover:text-fg-2">
                  <time dateTime={e.date}>{changelogDate(e.date)}</time>
                </a>
              </p>
              <div className="mt-2 md:mt-0">
                <h2 className="text-balance text-[21px] font-semibold leading-snug tracking-[-0.02em]">{e.title}</h2>
                <ul className="mt-2 flex flex-wrap gap-1.5" aria-label="Areas">
                  {e.areas.map((a) => (
                    <li key={a} className={`rounded-full border px-2 py-0.5 font-mono text-[10.5px] uppercase tracking-[0.1em] ${AREA_STYLE[a]}`}>
                      {a}
                    </li>
                  ))}
                </ul>
                <ul className="mt-4 space-y-2.5 text-[15px] leading-relaxed text-fg-2">
                  {e.items.map((item) => (
                    <li key={item} className="text-pretty pl-4 [text-indent:-1rem] before:mr-2 before:text-fg-3 before:content-['–']">
                      {item}
                    </li>
                  ))}
                </ul>
                {e.note && <p className="mt-3 text-[13.5px] text-fg-3">{e.note}</p>}
                <p className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-[12px] text-fg-3">
                  <span className="sr-only">Commits:</span>
                  {e.commits.map((c) =>
                    REPO_URL ? (
                      <a key={c} href={`${REPO_URL}/commit/${c}`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-0.5 hover:text-accent">
                        {c}
                        <ArrowUpRight aria-hidden className="size-3" />
                      </a>
                    ) : (
                      <span key={c}>{c}</span>
                    ),
                  )}
                </p>
              </div>
            </div>
          </li>
        ))}
      </ol>
    </div>
  );
}
