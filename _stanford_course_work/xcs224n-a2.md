---
layout: post
date: 2026-11-26
course: XCS224N
title: "XCS224N Assignment 2: Implementing word2vec"
subtitle: "Skip-gram word2vec with naive-softmax and negative-sampling losses, trained with hand-written SGD"
gh-repo: avnit/XCS224N-A2
gh-badge: [star, fork]
tags: [stanford-course-work, xcs224n, word2vec, word-embeddings]
comments: false
---

Assignment 2 of XCS224N takes word2vec apart and asks you to rebuild it. Assignment 1 only used pretrained vectors. Here I had to write the loss functions, derive and code their gradients, write the optimizer, and then train my own word vectors on the Stanford Sentiment Treebank. All of it is plain NumPy.

## The concepts

Skip-gram word2vec learns two vectors for every word: a "center" vector and an "outside" vector. Given a center word, the model predicts which words appear within a window around it. The probability of an outside word is a softmax over the dot products of its outside vector with the center vector. The naive-softmax loss is the negative log of that probability. You can also view it as cross-entropy between a one-hot true distribution and the model's predicted distribution over the whole vocabulary.

The core of the assignment is the calculus. You need the gradient of that loss with respect to the center vector and with respect to every outside vector. The answer has a neat interpretation: each gradient is a difference between what the model predicted and what was observed. The naive softmax is expensive because its normalizer sums over the entire vocabulary. The handout's appendix explains negative sampling, which replaces that sum with a few binary sigmoid comparisons against randomly drawn "noise" words. The training script uses it to keep training time reasonable.

On top of the per-pair loss, the skip-gram routine sums losses and gradients over every outside word in the window. A stochastic gradient descent loop then repeatedly samples a window, takes a step, and anneals the learning rate. After 40,000 iterations, the 10-dimensional vectors are projected to 2-D and plotted, and you can see whether sentiment words such as "great", "cool" or "bad" land near sensible neighbours.

## How I worked through it

The code is in `src/submission.py`. It covers the sigmoid, the naive-softmax loss and gradient, the skip-gram accumulation, and the SGD loop with periodic parameter checkpointing. The support code in `src/utils/` includes a numerical gradient checker, which is the key debugging tool: it compares analytic gradients against finite differences, so shape and sign mistakes show up right away. `src/run.py` runs the full training job and writes the plot and the sampled vectors needed for submission.

As in every course assignment, `src/grader.py` runs `basic` tests (sanity checks on small inputs) and `hidden` tests (run only to make sure the code doesn't crash or time out; Gradescope grades them). The written part was a refresher on the derivations, with two optional extra-credit questions, plus an online quiz on sigmoid derivatives, matrix and gradient shapes, the SGD update rule, and negative sampling. The LaTeX sources in `tex/` build `submission.pdf`.

**Language:** Python, TeX

**Source code:** [github.com/avnit/XCS224N-A2](https://github.com/avnit/XCS224N-A2)
