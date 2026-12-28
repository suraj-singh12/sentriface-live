# SentriFace Live evidence index

Append-only. Each folder records its revision, environment, commands and limitations.

| Folder | Content |
|---|---|
| [sl-a01b-prep/](sl-a01b-prep/) | SL-A01b preparation: hosted campaign `eb620a3`, correction round `564086d`, container runs |
| [sl-a01b-prep/final-kit/](sl-a01b-prep/final-kit/README.md) | Kits at `6457d40`, Windows verified from a fresh extraction |
| [sl-a01b-prep/final-kit-r2/](sl-a01b-prep/final-kit-r2/README.md) | Kits at `9793bd8` (superseded by final-kit-r3), verified on hosted macOS and Windows |
| [sl-a01b-prep/unattended/](sl-a01b-prep/unattended/README.md) | Unattended qualification at `d232bce`: PR CI, the failed Windows launcher rehearsal (open defect), container rehearsal |
| [sl-a01b-prep/m3-owner-2026-12-27/](sl-a01b-prep/m3-owner-2026-12-27/README.md) | Owner M3 Quick, Full and One-hour results at `9793bd8`: sanitized textual records (retrieved from the private repository) and their analysis. Mixed-workload evidence |
| [sl-a01b-prep/final-kit-r3/](sl-a01b-prep/final-kit-r3/README.md) | Kits at `279561e` (superseded by final-kit-r4), Windows Complete and Mac Essential, the Windows launcher fix verified on the hosted runner, failed runs preserved |
| [sl-a01b-prep/windows-agent-2026-12-27/](sl-a01b-prep/windows-agent-2026-12-27/README.md) | Physical Windows PC (AMD Ryzen 5 5600H), Quick at `9793bd8` by the Windows qualification agent: every tested target PASS. Retrieved from the private draft and verified |
| [sl-a01b-prep/final-kit-r4/](sl-a01b-prep/final-kit-r4/README.md) | Kits at `daf4ed0` (superseded by final-kit-r5) after the Linux audit fixes (L1, L2), verified on the hosted Windows runner (run 52156719991) including the Windows agent's exact download and command. Handoff record: `records/live-windows-ready.json` in the private repository, branch `handoff/agent-transfers` |
| [sl-a01b-prep/history-audit-2026-12-28/](sl-a01b-prep/history-audit-2026-12-28/README.md) | Historical evidence audit SL-F01 to SL-A01b: every checksum list and link verified, all 52 runs classified, all 76 artifacts and their durable copies, supplementary checksums for folders that had none |
| [sl-a01b-prep/report-2026-12-28/](sl-a01b-prep/report-2026-12-28/README.md) | Standalone offline HTML engineering report (dashboard, architecture, measurements, custody, physical acceptance, sequence, owner decisions) |
| [sl-a01b-prep/final-kit-r5/](sl-a01b-prep/final-kit-r5/README.md) | **Delivered kits** at `80b5372` with the corrected acceptance (D-L48), hosted run 52237168123 PASS on Windows and macOS, packaged verdict cases. Durable copy: private `temp/sentriface-live/preservation-80b5372` |
| [sl-a01b-prep/report-2026-12-28-corrected-kits/](sl-a01b-prep/report-2026-12-28-corrected-kits/README.md) | Standalone offline HTML report updated for the corrected kits |
| Branch `evidence/sl-a01a` | SL-A01a hosted and container measurements |

Private material (owner M3 records, large payload manifests) is in `suraj-singh12/sentriface-research-assets`:

- `evidence/sentriface/m3-20261227`: `qualification/2026-12-27/m3/records.json`. Owner M3 textual records, with source ZIP hashes; the hour run is mixed workload.
- `evidence/sentriface-live/sl-a01b`: manifests of the payloads (`MANIFEST-4.md`: what is preserved where).
- `temp/sentriface-live/preservation-daf4ed0` (`b734bcb`): durable copy of the kits at `daf4ed0`, all CI artifacts and job logs, and workspace-only deliverables.
