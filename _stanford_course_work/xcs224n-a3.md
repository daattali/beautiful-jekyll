---
layout: post
date: 2026-11-26
course: XCS224N
title: "XCS224N Assignment 3: Neural Dependency Parsing"
subtitle: "A transition-based dependency parser with a feed-forward PyTorch classifier, in the style of Chen and Manning (2014)"
gh-repo: avnit/XCS224N-A3
gh-badge: [star, fork]
tags: [stanford-course-work, xcs224n, dependency-parsing, pytorch]
comments: false
---

Assignment 3 of XCS224N moves from word vectors to sentence structure. The goal is to build a dependency parser: given a sentence, work out which word each word depends on (its head) and produce a tree of grammatical relations. It is also the first assignment where the model is written in PyTorch.

## The concepts

A transition-based parser builds the tree incrementally, the way a shift-reduce parser works in a compiler. Its state is a stack of words being processed, a buffer of words still to read, and a growing list of dependencies. Three moves are available. SHIFT pushes the next buffer word onto the stack. LEFT-ARC makes the second item on the stack a dependent of the top item and pops it. RIGHT-ARC does the reverse. A sentence of n words always takes exactly 2n transitions, so parsing is linear time. The whole problem reduces to one question at each step: which transition comes next?

That decision is a classification problem, and the assignment follows Chen and Manning's "A Fast and Accurate Dependency Parser using Neural Networks." Features are drawn from the current configuration, including the top words on the stack and buffer and some of their children. Each feature is looked up in an embedding matrix initialized from pretrained vectors, and the embeddings are concatenated. That vector goes through a single ReLU hidden layer and a softmax over the three transitions, and training minimizes cross-entropy against the oracle transitions extracted from the treebank. Parsing quality is measured with Unlabeled Attachment Score (UAS), the fraction of words whose predicted head is correct.

A practical twist is minibatch parsing. Running the network on one sentence at a time is slow, so the parser keeps many partial parses alive at once, predicts the next transition for a batch of them in one forward pass, applies the moves, and drops parses as they finish.

## How I worked through it

The code is split across `src/submission/`. `parser_transitions.py` holds the partial-parse mechanics and the minibatch parser, `parser_model.py` holds the network (layer setup, weight initialization, embedding lookup, and the forward pass), and `train.py` holds the per-epoch training loop. The data in `src/data/` is CoNLL-format treebank text plus pretrained word embeddings. `src/run.py` has a debug mode that trains on a small slice for quick iteration and a full mode for the real run.

The autograder's `basic` tests check the transition logic and model shapes on small cases. The `hidden` tests only confirm that the code runs within the time limit; Gradescope does the real grading. The written component was a Gradescope multiple-choice quiz on how the transition system behaves. `src/environment.yml` and `src/environment_cuda.yml` set up CPU and GPU conda environments.

**Language:** Python, TeX

**Source code:** [github.com/avnit/XCS224N-A3](https://github.com/avnit/XCS224N-A3)
