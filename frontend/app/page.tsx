"use client";

import { FuseHero } from "@/components/FuseHero";
import { RepoInput } from "@/components/RepoInput";

export default function Landing() {
  return (
    <>
      <section className="mx-auto max-w-4xl px-4 pt-16 text-center sm:px-6 sm:pt-24">
        <h1 className="display mx-auto text-[3rem] font-semibold text-balance sm:text-[4.8rem]">Find the time bombs in your code.</h1>
        <p className="mx-auto mt-6 max-w-xl text-[17px] leading-relaxed text-ink-2 sm:text-lg">
          Paste a GitHub repo. Defuse finds the AI models, runtimes and dependencies that are about to break or get you hacked, and its agent shows you how to
          fix each one.
        </p>
        <div className="mx-auto mt-9 max-w-xl text-left">
          <RepoInput autoFocus />
        </div>
      </section>

      <section className="mx-auto mt-16 max-w-5xl px-3 sm:px-6">
        <FuseHero />
        <ul className="mt-8 flex flex-wrap justify-center gap-x-8 gap-y-2 text-sm text-ink-2">
          <li>Retired AI models</li>
          <li>Runtimes past end of life</li>
          <li>Deprecated CI actions</li>
          <li>Exploited dependencies</li>
        </ul>
      </section>
    </>
  );
}
