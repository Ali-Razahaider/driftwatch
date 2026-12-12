# Marketing

Method: one-page-marketing, storybrand-messaging, made-to-stick, contagious (STEPPS), scorecard-marketing, influence-psychology, predictable-revenue.

## One-page plan
| Before | During | After |
|---|---|---|
| Target: engineers shipping LLM features (Python/TS, GitHub) | Lead capture: the scan itself (a scorecard: grade + findings) | Deliver: patch that applies; agent explains |
| Message: "Your LLM call is a dependency. Nothing checks it." | Nurture: watch → alert when a vendor change hits your repo | Delight: "caught before it shipped" moments |
| Media: Hacker News, r/LocalLLaMA-style communities, X, dev.to; proof posts ("we scanned 40 AI repos") | Convert: CI check / Team | Referral: shareable report + grade; README badge |

## STEPPS
- Social currency: "my repo is clean" grade; finding a bug in a famous repo.
- Triggers: every vendor deprecation announcement is a reminder to scan.
- Emotion: fear of the 2am 400 → relief of a ready patch.
- Public: report links, badges, PR comments.
- Practical value: the patch; the precise vendor rule with a date.
- Stories: Google's CLI on a retired Gemini model; OpenClaw's 100% failure from one renamed parameter.

## Outbound (Cold Calling 2.0, adapted ethically)
Proof-led outreach to maintainers of affected OSS repos: an issue or PR with the exact line, the vendor quote and the fix —
useful even if they never sign up. Never automated spam; one human-reviewed contribution per repo.

## Influence (honest only)
Authority = vendor quotes and links. Social proof = real numbers from our scans only. No invented scarcity or testimonials.
