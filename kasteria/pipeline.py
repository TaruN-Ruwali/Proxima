"""
kAsteria core pipeline.

This is the plain-Python heart of the app: no Gradio, no Hugging Face
Spaces `spaces` decorator, no web server. It's meant to be imported
directly — from a script, a CLI, or a Colab notebook — and given a CSV
path in, a results folder out.

    from kasteria.pipeline import run_pipeline
    result = run_pipeline("my_kois.csv", output_dir="results")
    print(result.status)
    print(result.report_pdf, result.bundle_zip)
"""
from __future__ import annotations

import json
import shutil
from dataclasses import dataclass, field
from datetime import datetime
from pathlib import Path
from typing import Any, Dict, List, Optional

import numpy as np
import pandas as pd

from .utils.cleaner import (
    align_to_features,
    clean_dataframe,
    detect_identifier_columns,
    impute_for_export,
    summarize_dataframe,
)
from .utils.modeling import load_artifacts, predict_with_model, safe_label_name
from .utils.shap_utils import generate_explanations, shap_dataframe
from .utils.graphs import save_shap_bar, save_waterfall_like
from .utils.report import build_pdf_report
from .utils.zip_utils import make_zip

PACKAGE_ROOT = Path(__file__).resolve().parent.parent
DEFAULT_MODEL_DIR = PACKAGE_ROOT / "model"
DEFAULT_ASSETS_DIR = PACKAGE_ROOT / "assets"


class KasteriaError(Exception):
    """Raised for user-facing pipeline errors (bad file, empty upload, etc.)."""


@dataclass
class PipelineResult:
    status: str
    summary: Dict[str, Any]
    preview: pd.DataFrame
    rows: List[Dict[str, Any]] = field(default_factory=list)
    cleaned_csv: Optional[Path] = None
    predictions_csv: Optional[Path] = None
    report_pdf: Optional[Path] = None
    bundle_zip: Optional[Path] = None
    workdir: Optional[Path] = None


def _ensure_text(v, default="unknown"):
    if pd.isna(v):
        return default
    s = str(v).strip()
    return s if s else default


def run_pipeline(
    csv_path: str | Path,
    output_dir: str | Path = "kasteria_output",
    title: str = "PREDICTION REPORT",
    mascot_name: str = "BHAI BOT",
    model_dir: str | Path = DEFAULT_MODEL_DIR,
    assets_dir: str | Path = DEFAULT_ASSETS_DIR,
    keep_graphs: bool = True,
) -> PipelineResult:
    """Run the full clean -> predict -> explain -> report -> zip pipeline.

    Parameters
    ----------
    csv_path: path to the input CSV (e.g. a NASA KOI cumulative-table export).
    output_dir: where results are written. Created if missing.
    title: report title printed on the PDF cover page.
    mascot_name: shown on the cover page if no mascot image is found.
    model_dir: folder containing koi_catboost.cbm / feature_order.json / metadata.json.
    assets_dir: folder containing mascot.png (optional).
    keep_graphs: if False, per-row PNG graphs are deleted after the PDF is built
        (they're always embedded in the PDF either way; this just controls
        whether loose PNGs are left in the output folder).
    """
    csv_path = Path(csv_path)
    if not csv_path.exists():
        raise KasteriaError(f"Input file not found: {csv_path}")

    workdir = Path(output_dir)
    workdir.mkdir(parents=True, exist_ok=True)
    graphs_dir = workdir / "graphs"
    graphs_dir.mkdir(exist_ok=True)

    try:
        df_raw = pd.read_csv(csv_path)
    except Exception as exc:
        raise KasteriaError(f"Could not read CSV: {exc}") from exc
    if df_raw.empty:
        raise KasteriaError("The uploaded CSV has no rows.")

    # clean_dataframe normalizes names/dtypes but keeps NaNs (no imputation yet),
    # so missing-value stats and the model's *_was_missing features stay accurate.
    df_clean = clean_dataframe(df_raw)
    name_col, id_col = detect_identifier_columns(df_clean.columns)

    artifacts = load_artifacts(model_dir)
    feature_order = artifacts.feature_order
    if feature_order:
        X = align_to_features(df_clean, feature_order)
    else:
        numeric = df_clean.select_dtypes(include="number").copy()
        if numeric.empty:
            numeric = pd.DataFrame({"row_index": np.arange(len(df_clean), dtype=float)})
        X = numeric
        feature_order = list(X.columns)

    labels, probs, demo_shap, _ = predict_with_model(artifacts, X)

    shap_values_matrix = None
    base_value = 0.0
    if artifacts.model is not None and not artifacts.demo_mode:
        try:
            import shap

            explainer = shap.TreeExplainer(artifacts.model)
            raw = explainer.shap_values(X)
            if isinstance(raw, list):
                shap_values_matrix = np.array(raw[1] if len(raw) > 1 else raw[0])
            elif hasattr(raw, "values"):
                shap_values_matrix = np.array(raw.values)
            else:
                shap_values_matrix = np.array(raw)
            ev = getattr(explainer, "expected_value", 0.0)
            base_value = float(ev[1] if isinstance(ev, list) and len(ev) > 1 else (ev[0] if isinstance(ev, list) else ev))
        except Exception:
            shap_values_matrix = demo_shap
    else:
        shap_values_matrix = demo_shap if demo_shap is not None else np.zeros((len(X), X.shape[1]))
    if shap_values_matrix is None:
        shap_values_matrix = np.zeros((len(X), X.shape[1]))

    rows: List[Dict[str, Any]] = []
    for idx in range(len(X)):
        row_x = X.iloc[idx]
        shap_row = np.array(shap_values_matrix[idx], dtype=float)
        pred_label = int(labels[idx])
        prob = float(probs[idx])
        prediction_name = safe_label_name(pred_label, artifacts)
        astro, eli15, reason = generate_explanations(
            list(X.columns), row_x, shap_row, prob, pred_label,
            positive_label_name=artifacts.positive_label_name,
            negative_label_name=artifacts.negative_label_name,
        )
        shap_df = shap_dataframe(list(X.columns), shap_row)
        g1 = save_shap_bar(shap_df, f"Graph 1: SHAP contributions for row {idx + 1}", graphs_dir / f"row_{idx+1}_graph1.png")
        g2 = save_waterfall_like(list(X.columns), shap_row, base_value, graphs_dir / f"row_{idx+1}_graph2.png")
        object_name = None
        object_id = None
        if name_col and name_col in df_clean.columns:
            object_name = _ensure_text(df_clean.iloc[idx][name_col], default=f"KOI-{idx+1}")
        if id_col and id_col in df_clean.columns:
            object_id = _ensure_text(df_clean.iloc[idx][id_col], default=str(idx + 1))
        rows.append({
            "row_index": idx + 1,
            "object_name": object_name or f"KOI-{idx + 1}",
            "object_id": object_id or str(idx + 1),
            "prediction": prediction_name,
            "prediction_label": prediction_name,
            "probability": prob,
            "astro_expl": astro,
            "eli15": eli15,
            "reason": reason,
            "graph1": str(g1),
            "graph2": str(g2),
        })

    predictions_df = pd.DataFrame(rows)
    cleaned_export_df = impute_for_export(df_clean)
    cleaned_export = workdir / "cleaned_dataset.csv"
    preds_export = workdir / "predictions.csv"
    cleaned_export_df.to_csv(cleaned_export, index=False)
    predictions_df.to_csv(preds_export, index=False)

    summary = summarize_dataframe(df_clean)
    summary.update({
        "title": title,
        "generated": datetime.now().isoformat(timespec="seconds"),
        "mode": "demo" if artifacts.demo_mode else "model",
        "positive_label": artifacts.positive_label_name,
        "negative_label": artifacts.negative_label_name,
    })
    (workdir / "summary.json").write_text(json.dumps(summary, indent=2))

    mascot_path = Path(assets_dir) / "mascot.png"
    report_pdf = workdir / "Prediction_Report.pdf"
    build_pdf_report(
        report_pdf,
        summary=summary,
        rows=rows,
        title=title,
        mascot_path=str(mascot_path) if mascot_path.exists() else None,
        mascot_name=mascot_name,
    )

    bundle = workdir / "kasteria_results.zip"
    make_zip(bundle, [
        ("Prediction_Report.pdf", report_pdf),
        ("cleaned_dataset.csv", cleaned_export),
        ("predictions.csv", preds_export),
        ("summary.json", workdir / "summary.json"),
    ])

    if not keep_graphs:
        shutil.rmtree(graphs_dir, ignore_errors=True)

    preview = predictions_df[["row_index", "object_name", "object_id", "prediction", "probability"]].copy()
    preview["probability"] = (preview["probability"] * 100).round(2).astype(str) + "%"

    mode_text = "DEMO MODE (model files not found)" if artifacts.demo_mode else "MODEL MODE (CatBoost loaded)"
    status = (
        f"Processed {len(df_clean)} rows. Cleaning finished automatically. {mode_text}. "
        f"PDF + CSV + ZIP generated in {workdir}/"
    )

    return PipelineResult(
        status=status,
        summary=summary,
        preview=preview,
        rows=rows,
        cleaned_csv=cleaned_export,
        predictions_csv=preds_export,
        report_pdf=report_pdf,
        bundle_zip=bundle,
        workdir=workdir,
    )
