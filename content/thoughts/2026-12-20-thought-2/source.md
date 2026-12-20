---
title: "theorem proving"
date: "2026-12-20"
description: "a difficult balancing act"
---

I need to first describe a metaphor for this context via rock climbing.

A problem in climbing is a lot like a theorem in math.

You have some holds to start with and some finish holds in mind. 

The main delta is that in math, you do not have as many holds in between to work with.

This is a good metaphor - we can think of a crude interpolation scheme when trying to solve hard math problems (TODO Mark...).

But anyways, you have (hold 1, ...., hold N) and admissible actions/limbs to place with each one (hold 1 can have both hands, just left/right hand, both feet, or a left/right foot).

As you advance in strength, you obtain the ability to "brute force" or solve a problem without much thought beforehand just touching holds, pausing for some time while holding holds (i, j, k) and then deciding on a next action/movement (foot/hand/etc. at hold i, j, k or just in some 3D position). In math, the analogy is compute - if you want to prove that $f(x)=(x-5)^2$ is minimized at x=5, you could consider only taking a finite subset of x and plugging away values to get some estimate and verifying all those bitwise comparisons (rather stupid) - this would waste a bunch of time and memory but hey - if you have the strengt/compute (at what expense...), then go for it.

The "issue" is N-fold with brute-force - for starters, it's just not pretty nor rewarding. The delayed satisfaction is a dopamine hit and "smooth" movement is beautiful (smooth math is another story - some may never care - same for climbing). But in climbing, you will accrue "technique" - e.g., you will spend some time "reading" the boulder beforehand and planning out exactly the sequence you want to solve the problem. For instance, you might realize putting both hands on a hold and "smearing" or something similar unlocks a move that is much lower effort than brute force and looks more flowy as well as less intense on your physical strength/fingers. Similarly in math, one who has taken calculus could apply the second derivative test above to note that $f'(5)=0$ and $f''(5)=2>0$ and essentially use this cached movement before trying to unlock the problem and make it easier to solve. 

Then we can keep repeating this process as a variety of subtle nuances and cached results enable well-seasoned climbers (and mathematicians) to solve more and more complex results with less effort. At the same time, caching these results takes storage/memory from something else (e.g., your tennis swing or kids or ...) and our finite composition of resources eventually tapers out and we canont simply improve/improve and progress or compression of problems slows down to allow us to explore other avenues in life.

These metaphors capture what is ongoing in theorem proving and mathematics.

We have constructed a digital corpus of mathematics, enabled hashing of sorts for easy retrieval, and have massive data centers to allow us to tackle more complex results as it is easy to verify (like climbing, a movement is great if you stay on the wall and here, a proof compiles or not). 

State of the art will boil down to either us having a network and having this very intelligent model being inferenced over the network (reasoning as a service). OR we develop our own compressed learning systems (as I try to do with GNNs and atomic tactics) that tackle the problems we face/need to solve without relying on a bloated network that local communities do not control (e.g. a god of sorts...). 

The issue is value - does my neighbor care if I solve a problem with something local or use something cheaper globally? Probably the latter but then all of us are devalued significantly and how exactly do we compete against each other with a fixed number of resources that we need to survive (housing, food, shelter) as well as the flexibility for expression (which we need). 

This is a rabbit hole. In the short term, my goal is to leverage graph embeddings over composable/atomic tactics so that we can develop lightweight scalable problem solving systems.

Energy, time to setup, time to solve, number of times called, caching, etc. - these are the metrics we need to think deeply about for configuring the right system to help us solve problems.