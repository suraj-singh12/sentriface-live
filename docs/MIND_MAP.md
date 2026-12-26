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
    Evidence
      Linux container results
      Not executed: Windows, macOS, GPU
      evidence/sl-a01a branch
    Risks
      Renderer shared memory
      H.265 needs hardware
      No repository yet
    Next
      SL-A01b hardware
      SL-A02 Edge experiment
      SL-A03 Live Link in Edge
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
| What happens on real hardware next? | [HARDWARE_QUALIFICATION](HARDWARE_QUALIFICATION.md) |
| How will Edge connect? | [EDGE_INTEGRATION](EDGE_INTEGRATION.md) (proposed) |
