from __future__ import annotations
from typing import List, Tuple, Dict, Any
import numpy as np
import pandas as pd

# ---------------------------------------------------------------------------
# Low-level SHAP helpers
# ---------------------------------------------------------------------------
def _top_features_from_shap(feature_names: List[str], shap_row: np.ndarray, top_k: int = 8):
    idx = np.argsort(np.abs(shap_row))[::-1][:top_k]
    return [(feature_names[i], float(shap_row[i])) for i in idx]

def _format_contribution(name: str, value: float, base: float) -> str:
    pct = abs(value) / base * 100.0 if base > 0 else 0.0
    direction = "pushes toward" if value >= 0 else "pulls away from"
    return f"{name} ({value:+.3f}, {pct:.0f}% of motion) {direction} the positive class"

def _pct_of_total(value: float, base: float) -> float:
    return abs(value) / base * 100.0 if base > 0 else 0.0

# ---------------------------------------------------------------------------
# KID-FRIENDLY (ELI15) FEATURE DICTIONARY FOR KOI FEATURES
# ---------------------------------------------------------------------------
def _kid_explain_feature(name: str, value: float, pos_label: str, neg_label: str) -> str:
    """Translates a KOI feature and its SHAP value into a kid-friendly explanation."""
    n = name.lower()
    
    # 1. The Light Peak (Shape of the dip)
    if 'depth' in n:
        category = "The Shadow Size"
        meaning = "how much the star's light dropped (a bigger drop means a bigger shadow)"
    elif 'duration' in n:
        category = "The Shadow Length"
        meaning = "how long the light drop lasted (how fast the object zipped across the star)"
    elif 'ror' in n or 'prad' in n:
        category = "The Planet Size"
        meaning = "how big the planet is compared to its star"
    elif 'impact' in n:
        category = "The Crossing Path"
        meaning = "if the planet crosses right across the middle or just grazes the edge"
    elif 'ldm_coeff' in n:
        category = "The Shadow Edges"
        meaning = "how sharp or blurry the edges of the planet's shadow are"

    # 2. The Rhythm (Timing)
    elif 'period' in n or 'time0' in n:
        category = "The Rhythm"
        meaning = "how often the dips repeat (planets are perfectly on time like a clock)"
    elif 'num_transits' in n or 'count' in n or 'quarters' in n:
        category = "The Repetition Count"
        meaning = "how many times we actually saw the shadow happen"

    # 3. Background Trickery (Centroids/Offsets)
    elif 'fwm' in n or 'dicco' in n or 'dikco' in n or 'offset' in n:
        category = "The Background Trickery"
        meaning = "if the shadow is perfectly centered or off to the side (off-center means a background star is tricking us)"
    
    # 4. Star Identity
    elif 'srho' in n or 'slogg' in n:
        category = "The Star's Guts"
        meaning = "how dense or heavy the star is"
    elif 'teq' in n or 'insol' in n or 'steff' in n:
        category = "The Heat"
        meaning = "how hot the planet or the star is"
    elif 'smet' in n:
        category = "The Star's Ingredients"
        meaning = "what the star is made of (metals vs gases)"
    elif 'srad' in n or 'smass' in n or 'sma' in n:
        category = "The Star's Size"
        meaning = "how physically big or heavy the star is"
    elif 'kepmag' in n or 'imag' in n or 'zmag' in n or 'jmag' in n:
        category = "The Star's Brightness"
        meaning = "how bright the star looks to our telescopes"

    # 5. Vetting & Glitches
    elif 'oedp' in n or 'odd' in n or 'even' in n:
        category = "The Consistency Check"
        meaning = "if every other dip looks exactly the same (planets are consistent, star hiccups aren't)"
    elif 'snr' in n or 'sngle_ev' in n or 'mult_ev' in n or 'model_snr' in n:
        category = "The Signal Strength"
        meaning = "how loud and clear the dip is compared to the background static"
    elif 'missing' in n or 'n_missing' in n:
        category = "Missing Data"
        meaning = "where the telescope had gaps or messy info"
    elif 'err1' in n or 'err2' in n:
        category = "The Uncertainty"
        meaning = "how unsure we are about the measurements"

    # Pipeline flags
    elif 'fittype' in n or 'prov' in n or 'delivname' in n:
        category = "The Recipe Used"
        meaning = "which computer program processed this star's data"
        
    else:
        category = "A Specific Clue"
        meaning = f"a specific measurement of the star's light behavior ('{name}')"

    # How does it matter for this prediction?
    # If value >= 0, it pushes towards positive_label (False Positive)
    # If value < 0, it pushes towards negative_label (Real Signal)
    if value >= 0:
        action = f"This points toward {pos_label.lower()}"
    else:
        action = f"This points toward {neg_label.lower()}"
        
    return f"• [{category}] **{name}**: Looks at {meaning}. {action}."


# ---------------------------------------------------------------------------
# Rich aggregated SHAP summary
# ---------------------------------------------------------------------------
def summarize_shap(feature_names: List[str], shap_row: np.ndarray, top_k: int = 10) -> Dict[str, Any]:
    shap_row = np.asarray(shap_row, dtype=float)
    abs_vals = np.abs(shap_row)
    total_motion = float(abs_vals.sum())
    signed_sum = float(shap_row.sum())
    pos_mass = float(shap_row[shap_row > 0].sum())
    neg_mass = float(shap_row[shap_row < 0].sum())

    order = np.argsort(abs_vals)[::-1]
    ranked = [
        {
            "feature": feature_names[i], "shap": float(shap_row[i]),
            "abs_shap": float(abs_vals[i]),
            "pct_of_motion": _pct_of_total(float(shap_row[i]), total_motion),
            "sign": "positive" if shap_row[i] >= 0 else "negative",
        }
        for i in order
    ]

    topk_share = float(abs_vals[order[:top_k]].sum() / total_motion) if total_motion > 0 else 0.0
    confidence_ratio = pos_mass / (pos_mass + abs(neg_mass)) if (pos_mass + abs(neg_mass)) > 0 else 0.5

    if total_motion == 0:
        pattern = "null (no feature moves the model)"
    elif abs(pos_mass) > 4.0 * abs(neg_mass) and confidence_ratio > 0.8:
        pattern = "decisive positive (strong consensus toward positive class)"
    elif abs(neg_mass) > 4.0 * abs(pos_mass) and confidence_ratio < 0.2:
        pattern = "decisive negative (strong consensus away from positive class)"
    elif topk_share > 0.75:
        pattern = "concentrated (a few features dominate the decision)"
    elif abs(pos_mass - abs(neg_mass)) < 0.25 * total_motion:
        pattern = "conflicted (positive and negative evidence nearly cancel)"
    elif 0.35 < confidence_ratio < 0.65:
        pattern = "hedged (mixed evidence, model is uncertain)"
    else:
        pattern = "mixed-lean (one side leads but counter-evidence is non-trivial)"

    top_positive = [r for r in ranked if r["shap"] > 0][:5]
    top_negative = [r for r in ranked if r["shap"] < 0][:5]

    return {
        "ranked": ranked, "total_motion": total_motion, "signed_sum": signed_sum,
        "positive_mass": pos_mass, "negative_mass": neg_mass, "net_margin": signed_sum,
        "confidence_ratio": confidence_ratio, "topk_share": topk_share,
        "n_active_features": int((abs_vals > 0).sum()),
        "n_positive_features": int((shap_row > 0).sum()),
        "n_negative_features": int((shap_row < 0).sum()),
        "pattern": pattern, "top_positive": top_positive, "top_negative": top_negative,
    }

# ---------------------------------------------------------------------------
# Natural-language explanation generator
# ---------------------------------------------------------------------------
def generate_explanations(
    feature_names: List[str],
    row: pd.Series,
    shap_row: np.ndarray,
    prediction_prob: float,
    label: int,
    positive_label_name: str = "False Positive",
    negative_label_name: str = "Real Signal",
) -> Tuple[str, str, str]:
    summary = summarize_shap(feature_names, shap_row, top_k=10)

    predicted_name = positive_label_name if int(label) == 1 else negative_label_name
    other_name = negative_label_name if int(label) == 1 else positive_label_name

    pos_feats = [r["feature"] for r in summary["top_positive"][:3]]
    neg_feats = [r["feature"] for r in summary["top_negative"][:3]]

    pos_txt = ", ".join(pos_feats) if pos_feats else "the strongest positive spectral/trend features"
    neg_txt = ", ".join(neg_feats) if neg_feats else "the strongest stabilizing features"

    base = summary["total_motion"]
    waterfall_lines = [_format_contribution(r["feature"], r["shap"], base) for r in summary["ranked"][:4]]
    waterfall = " | ".join(waterfall_lines)

    if "decisive positive" in summary["pattern"]:
        verdict = f"The evidence is strongly aligned toward {positive_label_name.lower()} (positive mass {summary['positive_mass']:+.3f} vs negative {summary['negative_mass']:+.3f})."
    elif "decisive negative" in summary["pattern"]:
        verdict = f"The evidence is strongly aligned toward {negative_label_name.lower()} (negative mass {summary['negative_mass']:+.3f} outweighs positive {summary['positive_mass']:+.3f})."
    elif "conflicted" in summary["pattern"]:
        verdict = f"Evidence is nearly balanced (positive {summary['positive_mass']:+.3f} vs negative {summary['negative_mass']:+.3f}); the model leans {predicted_name.lower()} but with limited conviction."
    elif "concentrated" in summary["pattern"]:
        verdict = f"A small set of features dominates the decision (top-10 share {summary['topk_share']:.0%} of total SHAP motion)."
    elif "hedged" in summary["pattern"]:
        verdict = f"The model is hedging: confidence ratio {summary['confidence_ratio']:.2f} indicates mixed evidence."
    else:
        verdict = f"Evidence leans {predicted_name.lower()} (confidence ratio {summary['confidence_ratio']:.2f})."

    # --- Astrophysical narrative -------------------------------------------
    astro = (
        f"Astrophysically, this object's classification as '{predicted_name}' is driven by "
        f"{pos_txt}, which push the model toward {positive_label_name.lower()}. "
        f"Counter-evidence appears in {neg_txt}, pulling toward {negative_label_name.lower()} instead. "
        f"{verdict} Contribution waterfall: {waterfall}. "
        f"Overall model confidence in '{positive_label_name}' is {prediction_prob:.1%} "
        f"(net SHAP margin {summary['net_margin']:+.3f}). Pattern: {summary['pattern']}."
    )

    # --- ELI15 narrative (KID-FRIENDLY FEATURE BREAKDOWN) ------------------
    # Take top 5 features overall to explain in detail so it's not overwhelming
    top_features_to_explain = summary["ranked"][:5]
    
    kid_intro = (
        f"Think of the star like a flashlight, and the planet like something crossing in front of it. "
        f"The AI had to decide: is this a '{predicted_name}' or a '{other_name}'?\n\n"
        f"Here are the biggest clues the AI used, ranked from most to least important:\n\n"
    )
    
    kid_features = []
    for feat in top_features_to_explain:
        kid_features.append(
            _kid_explain_feature(feat["feature"], feat["shap"], positive_label_name, negative_label_name)
        )
    
    kid_outro = (
        f"\n\nOverall, the AI is {prediction_prob:.0%} sure it's a '{predicted_name}'. "
        f"Even though there were {summary['n_positive_features']} clues pointing toward {positive_label_name.lower()} and "
        f"{summary['n_negative_features']} clues pointing toward {negative_label_name.lower()}, the clues above were the loudest. "
        f"The AI trusted them the most to make its final choice!"
    )
    
    eli15 = kid_intro + "\n".join(kid_features) + kid_outro

    # --- Short reason ------------------------------------------------------
    top4 = [r["feature"] for r in summary["ranked"][:4]]
    short_reason = (
        f"Top drivers: {', '.join(top4)}. "
        f"Prediction: {predicted_name} (p={prediction_prob:.1%}, margin={summary['net_margin']:+.3f}, pattern={summary['pattern'].split(' ')[0]})."
    )

    return astro, eli15, short_reason

# ---------------------------------------------------------------------------
# DataFrame view
# ---------------------------------------------------------------------------
def shap_dataframe(feature_names: List[str], shap_row: np.ndarray, top_k: int = None) -> pd.DataFrame:
    shap_row = np.asarray(shap_row, dtype=float)
    abs_vals = np.abs(shap_row)
    total = float(abs_vals.sum())
    pct = (abs_vals / total * 100.0) if total > 0 else np.zeros_like(abs_vals)

    df = pd.DataFrame({
        "feature": feature_names, "shap_value": shap_row, "abs_shap": abs_vals,
        "pct_of_motion": pct, "sign": np.where(shap_row >= 0, "positive", "negative"),
    }).sort_values("abs_shap", ascending=False).reset_index(drop=True)

    df["cum_abs_pct"] = df["pct_of_motion"].cumsum()
    if top_k is not None: df = df.head(top_k)
    return df
