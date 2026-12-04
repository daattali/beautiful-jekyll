---
layout: post
date: 2026-11-26
course: XCS224N
title: "XCS224N Assignment 5: Pretraining Transformers and RoPE"
subtitle: "Pretraining a minGPT model with span corruption, finetuning it for knowledge access, and swapping in rotary position embeddings"
gh-repo: avnit/XCS224N-A5
gh-badge: [star, fork]
tags: [stanford-course-work, xcs224n, transformers, pretraining, pytorch]
comments: false
---

Assignment 5 of XCS224N is where the course reaches modern language models. It starts from Andrej Karpathy's minGPT, a small character-level Transformer, and asks a concrete question: can a model answer "where was this person born?" from what it learned during pretraining, and how much does pretraining matter?

## The concepts

The downstream task gives the model a notable person's name and asks it to produce their birth place. Trained from scratch on only the small name/place training set, a Transformer has no way to know these facts. The handout expects very low accuracy and compares it with a baseline that predicts "London" for everyone.

Pretraining changes this. The model first trains on Wikipedia-derived text using a simplified form of T5-style span corruption: a random span of characters in each document is cut out and replaced by a mask token, and the model learns to regenerate the missing span at the end. When the pretrained weights are then finetuned on the name/place pairs, the model can draw on facts it absorbed during pretraining. The handout expects dev accuracy of at least 10% after pretraining.

The second coding part replaces the learned absolute position embeddings with Rotary Position Embeddings (RoPE). RoPE rotates each pair of query and key features by an angle proportional to the token's position, with a different frequency for each pair. As a result, the attention score between two tokens depends on their relative distance rather than their absolute positions, which should generalize better to sequence lengths the model hasn't seen.

The written sections cover the theory: how attention can copy one value vector or average two, why a single head struggles to do both and multi-head attention doesn't, why a Transformer without position information can't tell a permuted input from the original, and the risks of a model that confidently invents plausible answers.

## How I worked through it

My code is in `src/submission/`. That includes the corruption dataset in `dataset.py`, the pretrain and finetune routines in `helper.py`, and the RoPE changes in `attention.py` and `model.py`. Runs launch through `src/run.sh`, and the repo keeps the TensorBoard event files under `src/expt/` for the pretrain, finetune and evaluate stages of both the vanilla and RoPE variants, plus the resulting parameter and prediction files.

The local grader's `basic` tests check the span-corruption spec and the training plumbing. The `hidden` tests only confirm that the code runs within the time limit. The repo also preserves a trail of grader output logs from my iterations on the corruption and finetuning parts. The written answers are typeset from `tex/` into `submission.pdf`.

**Language:** Python, TeX

**Source code:** [github.com/avnit/XCS224N-A5](https://github.com/avnit/XCS224N-A5)
