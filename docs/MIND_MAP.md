# SentriFace Live mind map

[Documentation map](README.md)

```mermaid
mindmap
  root((SentriFace Live))
    Product
      Live viewing only
      1 / 2 / 4 cameras, full screen
      Smooth over sharp
      Lock hides video
      Administrators configure cameras
      Edge is the account authority (future)
    Prototype SL-A01a
      Electron host
        app://live, strict CSP
        10 bridge operations
        Camera sessions, backoff
      Renderer
        React + Mantine + Edge r4 tokens
        WebCodecs, Canvas 2D
        Idle lock, input only
      Worker per camera
        retina (selected)
        FFmpeg remux (comparison)
        Bounded queue, no files
      Synthetic lab
        MediaMTX loopback, TCP
        Stamped frames
    SL-A01b preparation
      Qualification kit
        Launchers, no admin
        Console: 9 steps
        Quick, full, 1 h, 24 h
        Reports, results ZIP
        Camera experiment, opt-in
      Media options
        Immediate or vsync painting
        Grid substreams
        Replay fixtures, MJPEG fixture
      Worker self-reporting
        Live heap, footprint probe
      Unattended qualification
        Windows Complete 26 h, Mac Essential 20 min
        Checkpoints, resume, safety review
        One verified ZIP, dashboard
        Other load on the computer
      Final audit
        Sleep and lock recorded
        Results verify, whole-word sanitizer
        macOS IOKit observation, not proof
      Readiness audit (D-L48)
        Retries judged with the first attempt
        H.265 variants one by one
        Run verdict from the combined evaluation
        Follow-ups R1b, R2b, R3b (D-L50)
        Corrected kits 80b5372, hosted PASS
    Evidence
      evidence/sl-a01a
      evidence/sl-a01b-prep, history audit
      Private preservation branch, handoff record
      Owner results: unreviewed until accepted
    Open, physical only
      4 x 1080p on hardware
      M3 footprint 600 MiB
      macOS smoothness
      Windows worker memory
      Hardware decoding evidence
    Next
      Windows Complete on the owner's PC
      SL-A01b review with D-L48
      SL-A02 Edge experiment, specified and planned
        P1 transport, P2 lease
        P3 credential check, P4 projection
        P5 Edge responsiveness, P6 locking
```

## Where to look

| Question | Document |
|---|---|
| What is true right now? | [PROJECT_STATE](PROJECT_STATE.md) |
| How do I resume? | [HANDOFF](HANDOFF.md) |
| How does it work? | [ARCHITECTURE](ARCHITECTURE.md) |
| Why was it built this way? | [DECISIONS](DECISIONS.md) |
| How fast and how heavy is it? | [PERFORMANCE](PERFORMANCE.md) |
| What is missing? | [KNOWN_LIMITATIONS](KNOWN_LIMITATIONS.md) |
| How is it tested? | [TESTING](TESTING.md) |
| What happens on real hardware next? | [HARDWARE_QUALIFICATION](HARDWARE_QUALIFICATION.md), [owner guides](../user-docs/qualification/README.md) |
| Which experiments ran, and where are the records? | [EXPERIMENTS](EXPERIMENTS.md) |
| How will Edge connect? | [EDGE_INTEGRATION](EDGE_INTEGRATION.md) (proposed), [SL-A02-SPEC](SL-A02-SPEC.md) (experiment, proposal), [SL-A02-PLAN](SL-A02-PLAN.md) (plan, proposal) |
