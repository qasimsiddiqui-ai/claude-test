# Claude drives the steps; the studio holds the context

The studio never calls an AI model. Claude, in any MCP client (claude.ai, Claude Code…), reads a video and its step notes, does the step, saves the output with a step note, and moves the video on. Every step therefore saves enough context for a different session to continue. A studio-run automatic runner may be added later on the same steps and tools, so nothing may assume a person is in the chat.

## Considered options

- **The studio runs its own agent from the start.** Rejected for now: it adds model costs and an agent runtime to the Cloudflare app, while the owner already works through Claude clients.
