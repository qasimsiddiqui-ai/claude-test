# The worker runs on any machine

Voice and rendering run in a worker that claims jobs from the studio over HTTPS, matched by the capabilities it reports. It is not tied to one GPU PC. Today it runs on the development machine (no GPU, software WebGL, one heavy job at a time because the machine overheats). A GPU PC or a cloud machine can be added later without design changes. Jobs simply wait while no capable worker is online.

## Considered options

- **A cloud render service from the start** (Remotion Lambda, a rented GPU). Rejected for now: it costs money per render, while volume is low.
