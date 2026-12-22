---
id: ADR-0007
title: Region crops are derived files in the round folder, cut with one WebAssembly image library
status: accepted
date: "2026-12-22"
prd: PRD-0002
---

# ADR-0007: Region crops are derived files in the round folder, cut with one WebAssembly image library

## Context

PRD-0002 has `get_feedback` give the agent a crop of each region the person marked, so it sees the detail instead of working it out from pixel coordinates. Three things had to be decided: how the crops reach the agent, what cuts them, and whether they are part of the contract. Conor decided on 2026-12-22 that crops are files, that the library is pure JavaScript or WebAssembly with no native binary, and that crops come with every judged result.

The package had two dependencies (the MCP SDK and Zod) and reads image sizes from headers itself. Cropping needs full decoding of PNG, JPEG and WebP, a downscale, and PNG encoding. The package must still start with `npx` on macOS, Linux and Windows with no build tools (PRD-0002 requirement 9), and a `get_feedback` call must stay inside the wait limits of ADR-0004. Two options were measured on 2026-12-22 on an M3 MacBook Pro with Node 22, one run each:

| | pngjs + jpeg-js + @jsquash/webp | @silvia-odwyer/photon-node 0.3.4 |
| --- | --- | --- |
| Packages added | 4 (one WASM decoder for WebP only) | 1, no dependencies of its own |
| Installed size | about 1.8 MB | 2.2 MB |
| Decode 1080 × 1350 (PNG / JPEG / WebP) | 45 / 53 / 15 ms | 23 / 21 / 34 ms |
| Decode 4096 × 4096 (PNG / JPEG / WebP) | 442 / 406 / 126 ms | 195 / 177 / 257 ms |
| Crop and scale | to be written by hand | built in |

Both decoded all three formats to the right pixels. A cold-cache `npm install` of the package's dependencies took 0.6 s without photon and 0.8 s with it. With photon, a round of 12 variants at 1080 × 1350 with 30 regions was cropped in 0.33 s, and the packed tarball installed from a cold cache in 0.6 s and answered `initialize` 0.1 s after starting.

## Decision

The server cuts crops with `@silvia-odwyer/photon-node`, a WebAssembly build with no native binary and no dependencies. It is loaded only when crops are produced, so starting the server costs nothing extra.

Crops are files: `rounds/<NN>/crops/m<NN>-<variant id>.png`, one per marked region, named after the region's number and its variant. `get_feedback` produces any that are missing when it returns a judged round, and returns each crop's path with its region ID. Each crop shows the region plus a margin of 25% of the region's longer side, clipped to the image, and is at most 1,024 px on its longer side.

Crops are derived files, not records. They carry no `schema_version`, nothing validates them, and deleting them loses nothing: the next `get_feedback` makes them again from the variant image and the locked judgments. The contract therefore stays at 1.1.0. They are the first files in a round folder written by a read-only tool; `get_feedback` writes nothing else.

Producing crops has a time budget of 4 seconds per call. A crop cannot be stopped once begun, so before starting one the server estimates its cost from the pixels to decode and to cut (at twice the rates measured above) and leaves it for the next call if it would not fit in the time left. The first crop of a call is always attempted, so every call makes progress. Crops not made are listed as missing with the reason, every judgment is still returned, and the next call carries on from the files already written. A variant image that cannot be read costs only its own crops, and is not decoded again until the file changes.

A crop on disk is reused only if it is a PNG of the size that crop should be; anything else at that path is replaced. An area larger than the limit is scaled down with a triangle filter, which measured at about a third of the time of Lanczos for the largest images.

## Consequences

- The agent gets each marked detail as a file path, with no limit from a host's tool-output size, and the crops stay with the session.
- One more dependency, 2.2 MB, the same on every platform. If it stops being maintained or fails on a platform, the fallback measured above (three smaller packages and a hand-written scale) is known to work; changing to it supersedes this ADR.
- A round with very large images needs more than one `get_feedback` call to finish its crops. Measured with 12 noisy variants and 30 regions, every call took between 0.3 and 3.2 s. At 4096 × 4096: two calls when the regions are small, four when every region is the whole image. At 8192 × 8192, the largest canvas allowed: twelve calls either way, because the cautious estimate lets only one or two variants be decoded per call.
- The first crop of a call runs however large it is. On this machine the largest possible one (a whole 8192 × 8192 image) takes 1.7 s; a machine three times slower would exceed the 5 seconds in PRD-0002 requirement 6 for that one call.
- A failed decode leaves memory behind inside the WebAssembly module that cannot be given back. Each damaged file is therefore tried once per server process; many different damaged large images in one process could still exhaust it, and restarting the server clears it.
- The library does not apply a JPEG's EXIF orientation, and the review page's browser does. A rotated JPEG variant would be cropped from the unrotated pixels. Variants are rendered by the agent, where this tag is rare; it is not detected.
- `get_feedback` is still declared read-only to the host. It now writes these derived files, which is a stretch of that hint, kept so that hosts do not start asking permission for each poll.
- Decoding happens in the server's own process, so the review page waits while a crop is being cut. The work yields between regions, and the round has just been sent, so the page is idle.
- A session folder gains files nothing in the contract describes. A reader of 1.0.0 or 1.1.0 ignores them.
- The measurements are one run on one machine. Start-up under Codex's 10-second limit on Linux and Windows is expected from the size but has not been measured there.
