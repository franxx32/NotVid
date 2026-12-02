# NotVid docs

Everything we've decided about NotVid, in one place.

| File | What's in it |
|---|---|
| [problems.md](problems.md) | Who it's for, the problems it solves, and a dated decisions log |
| [architecture.md](architecture.md) | How it works: review loop, components, CLI, `notvid.json`, time remapping, stack and versions, distribution, roadmap |
| [agent-guide.md](agent-guide.md) | For coding agents that use NotVid: install, the review loop, reading notes, `retime` and `resolve`, rules. Built into the binary as `notvid guide` |
| [reading-the-code.md](reading-the-code.md) | How the code is organised, where to start reading, and the Rust idioms it uses, explained for newcomers |
| [design/README.md](design/README.md) | The look (neutral light / dark themes), layout rules, drawing and commenting, tokens, rejected directions |
| [design/mockups/](design/mockups/) | Source of the five mockup screens (they render in the [canvas artifact](https://claude.ai/artifact/3p6oosd7dVT91JjrY7RzPD)) |

When something new is decided, add it to the decisions log in `problems.md`, and update the doc it affects.
