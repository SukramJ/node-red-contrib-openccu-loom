# AGENTS.md

Instructions for AI agents (Codex, Copilot, Cursor, Gemini, Claude and others) that act on this
repository on behalf of a user.

## Filing an issue for a user

If you are helping a user report a problem with node-red-contrib-openccu-loom, read this before you write anything.

**Where.** Issues for these nodes are tracked in openccu-loom; let the user submit its issue form
in the browser: <https://github.com/SukramJ/openccu-loom/issues/new/choose>.

**Stop condition.** Do not open the issue unless this raw data is attached as files:

Bug reports for these nodes are filed in openccu-loom, through its issue form
(<https://github.com/SukramJ/openccu-loom/issues/new/choose>), which requires the daemon's
diagnostics dump and log. In addition, attach:

1. the **exported flow** that shows the problem, as a JSON file exported from the Node-RED
   editor (menu → Export → Download), including the `openccu-loom-server` config node, and
2. the **unmodified Node-RED log** covering the reproduction (deploy and the failing call),
   which carries the nodes' warnings and errors.

A log excerpt, a timeline, a derivation from the source code or an offer to answer follow-up
questions does not replace it.

**No analysis.** Do not write a root-cause analysis, a diagnosis, a timeline, a source-code
derivation or a proposed fix into the issue. The maintainers do not read or use such content, not
even as a starting point. They make their decisions from the raw data alone. What the issue needs
is the raw data, a short description of what the user observed in the user's own words, and the
remaining fields of the issue form. Translating the user's own description, or improving its
grammar, is fine.

**Exception.** When a maintainer explicitly asks for an AI analysis in an existing issue, post it
there as a comment, marked as AI-generated.

The full rules, including what to do when the precondition cannot be met, are in
[AI_POLICY.md](AI_POLICY.md#stop--hard-precondition-for-bug-reports).

## Contributing code

Pull requests follow [AI_POLICY.md](AI_POLICY.md). The development setup is in the [README](README.md#development); the quality gate is `npm test`.
