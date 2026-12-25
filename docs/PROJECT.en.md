# Evidence-Linked Financial Factor Research and Validation

Independent project · Original research: 3 September 2025 – 21 March 2026

[English interactive showcase](https://hujinrui-bot.github.io/financial-factor-research/en.html) · [Chinese workbench](https://hujinrui-bot.github.io/financial-factor-research/) · [Source repository](https://github.com/hujinrui-bot/financial-factor-research)

## Research objective

This project develops a reproducible workflow for investigating candidate financial signals extracted from documents. It addresses three practical problems: inconsistent definitions across financial statements and notes, the use of information before its publication, and findings that disappear when an experiment is repeated on a new sample. Finance is the application domain; the methodological focus is evidence provenance, testable representations and controlled computational evaluation.

## Document evidence and formula review

Two public Microsoft annual reports are parsed using combinations of financial statement fields to distinguish the main statements from pro forma notes. Nine overlapping amounts are cross-checked, yielding 21 unique year–field amounts. Five rule-derived ratios produce 18 finite annual observations; two observations remain missing because the necessary asset inputs are absent. Original amounts, units, report identifiers and table coordinates remain inspectable. Amounts are in USD million. These final disclosed amounts are used for document auditing rather than historical predictive training.

A separate case study locates three definitions in a 15-page Chinese Treasury futures research report and records their page numbers, original excerpts and source-document hash. Deterministic heading rules locate the excerpts; keyword rules suggest categories that require manual confirmation. Three of five manually identified reference items are located. This is a single-document case, not a general document-extraction benchmark. Damaged formula layouts remain unconfirmed: the executable expressions are stored as null rather than reconstructed automatically. The English showcase supplies explanatory summaries while preserving the Chinese source excerpts verbatim.

The research engine implements a restricted formula language and compares generated calculations with its interpreter value by value. Financial release records are aligned by publication time. Forward-return labels crossing training, validation or test boundaries are removed.

## Repeated evaluation and negative findings

Each synthetic panel contains 10,080 market observations across 24 assets and 240 financial release records. Seven economic candidates and four diagnostic examples are examined. Twenty additional panels retain the original thresholds, with 1,999 full asset-series permutations per panel shared across dates and candidates. Twenty-day momentum passes the original thresholds in only four of the twenty new panels; none of the seven economic candidates reaches joint permutation p ≤ 0.05 in the added replications.

These permutation diagnostics were added after the initial results were observed. Strict exchangeability is not established for heterogeneous synthetic assets, so the results are exploratory and do not guarantee exact family-wise error control. The study does not establish stable predictive power or profitable trading performance.

## Later model and interface extensions

Later extensions add a model-comparison study and an integrated research workbench. They are separate from the original research period stated above.

The model study compares a zero-return baseline, ridge regression, histogram gradient boosting and a two-hidden-layer MLP with architecture 7 → 64 → 32 → 1. It uses seven fixed inputs, 20 paired synthetic studies and three MLP initialisations per study. Feature scaling is fitted on training data, and validation RMSE selects the models. Evaluation covers temporal holdouts and independently generated panels. Sixty archived weight sets and 75,840 held-out predictions support inspection and reproduction. The zero-return baseline achieves the lowest mean RMSE in both settings; the MLP does not reduce prediction error.

The independently implemented FactorLab interface connects document evidence, replication records and model comparisons with historical market tools. Its design was informed by the CowBuddy product brief; it is not affiliated with or connected to the CowBuddy client. Historical market snapshots remain separate from synthetic research panels. The English edition covers the research presentation and an interactive market snapshot. Extended operational tools and the original archive retain their Chinese interface. No external language model, live market feed or trading execution system is connected.

## Relevance to Artificial Intelligence for Science

The project demonstrates preparation in formulating domain questions as computational experiments, preserving provenance, controlling data availability, comparing model classes and documenting negative findings. These methods are relevant to reproducible AI research. Applying them to a natural-science problem would require appropriate scientific knowledge, measurements, domain constraints and validation data; the current project uses finance as its experimental setting.

## Reproduction

The public site reads archived records and supports browser interaction. New document processing, dataset construction and model training require the local Python service:

```text
python -m pip install -r requirements.txt
python -m factorlab.service --port 8791
```

Open `http://127.0.0.1:8791/workbench-en.html` for the English showcase or `http://127.0.0.1:8791/workbench.html#lab` for the full local workbench. Both language editions embed the same source evidence and experimental archives. Detailed protocols and original records are linked from the interactive pages and the [main README](../README.md).
