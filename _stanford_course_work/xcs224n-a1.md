---
layout: post
date: 2026-11-26
course: XCS224N
title: "XCS224N Assignment 1: Exploring Word Vectors"
subtitle: "Count-based co-occurrence embeddings with truncated SVD, compared against pretrained word2vec"
gh-repo: avnit/XCS224N-A1
gh-badge: [star, fork]
tags: [stanford-course-work, xcs224n, word-embeddings, svd]
comments: false
---

Assignment 1 of Stanford's XCS224N (Natural Language Processing with Deep Learning) is the warm-up: it asks how you can turn raw text into vectors that capture meaning. I built a count-based embedding from scratch on the Reuters news corpus, then compared it with pretrained word2vec vectors to see what each approach does and does not capture.

## The concepts

The first half is the classic distributional idea: a word is characterized by the words that tend to appear near it. You build a vocabulary from the corpus, slide a fixed-size window over every document, and count how often each pair of words co-occurs. The result is a large, sparse, symmetric matrix where each row is a (very high-dimensional) word vector.

Those raw rows are too big and noisy to be useful, so the next step is dimensionality reduction with truncated Singular Value Decomposition. Keeping only the top-k singular directions gives the best rank-k approximation of the matrix, which compresses each word into a handful of dense features. Reducing to two dimensions lets you plot a hand-picked set of words and look for clusters. For example, oil-producing countries like Venezuela, Ecuador and Kuwait group together because they show up in the same kinds of news stories.

The second half switches to pretrained word2vec embeddings in a Colab notebook and probes their behaviour: whether homonyms like "left" or "rose" show more than one sense among their nearest neighbours, why an antonym can sit closer in cosine distance than a synonym, how well vector arithmetic solves analogies, and how social biases in the training text show up in the vectors. An optional extra-credit section works through SVD theory: writing a matrix as a sum of rank-one terms, how the left singular vectors relate to projections onto the right ones, and why truncating the SVD gives the best low-rank fit.

## How I worked through it

The repo follows the standard SCPD layout. All the coding lives in `src/submission.py`, which has three functions to fill in: collecting the distinct words, building the co-occurrence matrix, and reducing it to k dimensions. Running the file directly produces the 2-D embedding plot. The local autograder in `src/grader.py` runs two kinds of tests. The `basic` tests check your output on small, obvious inputs. The `hidden` tests only confirm that the code runs within the time limit, because the real checks happen on Gradescope.

The word2vec questions were answered in a Gradescope online quiz rather than in code. The extra-credit proofs go in the LaTeX sources under `tex/`, which the Makefile compiles into `submission.pdf`. The environment is the course conda file, `src/environment.yml` (Python with NumPy, SciPy, scikit-learn, and matplotlib).

**Language:** Python, TeX

**Source code:** [github.com/avnit/XCS224N-A1](https://github.com/avnit/XCS224N-A1)
