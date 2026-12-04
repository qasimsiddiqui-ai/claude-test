# Only people approve stops

The Script and Preview stops are approved only by a person (an owner or admin of the workspace), with the approve button in the web app. Claude, through MCP or through a later automatic runner, can ask for approval and read the answer, but has no way to approve. A stop exists so that the owner sees the script, the voice and music choices, and the preview before the slow and visible work happens. An approval tool on the MCP side would let an unattended run skip that.

## Considered options

- **Approve through MCP when the owner says so in the chat.** Rejected: the studio can't tell an owner's instruction from a model's own decision, and the automatic runner planned in [ADR-0003](0003-claude-drives-the-steps-studio-holds-context.md) would inherit the same tool.
