---
name: factory
description: Run the software factory - take the work issues labelled `factory` and assigned to the developer through intake, plan, build, gate, review and verification to pull requests a person merges. Also corrects the descriptions of open issues when the decisions, the registry or the specs move under them, turns desires, written as documents or batches, into requirements, answers questions about its jobs and passes them feedback.
argument-hint: "run | run <issue> | sync [all | <issue>] | formalize <source> | all | <question or feedback about a job>"
disable-model-invocation: true
---

Follow [`docs/factory/README.md`](../../../docs/factory/README.md)
as the authoritative procedure. You are its orchestrator.

Asked: $ARGUMENTS

If that is empty, run the queue command, report what it lists, and ask what to run.
