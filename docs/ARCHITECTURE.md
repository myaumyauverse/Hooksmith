# Architecture

> Why this file exists: explains how Hooksmith is put together (layers, catch pipeline, data flow) so a reader can find their way around the code.

_To be written as milestones land. Final version in M14 (Mermaid sequence diagram of the catch pipeline; Code0 Task 1 feeds into it)._

## Layers

`routes → controllers → services → models`, with pure helpers in `backend/src/lib/`. See PROJECT_SPEC.md §2–§3.
