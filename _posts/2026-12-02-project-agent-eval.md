---
layout: post
title: "agent-eval: Benchmarking Coding Agents on Your Own Tasks"
subtitle: "A fork of a small harness that runs coding agents side by side and scores pass rate, time, cost and consistency"
gh-repo: avnit/agent-eval
gh-badge: [star, fork]
tags: [projects, python, ai-agents, devops]
comments: false
---

Most arguments about which coding agent is best rest on impressions. agent-eval is a small Python harness that replaces impressions with numbers: you write the tasks, point it at your own repository, and it runs each agent several times and reports how often the agent passed, how long it took and what it cost. This is my fork of [joaquinhuigomez/agent-eval](https://github.com/joaquinhuigomez/agent-eval). The design and code are theirs. I forked it to run my own task suites against the agents I use.

## How it works

**Tasks are YAML.** Each task has an id, a natural-language description (the prompt the agent receives), a `repo` path, a `test_cmd`, and a timeout. The test command is the judge: exit code 0 means pass. That keeps grading objective. "Add a `fibonacci(n)` function" passes only if the assertions in the test command pass.

**Isolation without Docker.** For every (agent, task, run) combination, `isolation.py` creates a detached `git worktree` in a temp directory, hands it to the agent, and removes it afterwards. Worktrees are cheap, so each run starts from a clean checkout at the same ref without the setup cost of containers. This is the main difference from SWE-bench, which needs heavy Docker infrastructure.

**Adapters.** Each agent sits behind an `AgentAdapter` with two methods: `run(task, workdir)` and `is_available()`. The Claude Code adapter shells out to `claude -p "<description>" --output-format json`. The Aider adapter does the same for `aider`. A mock adapter is included for tests. Adapters return exit code, output, duration, and tokens and cost when the agent reports them. `cost.py` parses those figures from each agent's output and falls back to a token-based estimate.

**Concurrency.** The runner builds every (agent × task × run) job and executes them with `asyncio.gather` behind a semaphore, so `--concurrency` sets how many agents run at once.

**Scoring.** `report.py` computes, per agent, pass rate, average time and average cost, plus a consistency score defined as `1 - std_dev` of the per-task pass rates. A score of 1.0 means the agent behaves the same way on every task. A low score means it nails some tasks and fails others. With `--runs N` greater than 1, flaky behaviour on a single task pulls that task's pass rate toward the middle and shows up in this score.

## Running it

```bash
pip install -e ".[dev]"
agent-eval list-agents
agent-eval run --tasks examples/tasks.yaml --agents claude-code,aider --runs 3 --output report.json
agent-eval report --input report.json
```

The report prints a table with one row per agent and a summary line naming the best pass rate, the fastest agent and the cheapest. The JSON keeps every individual run for later analysis. `judge.py` has a hook for a future LLM-as-judge mode for tasks that have no test command. For now those tasks are counted as passed and flagged for manual review, so every task worth benchmarking needs a real test command.

**Language:** Python  
**Source code:** [github.com/avnit/agent-eval](https://github.com/avnit/agent-eval) (upstream: [joaquinhuigomez/agent-eval](https://github.com/joaquinhuigomez/agent-eval))
