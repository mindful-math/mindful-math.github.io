---
title: "GNNs"
date: "2026-12-20"
description: ""
---

The GNN idea from the Nazrin paper is a mess and dead end.

Composing tactics and rewriting Mathlib and training GNNs over these proofs of atomic tactics is silly. NPAs are not capable of solving problems nor does this framework really help anyone. If someone needs to resolve a goal they know is true but don't want to prove, well they should use Aesop or another hammer then... If it's too complex for that, then odds are you do not want a hammer and instead need to decompose the problem into something these hammemrs can solve. There are two ideas introduced in the Nazrin paper and I believe the most useful one is rewriting the language to begin with to find compositional patterns like AlphaZero.

> The most critical annoyance with theorems is being able to zoom in and out of layers to places where people understand. 

We never prove things like ATPs do and fire off axioms or return SAT models back to humans (or shouldn't often).

Instead, the human has some context or preconception of their query (and goal) and you should explain the result with the least knowledge necessary or with the most style - this is the art of math. Some folk just want the working product and in that case, SAT/UNSAT suffices. Others need some convincing evidence you did the right thing and how - in this case, you need to speak their language (or they learn yours). As popular as Lean is, I really think the more fruitful approach is to use English/Spanish/etc. and expand/contract the subtrees within the proof to extract out only what I already do not know. This is much like a zero-knowledge proof and certs in general.

I'm a bit jaded by this space - how much can you improve search itself... Lean already enables this composable representation I talk of but we do not have a great interface for mathematicians to collapse/expand automatically bits that are relevant/irrelevant to them. This is where I think the field should focus on - albeit again, this is something that would take a few days or sprint to iron out I think.


