# Focus Guard — Implementation Decisions

Decisions not specified in PLAN.md, recorded as they were made.

---

## D1: Blocked-event deduplication boundary
The PLAN says "max one blocked event per domain per 60 seconds". The implementation uses a strict `< 60000ms` window (open right end): two events exactly 60 seconds apart each get their own log entry. This is the least surprising behavior for a > vs >= boundary.

## D2: `hostnameFromUrl` fallback for Node test environment
`new URL(url)` is available in Node 22 without special flags. Added a manual-parse fallback for garbage input (`not-a-url`) that does not throw.

## D3: `appendEvent` returns the existing array unchanged (same reference) for dedup skips
When a blocked event is within the dedupe window, `appendEvent` returns the original array unchanged. This is a minor memory optimization and makes it easy to detect "nothing written" at the call site.

## D4: Pass-rule index uses sorted-blocklist position
Both block and pass rules use the same sorted-index scheme (`BLOCK_BASE_ID + i` and `PASS_BASE_ID + i`). This ensures pass-rule IDs are always deterministic and collision-free.

## D5: `chrome://extensions` guard uses `tabs.onUpdated` with `status: 'loading'`
`chrome://` URLs cannot be matched by DNR. The tabs API can update the URL after load. We fire on `loading` status to catch the navigation early.

## D6: Dashboard leave-early modal phases
Three distinct DOM phases (reason → countdown → confirm) are shown/hidden via `style.display`. No framework — vanilla DOM toggling. The modal is a fixed overlay to survive popup closing.

## D7: `window.close()` fallback on block-page Back button
If `history.length <= 1` (tab was opened directly to the blocked page with no prior history), `window.close()` is called. Chrome may ignore this on non-opener tabs; acceptable degradation.

---

## M4 test protocol results
*To be filled in after running the full §10 manual test protocol.*

Date: —
Results: pending
