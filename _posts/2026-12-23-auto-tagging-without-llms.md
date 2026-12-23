---
layout: post
title: AutoTagging - Operating with 1,000 beacons.
subtitle: Never send an LLM to do a math job.
gh-repo: spellshift/realm
gh-badge: [star, fork, follow]
tags: [tavern, infra]
comments: true
mathjax: true
author: Hulto
---

## Realm scales but humans don't

Operating with over 1,000 beacons is a good problem to have but still a problem.
How do you task that many beacons in a coherent way? "All linux" is rarely the scope you want to task at.
How do you review output for that many beacons? I'm terminally online but even i don't want to scroll that much.

The approach I've found that works best is logical groupings of similar systems. This lets you task one beacon per grouping, all beacons within the same grouping, or review output by grouping.

You might be asking how do you 
Rarely will you have 1,0000 unique systems. There may workstations, servers in the same cluster, and some pods running the same container. We could manually create these groupnigs but at this scale it's hard to keep up.

To solve this problem we turn to "AI" we could have an LLM review every host, beacon, and task but that would be slow and expensive and would require we re-benchmark the efficacy every model update. LLMs are neat but they don't solve every problem instead we turned to more traditional ML solutions like [eyeballer](https://github.com/BishopFox/eyeballer) from Bishopfox or my [buckets](https://github.com/hulto/buckets) project.
where we create groupings based on a feature set either a CNN analyzing the image or a one hot array of discrete features.

In Realm we chose to leverage a process information, IP address, and hostname as our feature set. Hostname and IP address can often be logically assigned my infrastructure teams to assign some meaning eg. DNS on .53, even if we don't know the mapping we can try to derive similarity from it. Process information gives us a sense of "whats the function of this host".

We transform those features into a one-hot array and then use a KMeans clustering algorithm to group hosts by n centroids. Users can either define how many groups if they know the environment has a defined number or they can let the algorithm search for the best fit n.

To evaluate our solution we took hand labeled data from past red v. blue events we've done and checked the efficacy of our clusterig against known good data.

![Auto tagging efficacy](autotagefficacy.png)




## Best Practices

