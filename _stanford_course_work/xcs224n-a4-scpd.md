---
layout: post
date: 2026-11-26
course: XCS224N
title: "XCS224N Assignment 4 (Full SCPD Workspace): Cherokee-English NMT"
subtitle: "The complete course scaffold behind my attention-based seq2seq translator, including data, grader, sanity checks and LaTeX"
gh-repo: avnit/XCS224N-A4-scpd
gh-badge: [star, fork]
tags: [stanford-course-work, xcs224n, machine-translation, attention, pytorch]
comments: false
---

This is the second repository for XCS224N Assignment 4, the neural machine translation assignment. My [first A4 post](/stanford-course-work/xcs224n-a4/) covers the trimmed repo ([avnit/XCS224N-A4](https://github.com/avnit/XCS224N-A4)) that holds only the three model files I edited and the zip I submitted. This one is the full SCPD workspace those files came from. It has the course scaffold, the Cherokee-English corpus, the autograder, the sanity-check fixtures, the training scripts, and the LaTeX write-up. I compared the two copies: `nmt_model.py`, `model_embeddings.py` and `utils.py` are identical apart from line endings. The model is the same, and this repo shows everything around it.

## The concepts

The task is low-resource translation from Cherokee into English, a language pair with very little parallel text. Both sides are tokenized into subwords with SentencePiece, which keeps the vocabulary manageable and lets the model handle Cherokee's rich word forms. The model is a sequence-to-sequence network. A bidirectional LSTM encoder reads the source sentence, and its final states, after a linear projection, initialize a unidirectional LSTM decoder. At each decoding step, the decoder uses multiplicative attention: it scores every encoder hidden state against its current state, softmaxes those scores into weights, and takes a weighted sum as the attention output. That context is concatenated with the decoder state and passed through a linear layer, tanh and dropout to form a "combined output." The combined output predicts the next subword and is also fed back into the next step (input feeding).

Training uses teacher forcing with cross-entropy over the target subwords, with padding masked out so it does not affect the loss or the attention. At test time, beam search keeps several candidate translations alive. The output is scored with corpus-level BLEU through sacreBLEU.

## How I worked through it

The coding parts build up in order. First comes padding a batch of sentences to a common length, then the source and target embedding layers, then the model's layers. After that come the encoder, the decoder loop, and the single-step function that does the attention. The `basic` tests in `src/grader.py` compare each piece against pickled reference tensors in `src/sanity_check_en_es_data/` (a small English-Spanish fixture), so shape or masking bugs show up before any long training run. The `hidden` tests only check that the code runs within the time limit; the real grading happens on Gradescope.

`src/run.sh` wraps the vocab, train and test commands for CPU or GPU. The handout budgets 30 to 60 minutes of training on a course-provided Azure GPU VM, run inside tmux. The written portion was a Gradescope quiz on the NMT model, and the `tex/` sources build `submission.pdf`.

**Language:** Python, TeX

**Source code:** [github.com/avnit/XCS224N-A4-scpd](https://github.com/avnit/XCS224N-A4-scpd)
