# Independent Linux qualification · 27 December 2026

Ubuntu 22.04.5 x86-64 VM. Original archive sentriface-linux-audit-2026-12-27.zip SHA-256 f383d7e39bbc525085a6444a8cab5363c9d62b352aa1bd2ab579b868711e0022. All 160 listed files verified, including 47 screenshots. This is a textual record, not the full archive. Results apply to the audited revisions only. No new execution or product acceptance implied.

PR #11 at fa07f3a. Recheck both issues on PR #14 at 0f69457 or newer with synthetic fixtures. Keep physical Windows qualification paused.

## P1 • L1 • Export sanitizer leaves IPv6 addresses intact

Use the sanitizer from qualify/sanitize.mjs with fictional user and host values. Compare 192.0.2.1 and 2001:db8::1234 in live.log. The IPv4 address is replaced, while the documentation IPv6 literal survives. Apply equivalent address handling to IPv6, including compressed, bracketed and scoped forms. Test final exported text and structured reports. This is a sanitizer gap with synthetic input, with no claim of a real leak.

## P1 • L2 • Mandatory checks can pass without measurement coverage

Call qualify/acceptance.mjs evaluate with platform linux and arch x64. With absent powerEvents the uninterrupted check passes. A supplied lock-screen event blocks it. The engine normalizes missing data to an empty array. Separately supply a record with timing.lockToHiddenMs equal to 20 and omit canvasesWhileLocked. The lock check reports that no video surface remained. A count of one fails. Overall incomplete fixtures remain PARTIAL or FAIL. See live.log and coverage.log.

Track per-platform event support and monitoring coverage. Require measured surface counts paired with lock timings. Report missing coverage as NOT TESTED and keep observed interruptions blocking. Exercise absent, empty-but-monitored and interrupted sessions separately. These results concern evidence evaluation, not an observed physical screen exposure.
