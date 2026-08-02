from __future__ import annotations
import json
from pathlib import Path
from dataclasses import dataclass
from typing import Any, List, Tuple
import numpy as np
import pandas as pd
try:
    from catboost import CatBoostClassifier
except Exception:
    CatBoostClassifier = None
@dataclass
class Artifacts:
    model: Any
    feature_order: List[str]
    metadata: dict
    model_path: Path | None
    demo_mode: bool
    positive_label_name: str
    negative_label_name: str

def load_artifacts(model_dir: str | Path = "model") -> Artifacts:
    model_dir = Path(model_dir)
    model_path = model_dir / "koi_catboost.cbm"
    feature_path = model_dir / "feature_order.json"
    metadata_path = model_dir / "metadata.json"
    feature_order = []
    binary_positive_class = None
    if feature_path.exists():
        try:
            raw = json.loads(feature_path.read_text())
            # feature_order.json may be a plain list of names, or the richer
            # {"variant", "features": [...], "binary_positive_class": ...} shape.
            if isinstance(raw, dict):
                feature_order = list(raw.get("features", []))
                binary_positive_class = raw.get("binary_positive_class")
            else:
                feature_order = list(raw)
        except Exception:
            feature_order = []
    metadata = {}
    if metadata_path.exists():
        try:
            metadata = json.loads(metadata_path.read_text())
        except Exception:
            metadata = {}
    # The model's "positive" class (label == 1) isn't always the exciting one —
    # here it's actually FALSE POSITIVE, so map label names off the metadata
    # instead of assuming label 1 means "planet-like".
    positive_class = binary_positive_class or metadata.get("positive_class") or "FALSE POSITIVE"
    positive_class_norm = str(positive_class).strip().upper()
    if "FALSE" in positive_class_norm:
        positive_label_name, negative_label_name = "False Positive", "Real Signal"
    else:
        positive_label_name, negative_label_name = "Real Signal", "False Positive"
    model = None
    demo_mode = True
    if model_path.exists() and CatBoostClassifier is not None:
        try:
            model = CatBoostClassifier()
            model.load_model(str(model_path))
            demo_mode = False
        except Exception:
            model = None
            demo_mode = True
    return Artifacts(
        model=model,
        feature_order=feature_order,
        metadata=metadata,
        model_path=model_path if model_path.exists() else None,
        demo_mode=demo_mode,
        positive_label_name=positive_label_name,
        negative_label_name=negative_label_name,
    )

def _sigmoid(x):
    return 1.0 / (1.0 + np.exp(-x))

def predict_with_model(artifacts: Artifacts, X: pd.DataFrame) -> Tuple[np.ndarray, np.ndarray, np.ndarray, dict]:
    if artifacts.model is not None and not artifacts.demo_mode:
        probs = artifacts.model.predict_proba(X)[:, 1]
        labels = (probs >= float(artifacts.metadata.get("threshold", 0.5))).astype(int)
        return labels, probs, None, {"mode": "model"}
    arr = X.to_numpy(dtype=float)
    if arr.size == 0:
        probs = np.zeros(len(X), dtype=float)
        labels = np.zeros(len(X), dtype=int)
        shap_values = np.zeros_like(arr)
        return labels, probs, shap_values, {"mode": "demo"}
    mu = np.nanmean(arr, axis=0)
    sigma = np.nanstd(arr, axis=0)
    sigma = np.where(sigma == 0, 1.0, sigma)
    z = (arr - mu) / sigma
    weights = np.linspace(1.25, 0.35, X.shape[1])
    raw = np.nan_to_num(z) * weights
    score = raw.sum(axis=1) / max(1, X.shape[1])
    probs = _sigmoid(score)
    labels = (probs >= 0.5).astype(int)
    return labels, probs, raw, {"mode": "demo"}

def safe_label_name(label: int, artifacts: "Artifacts | None" = None) -> str:
    if artifacts is not None:
        return artifacts.positive_label_name if int(label) == 1 else artifacts.negative_label_name
    # Fallback for callers without artifacts (shouldn't normally happen).
    return "False Positive" if int(label) == 1 else "Real Signal"
