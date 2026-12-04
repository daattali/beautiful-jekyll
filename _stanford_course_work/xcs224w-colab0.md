---
layout: post
date: 2026-11-26
course: XCS224W
title: "XCS224W Colab 0: NetworkX and PyTorch Geometric Basics"
subtitle: "The warm-up notebook for Machine Learning with Graphs: graph data structures, a first GCN on Zachary's karate club, and debugging practice"
gh-repo: avnit/XCS224W-Colab0
gh-badge: [star, fork]
tags: [stanford-course-work, xcs224w, graph-neural-networks, pytorch-geometric, networkx]
comments: false
---

Colab 0 is the on-ramp to Stanford's XCS224W (Machine Learning with Graphs, the SCPD version of CS224W). Its job is to get the toolchain working and introduce the two libraries the rest of the course relies on: NetworkX for classical graph manipulation and PyTorch Geometric (PyG) for graph neural networks. This repo is my copy of the course's notebook and environment files.

## The concepts

The NetworkX half covers the vocabulary of graphs as data. You build directed and undirected graphs, attach attributes to the graph, its nodes and its edges, and then query degrees and neighbours, visualize the graph, and compute PageRank. PageRank comes back later in the course's module on traditional graph methods.

The PyG half moves to learning on graphs, using Zachary's karate club: 34 club members, the friendships between them, and four communities. PyG stores a graph as a single `Data` object holding a node feature matrix, labels, a training mask, and an `edge_index` tensor. `edge_index` lists connectivity in COO (coordinate) format, one source/destination pair per edge, instead of a dense adjacency matrix.

The model is a three-layer Graph Convolutional Network (Kipf and Welling). Each GCN layer updates a node by aggregating normalized features from its neighbours, so three layers give every node a view of its 3-hop neighbourhood. One notable point in the notebook is that even with random, untrained weights, the 2-D GCN embeddings already roughly separate the communities, because the graph structure itself is a strong inductive bias. Training is then semi-supervised. Only one labelled node per community contributes to the cross-entropy loss, and the network learns embeddings in which the communities become nearly linearly separable.

The final section is a deliberately broken version of the model meant for practising debugging. It walks through three bugs: a dictionary accessed as if it were an object, `nn.Sequential` failing because GCN layers need both features and edges in `forward`, and a shape mismatch in the classifier. Each one is tracked down with `pdb` and by inspecting signatures and tensor shapes.

## How I worked through it

The notebook is at `Notebook/XCS224W_Colab0.ipynb` and can run either in Colab or locally. The README covers the local route. You create an `XCS224W` conda environment with Python 3.10, pick the device build (`cu124` for an NVIDIA GPU, otherwise `cpu`), and install two requirement sets from `.environment/`. The second set holds the graph-specific packages: PyG with its `torch-scatter` and `torch-sparse` extensions, OGB, python-louvain, and DeepSNAP. Matching those extension wheels to the installed PyTorch and CUDA version is the main setup hurdle, and the notebook calls that out explicitly.

**Language:** Python (Jupyter Notebook)

**Source code:** [github.com/avnit/XCS224W-Colab0](https://github.com/avnit/XCS224W-Colab0)
