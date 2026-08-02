from __future__ import annotations
import re
from typing import Iterable, List, Tuple, Optional
import numpy as np
import pandas as pd

MISSING_TOKENS = {"", " ", "na", "n/a", "null", "none", "nan", "?", "-", "--", "unknown", "missing"}

# One-hot columns the model expects, mapped back to (source_column, matching_value).
# The source columns are raw categorical fields in the NASA KOI cumulative table;
# the model was trained on dummy-encoded versions of them.
ONE_HOT_FEATURE_MAP = {
    "koi_fittype_LS+MCMC": ("koi_fittype", "ls+mcmc"),
    "koi_fittype_MCMC": ("koi_fittype", "mcmc"),
    "koi_parm_prov_q1_q17_dr24_koi": ("koi_parm_prov", "q1_q17_dr24_koi"),
    "koi_tce_delivname_q1_q16_tce": ("koi_tce_delivname", "q1_q16_tce"),
    "koi_sparprov_q1_q17_dr25_stellar": ("koi_sparprov", "q1_q17_dr25_stellar"),
    "koi_sparprov_stellar_q1_q16": ("koi_sparprov", "stellar_q1_q16"),
    "koi_sparprov_stellar_q1_q17": ("koi_sparprov", "stellar_q1_q17"),
}
WAS_MISSING_SUFFIX = "_was_missing"
MISSING_COUNT_FEATURE = "n_missing_features"


def normalize_column_name(name: str) -> str:
    name = str(name).strip().lower()
    name = re.sub(r"[^\w+]+", "_", name)
    name = re.sub(r"_+", "_", name).strip("_")
    return name


def normalize_value(value) -> str:
    if pd.isna(value):
        return ""
    return re.sub(r"_+", "_", re.sub(r"[^\w+]+", "_", str(value).strip().lower())).strip("_")


def detect_identifier_columns(columns: Iterable[str]) -> Tuple[Optional[str], Optional[str]]:
    cols = list(columns)
    name_candidates = ["koi_object_name", "object_name", "name", "kepoi_name", "target_name"]
    id_candidates = ["koi_id", "object_id", "id", "kepid", "kepoi_id", "koi_disposition"]

    def first_match(cands):
        for cand in cands:
            for c in cols:
                if c == cand or c.endswith(f"_{cand}") or cand in c:
                    return c
        return None

    return first_match(name_candidates), first_match(id_candidates)


def _maybe_to_numeric(series: pd.Series) -> pd.Series:
    if series.dtype.kind in "biufc":
        return series
    as_num = pd.to_numeric(series, errors="coerce")
    if as_num.notna().sum() >= max(1, int(0.6 * len(series))):
        return as_num
    return series


def clean_dataframe(df: pd.DataFrame) -> pd.DataFrame:
    """Normalize column names/dtypes and mark missing tokens as NaN.

    Deliberately does NOT impute values here — downstream steps (model
    alignment, missing-value summaries) need to know what was actually
    missing in the source file before any filling happens.
    """
    df = df.copy()
    df.columns = [normalize_column_name(c) for c in df.columns]
    df = df.drop_duplicates()
    for col in df.columns:
        s = df[col]
        if s.dtype == object:
            s = s.astype(str).str.strip()
            s = s.replace(list(MISSING_TOKENS), np.nan)
            s = s.replace(r"^\s*$", np.nan, regex=True)
            s = _maybe_to_numeric(s)
        df[col] = s
    df = df.replace([np.inf, -np.inf], np.nan)
    return df


def impute_for_export(df: pd.DataFrame) -> pd.DataFrame:
    """Produce a fully-imputed copy for the 'cleaned dataset' CSV download."""
    df = df.copy()
    for col in df.columns:
        if pd.api.types.is_numeric_dtype(df[col]):
            median = df[col].median()
            if pd.isna(median):
                median = 0.0
            df[col] = df[col].fillna(median)
        else:
            df[col] = df[col].fillna("unknown")
    return df


def _parse_feature_order(feature_order) -> List[str]:
    """Accepts either a plain list of feature names, or the richer
    {"variant", "features": [...], ...} dict shape used by newer model exports."""
    if isinstance(feature_order, dict):
        return list(feature_order.get("features", []))
    return list(feature_order)


def align_to_features(df: pd.DataFrame, feature_order) -> pd.DataFrame:
    """Build the model input matrix from a cleaned-but-not-yet-imputed dataframe.

    Handles three kinds of engineered features the model expects beyond plain
    numeric columns: missing-value indicator flags (`*_was_missing`), a
    total-missing-count column, and one-hot encoded categorical provenance flags.
    """
    features = _parse_feature_order(feature_order)
    was_missing_bases = {f[: -len(WAS_MISSING_SUFFIX)] for f in features if f.endswith(WAS_MISSING_SUFFIX)}

    X = pd.DataFrame(index=df.index)
    missing_flags = pd.DataFrame(index=df.index)

    for feature in features:
        if feature in ONE_HOT_FEATURE_MAP:
            source_col, match_value = ONE_HOT_FEATURE_MAP[feature]
            if source_col in df.columns:
                X[feature] = df[source_col].apply(lambda v: 1.0 if normalize_value(v) == match_value else 0.0)
            else:
                X[feature] = 0.0
            continue
        if feature.endswith(WAS_MISSING_SUFFIX):
            base = feature[: -len(WAS_MISSING_SUFFIX)]
            if base in df.columns:
                X[feature] = df[base].isna().astype(float)
            else:
                X[feature] = 1.0  # column absent entirely -> treat as missing
            continue
        if feature == MISSING_COUNT_FEATURE:
            continue  # computed below once we know all base columns
        if feature in df.columns:
            X[feature] = pd.to_numeric(df[feature], errors="coerce")
        else:
            X[feature] = np.nan

    if MISSING_COUNT_FEATURE in features:
        if was_missing_bases:
            for base in was_missing_bases:
                missing_flags[base] = df[base].isna() if base in df.columns else True
            X[MISSING_COUNT_FEATURE] = missing_flags.sum(axis=1).astype(float)
        else:
            X[MISSING_COUNT_FEATURE] = 0.0

    # Impute remaining numeric gaps with the column median (0.0 if the whole
    # column is missing), matching the training-time imputation strategy.
    for col in X.columns:
        if X[col].isna().any():
            if X[col].notna().any():
                X[col] = X[col].fillna(X[col].median())
            else:
                X[col] = X[col].fillna(0.0)

    return X[features]


def summarize_dataframe(df: pd.DataFrame) -> dict:
    """Summary stats computed BEFORE imputation, so missing-value counts are real."""
    duplicate_count = int(df.duplicated().sum())
    return {
        "rows": int(len(df)),
        "columns": int(df.shape[1]),
        "numeric_columns": int(df.select_dtypes(include="number").shape[1]),
        "categorical_columns": int(df.select_dtypes(exclude="number").shape[1]),
        "missing_values": int(df.isna().sum().sum()),
        "duplicates_removed": duplicate_count,
    }
