# Launch posts

## LinkedIn

Every system is built on promises: a model that answers, a runtime that gets patched, a library nobody attacks.

Some of them expire.

This year I counted 813 GitHub issues from code sending max_tokens to models that now reject it. Another 739 came from code calling Claude models that had been retired. On the security side, 29% of exploited bugs in 2025 were attacked on or before the day they were published. On a big team, nobody is watching all of it.

So for the Olostep hackathon I built Driftwatch: continuous monitoring for engineering and security teams. Six AI agents watch what your repos depend on:

→ Herald reads vendor retirement pages and changelogs daily through Olostep, and keeps a rule only while the vendor's own quote is still on the page
→ Scout maps every LLM call, model, runtime and package
→ Warden catches what will break: retired models, parameters a model rejects or silently ignores, end-of-life runtimes
→ Tracer finds what attackers can reach: CISA's exploited list, EPSS, and whether your code calls the vulnerable function
→ Marshal ranks it and re-checks monitored repos within the hour of a new exploit
→ Mender explains each finding with your code open and writes a patch that applies cleanly

I tested it on repos that actually had these bugs. It found the problem in 16 of 21, and it raised just one production finding across 8 healthy repos (that one was real too).

Stack: FastAPI, Celery, Postgres, Redis, Next.js, a Gemini model chain, and Olostep for every page it reads.

Demo video below. Feedback very welcome, especially from teams that have been bitten by a model retirement.

#AI #DevSecOps #LLM

---

## X

**Single post**

Your LLM calls are dependencies. Nothing checks them.

I built Driftwatch for the @olostep hackathon: six AI agents watch your repos for retired models, rejected parameters, end-of-life runtimes and exploited CVEs, and tell you at the exact line before it breaks.

Demo ↓

**Thread (optional)**

1/ Your LLM calls are dependencies. Nothing checks them.

813 GitHub issues this year: code sending max_tokens to models that now return 400. 739 more: code calling retired Claude models.

So I built Driftwatch. Demo ↓

2/ Six agents, one job each:
Herald reads vendor notices (via @olostep)
Scout maps your stack
Warden catches what will break
Tracer finds what attackers can reach
Marshal ranks + alerts within the hour
Mender writes the patch

3/ Tested on real repos: it caught the bug in 16 of 21 that had it, with 1 production finding across 8 healthy ones.

Every finding links to the vendor's own words.
