# Hybrid execution and cost controls

Use the human’s existing Google AI Pro access in Antigravity as available. Do not infer a Gemini API key, entitlement, provider quota or spending permission from that subscription. Do not extract browser credentials or automate the consumer UI for application inference. Review the current Google references before enabling an adapter. The final app must work in a limited local mode when no API is available.

| Workload | First choice | If absent |
|---|---|---|
| Math, retrieval, state, geometry | Local code and indexed sources | Manual referenced ruling |
| Dialogue, planning, exceptions | Benchmarked local model or approved premium API | Antigravity play route or explicitly limited demo |
| Compression and tags | Local small model | Deterministic extractive recap |
| Camera | Local worker or browser | Human reports physical faces |
| Speech recognition | Local engine | Type |
| Narration and music | Local voices and licensed library | Captions and silence |
| Artwork | Cached assets, then capable local service | Neutral token or placeholder |

The play conversation itself is processed by the selected Antigravity environment. App-local settings cannot change that service’s processing. Avoid opening sensitive files there unless comfortable with the environment.

## Capability check

Run tools/probe.py on the host and retain only a local report. Unknown VRAM remains unknown. Measure browser canvas rendering, same-device camera and mic, model memory peak, first-token delay, sustained response quality, transcription latency and voice synthesis speed. Benchmark without sending campaign data. Keep the UI and local DB responsive. Probe an already installed model first. Do not assume a GPU or download a large model silently.

Upgrade roles based on measured results using identical prompts for a disputed rule, two distinct voices, a deliberately missing fact and a hidden-clue canary. Check role compliance, hallucinations, schema validity, speed and cost. A premium provider is eligible only after identical privacy and quality checks.

## Cost gate

The default external app allowance is zero additional cents per day and month. No automatic provider enrollment. A user can authorize specific services, data categories and limits. Keep API secrets outside version control and outside the browser. Record project, entitlement verification date, billing tier, region, data policies and price source. Verify no-billing behavior explicitly even for a free tier.

Estimate an upper bound including context, output, reasoning where charged, audio duration, image count and retries. Use integer microcurrency units and round reservations upward. Atomically reserve against both ceilings before dispatch. Unknown price, unknown upper bound or expired verification blocks paid work. On a known response settle actual cost. On timeout keep a pending reservation until reconciled. Deduplicate retries and rate-limit independently. Show request, provider, usage and remaining balance without private text. Test simultaneous requests competing for the last cent. A local failure never grants permission for cloud transfer.
