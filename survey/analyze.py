#!/usr/bin/env python3
"""Bucketlist survey: analysis of survey/out/responses_wide.csv.

Run inside a venv (never in the repo's system Python):
    python3 -m venv survey/.venv && survey/.venv/bin/pip install -r survey/requirements.txt
    survey/.venv/bin/python survey/analyze.py                       # reads survey/out/responses_wide.csv
    survey/.venv/bin/python survey/analyze.py --input X.csv --out DIR
    survey/.venv/bin/python survey/analyze.py --allow-synthetic     # only for the fake test file
    survey/.venv/bin/python survey/analyze.py --kappa coded_a.csv coded_b.csv    # inter-coder agreement, nothing else

Writes into <out> (default survey/out/analysis): tables/*.csv, figures/*.png (300 dpi), report-numbers.md.
A file whose first data row has synthetic = 1 is refused unless --allow-synthetic is given; then every table,
figure and the report carry the stamp "SYNTHETIC TEST DATA".

DEFINITIONS (fixed BEFORE any data was collected; do not change them after looking at results)

Value scores
  score(v) = (v - 1) * 25 for every 1-5 scale (1 -> 0, 3 -> 50, 5 -> 100).

Usable respondent (all must hold)
  done = 1; consent present; age_band, city, status, out_freq, save, t_a, t_b, t_c, t_d, top1, f_top, solve_main
  and pay_open all answered; age_band is not u18; NOT straight-lining (the four tension rows t_a..t_d are all
  identical AND the five friction rows fr_find..fr_after are all identical); and active_seconds >= one third of the
  median active_seconds of all completers (done = 1).

in_target
  age_band in 20_24, 25_29, 30_35; out_freq in 3_4, 5_8, 9p; save contains at least one option other than none.

Insight Score (on usable respondents; reported for in_target and for all usable)
  C1 = score of the tension statement the respondent chose as top1 (top1 a -> t_a, b -> t_b, c -> t_c, d -> t_d)
  C2 = score(f_top)
  C3 = share of respondents who chose the most frequently chosen top1 statement, times 100 (group level)
  C4 = 100 - score(solve_main)   (a weak current solution means an unresolved tension)
  C5 = score(pay_open)
  Insight Score = mean of C1..C5 (C1, C2, C4, C5 are respondent means; C3 is the group value).
  95% CI: percentile bootstrap over respondents, 5000 resamples, C3 recomputed in every resample, fixed seed.
  Test against 70: p = share of bootstrap draws below 70 (also reported for 80). Cohen's d is computed on the
  respondent-level mean of C1, C2, C4, C5 against 70 (the score itself has no respondent-level value because of C3).
  Pass marks: score >= 70 continue, >= 80 build (judged on the point estimate; the CI is reported next to it).

Other pass marks
  (2) saved places not visited: visited_share maps none 0, few 0.15, half 0.5, most 0.8, nearly_all 0.95;
      unvisited = 1 - that. Mean over usable respondents who answered visited_share and did not say saved_n = 0.
      Pass if the mean >= 0.5. The distribution is shown as well.
  (3) share of usable respondents who are in_target. Pass if > 50%.
  (4) share answering keep_plus = yes in the 299 arm (usable respondents who answered), Wilson 95% CI. Pass if >= 15%.
      yes and yes+maybe are also shown per arm.
  (5) share of completers (done = 1) with beta_click = yes, Wilson 95% CI. Pass if >= 15%.

Comparisons (pre-named; Holm-corrected over the six pre-named tests (a)-(d), Spearman, price experiment)
  (a) heavy savers (saved_n in 11_30, 31_60, 60p) vs light (0, 1_10) on C1
  (b) in_target vs not on the respondent mean of C1, C2, C4, C5
  (c) Austrian vs international (origin at vs eu/non_eu) on the same respondent mean; only with >= 10 per group
  (d) Vienna vs elsewhere on C1
  Welch t-test and Mann-Whitney U are both reported; Cohen's d (pooled SD) with bootstrap CI; rank-biserial r with
  bootstrap CI. Spearman: saved_n (ordinal 0..4) vs C1. Price experiment: yes vs not yes across the three arms
  (chi-square if all expected counts >= 5, else a Monte Carlo exact test), Cramer's V, pairwise odds ratios.
  The price result is exploratory (small n per arm). All tests use usable respondents.

Never claim more than the data: every table carries n; an estimate resting on fewer than 10 observations is
replaced by "n too small".
"""
from __future__ import annotations

import argparse
import io
import math
import sys
import textwrap
import zlib
from pathlib import Path

import numpy as np
import pandas as pd
from scipy import stats

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt  # noqa: E402

HERE = Path(__file__).resolve().parent
SEED = 4814
N_BOOT = 5000
N_BOOT_SMALL = 2000  # rank-biserial and Spearman intervals (loop-based)
MIN_N = 10
STAMP_TEXT = "SYNTHETIC TEST DATA"

INK, CREME, MENTHE, VERVEINE, BRUME = "#111111", "#FAF7F0", "#35C8B4", "#A4CF4A", "#C2F2E4"
GREY, GREY_L, GREY_M = "#8A867B", "#E4DFD0", "#BDB8A9"

REQUIRED = ["age_band", "city", "status", "out_freq", "save", "t_a", "t_b", "t_c", "t_d", "top1", "f_top", "solve_main", "pay_open"]
T_KEYS = ["t_a", "t_b", "t_c", "t_d"]
FR_KEYS = ["fr_find", "fr_save", "fr_decide", "fr_go", "fr_after"]
TOPI = {"a": 0, "b": 1, "c": 2, "d": 3}
VISITED = {"none": 0.0, "few": 0.15, "half": 0.5, "most": 0.8, "nearly_all": 0.95}
SAVED_ORD = {"0": 0, "1_10": 1, "11_30": 2, "31_60": 3, "60p": 4}
HEAVY = {"11_30", "31_60", "60p"}
LIGHT = {"0", "1_10"}
SCALE_VARS_FALLBACK = T_KEYS + FR_KEYS + ["f_top", "solve_main", "pay_open", "c_weekly"]

SYNTH = False  # set in main()


# ---------------------------------------------------------------------------------------------------------------
# statistics helpers
# ---------------------------------------------------------------------------------------------------------------
def rng_for(name: str) -> np.random.Generator:
    return np.random.default_rng([SEED, zlib.crc32(name.encode())])


def score(v):
    return (np.asarray(v, dtype=float) - 1.0) * 25.0


def wilson(k: int, n: int, z: float = 1.959964) -> tuple[float, float, float]:
    if n <= 0:
        return (math.nan, math.nan, math.nan)
    p = k / n
    d = 1 + z * z / n
    c = (p + z * z / (2 * n)) / d
    h = z * math.sqrt(p * (1 - p) / n + z * z / (4 * n * n)) / d
    return (p, max(0.0, c - h), min(1.0, c + h))


def boot_means(x: np.ndarray, rng: np.random.Generator, B: int = N_BOOT) -> np.ndarray:
    n = len(x)
    out = np.empty(B)
    step = max(1, int(4e6 // max(n, 1)))
    for s in range(0, B, step):
        k = min(step, B - s)
        out[s : s + k] = x[rng.integers(0, n, (k, n))].mean(axis=1)
    return out


def mean_ci(x, name: str) -> tuple[float, float, float]:
    x = np.asarray(x, dtype=float)
    x = x[np.isfinite(x)]
    if len(x) < MIN_N:
        return (math.nan, math.nan, math.nan)
    d = boot_means(x, rng_for(name))
    lo, hi = np.percentile(d, [2.5, 97.5])
    return (float(x.mean()), float(lo), float(hi))


def holm(pvals, m_total: int | None = None) -> np.ndarray:
    p = np.asarray(pvals, dtype=float)
    out = np.full(len(p), np.nan)
    ok = np.where(np.isfinite(p))[0]
    m = m_total if m_total is not None else len(ok)
    order = ok[np.argsort(p[ok])]
    run = 0.0
    for rank, i in enumerate(order):
        run = max(run, (m - rank) * p[i])
        out[i] = min(1.0, run)
    return out


def odds_ratio(a: int, b: int, c: int, d: int):
    """2x2 [[a, b], [c, d]] -> OR with Woolf CI (0.5 added to every cell if one is zero)."""
    if min(a, b, c, d) == 0:
        a, b, c, d = a + 0.5, b + 0.5, c + 0.5, d + 0.5
    orr = (a * d) / (b * c)
    se = math.sqrt(1 / a + 1 / b + 1 / c + 1 / d)
    return orr, math.exp(math.log(orr) - 1.959964 * se), math.exp(math.log(orr) + 1.959964 * se)


def cohen_kappa_arrays(x: np.ndarray, y: np.ndarray) -> float:
    labs = np.unique(np.concatenate([x, y]))
    po = float(np.mean(x == y))
    pe = float(sum(np.mean(x == l) * np.mean(y == l) for l in labs))
    return (po - pe) / (1 - pe) if pe < 1 else math.nan


def fnum(x, dp: int = 1) -> str:
    if x is None or (isinstance(x, float) and not math.isfinite(x)):
        return "-"
    return f"{x:.{dp}f}"


def fpct(x, dp: int = 1) -> str:
    return "-" if x is None or not math.isfinite(x) else f"{100 * x:.{dp}f}%"


def fp(p) -> str:
    if p is None or not math.isfinite(p):
        return "-"
    return "<0.001" if p < 0.001 else f"{p:.3f}"


# ---------------------------------------------------------------------------------------------------------------
# output helpers
# ---------------------------------------------------------------------------------------------------------------
class Report:
    def __init__(self) -> None:
        self.lines: list[str] = []

    def h(self, level: int, text: str) -> None:
        self.lines += ["", "#" * level + " " + text, ""]

    def p(self, text: str = "") -> None:
        self.lines.append(text)

    def table(self, df: pd.DataFrame, note: str | None = None) -> None:
        if df is None or len(df) == 0:
            self.lines.append("_(no rows)_")
            return
        cols = list(df.columns)
        if self.lines and self.lines[-1] != "":
            self.lines.append("")
        self.lines.append("| " + " | ".join(str(c) for c in cols) + " |")
        self.lines.append("|" + "|".join("---" for _ in cols) + "|")
        for _, r in df.iterrows():
            self.lines.append("| " + " | ".join("-" if (isinstance(v, float) and not math.isfinite(v)) else str(v).replace("|", "\\|") for v in r.values) + " |")
        if note:
            self.lines.append("")
            self.lines.append(f"_{note}_")
        self.lines.append("")


def save_table(df: pd.DataFrame, path: Path) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("w", encoding="utf-8", newline="") as f:
        if SYNTH:
            f.write(f"# {STAMP_TEXT}\n")
        df.to_csv(f, index=False)


def new_fig(w: float, h: float, title: str, sub: str | None = None):
    fig, ax = plt.subplots(figsize=(w, h), facecolor=CREME)
    ax.set_facecolor(CREME)
    for s in ("top", "right"):
        ax.spines[s].set_visible(False)
    for s in ("left", "bottom"):
        ax.spines[s].set_color(GREY)
    ax.tick_params(colors=INK, labelsize=10)
    fig.text(0.02, 0.975, title, ha="left", va="top", fontsize=13, color=INK, weight="bold")
    if sub:
        fig.text(0.02, 0.925, sub, ha="left", va="top", fontsize=9.5, color=GREY)
    return fig, ax


def finish_fig(fig, path: Path, footer: str, top: float = 0.86, left: float = 0.1, bottom: float = 0.12) -> None:
    fig.text(0.02, 0.012, footer, ha="left", va="bottom", fontsize=8, color=GREY)
    if SYNTH:
        fig.text(0.5, 0.5, STAMP_TEXT, rotation=25, ha="center", va="center", fontsize=42, color="#B00020", alpha=0.13, weight="bold")
        fig.text(0.98, 0.975, STAMP_TEXT, ha="right", va="top", fontsize=10, color="#B00020", weight="bold")
    path.parent.mkdir(parents=True, exist_ok=True)
    fig.subplots_adjust(top=top, bottom=bottom, left=left, right=0.97)
    fig.savefig(path, dpi=300, facecolor=CREME)
    plt.close(fig)


def wrap(s: str, width: int) -> str:
    return "\n".join(textwrap.wrap(s, width)) or s


# ---------------------------------------------------------------------------------------------------------------
# loading and derived columns
# ---------------------------------------------------------------------------------------------------------------
def is_numeric_col(c: str) -> bool:
    return c in {"id", "v", "consent", "done", "extra", "active_seconds", "wall_seconds", "synthetic", "c_weekly"} or c in SCALE_VARS_FALLBACK \
        or c.startswith("ms_") or c.endswith("_chars") or "__" in c


def read_wide(path: Path) -> pd.DataFrame:
    text = path.read_text(encoding="utf-8")
    lines = text.splitlines(keepends=True)
    i = 0
    while i < len(lines) and lines[i].startswith("#"):
        i += 1
    df = pd.read_csv(io.StringIO("".join(lines[i:])), dtype=str, keep_default_na=False)
    for c in df.columns:
        if is_numeric_col(c):
            df[c] = pd.to_numeric(df[c].replace("", np.nan), errors="coerce")
        else:
            df[c] = df[c].replace("", np.nan)
    return df


def read_codebook(path: Path):
    if not path.exists():
        return None
    cb = pd.read_csv(path, dtype=str, keep_default_na=False)
    return cb


class Book:
    """Question texts, labels and the screen order from codebook.csv (optional)."""

    def __init__(self, cb: pd.DataFrame | None):
        self.cb = cb
        self.rows = {} if cb is None else {r["variable"]: r for r in cb.to_dict("records")}
        self.flow = [] if cb is None else [v[3:] for v in cb["variable"] if v.startswith("ms_")]

    def labels(self, var: str) -> dict[str, str]:
        r = self.rows.get(var)
        if not r or not r.get("allowed_values"):
            return {}
        a, b = r["allowed_values"].split("|"), r["allowed_labels_en"].split("|")
        return dict(zip(a, b)) if len(a) == len(b) else {}

    def order(self, var: str) -> list[str]:
        r = self.rows.get(var)
        return r["allowed_values"].split("|") if r and r.get("allowed_values") else []

    def question(self, var: str) -> str:
        r = self.rows.get(var)
        return r["question_en"] if r else var

    def row_label(self, var: str, group: list[str]) -> str:
        """Grid row text: the question minus the screen question that all rows of the grid share."""
        qs = [self.question(v) for v in group]
        pre = ""
        if all(q != v for q, v in zip(qs, group)):
            pre = _common_prefix(qs)
        t = self.question(var)
        return t[len(pre):].strip() if pre and t.startswith(pre) else t

    def scale_labels(self, var: str) -> list[str]:
        r = self.rows.get(var)
        if not r or not r.get("scale"):
            return ["1", "2", "3", "4", "5"]
        body = r["scale"].split(" (ends:")[0]
        parts = [p.split("=", 1)[1] for p in body.split("; ") if "=" in p]
        return parts if len(parts) == 5 else ["1", "2", "3", "4", "5"]

    def screen_of(self, var: str) -> str | None:
        r = self.rows.get(var)
        return r["screen"] if r else None

    def types(self, t: str) -> list[str]:
        return [v for v, r in self.rows.items() if r["type"] == t]


def _common_prefix(strs: list[str]) -> str:
    if not strs:
        return ""
    s1, s2 = min(strs), max(strs)
    i = 0
    while i < len(s1) and i < len(s2) and s1[i] == s2[i]:
        i += 1
    pre = s1[:i]
    cut = max(pre.rfind("?"), pre.rfind(":"), pre.rfind("."))
    return pre[: cut + 1] if cut >= 0 else pre


def col(df: pd.DataFrame, name: str) -> pd.Series:
    return df[name] if name in df.columns else pd.Series(np.nan, index=df.index)


def derive(df: pd.DataFrame) -> tuple[pd.DataFrame, dict]:
    df = df.copy()
    df["arm"] = col(df, "arm").astype("string")
    done = col(df, "done").fillna(0) == 1
    consent = col(df, "consent").fillna(0) == 1
    answered = pd.concat([col(df, c).notna() for c in REQUIRED], axis=1).all(axis=1)
    u18 = col(df, "age_band") == "u18"
    t = df[[c for c in T_KEYS if c in df.columns]]
    f = df[[c for c in FR_KEYS if c in df.columns]]
    t_const = (t.notna().all(axis=1) & (t.max(axis=1) == t.min(axis=1))) if t.shape[1] == 4 else pd.Series(False, index=df.index)
    f_const = (f.notna().all(axis=1) & (f.max(axis=1) == f.min(axis=1))) if f.shape[1] == 5 else pd.Series(False, index=df.index)
    straight = t_const & f_const
    active = col(df, "active_seconds")
    med = float(active[done].median()) if done.any() else math.nan
    cutoff = med / 3 if math.isfinite(med) else math.nan
    fast_ok = active >= cutoff if math.isfinite(cutoff) else pd.Series(False, index=df.index)
    m1 = consent
    m2 = m1 & done
    m3 = m2 & answered
    m4 = m3 & ~u18
    m5 = m4 & ~straight
    m6 = m5 & fast_ok
    df["usable"] = m6
    save = col(df, "save").fillna("").str.split("|")
    other_save = save.apply(lambda l: any(x not in ("", "none") for x in l))
    df["in_target"] = (
        col(df, "age_band").isin(["20_24", "25_29", "30_35"]) & col(df, "out_freq").isin(["3_4", "5_8", "9p"]) & other_save
    )
    # scores
    T = df[[c for c in T_KEYS if c in df.columns]].to_numpy(float) if all(c in df.columns for c in T_KEYS) else np.full((len(df), 4), np.nan)
    ti = col(df, "top1").map(TOPI)
    c1 = np.full(len(df), np.nan)
    ok = ti.notna().to_numpy()
    c1[ok] = score(T[np.where(ok)[0], ti[ok].astype(int).to_numpy()])
    df["C1"] = c1
    df["C2"] = score(col(df, "f_top"))
    df["C4"] = 100 - score(col(df, "solve_main"))
    df["C5"] = score(col(df, "pay_open"))
    df["m4"] = df[["C1", "C2", "C4", "C5"]].mean(axis=1, skipna=False)
    info = dict(
        median_active=med, cutoff=cutoff, started=len(df), consent=int(m1.sum()), completed=int(m2.sum()), answered=int(m3.sum()),
        not_u18=int(m4.sum()), not_straight=int(m5.sum()), usable=int(m6.sum()),
        u18=int(u18.sum()), straight_all=int((straight & done).sum()), slow_fail=int((done & ~fast_ok).sum()),
    )
    return df, info


# ---------------------------------------------------------------------------------------------------------------
# Insight Score
# ---------------------------------------------------------------------------------------------------------------
def insight(d: pd.DataFrame, name: str) -> dict | None:
    d = d.dropna(subset=["C1", "C2", "C4", "C5", "top1"])
    d = d[d["top1"].isin(TOPI.keys())]
    n = len(d)
    if n < MIN_N:
        return {"n": n, "small": True}
    C = d[["C1", "C2", "C4", "C5"]].to_numpy(float)
    top = d["top1"].map(TOPI).to_numpy(int)
    cnt = np.bincount(top, minlength=4)
    c3 = cnt.max() / n * 100
    comps = np.array([C[:, 0].mean(), C[:, 1].mean(), c3, C[:, 2].mean(), C[:, 3].mean()])
    point = comps.mean()
    m = C.mean(axis=1)
    rng = rng_for(name)
    draws = np.empty((N_BOOT, 6))  # C1..C5, score
    dd = np.empty(N_BOOT)
    step = max(1, int(2e6 // (n * 4)))
    for s in range(0, N_BOOT, step):
        k = min(step, N_BOOT - s)
        idx = rng.integers(0, n, (k, n))
        cm = C[idx].mean(axis=1)  # k,4
        tc = (top[idx][..., None] == np.arange(4)).sum(axis=1)  # k,4
        c3b = tc.max(axis=1) / n * 100
        comp = np.column_stack([cm[:, 0], cm[:, 1], c3b, cm[:, 2], cm[:, 3]])
        draws[s : s + k, :5] = comp
        draws[s : s + k, 5] = comp.mean(axis=1)
        mm = m[idx]
        sd = mm.std(axis=1, ddof=1)
        dd[s : s + k] = np.where(sd > 0, (mm.mean(axis=1) - 70) / np.where(sd > 0, sd, 1), np.nan)
    ci = np.percentile(draws, [2.5, 97.5], axis=0)
    sdm = m.std(ddof=1)
    return dict(
        n=n, small=False, comps=comps, point=point, ci_comps=ci[:, :5], ci=(ci[0, 5], ci[1, 5]),
        p70=float(np.mean(draws[:, 5] < 70)), p80=float(np.mean(draws[:, 5] < 80)),
        mean_m=float(m.mean()), d=float((m.mean() - 70) / sdm) if sdm > 0 else math.nan,
        d_ci=tuple(np.nanpercentile(dd, [2.5, 97.5])), modal=["a", "b", "c", "d"][int(cnt.argmax())], cnt=cnt,
    )


# ---------------------------------------------------------------------------------------------------------------
# sections
# ---------------------------------------------------------------------------------------------------------------
class Ctx:
    def __init__(self, df, U, T, info, book, rep, out):
        self.df, self.U, self.T, self.info, self.book, self.rep, self.out = df, U, T, info, book, rep, out
        self.tables = out / "tables"
        self.figs = out / "figures"

    def footer(self, n: int, what: str = "usable respondents") -> str:
        return f"n = {n} {what}. Bucketlist survey, WU Marketing & Innovation."


def section_flow(c: Ctx) -> None:
    r, i, df = c.rep, c.info, c.df
    r.h(2, "1. Sample and flow")
    steps = [
        ("Started (rows in the export)", i["started"]),
        ("  with consent", i["consent"]),
        ("  completed (done = 1)", i["completed"]),
        ("  all required questions answered", i["answered"]),
        ("  not under 18", i["not_u18"]),
        ("  not straight-lining", i["not_straight"]),
        ("  fast enough (>= 1/3 of median active seconds)", i["usable"]),
    ]
    rows, prev = [], None
    for lbl, n in steps:
        rows.append({"step": lbl, "n": n, "pct_of_started": fpct(n / i["started"]) if i["started"] else "-", "removed_here": "" if prev is None else prev - n})
        prev = n
    t = pd.DataFrame(rows)
    save_table(t, c.tables / "flow.csv")
    r.table(t, f"Usable = last row (n = {i['usable']}). Median active seconds of completers = {fnum(i['median_active'], 1)}; cut-off = {fnum(i['cutoff'], 1)} s.")
    nt = int(c.T.shape[0])
    r.p(f"- Under 18 (stopped at the age question): n = {i['u18']}")
    r.p(f"- Straight-liners among completers: n = {i['straight_all']}; too fast among completers: n = {i['slow_fail']}")
    r.p(f"- In target (usable and in_target): n = {nt} of {i['usable']} usable")

    # completion by channel
    started = df
    g = started.assign(src=started["src"].fillna("(none)")).groupby("src")
    rows = []
    for k, d in g:
        n, done = len(d), int((d["done"] == 1).sum())
        p, lo, hi = wilson(done, n)
        small = n < MIN_N
        rows.append({"channel (src)": k, "started": n, "completed": done, "completion_rate": "n too small" if small else fpct(p),
                     "ci95": "n too small" if small else f"[{fpct(lo)}, {fpct(hi)}]", "usable": int(d["usable"].sum())})
    t = pd.DataFrame(rows).sort_values("started", ascending=False)
    save_table(t, c.tables / "completion_by_channel.csv")
    r.h(3, "Completion by channel")
    r.table(t, "Rates rest on all starters of the channel; Wilson 95% intervals.")

    # composition of the usable sample
    r.h(3, "Composition of the usable sample")
    comp_rows = []
    for var in ["src", "age_band", "city", "status", "dev", "lang", "arm", "origin", "new_in_city"]:
        if var not in df.columns:
            continue
        for lvl, grp in (("started", df), ("completers", df[df["done"] == 1]), ("usable", c.U)):
            s = grp[var].fillna("(none)" if var == "src" else np.nan).dropna() if var != "src" else grp[var].fillna("(none)")
            N = len(s)
            for k, n in s.value_counts().items():
                p, lo, hi = wilson(int(n), N)
                comp_rows.append({"group": lvl, "variable": var, "level": k, "n": int(n), "N_answered": N,
                                  "pct": p if N >= MIN_N else math.nan, "ci_lo": lo if N >= MIN_N else math.nan, "ci_hi": hi if N >= MIN_N else math.nan,
                                  "note": "" if N >= MIN_N else "n too small"})
    t = pd.DataFrame(comp_rows)
    save_table(t, c.tables / "composition.csv")
    if len(t):
        u = t[t["group"] == "usable"].copy()
        u["pct"] = u.apply(lambda x: "n too small" if x["note"] else fpct(x["pct"]), axis=1)
        u["ci95"] = u.apply(lambda x: "" if x["note"] else f"[{fpct(x['ci_lo'])}, {fpct(x['ci_hi'])}]", axis=1)
        r.table(u[["variable", "level", "n", "N_answered", "pct", "ci95"]], "Usable respondents. origin and new_in_city come from the optional block (N_answered shows how many took it). The tables/composition.csv file also has started and completers.")
    # randomisation check
    arm_ct = df["arm"].dropna().value_counts().sort_index()
    if len(arm_ct) >= 2 and arm_ct.sum() >= 30:
        chi = stats.chisquare(arm_ct.values)
        r.p(f"Price-arm balance among all starters ({', '.join(f'{k}: {v}' for k, v in arm_ct.items())}): chi-square goodness of fit vs equal shares = {chi.statistic:.2f}, df = {len(arm_ct) - 1}, p = {fp(chi.pvalue)} (n = {int(arm_ct.sum())}).")


def section_dropoff(c: Ctx) -> None:
    r, df, book = c.rep, c.df, c.book
    r.h(2, "2. Drop-off, missing data and time")
    if book.flow:
        flow = book.flow
        idx = {s: k for k, s in enumerate(flow)}
        ans_screen = {v.removesuffix("_chars") if row["type"] == "text_len" else v: row["screen"] for v, row in book.rows.items()
                      if row["type"] in ("single", "multi", "scale", "text_len") and row["screen"] in idx}
        reach = []
        for _, row in df.iterrows():
            k = idx.get(row.get("last_screen"), 0)
            for v, s in ans_screen.items():
                vv = v + "_chars" if book.rows.get(v + "_chars", {}).get("type") == "text_len" else v
                if vv in df.columns and pd.notna(row[vv]):
                    k = max(k, idx[s])
            if row.get("done") == 1:
                k = max(k, idx.get("thanks", 0))
            reach.append(k)
        reach = np.array(reach)
        thanks_i = idx.get("thanks", len(flow))
        extra_n = int((df["extra"] == 1).sum()) if "extra" in df else 0
        rows, prev = [], None
        for s, k in idx.items():
            n = int((reach >= k).sum())
            is_extra = k > thanks_i
            base = extra_n if is_extra else len(df)
            lost = "" if (prev is None or is_extra) else prev - n
            rows.append({"screen": ("+ " if is_extra else "") + s, "reached": n, "pct": fpct(n / base) if base >= MIN_N else "n too small",
                         "lost_vs_previous": lost})
            if not is_extra:
                prev = n
        t = pd.DataFrame(rows)
        save_table(t, c.tables / "dropoff.csv")
        r.h(3, "Drop-off: respondents who reached each screen")
        r.table(t, f"Base: all {len(df)} starters (optional block, marked +: the {extra_n} who took it). A screen counts as reached when it is the last screen stored or an answer on it exists.")
        c.reach = (flow, reach, thanks_i)
    else:
        r.p("_codebook.csv not found next to the input: drop-off table skipped._")
        c.reach = None

    # missing data
    r.h(3, "Missing data per question (n answered)")
    if book.rows:
        comp = df[df["done"] == 1]
        extra = df[df["extra"] == 1] if "extra" in df else df.iloc[0:0]
        flow = book.flow
        thanks_i = flow.index("thanks") if "thanks" in flow else len(flow)
        rows = []
        for v, row in book.rows.items():
            if row["type"] not in ("single", "multi", "scale") or v not in df.columns:
                continue
            is_extra = row["screen"] in flow and flow.index(row["screen"]) > thanks_i
            base = extra if is_extra else comp
            n = int(base[v].notna().sum())
            rows.append({"variable": v, "screen": row["screen"], "base": "optional block takers" if is_extra else "completers", "N_base": len(base),
                         "n_answered": n, "pct_answered": fpct(n / len(base)) if len(base) else "-", "note": row.get("note", "")})
        t = pd.DataFrame(rows)
        save_table(t, c.tables / "missing_data.csv")
        r.table(t[["variable", "base", "N_base", "n_answered", "pct_answered", "note"]], "Open answers (e_today, e_nopay, e_must) are not in the wide file; their lengths are in the *_chars columns.")
    else:
        r.p("_codebook.csv not found: missing-data table skipped._")

    # time
    comp = df[df["done"] == 1]
    a = comp["active_seconds"].dropna()
    w = comp["wall_seconds"].dropna()
    r.h(3, "Completion time of completers")
    if len(a) >= MIN_N:
        r.p(f"- Active seconds (sum over screens), n = {len(a)}: median {a.median():.0f}, 90th percentile {a.quantile(.9):.0f}, mean {a.mean():.0f}, min {a.min():.0f}, max {a.max():.0f}.")
        if len(w):
            r.p(f"- Wall-clock seconds (includes pauses), n = {len(w)}: median {w.median():.0f}, 90th percentile {w.quantile(.9):.0f}.")
        t = pd.DataFrame([{"measure": "active_seconds", "n": len(a), "median": a.median(), "p90": a.quantile(.9), "mean": a.mean()},
                          {"measure": "wall_seconds", "n": len(w), "median": w.median() if len(w) else math.nan, "p90": w.quantile(.9) if len(w) else math.nan, "mean": w.mean() if len(w) else math.nan}])
        save_table(t, c.tables / "completion_time.csv")
    else:
        r.p(f"Completion time: n too small (n = {len(a)}).")


def scale_table(c: Ctx, df: pd.DataFrame, group: str) -> pd.DataFrame:
    book = c.book
    vars_ = [v for v in (book.types("scale") if book.rows else SCALE_VARS_FALLBACK) if v in df.columns]
    rows = []
    for v in vars_:
        x = df[v].dropna().to_numpy(float)
        n = len(x)
        row = {"group": group, "variable": v, "n": n}
        if n < MIN_N:
            row.update({"mean_1to5": math.nan, "score_0_100": math.nan, "ci_lo": math.nan, "ci_hi": math.nan, "sd_score": math.nan,
                        "top2_share": math.nan, "top2_lo": math.nan, "top2_hi": math.nan, "note": "n too small"})
        else:
            m, lo, hi = mean_ci(score(x), f"scale:{group}:{v}")
            p, plo, phi = wilson(int((x >= 4).sum()), n)
            row.update({"mean_1to5": x.mean(), "score_0_100": m, "ci_lo": lo, "ci_hi": hi, "sd_score": score(x).std(ddof=1),
                        "top2_share": p, "top2_lo": plo, "top2_hi": phi, "note": ""})
        rows.append(row)
    return pd.DataFrame(rows)


def cat_table(c: Ctx, df: pd.DataFrame, group: str) -> pd.DataFrame:
    book = c.book
    rows = []
    if not book.rows:
        return pd.DataFrame()
    for v, row in book.rows.items():
        if v not in df.columns:
            continue
        if row["type"] == "single":
            s = df[v].dropna()
            N = len(s)
            lab = book.labels(v)
            for lvl in book.order(v):
                k = int((s == lvl).sum())
                p, lo, hi = wilson(k, N)
                ok = N >= MIN_N
                rows.append({"group": group, "variable": v, "level": lvl, "label_en": lab.get(lvl, lvl), "n": k, "N": N,
                             "pct": p if ok else math.nan, "ci_lo": lo if ok else math.nan, "ci_hi": hi if ok else math.nan, "note": "" if ok else "n too small"})
        elif row["type"] == "dummy":
            var, lvl = v.split("__", 1)
            s = df[v].dropna()
            N = len(s)
            k = int((s == 1).sum())
            p, lo, hi = wilson(k, N)
            ok = N >= MIN_N
            rows.append({"group": group, "variable": var + " (multi)", "level": lvl, "label_en": book.labels(var).get(lvl, lvl), "n": k, "N": N,
                         "pct": p if ok else math.nan, "ci_lo": lo if ok else math.nan, "ci_hi": hi if ok else math.nan, "note": "" if ok else "n too small"})
    return pd.DataFrame(rows)


def section_descriptives(c: Ctx) -> None:
    r, U = c.rep, c.U
    r.h(2, "3. Descriptives (usable respondents)")
    if len(U) == 0:
        r.p("No usable respondents yet.")
        return
    t = scale_table(c, U, "usable")
    save_table(t, c.tables / "scales_usable.csv")
    save_table(scale_table(c, c.T, "in_target"), c.tables / "scales_in_target.csv")
    r.h(3, "Scale questions (0-100 score, bootstrap 95% CI; top-2 box = answers 4 or 5 with Wilson CI)")
    show = t.copy()
    for k in ("score_0_100", "ci_lo", "ci_hi", "sd_score"):
        show[k] = show[k].map(lambda x: fnum(x, 1))
    show["mean_1to5"] = show["mean_1to5"].map(lambda x: fnum(x, 2))
    show["top2"] = show.apply(lambda x: "n too small" if x["note"] else f"{fpct(x['top2_share'])} [{fpct(x['top2_lo'])}, {fpct(x['top2_hi'])}]", axis=1)
    show["score [ci95]"] = show.apply(lambda x: "n too small" if x["note"] else f"{x['score_0_100']} [{x['ci_lo']}, {x['ci_hi']}]", axis=1)
    r.table(show[["variable", "n", "mean_1to5", "score [ci95]", "sd_score", "top2"]],
            "friction rows (fr_*) read: higher = more annoying; solve_main: higher = better solved (C4 inverts it).")
    ct = cat_table(c, U, "usable")
    save_table(ct, c.tables / "categorical_usable.csv")
    save_table(cat_table(c, c.T, "in_target"), c.tables / "categorical_in_target.csv")
    if len(ct):
        s = ct.copy()
        s["pct"] = s.apply(lambda x: "n too small" if x["note"] else fpct(x["pct"]), axis=1)
        s["ci95"] = s.apply(lambda x: "" if x["note"] else f"[{fpct(x['ci_lo'])}, {fpct(x['ci_hi'])}]", axis=1)
        r.h(3, "Single-choice and multi-choice questions")
        r.table(s[["variable", "label_en", "n", "N", "pct", "ci95"]], "Multi-choice questions: share of respondents who ticked the option. N = respondents who answered the question.")


def section_insight(c: Ctx) -> None:
    r = c.rep
    r.h(2, "4. Insight Score (pass mark 1)")
    res, rows_c, rows_s = {}, [], []
    names = ["C1 tension strength", "C2 frequency", "C3 agreement on top tension", "C4 unresolved (100 - solves)", "C5 openness to pay"]
    for g, d in (("in_target", c.T), ("usable", c.U)):
        out = insight(d, f"insight:{g}")
        res[g] = out
        if out is None or out.get("small"):
            rows_s.append({"group": g, "n": 0 if out is None else out["n"], "note": "n too small"})
            continue
        for k, nm in enumerate(names):
            rows_c.append({"group": g, "n": out["n"], "component": nm, "estimate": out["comps"][k], "ci_lo": out["ci_comps"][0][k], "ci_hi": out["ci_comps"][1][k]})
        rows_s.append({
            "group": g, "n": out["n"], "insight_score": out["point"], "ci_lo": out["ci"][0], "ci_hi": out["ci"][1],
            "p_boot_below_70": out["p70"], "p_boot_below_80": out["p80"], "respondent_mean_C1_C2_C4_C5": out["mean_m"],
            "cohen_d_vs_70": out["d"], "d_ci_lo": out["d_ci"][0], "d_ci_hi": out["d_ci"][1],
            "modal_top1": out["modal"], "pass_continue_70": out["point"] >= 70, "pass_build_80": out["point"] >= 80,
            "ci_lower_above_70": out["ci"][0] >= 70, "note": "",
        })
    c.insight = res
    ts = pd.DataFrame(rows_s)
    save_table(ts, c.tables / "insight_summary.csv")
    if rows_c:
        tc = pd.DataFrame(rows_c)
        save_table(tc, c.tables / "insight_components.csv")
    for g in ("in_target", "usable"):
        out = res.get(g)
        label = {"in_target": "in-target usable respondents", "usable": "all usable respondents"}[g]
        if out is None or out.get("small"):
            r.p(f"**{label}**: n = {0 if out is None else out['n']}: n too small (need at least {MIN_N}).")
            continue
        r.h(3, f"{label} (n = {out['n']})")
        comp = pd.DataFrame({
            "component": names + ["Insight Score"],
            "estimate": [fnum(v, 1) for v in out["comps"]] + [fnum(out["point"], 1)],
            "ci95": [f"[{fnum(out['ci_comps'][0][k], 1)}, {fnum(out['ci_comps'][1][k], 1)}]" for k in range(5)] + [f"[{fnum(out['ci'][0], 1)}, {fnum(out['ci'][1], 1)}]"],
            "n": out["n"],
        })
        r.table(comp, f"Bootstrap, {N_BOOT} resamples over respondents, seed {SEED}; C3 recomputed in every resample.")
        verdict = "build (>= 80)" if out["point"] >= 80 else ("continue (>= 70)" if out["point"] >= 70 else "below the 70 bar")
        r.p(f"- **Insight Score {fnum(out['point'], 1)}** [{fnum(out['ci'][0], 1)}, {fnum(out['ci'][1], 1)}] -> {verdict} on the point estimate. The CI lower bound is {'above' if out['ci'][0] >= 70 else 'not above'} 70.")
        r.p(f"- Share of bootstrap draws below 70: {fp(out['p70'])}; below 80: {fp(out['p80'])} (n = {out['n']}).")
        r.p(f"- Respondent-level mean of C1, C2, C4, C5: {fnum(out['mean_m'], 1)}; Cohen's d vs 70 = {fnum(out['d'], 2)} [{fnum(out['d_ci'][0], 2)}, {fnum(out['d_ci'][1], 2)}].")
        top = ", ".join(f"{k}: {int(v)} ({fpct(v / out['n'])})" for k, v in zip("abcd", out["cnt"]))
        r.p(f"- top1 choices (n = {out['n']}): {top}. Modal statement: {out['modal']}.")


def pass_marks(c: Ctx) -> None:
    r, U, T, df = c.rep, c.U, c.T, c.df
    r.h(2, "5. Pass marks")
    rows = []
    # 1
    for g in ("usable", "in_target"):
        out = c.insight.get(g)
        if out and not out.get("small"):
            rows.append({"mark": "1 Insight Score", "population": g, "n": out["n"], "estimate": fnum(out["point"], 1), "ci95": f"[{fnum(out['ci'][0], 1)}, {fnum(out['ci'][1], 1)}]",
                         "bar": ">= 70 continue, >= 80 build", "verdict": "BUILD" if out["point"] >= 80 else ("CONTINUE" if out["point"] >= 70 else "below bar")})
        else:
            rows.append({"mark": "1 Insight Score", "population": g, "n": 0 if not out else out["n"], "estimate": "n too small", "ci95": "", "bar": ">= 70 / >= 80", "verdict": "n too small"})
    # 2
    for g, d in (("usable", U), ("in_target", T)):
        x = d[d["visited_share"].notna()] if "visited_share" in d else d.iloc[0:0]
        if "saved_n" in x:
            x = x[x["saved_n"] != "0"]
        u = 1 - x["visited_share"].map(VISITED).dropna().to_numpy(float)
        n = len(u)
        if n < MIN_N:
            rows.append({"mark": "2 Saved places not visited", "population": g, "n": n, "estimate": "n too small", "ci95": "", "bar": ">= 50%", "verdict": "n too small"})
        else:
            m, lo, hi = mean_ci(u, f"pm2:{g}")
            rows.append({"mark": "2 Saved places not visited", "population": g, "n": n, "estimate": fpct(m), "ci95": f"[{fpct(lo)}, {fpct(hi)}]", "bar": ">= 50%",
                         "verdict": "PASS" if m >= 0.5 else "fail"})
    # 3
    n = len(U)
    k = len(T)
    if n < MIN_N:
        rows.append({"mark": "3 In target", "population": "usable", "n": n, "estimate": "n too small", "ci95": "", "bar": "> 50%", "verdict": "n too small"})
    else:
        p, lo, hi = wilson(k, n)
        rows.append({"mark": "3 In target", "population": "usable", "n": n, "estimate": fpct(p), "ci95": f"[{fpct(lo)}, {fpct(hi)}]", "bar": "> 50%", "verdict": "PASS" if p > 0.5 else "fail"})
    # 4
    for g, d in (("usable", U), ("in_target", T)):
        x = d[(d["arm"] == "299") & d["keep_plus"].notna()] if "keep_plus" in d else d.iloc[0:0]
        n = len(x)
        if n < MIN_N:
            rows.append({"mark": "4 Keeps Plus at 2.99 (yes)", "population": g, "n": n, "estimate": "n too small", "ci95": "", "bar": ">= 15%", "verdict": "n too small"})
        else:
            p, lo, hi = wilson(int((x["keep_plus"] == "yes").sum()), n)
            rows.append({"mark": "4 Keeps Plus at 2.99 (yes)", "population": g, "n": n, "estimate": fpct(p), "ci95": f"[{fpct(lo)}, {fpct(hi)}]", "bar": ">= 15%", "verdict": "PASS" if p >= 0.15 else "fail"})
    # 5
    comp = df[df["done"] == 1]
    n = len(comp)
    if "beta_click" not in comp or comp["beta_click"].isna().all():
        rows.append({"mark": "5 Beta tap (yes)", "population": "completers", "n": n, "estimate": "not asked", "ci95": "", "bar": ">= 15%", "verdict": "not asked (beta question removed from the survey)"})
    elif n < MIN_N:
        rows.append({"mark": "5 Beta tap (yes)", "population": "completers", "n": n, "estimate": "n too small", "ci95": "", "bar": ">= 15%", "verdict": "n too small"})
    else:
        k = int((comp["beta_click"] == "yes").sum())
        p, lo, hi = wilson(k, n)
        miss = int(comp["beta_click"].isna().sum()) if "beta_click" in comp else n
        rows.append({"mark": "5 Beta tap (yes)", "population": f"completers (denominator = all completers, {miss} without an answer count as no)", "n": n, "estimate": fpct(p),
                     "ci95": f"[{fpct(lo)}, {fpct(hi)}]", "bar": ">= 15%", "verdict": "PASS" if p >= 0.15 else "fail"})
    t = pd.DataFrame(rows)
    save_table(t, c.tables / "pass_marks.csv")
    r.table(t, "Verdicts use the point estimate, as fixed in the definitions; the interval shows how far to trust it. Mark 2 uses respondents who answered visited_share and did not say saved_n = 0.")
    # distribution of visited_share
    x = U[U["visited_share"].notna()] if "visited_share" in U else U.iloc[0:0]
    if "saved_n" in x:
        x = x[x["saved_n"] != "0"]
    r.h(3, "Distribution of visited_share (mark 2)")
    if len(x) >= MIN_N:
        lab = c.book.labels("visited_share")
        rows = []
        for lvl in list(VISITED):
            k = int((x["visited_share"] == lvl).sum())
            p, lo, hi = wilson(k, len(x))
            rows.append({"visited_share": lab.get(lvl, lvl), "maps_to_visited": VISITED[lvl], "n": k, "N": len(x), "pct": fpct(p), "ci95": f"[{fpct(lo)}, {fpct(hi)}]"})
        t = pd.DataFrame(rows)
        save_table(t, c.tables / "visited_share_distribution.csv")
        r.table(t)
    else:
        r.p(f"n too small (n = {len(x)}).")


def two_group(a: np.ndarray, b: np.ndarray, name: str) -> dict:
    a = a[np.isfinite(a)]
    b = b[np.isfinite(b)]
    n1, n2 = len(a), len(b)
    out = {"n_a": n1, "n_b": n2}
    if n1 < MIN_N or n2 < MIN_N:
        out["small"] = True
        return out
    out["small"] = False
    out["mean_a"], out["mean_b"] = a.mean(), b.mean()
    v1, v2 = a.var(ddof=1) / n1, b.var(ddof=1) / n2
    se = math.sqrt(v1 + v2)
    if se > 0:
        t = (a.mean() - b.mean()) / se
        df_ = (v1 + v2) ** 2 / (v1**2 / (n1 - 1) + v2**2 / (n2 - 1))
        out.update(t=t, df=df_, p_welch=float(2 * stats.t.sf(abs(t), df_)))
        q = stats.t.ppf(0.975, df_)
        out["diff"], out["diff_lo"], out["diff_hi"] = a.mean() - b.mean(), a.mean() - b.mean() - q * se, a.mean() - b.mean() + q * se
    else:
        out.update(t=math.nan, df=math.nan, p_welch=math.nan, diff=a.mean() - b.mean(), diff_lo=math.nan, diff_hi=math.nan)
    try:
        mw = stats.mannwhitneyu(a, b, alternative="two-sided")
        out["U"], out["p_mwu"] = float(mw.statistic), float(mw.pvalue)
    except ValueError:
        out["U"], out["p_mwu"] = math.nan, math.nan

    def d_of(x, y):
        sp = math.sqrt(((len(x) - 1) * x.var(ddof=1) + (len(y) - 1) * y.var(ddof=1)) / (len(x) + len(y) - 2))
        return (x.mean() - y.mean()) / sp if sp > 0 else math.nan

    def rb_of(x, y):
        ys = np.sort(y)
        gt = np.searchsorted(ys, x, "left").sum()
        lt = (len(y) - np.searchsorted(ys, x, "right")).sum()
        return (gt - lt) / (len(x) * len(y))

    out["d"], out["rb"] = d_of(a, b), rb_of(a, b)
    rng = rng_for("cmp:" + name)
    # vectorised bootstrap of d
    ds = np.empty(N_BOOT)
    step = max(1, int(2e6 // (n1 + n2)))
    for s in range(0, N_BOOT, step):
        k = min(step, N_BOOT - s)
        xa = a[rng.integers(0, n1, (k, n1))]
        xb = b[rng.integers(0, n2, (k, n2))]
        sp = np.sqrt(((n1 - 1) * xa.var(axis=1, ddof=1) + (n2 - 1) * xb.var(axis=1, ddof=1)) / (n1 + n2 - 2))
        ds[s : s + k] = np.where(sp > 0, (xa.mean(axis=1) - xb.mean(axis=1)) / np.where(sp > 0, sp, 1), np.nan)
    out["d_lo"], out["d_hi"] = np.nanpercentile(ds, [2.5, 97.5])
    rbs = np.array([rb_of(a[rng.integers(0, n1, n1)], b[rng.integers(0, n2, n2)]) for _ in range(N_BOOT_SMALL)])
    out["rb_lo"], out["rb_hi"] = np.percentile(rbs, [2.5, 97.5])
    return out


def spearman_boot(x: np.ndarray, y: np.ndarray, name: str) -> dict:
    n = len(x)
    if n < MIN_N or np.ptp(x) == 0 or np.ptp(y) == 0:
        return {"n": n, "small": True}
    rho, p = stats.spearmanr(x, y)
    rng = rng_for("sp:" + name)
    bs = []
    for _ in range(N_BOOT_SMALL):
        i = rng.integers(0, n, n)
        if np.ptp(x[i]) == 0 or np.ptp(y[i]) == 0:
            continue
        bs.append(stats.spearmanr(x[i], y[i])[0])
    lo, hi = np.percentile(bs, [2.5, 97.5]) if bs else (math.nan, math.nan)
    return {"n": n, "small": False, "rho": float(rho), "p": float(p), "lo": float(lo), "hi": float(hi)}


def price_test(U: pd.DataFrame) -> dict | None:
    x = U[U["keep_plus"].notna() & U["arm"].notna()] if "keep_plus" in U else U.iloc[0:0]
    arms = sorted(x["arm"].unique())
    if len(arms) < 2:
        return None
    yes = np.array([int(((x["arm"] == a) & (x["keep_plus"] == "yes")).sum()) for a in arms])
    tot = np.array([int((x["arm"] == a).sum()) for a in arms])
    table = np.column_stack([yes, tot - yes])
    if (tot == 0).any() or table.sum(axis=0).min() == 0:
        return {"arms": arms, "yes": yes, "tot": tot, "degenerate": True}
    chi, p, dof, exp = stats.chi2_contingency(table, correction=False)
    n = table.sum()
    method = "chi-square"
    if exp.min() < 5:
        method = "Monte Carlo exact test (10,000 label permutations of the chi-square statistic; expected counts below 5)"
        rng = rng_for("price:perm")
        labels = np.repeat(np.arange(len(arms)), tot)
        outcome = np.concatenate([np.r_[np.ones(y), np.zeros(t - y)] for y, t in zip(yes, tot)])

        def stat(lab, out_):
            ys = np.array([out_[lab == k].sum() for k in range(len(arms))])
            tt = np.array([(lab == k).sum() for k in range(len(arms))])
            tb = np.column_stack([ys, tt - ys]).astype(float)
            e = np.outer(tb.sum(axis=1), tb.sum(axis=0)) / tb.sum()
            return ((tb - e) ** 2 / e).sum()

        obs = stat(labels, outcome)
        cnt = sum(stat(rng.permutation(labels), outcome) >= obs - 1e-9 for _ in range(10000))
        p = (cnt + 1) / 10001
    v = math.sqrt(chi / (n * min(table.shape[0] - 1, table.shape[1] - 1)))
    pairs = []
    for i in range(len(arms)):
        for j in range(i + 1, len(arms)):
            a_, b_ = int(yes[i]), int(tot[i] - yes[i])
            c_, d_ = int(yes[j]), int(tot[j] - yes[j])
            orr, lo, hi = odds_ratio(a_, b_, c_, d_)
            fp_ = float(stats.fisher_exact([[a_, b_], [c_, d_]])[1])
            pairs.append({"pair": f"{arms[i]} vs {arms[j]}", "n_1": int(tot[i]), "n_2": int(tot[j]), "yes_1": a_, "yes_2": c_, "odds_ratio": orr, "or_lo": lo, "or_hi": hi, "p_fisher": fp_})
    ph = holm([q["p_fisher"] for q in pairs])
    for q, h in zip(pairs, ph):
        q["p_holm_pairs"] = h
    return {"arms": arms, "yes": yes, "tot": tot, "chi": chi, "dof": dof, "p": float(p), "V": v, "method": method, "min_expected": float(exp.min()), "pairs": pairs, "degenerate": False}


def section_comparisons(c: Ctx) -> None:
    r, U = c.rep, c.U
    r.h(2, "6. Pre-named comparisons (usable respondents)")
    r.p("Holm correction over the six pre-named tests: (a) to (d), Spearman and the price experiment (family size 6 even if (c) cannot be run). Welch and Mann-Whitney are corrected separately (each against the same Spearman and price tests).")
    if len(U) == 0:
        r.p("No usable respondents yet.")
        return
    saved = U["saved_n"] if "saved_n" in U else pd.Series(np.nan, index=U.index)
    groups = []
    heavy = U.loc[saved.isin(HEAVY), "C1"].to_numpy(float)
    light = U.loc[saved.isin(LIGHT), "C1"].to_numpy(float)
    groups.append(("a", "Heavy savers (11+ saved) minus light savers (0-10), outcome C1", heavy, light, "heavy", "light"))
    groups.append(("b", "In target minus not in target, outcome respondent mean of C1, C2, C4, C5", U.loc[U["in_target"], "m4"].to_numpy(float), U.loc[~U["in_target"], "m4"].to_numpy(float), "in target", "not in target"))
    origin = U["origin"] if "origin" in U else pd.Series(np.nan, index=U.index)
    at = U.loc[origin == "at", "m4"].to_numpy(float)
    intl = U.loc[origin.isin(["eu", "non_eu"]), "m4"].to_numpy(float)
    groups.append(("c", "Austrian minus international (origin at vs eu/non_eu; optional block), outcome respondent mean of C1, C2, C4, C5", at, intl, "Austrian", "international"))
    vienna = U["city"] == "vienna" if "city" in U else pd.Series(False, index=U.index)
    cityknown = U["city"].notna() if "city" in U else pd.Series(False, index=U.index)
    groups.append(("d", "Vienna minus elsewhere (city), outcome C1", U.loc[vienna & cityknown, "C1"].to_numpy(float), U.loc[~vienna & cityknown, "C1"].to_numpy(float), "Vienna", "elsewhere"))
    res = [(code, desc, two_group(a, b, code), la, lb) for code, desc, a, b, la, lb in groups]
    # Spearman and price
    ok = U["saved_n"].notna() & U["C1"].notna() if "saved_n" in U else pd.Series(False, index=U.index)
    sp = spearman_boot(U.loc[ok, "saved_n"].map(SAVED_ORD).to_numpy(float), U.loc[ok, "C1"].to_numpy(float), "saved_n-C1")
    pt = price_test(U)
    pw = [x[2].get("p_welch", math.nan) if not x[2]["small"] else math.nan for x in res]
    pm = [x[2].get("p_mwu", math.nan) if not x[2]["small"] else math.nan for x in res]
    p_sp = sp.get("p", math.nan) if not sp.get("small") else math.nan
    p_pr = pt["p"] if pt and not pt.get("degenerate") else math.nan
    hw = holm(pw + [p_sp, p_pr], 6)
    hm = holm(pm + [p_sp, p_pr], 6)
    rows = []
    for k, (code, desc, o, la, lb) in enumerate(res):
        base = {"comparison": f"({code}) {desc}", "group_a": la, "group_b": lb, "n_a": o["n_a"], "n_b": o["n_b"]}
        if o["small"]:
            rows.append({**base, "note": "n too small (needs at least 10 per group)"})
            continue
        rows.append({**base, "mean_a": o["mean_a"], "mean_b": o["mean_b"], "diff": o["diff"], "diff_lo": o["diff_lo"], "diff_hi": o["diff_hi"],
                     "welch_t": o["t"], "welch_df": o["df"], "p_welch": o["p_welch"], "p_welch_holm": hw[k],
                     "mwu_U": o["U"], "p_mwu": o["p_mwu"], "p_mwu_holm": hm[k],
                     "cohen_d": o["d"], "d_lo": o["d_lo"], "d_hi": o["d_hi"], "rank_biserial": o["rb"], "rb_lo": o["rb_lo"], "rb_hi": o["rb_hi"], "note": ""})
    t = pd.DataFrame(rows)
    save_table(t, c.tables / "comparisons.csv")
    show = []
    for _, x in t.iterrows():
        if x.get("note"):
            show.append({"comparison": x["comparison"], "n (a / b)": f"{x['n_a']} / {x['n_b']}", "result": x["note"]})
            continue
        show.append({
            "comparison": x["comparison"], "n (a / b)": f"{x['n_a']} / {x['n_b']}",
            "means (a / b)": f"{fnum(x['mean_a'])} / {fnum(x['mean_b'])}", "diff [95% CI]": f"{fnum(x['diff'])} [{fnum(x['diff_lo'])}, {fnum(x['diff_hi'])}]",
            "Welch t (df), p, p Holm": f"{fnum(x['welch_t'], 2)} ({fnum(x['welch_df'], 1)}), {fp(x['p_welch'])}, {fp(x['p_welch_holm'])}",
            "Mann-Whitney U, p, p Holm": f"{fnum(x['mwu_U'], 0)}, {fp(x['p_mwu'])}, {fp(x['p_mwu_holm'])}",
            "Cohen d [95% CI]": f"{fnum(x['cohen_d'], 2)} [{fnum(x['d_lo'], 2)}, {fnum(x['d_hi'], 2)}]",
            "rank-biserial [95% CI]": f"{fnum(x['rank_biserial'], 2)} [{fnum(x['rb_lo'], 2)}, {fnum(x['rb_hi'], 2)}]",
        })
    r.table(pd.DataFrame(show), f"Difference = group a minus group b, on the 0-100 scale. d: bootstrap {N_BOOT} resamples within groups; rank-biserial: {N_BOOT_SMALL} resamples; positive = a higher. Groups below 10 are not tested (n too small).")
    r.h(3, "Spearman: saved_n (0..4) vs C1")
    rows = []
    if sp.get("small"):
        r.p(f"n too small or no variation (n = {sp['n']}).")
        rows.append({"test": "Spearman saved_n vs C1", "n": sp["n"], "note": "n too small"})
    else:
        r.p(f"rho = {sp['rho']:.2f} [{sp['lo']:.2f}, {sp['hi']:.2f}] (bootstrap {N_BOOT_SMALL}), p = {fp(sp['p'])}, p Holm = {fp(hw[4])} (n = {sp['n']}).")
        rows.append({"test": "Spearman saved_n vs C1", "n": sp["n"], "rho": sp["rho"], "ci_lo": sp["lo"], "ci_hi": sp["hi"], "p": sp["p"], "p_holm": hw[4], "note": ""})
    r.h(3, "Price experiment (keep_plus: yes vs not yes across the three arms)")
    r.p("**Exploratory.** The number of respondents per arm is small; read the intervals, not the ranking of the arms.")
    if pt is None:
        r.p("Fewer than two arms with data: not run.")
    else:
        arms = []
        for a_, y_, n_ in zip(pt["arms"], pt["yes"], pt["tot"]):
            sub = U[(U["arm"] == a_) & U["keep_plus"].notna()]
            ym = int(sub["keep_plus"].isin(["yes", "maybe"]).sum())
            p1, l1, h1 = wilson(int(y_), int(n_))
            p2, l2, h2 = wilson(ym, int(n_))
            ok = n_ >= MIN_N
            arms.append({"arm": a_, "price": f"EUR {int(a_) / 100:.2f}", "n": int(n_), "yes": int(y_), "yes_share": p1 if ok else math.nan, "yes_lo": l1 if ok else math.nan, "yes_hi": h1 if ok else math.nan,
                         "yes_or_maybe": ym, "yes_or_maybe_share": p2 if ok else math.nan, "ym_lo": l2 if ok else math.nan, "ym_hi": h2 if ok else math.nan, "note": "" if ok else "n too small"})
        ta = pd.DataFrame(arms)
        save_table(ta, c.tables / "price_arms.csv")
        sh = ta.copy()
        sh["yes (share [95% CI])"] = sh.apply(lambda x: "n too small" if x["note"] else f"{x['yes']} ({fpct(x['yes_share'])}) [{fpct(x['yes_lo'])}, {fpct(x['yes_hi'])}]", axis=1)
        sh["yes+maybe (share [95% CI])"] = sh.apply(lambda x: "n too small" if x["note"] else f"{x['yes_or_maybe']} ({fpct(x['yes_or_maybe_share'])}) [{fpct(x['ym_lo'])}, {fpct(x['ym_hi'])}]", axis=1)
        r.table(sh[["arm", "price", "n", "yes (share [95% CI])", "yes+maybe (share [95% CI])"]])
        if pt.get("degenerate"):
            r.p("No variation in the outcome (all yes or all not yes) or an empty arm: no test possible.")
        else:
            r.p(f"Test used: **{pt['method']}**. Statistic chi2 = {pt['chi']:.2f}, df = {pt['dof']}, p = {fp(pt['p'])}, p Holm = {fp(hw[5])}; Cramer's V = {pt['V']:.2f}; smallest expected count = {pt['min_expected']:.1f}; n = {int(pt['tot'].sum())}.")
            tp = pd.DataFrame(pt["pairs"])
            save_table(tp, c.tables / "price_pairs.csv")
            tp2 = pd.DataFrame({"pair": tp["pair"], "yes (1 / 2)": tp.apply(lambda x: f"{x['yes_1']}/{x['n_1']} vs {x['yes_2']}/{x['n_2']}", axis=1),
                                "odds ratio [95% CI]": tp.apply(lambda x: f"{fnum(x['odds_ratio'], 2)} [{fnum(x['or_lo'], 2)}, {fnum(x['or_hi'], 2)}]", axis=1),
                                "p Fisher": tp["p_fisher"].map(fp), "p Holm (3 pairs)": tp["p_holm_pairs"].map(fp)})
            r.table(tp2, "Odds ratio = arm 1 vs arm 2 for yes; Woolf interval, 0.5 added to all cells when a cell is empty.")
            rows.append({"test": "Price arms yes vs not yes", "n": int(pt["tot"].sum()), "method": pt["method"], "chi2": pt["chi"], "df": pt["dof"], "p": pt["p"], "p_holm": hw[5], "cramers_v": pt["V"], "note": "exploratory"})
    save_table(pd.DataFrame(rows), c.tables / "other_tests.csv")
    c.price = pt


def section_stated(c: Ctx) -> None:
    r, U = c.rep, c.U
    r.h(2, "7. Stated vs observed (keep_plus vs beta_click)")
    x = U[U["keep_plus"].notna() & U["beta_click"].notna()] if ("keep_plus" in U and "beta_click" in U) else U.iloc[0:0]
    n = len(x)
    c.stated = None
    if n < MIN_N:
        r.p(f"n too small (n = {n}).")
        return
    s = (x["keep_plus"] == "yes").to_numpy()
    o = (x["beta_click"] == "yes").to_numpy()
    tab = pd.crosstab(pd.Series(np.where(s, "keep_plus yes", "keep_plus not yes"), name=""), pd.Series(np.where(o, "beta yes", "beta no"), name=""))
    r.p(f"Usable respondents with both answers, n = {n}.")
    r.table(tab.reset_index().rename(columns={"index": ""}))
    agree = float((s == o).mean())
    kap = cohen_kappa_arrays(s.astype(int), o.astype(int))
    ps, pl, ph_ = wilson(int(s.sum()), n)
    po, ol, oh = wilson(int(o.sum()), n)
    rng = rng_for("stated")
    idx = rng.integers(0, n, (N_BOOT, n))
    gap_b = s[idx].mean(axis=1) - o[idx].mean(axis=1)
    gap = float(s.mean() - o.mean())
    glo, ghi = np.percentile(gap_b, [2.5, 97.5])
    b01 = int((s & ~o).sum())
    b10 = int((~s & o).sum())
    mc = stats.binomtest(b01, b01 + b10, 0.5).pvalue if (b01 + b10) > 0 else math.nan
    r.p(f"- Stated (keep_plus = yes, all arms pooled): {fpct(ps)} [{fpct(pl)}, {fpct(ph_)}], n = {n}.")
    r.p(f"- Observed (beta_click = yes): {fpct(po)} [{fpct(ol)}, {fpct(oh)}], n = {n}.")
    r.p(f"- **Gap (stated minus tap rate, the hypothetical bias discount): {gap * 100:.1f} percentage points** [{glo * 100:.1f}, {ghi * 100:.1f}] (paired bootstrap, {N_BOOT} resamples, n = {n}).")
    ratio = o.mean() / s.mean() if s.mean() > 0 else math.nan
    r.p(f"- Tap rate as a share of stated rate: {fnum(ratio, 2) if math.isfinite(ratio) else '-'} (1 = no discount).")
    r.p(f"- Agreement on yes vs not yes: {fpct(agree)}, Cohen's kappa = {fnum(kap, 2)}; McNemar exact p = {fp(mc)} (discordant: {b01} stated-only, {b10} tapped-only).")
    x299 = x[x["arm"] == "299"]
    if len(x299) >= MIN_N:
        s2 = (x299["keep_plus"] == "yes").mean()
        o2 = (x299["beta_click"] == "yes").mean()
        r.p(f"- 299 arm only (n = {len(x299)}): stated {fpct(s2)}, tapped {fpct(o2)}, gap {(s2 - o2) * 100:.1f} percentage points.")
    else:
        r.p(f"- 299 arm only: n too small (n = {len(x299)}).")
    t = pd.DataFrame([{"n": n, "stated_yes": ps, "stated_lo": pl, "stated_hi": ph_, "tap_yes": po, "tap_lo": ol, "tap_hi": oh, "gap": gap, "gap_lo": glo, "gap_hi": ghi,
                       "agreement": agree, "kappa": kap, "mcnemar_p": mc}])
    save_table(t, c.tables / "stated_vs_observed.csv")
    c.stated = dict(n=n, ps=ps, pl=pl, ph=ph_, po=po, ol=ol, oh=oh, gap=gap)


# ---------------------------------------------------------------------------------------------------------------
# figures
# ---------------------------------------------------------------------------------------------------------------
def fig_tension(c: Ctx) -> None:
    U, book = c.U, c.book
    if len(U) < MIN_N or not all(k in U for k in T_KEYS):
        return
    cols5 = ["#3D3D3D", GREY_M, GREY_L, "#8EDDCF", MENTHE]
    labs = book.scale_labels("t_a")
    fig, ax = new_fig(10, 5.2, "How well each statement describes the respondents", "Share of respondents by answer; the middle answer is centred on zero")
    ytl = []
    for k, key in enumerate(reversed(T_KEYS)):
        x = U[key].dropna().to_numpy(int)
        sh = np.array([(x == v).mean() * 100 for v in range(1, 6)])
        left = -(sh[0] + sh[1] + sh[2] / 2)
        for v in range(5):
            ax.barh(k, sh[v], left=left, color=cols5[v], edgecolor=CREME, linewidth=0.8, height=0.62)
            if sh[v] >= 7:
                ax.text(left + sh[v] / 2, k, f"{sh[v]:.0f}", ha="center", va="center", fontsize=9, color="white" if v == 0 else INK)
            left += sh[v]
        ytl.append(wrap(book.row_label(key, T_KEYS), 46) + f"\n(n = {len(x)})")
    ax.set_yticks(range(len(T_KEYS)))
    ax.set_yticklabels(ytl, fontsize=8.5)
    ax.axvline(0, color=INK, lw=0.8, zorder=0)
    ax.set_xlabel("% of respondents", fontsize=9, color=INK)
    lim = 100
    ax.set_xlim(-lim, lim)
    ax.set_xticks([-100, -50, 0, 50, 100])
    ax.set_xticklabels(["100", "50", "0", "50", "100"])
    handles = [plt.Rectangle((0, 0), 1, 1, color=cols5[i]) for i in range(5)]
    fig.legend(handles, [f"{i + 1} {labs[i]}" for i in range(5)], ncol=5, loc="lower center", bbox_to_anchor=(0.5, 0.045), frameon=False, fontsize=7, handlelength=1, columnspacing=1)
    finish_fig(fig, c.figs / "fig_tension_diverging.png", c.footer(len(U)), left=0.36, bottom=0.24)
    fig.clf()


def fig_top1(c: Ctx) -> None:
    U, book = c.U, c.book
    x = U["top1"].dropna() if "top1" in U else pd.Series(dtype=str)
    if len(x) < MIN_N:
        return
    fig, ax = new_fig(10, 4.6, "Which statement respondents most want solved", "Share choosing each statement as top1, with 95% Wilson interval")
    vals = []
    for k, t in enumerate(T_KEYS):
        key = "abcd"[k]
        p, lo, hi = wilson(int((x == key).sum()), len(x))
        vals.append((t, p, lo, hi))
    ypos = np.arange(len(vals))[::-1]
    for y, (t, p, lo, hi) in zip(ypos, vals):
        ax.barh(y, p * 100, color=MENTHE, height=0.55)
        ax.plot([lo * 100, hi * 100], [y, y], color=INK, lw=1.4)
        ax.text(max(hi * 100, p * 100) + 1.5, y, f"{p * 100:.0f}%", va="center", fontsize=9, color=INK)
    ax.set_yticks(ypos)
    ax.set_yticklabels([wrap(book.row_label(t, T_KEYS), 46) for t, *_ in vals], fontsize=8.5)
    ax.set_xlim(0, max(60, max(v[3] for v in vals) * 100 + 10))
    ax.set_xlabel("% of respondents", fontsize=9)
    finish_fig(fig, c.figs / "fig_top1.png", c.footer(len(x)), left=0.36)


def fig_friction(c: Ctx) -> None:
    U, book = c.U, c.book
    if len(U) < MIN_N or not all(k in U for k in FR_KEYS):
        return
    fig, ax = new_fig(9, 4.4, "How much each step of the journey annoys respondents", "Mean annoyance score (0 = not at all, 100 = very) with bootstrap 95% CI, in journey order")
    ypos = np.arange(len(FR_KEYS))[::-1]
    for y, key in zip(ypos, FR_KEYS):
        m, lo, hi = mean_ci(score(U[key].dropna().to_numpy(float)), f"fig:{key}")
        ax.barh(y, m, color=VERVEINE, height=0.55)
        ax.plot([lo, hi], [y, y], color=INK, lw=1.4)
        ax.text(hi + 1.5, y, f"{m:.0f}", va="center", fontsize=9)
    ax.set_yticks(ypos)
    ax.set_yticklabels([f"{i + 1}. " + wrap(book.row_label(k, FR_KEYS), 40) for i, k in enumerate(FR_KEYS)], fontsize=9)
    ax.set_xlim(0, 100)
    ax.set_xlabel("annoyance score (0-100)", fontsize=9)
    finish_fig(fig, c.figs / "fig_friction.png", c.footer(len(U)), left=0.26)


def fig_insight(c: Ctx) -> None:
    res = getattr(c, "insight", {})
    groups = [(g, res[g]) for g in ("in_target", "usable") if res.get(g) and not res[g].get("small")]
    if not groups:
        return
    names = ["C1 tension\nstrength", "C2 frequency", "C3 agreement on\ntop tension", "C4 unresolved\n(100 - solves)", "C5 openness\nto pay", "Insight Score"]
    fig, ax = new_fig(9.5, 5.2, "Insight Score and its five components", "Point estimate with bootstrap 95% CI; dashed lines: 70 = continue, 80 = build")
    h = 0.36
    cols = {"in_target": MENTHE, "usable": BRUME}
    for gi, (g, o) in enumerate(groups):
        vals = list(o["comps"]) + [o["point"]]
        lo = list(o["ci_comps"][0]) + [o["ci"][0]]
        hi = list(o["ci_comps"][1]) + [o["ci"][1]]
        for k in range(6):
            y = (5 - k) + (0.2 if gi == 0 else -0.2) * (1 if len(groups) > 1 else 0)
            ax.barh(y, vals[k], height=h, color=cols[g], edgecolor=INK, linewidth=0.5, label=f"{'in target' if g == 'in_target' else 'all usable'} (n = {o['n']})" if k == 0 else None)
            ax.plot([lo[k], hi[k]], [y, y], color=INK, lw=1.3)
            ax.text(1.5, y, f"{vals[k]:.0f}", va="center", ha="left", fontsize=8.5, color=INK, weight="bold")
    for xv in (70, 80):
        ax.axvline(xv, color=INK, ls="--", lw=0.9)
    ax.set_yticks(range(6))
    ax.set_yticklabels(names[::-1], fontsize=9)
    ax.set_xlim(0, 100)
    ax.set_xlabel("score (0-100)", fontsize=9)
    ax.legend(frameon=False, fontsize=8.5, loc="lower right")
    n0 = groups[-1][1]["n"]
    finish_fig(fig, c.figs / "fig_insight_score.png", c.footer(n0, "usable respondents (all usable; in-target subset as shown in the legend)"), left=0.2)


def fig_price(c: Ctx) -> None:
    pt = getattr(c, "price", None)
    if not pt or pt.get("degenerate") is None:
        return
    arms, yes, tot = pt["arms"], pt["yes"], pt["tot"]
    U = c.U
    if min(tot) < MIN_N:
        return
    fig, ax = new_fig(8.5, 4.8, "Would respondents keep Plus at each price?", "Share by price arm with 95% Wilson interval; exploratory, small n per arm")
    w = 0.36
    for i, (a_, y_, n_) in enumerate(zip(arms, yes, tot)):
        sub = U[(U["arm"] == a_) & U["keep_plus"].notna()]
        ym = int(sub["keep_plus"].isin(["yes", "maybe"]).sum())
        for off, k, colr, lab in ((-w / 2, int(y_), MENTHE, "Yes"), (w / 2, ym, BRUME, "Yes or maybe")):
            p, lo, hi = wilson(k, int(n_))
            ax.bar(i + off, p * 100, width=w * 0.95, color=colr, edgecolor=INK, linewidth=0.5, label=lab if i == 0 else None)
            ax.plot([i + off] * 2, [lo * 100, hi * 100], color=INK, lw=1.3)
            ax.text(i + off, hi * 100 + 1.5, f"{p * 100:.0f}%", ha="center", fontsize=8.5)
    ax.axhline(15, color=INK, ls="--", lw=0.9)
    ax.text(len(arms) - 0.45, 16, "15% bar", fontsize=8, ha="right")
    ax.set_xticks(range(len(arms)))
    ax.set_xticklabels([f"EUR {int(a_) / 100:.2f} / month\nn = {int(n_)}" for a_, n_ in zip(arms, tot)], fontsize=9)
    ax.set_ylabel("% of respondents", fontsize=9)
    ax.set_ylim(0, 100)
    ax.legend(frameon=False, fontsize=8.5, loc="upper right")
    finish_fig(fig, c.figs / "fig_price_arms.png", c.footer(int(sum(tot))))


def fig_dropoff(c: Ctx) -> None:
    rc = getattr(c, "reach", None)
    if not rc:
        return
    flow, reach, thanks_i = rc
    main = flow[: thanks_i + 1]
    counts = [int((reach >= i).sum()) for i in range(len(main))]
    fig, ax = new_fig(8.5, 7.2, "How many respondents reached each screen", "Respondents who reached the screen, in survey order")
    ypos = np.arange(len(main))[::-1]
    ax.barh(ypos, counts, color=MENTHE, height=0.7)
    for y, n_ in zip(ypos, counts):
        ax.text(n_ + max(counts) * 0.01, y, str(n_), va="center", fontsize=8.5)
    ax.set_yticks(ypos)
    ax.set_yticklabels(main, fontsize=9)
    ax.set_xlim(0, max(counts) * 1.08 if counts else 1)
    ax.set_xlabel("respondents", fontsize=9)
    finish_fig(fig, c.figs / "fig_dropoff.png", c.footer(len(c.df), "starters"), top=0.9, left=0.16)


def fig_time(c: Ctx) -> None:
    a = c.df.loc[c.df["done"] == 1, "active_seconds"].dropna().to_numpy(float)
    if len(a) < MIN_N:
        return
    fig, ax = new_fig(8.5, 4.4, "How long completers took", "Active seconds (time on screens); dashed lines: median and 90th percentile")
    hi = np.percentile(a, 99)
    ax.hist(np.clip(a, 0, hi), bins=30, color=MENTHE, edgecolor=CREME)
    med, p90 = np.median(a), np.percentile(a, 90)
    for v, lab in ((med, f"median {med:.0f} s"), (p90, f"90th pct {p90:.0f} s")):
        ax.axvline(v, color=INK, ls="--", lw=1)
        ax.text(v + hi * 0.01, ax.get_ylim()[1] * 0.92, lab, fontsize=8.5)
    cut = c.info["cutoff"]
    if math.isfinite(cut):
        ax.axvline(cut, color=GREY, ls=":", lw=1)
        ax.text(cut + hi * 0.01, ax.get_ylim()[1] * 0.78, f"speed cut-off {cut:.0f} s", fontsize=8, color=GREY)
    ax.set_xlabel("active seconds (values above the 99th percentile shown at the edge)", fontsize=9)
    ax.set_ylabel("completers", fontsize=9)
    finish_fig(fig, c.figs / "fig_time.png", c.footer(len(a), "completers"))


def fig_saved(c: Ctx) -> None:
    U = c.U
    x = U[U["visited_share"].notna()] if "visited_share" in U else U.iloc[0:0]
    if "saved_n" in x:
        x = x[x["saved_n"] != "0"]
    if len(x) < MIN_N:
        return
    lab = c.book.labels("visited_share")
    fig, ax = new_fig(8.5, 4.6, "How many of their saved places respondents have visited", "Share of respondents by answer (respondents with at least one saved place)")
    levels = list(VISITED)
    for i, lvl in enumerate(levels):
        p, lo, hi = wilson(int((x["visited_share"] == lvl).sum()), len(x))
        ax.bar(i, p * 100, color=VERVEINE, width=0.65)
        ax.plot([i, i], [lo * 100, hi * 100], color=INK, lw=1.3)
        ax.text(i, hi * 100 + 1.2, f"{p * 100:.0f}%", ha="center", fontsize=9)
    u = 1 - x["visited_share"].map(VISITED).to_numpy(float)
    m, lo, hi = mean_ci(u, "pm2:usable")
    ax.set_xticks(range(len(levels)))
    ax.set_xticklabels([lab.get(l, l) for l in levels], fontsize=9)
    ax.set_ylabel("% of respondents", fontsize=9)
    ax.text(0.99, 0.95, f"Mean share not visited: {m * 100:.0f}% [{lo * 100:.0f}, {hi * 100:.0f}]\nbar: 50%", transform=ax.transAxes, ha="right", va="top", fontsize=9)
    finish_fig(fig, c.figs / "fig_saved_not_visited.png", c.footer(len(x)))


def fig_stated(c: Ctx) -> None:
    s = getattr(c, "stated", None)
    if not s:
        return
    fig, ax = new_fig(7.5, 4.4, "What people say vs what they tap", "Same respondents, 95% Wilson interval")
    items = [("Said they would\nkeep Plus (yes)", s["ps"], s["pl"], s["ph"], MENTHE), ("Tapped\n\"Count me in\" (yes)", s["po"], s["ol"], s["oh"], VERVEINE)]
    for i, (lab, p, lo, hi, colr) in enumerate(items):
        ax.bar(i, p * 100, color=colr, width=0.55)
        ax.plot([i, i], [lo * 100, hi * 100], color=INK, lw=1.4)
        ax.text(i, hi * 100 + 1.5, f"{p * 100:.0f}%", ha="center", fontsize=10)
    ax.set_xticks([0, 1])
    ax.set_xticklabels([i[0] for i in items], fontsize=9.5)
    ax.set_ylabel("% of respondents", fontsize=9)
    ax.set_ylim(0, max(100 * max(s["ph"], s["oh"]) + 12, 30))
    ax.text(0.5, 0.93, f"Gap: {s['gap'] * 100:.0f} percentage points", transform=ax.transAxes, ha="center", fontsize=9.5)
    finish_fig(fig, c.figs / "fig_stated_vs_observed.png", c.footer(s["n"]))


# ---------------------------------------------------------------------------------------------------------------
# inter-coder agreement
# ---------------------------------------------------------------------------------------------------------------
def kappa_mode(a_path: Path, b_path: Path, out: Path) -> None:
    def load(p: Path) -> pd.DataFrame:
        d = pd.read_csv(p, dtype=str, keep_default_na=False)
        miss = {"id", "key", "code"} - set(d.columns)
        if miss:
            sys.exit(f"{p}: missing column(s) {sorted(miss)} (expected the open_answers.csv layout: id, key, lang, text, code)")
        d["code"] = d["code"].str.strip().str.lower()
        return d[["id", "key", "code"] + (["text"] if "text" in d.columns else [])]

    a, b = load(a_path), load(b_path)
    m = a.merge(b, on=["id", "key"], how="outer", suffixes=("_a", "_b"), indicator=True)
    only = m[m["_merge"] != "both"]
    both = m[m["_merge"] == "both"]
    coded = both[(both["code_a"] != "") & (both["code_b"] != "")].copy()
    lines = ["# Inter-coder agreement (Cohen's kappa)", "", f"Coder A: `{a_path}`  \nCoder B: `{b_path}`", ""]
    lines.append(f"- Rows in both files: {len(both)}; rows in only one file: {len(only)}; coded by both: {len(coded)}; uncoded by at least one: {len(both) - len(coded)}.")
    if len(coded) == 0:
        lines.append("- Nothing coded by both coders: no kappa.")
    else:
        x, y = coded["code_a"].to_numpy(), coded["code_b"].to_numpy()
        k = cohen_kappa_arrays(x, y)
        agree = float(np.mean(x == y))
        rng = rng_for("kappa")
        n = len(x)
        bs = []
        for _ in range(N_BOOT_SMALL):
            i = rng.integers(0, n, n)
            bs.append(cohen_kappa_arrays(x[i], y[i]))
        lo, hi = np.nanpercentile(bs, [2.5, 97.5])
        lines.append(f"- **Cohen's kappa = {k:.2f}** [{lo:.2f}, {hi:.2f}] (bootstrap {N_BOOT_SMALL} over answers), raw agreement {agree * 100:.1f}%, n = {n}.")
        lines.append("- Reading (Landis and Koch, a rule of thumb only): below 0.40 weak to fair, 0.40-0.60 moderate, 0.60-0.80 substantial, above 0.80 almost perfect. Aim for at least 0.60 before reporting category counts; if lower, refine the category definitions and re-code.")
        if n < 30:
            lines.append(f"- Only {n} answers coded by both: the kappa is very uncertain.")
        rows = []
        for key, g in coded.groupby("key"):
            gx, gy = g["code_a"].to_numpy(), g["code_b"].to_numpy()
            rows.append({"key": key, "n": len(g), "agreement": float(np.mean(gx == gy)), "kappa": cohen_kappa_arrays(gx, gy) if len(g) >= MIN_N else math.nan,
                         "note": "" if len(g) >= MIN_N else "n too small"})
        by_key = pd.DataFrame(rows)
        save_table(by_key, out / "tables" / "kappa_by_key.csv")
        lines += ["", "## By question", "", "| key | n | agreement | kappa |", "|---|---|---|---|"]
        for _, r_ in by_key.iterrows():
            lines.append(f"| {r_['key']} | {r_['n']} | {r_['agreement'] * 100:.1f}% | {'n too small' if r_['note'] else f'{r_['kappa']:.2f}'} |")
        cm = pd.crosstab(coded["code_a"], coded["code_b"])
        save_table(cm.reset_index(), out / "tables" / "kappa_confusion.csv")
        lines += ["", "## Confusion matrix (rows coder A, columns coder B)", ""]
        lines.append("| A \\ B | " + " | ".join(cm.columns) + " |")
        lines.append("|---|" + "|".join("---" for _ in cm.columns) + "|")
        for idx_, row in cm.iterrows():
            lines.append(f"| {idx_} | " + " | ".join(str(v) for v in row.values) + " |")
        dis = coded[coded["code_a"] != coded["code_b"]]
        keep = [c_ for c_ in ("id", "key", "text_a", "code_a", "code_b") if c_ in dis.columns]
        save_table(dis[keep].rename(columns={"text_a": "text"}), out / "tables" / "kappa_disagreements.csv")
        lines += ["", f"Disagreements ({len(dis)}) are listed in tables/kappa_disagreements.csv for the reconciliation meeting."]
    out.mkdir(parents=True, exist_ok=True)
    (out / "kappa.md").write_text("\n".join(lines) + "\n", encoding="utf-8")
    print("\n".join(lines))
    print(f"\nWritten to {out / 'kappa.md'}")


# ---------------------------------------------------------------------------------------------------------------
# main
# ---------------------------------------------------------------------------------------------------------------
def main() -> None:
    global SYNTH
    ap = argparse.ArgumentParser(description="Analysis of the Bucketlist survey export.", formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--input", default=str(HERE / "out" / "responses_wide.csv"))
    ap.add_argument("--out", default=None, help="default: <input folder>/analysis")
    ap.add_argument("--codebook", default=None, help="default: codebook.csv next to the input")
    ap.add_argument("--allow-synthetic", action="store_true", help="analyse a synthetic test file (everything is stamped)")
    ap.add_argument("--kappa", nargs=2, metavar=("CODED_A", "CODED_B"), help="Cohen's kappa between two coded open_answers files, then exit")
    args = ap.parse_args()

    inp = Path(args.input)
    out = Path(args.out) if args.out else inp.parent / "analysis"
    if args.kappa:
        kappa_mode(Path(args.kappa[0]), Path(args.kappa[1]), out)
        return
    if not inp.exists():
        sys.exit(f"{inp} not found. Run `node survey/export.mjs` first (or fake_data.py for a pipeline test).")
    df = read_wide(inp)
    if len(df) == 0:
        sys.exit(f"{inp} has no rows: nothing to analyse yet.")
    if "synthetic" in df.columns and df["synthetic"].iloc[0] == 1:
        if not args.allow_synthetic:
            sys.exit("This file is SYNTHETIC test data (synthetic = 1 in the first row). Refusing to analyse it. "
                     "Use --allow-synthetic only to test the pipeline; the output will be stamped.")
        SYNTH = True
        print(f"*** {STAMP_TEXT}: output is stamped and must never be reported. ***")
    cb_path = Path(args.codebook) if args.codebook else inp.parent / "codebook.csv"
    book = Book(read_codebook(cb_path))
    if book.cb is None:
        print(f"note: {cb_path} not found; question texts, drop-off and missing-data tables are skipped (run `node survey/export.mjs`).")

    df, info = derive(df)
    U = df[df["usable"]].copy()
    T = U[U["in_target"]].copy()
    rep = Report()
    c = Ctx(df, U, T, info, book, rep, out)
    c.insight, c.price, c.stated, c.reach = {}, None, None, None

    rep.p("# Bucketlist survey: numbers for the report")
    rep.p()
    if SYNTH:
        rep.p(f"> **{STAMP_TEXT}. These numbers say nothing about real people. Pipeline test only. Do not report.**")
        rep.p()
    rep.p(f"Input: `{inp}` ({len(df)} rows). Seed {SEED}. Generated by survey/analyze.py.")
    rep.p()
    rep.h(2, "0. Definitions (fixed before any data)")
    doc = (__doc__ or "").split("DEFINITIONS (fixed BEFORE any data was collected; do not change them after looking at results)")[-1].rsplit("Never claim more than the data", 1)[0]
    rep.p("```")
    rep.p("DEFINITIONS (fixed BEFORE any data was collected; do not change them after looking at results)" + doc.rstrip())
    rep.p("```")
    rep.p()
    rep.p("Never claim more than the data: every table carries n; an estimate resting on fewer than 10 observations is shown as \"n too small\".")

    steps = [section_flow, section_dropoff, section_descriptives, section_insight, pass_marks, section_comparisons, section_stated]
    for fn in steps:
        try:
            fn(c)
        except Exception as e:  # keep going: a missing column must not stop the other sections
            rep.h(3, f"Section {fn.__name__} skipped")
            rep.p(f"Reason: {type(e).__name__}: {e}")
            print(f"warning: {fn.__name__} skipped ({type(e).__name__}: {e})", file=sys.stderr)

    for fn in (fig_tension, fig_top1, fig_friction, fig_insight, fig_price, fig_dropoff, fig_time, fig_saved, fig_stated):
        try:
            fn(c)
        except Exception as e:
            print(f"warning: {fn.__name__} skipped ({type(e).__name__}: {e})", file=sys.stderr)

    out.mkdir(parents=True, exist_ok=True)
    (out / "report-numbers.md").write_text("\n".join(rep.lines) + "\n", encoding="utf-8")
    print(f"Usable respondents: {info['usable']} of {info['started']} started ({info['completed']} completed); in target: {len(T)}.")
    for g in ("in_target", "usable"):
        o = c.insight.get(g)
        if o and not o.get("small"):
            print(f"Insight Score ({g}, n = {o['n']}): {o['point']:.1f} [{o['ci'][0]:.1f}, {o['ci'][1]:.1f}]")
    print(f"Written to {out}: report-numbers.md, tables/, figures/")


if __name__ == "__main__":
    main()
