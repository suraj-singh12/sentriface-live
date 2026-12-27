# SentriFace Live evidence index

Append-only. Each folder records its revision, environment, commands and limitations.

| Folder | Content |
|---|---|
| [sl-a01b-prep/](sl-a01b-prep/) | SL-A01b preparation: hosted campaign `eb620a3`, correction round `564086d`, container runs |
| [sl-a01b-prep/final-kit/](sl-a01b-prep/final-kit/README.md) | Kits at `6457d40`, Windows verified from a fresh extraction |
| [sl-a01b-prep/final-kit-r2/](sl-a01b-prep/final-kit-r2/README.md) | Kits at `9793bd8` (superseded by final-kit-r3), verified on hosted macOS and Windows |
| [sl-a01b-prep/unattended/](sl-a01b-prep/unattended/README.md) | Unattended qualification at `d232bce`: PR CI, the failed Windows launcher rehearsal (open defect), container rehearsal |
| [sl-a01b-prep/m3-owner-2026-12-27/](sl-a01b-prep/m3-owner-2026-12-27/README.md) | Owner M3 Quick, Full and One-hour results at `9793bd8`: sanitized textual records (retrieved from the private repository) and their analysis. Mixed-workload evidence |
| [sl-a01b-prep/final-kit-r3/](sl-a01b-prep/final-kit-r3/README.md) | **Delivered kits** at `279561e` (Windows Complete and Mac Essential), the Windows launcher fix verified on the hosted runner, failed runs preserved |
| [sl-a01b-prep/windows-agent-2026-12-27/](sl-a01b-prep/windows-agent-2026-12-27/README.md) | Physical Windows PC (AMD Ryzen 5 5600H), Quick at `9793bd8` by the Windows qualification agent: every tested target PASS. Retrieved from the private draft and verified |
| Branch `evidence/sl-a01a` | SL-A01a hosted and container measurements |

Private material (owner M3 records, large payload manifests) is in `suraj-singh12/sentriface-research-assets`:

- `evidence/sentriface/m3-20261227`: `qualification/2026-12-27/m3/records.json`. Owner M3 textual records, with source ZIP hashes; the hour run is mixed workload.
- `evidence/sentriface-live/sl-a01b`: manifest of the payloads.
