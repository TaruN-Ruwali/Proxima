from __future__ import annotations
from pathlib import Path
from typing import List
import matplotlib.pyplot as plt
import matplotlib.font_manager as fm
import numpy as np
import pandas as pd

# kAsteria notebook palette (matches the "From Starlight to New Worlds" design system)
PAPER_CREAM = "#F6F1E4"
INK_BLACK = "#211F1C"
FIELD_BLUE = "#33587A"
CORAL = "#C1553A"
FAINT_RULE = "#D8CFB8"

plt.rcParams["font.family"] = "serif"
plt.rcParams["axes.edgecolor"] = INK_BLACK
plt.rcParams["text.color"] = INK_BLACK
plt.rcParams["axes.labelcolor"] = INK_BLACK
plt.rcParams["xtick.color"] = INK_BLACK
plt.rcParams["ytick.color"] = INK_BLACK


def _mkdir(path: Path) -> Path:
    path.parent.mkdir(parents=True, exist_ok=True)
    return path


def _notebook_axes(fig, ax):
    fig.patch.set_facecolor(PAPER_CREAM)
    ax.set_facecolor(PAPER_CREAM)
    for spine in ["top", "right"]:
        ax.spines[spine].set_visible(False)
    for spine in ["left", "bottom"]:
        ax.spines[spine].set_color(INK_BLACK)
        ax.spines[spine].set_linewidth(1.1)
    ax.grid(True, axis="x", color=FAINT_RULE, linewidth=0.9, linestyle="-", alpha=0.9)
    ax.set_axisbelow(True)


def save_shap_bar(shap_df: pd.DataFrame, title: str, out_path: str | Path, top_k: int = 8):
    out_path = Path(out_path)
    _mkdir(out_path)
    data = shap_df.head(top_k).iloc[::-1]
    colors = [FIELD_BLUE if v >= 0 else CORAL for v in data["shap_value"]]
    fig, ax = plt.subplots(figsize=(8.5, 4.8))
    _notebook_axes(fig, ax)
    ax.barh(data["feature"], data["shap_value"], color=colors, edgecolor=INK_BLACK, linewidth=0.8, height=0.62)
    ax.axvline(0, linewidth=1.2, color=INK_BLACK)
    ax.set_title(title, fontsize=13, fontweight="bold", loc="left", pad=12)
    ax.set_xlabel("SHAP contribution", fontsize=10)
    ax.set_ylabel("")
    ax.tick_params(labelsize=9)
    plt.tight_layout()
    fig.savefig(out_path, dpi=200, bbox_inches="tight", facecolor=PAPER_CREAM)
    plt.close(fig)
    return out_path


def save_waterfall_like(feature_names: List[str], shap_values: np.ndarray, base_value: float, out_path: str | Path, max_items: int = 8):
    out_path = Path(out_path)
    _mkdir(out_path)
    idx = np.argsort(np.abs(shap_values))[::-1][:max_items]
    vals = shap_values[idx]
    names = [feature_names[i] for i in idx]
    fig, ax = plt.subplots(figsize=(8.5, 4.8))
    _notebook_axes(fig, ax)
    running = base_value
    ys = [running]
    for v in vals:
        running += v
        ys.append(running)
    ax.plot(range(len(ys)), ys, marker="o", color=FIELD_BLUE, markerfacecolor=CORAL,
             markeredgecolor=INK_BLACK, linewidth=1.6, markersize=7)
    ax.set_xticks(range(len(ys)))
    ax.set_xticklabels(["Base"] + names, rotation=25, ha="right", fontsize=9)
    ax.set_title("Graph 2: Waterfall-style contribution path", fontsize=13, fontweight="bold", loc="left", pad=12)
    ax.set_ylabel("Score path", fontsize=10)
    ax.grid(True, axis="y", color=FAINT_RULE, linewidth=0.9, alpha=0.9)
    plt.tight_layout()
    fig.savefig(out_path, dpi=200, bbox_inches="tight", facecolor=PAPER_CREAM)
    plt.close(fig)
    return out_path
