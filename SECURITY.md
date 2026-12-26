# Security

SentriFace Live is an engineering prototype. It is not suitable for protecting real camera feeds yet: it has no authentication of its own (the demonstration session is not access control), connects only to cameras on this computer and has not been packaged or qualified on Windows or macOS.

What the prototype does enforce is described, with its verification status, in [docs/SECURITY_MODEL.md](docs/SECURITY_MODEL.md). In short: a sandboxed window with no Node.js and a strict content security policy, ten validated bridge operations, one restricted worker process per camera, IP-literal loopback destinations, secrets only on the worker's stdin, no recording and immediate lock.

It does not defend against code running as the same unlocked OS user, an administrator or a compromised operating system.

## Reporting a vulnerability

Report suspected vulnerabilities privately to contact@sentriface.in. Do not attach camera recordings, credentials or screenshots of real scenes.
