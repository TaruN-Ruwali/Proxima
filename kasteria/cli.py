"""
Command-line entrypoint for kAsteria.

Usage:
    python -m kasteria.cli --input path/to/data.csv --out results/
    python -m kasteria.cli --input path/to/data.csv --title "MY REPORT" --mascot "POLLY"
"""
from __future__ import annotations

import argparse
import sys

from .pipeline import KasteriaError, run_pipeline


def main(argv=None) -> int:
    parser = argparse.ArgumentParser(prog="kasteria", description="Batch KOI classification, SHAP explanations, PDF report, ZIP export.")
    parser.add_argument("--input", "-i", required=True, help="Path to input CSV file.")
    parser.add_argument("--out", "-o", default="kasteria_output", help="Output directory (default: kasteria_output).")
    parser.add_argument("--title", default="PREDICTION REPORT", help="Report title.")
    parser.add_argument("--mascot", default="BHAI BOT", help="Mascot name shown if no mascot image is present.")
    parser.add_argument("--model-dir", default=None, help="Override path to the model/ directory.")
    args = parser.parse_args(argv)

    kwargs = dict(
        csv_path=args.input,
        output_dir=args.out,
        title=args.title,
        mascot_name=args.mascot,
    )
    if args.model_dir:
        kwargs["model_dir"] = args.model_dir

    try:
        result = run_pipeline(**kwargs)
    except KasteriaError as exc:
        print(f"Error: {exc}", file=sys.stderr)
        return 1

    print(result.status)
    print(f"  Report:      {result.report_pdf}")
    print(f"  Cleaned CSV: {result.cleaned_csv}")
    print(f"  Predictions: {result.predictions_csv}")
    print(f"  ZIP bundle:  {result.bundle_zip}")
    print()
    print(result.preview.to_string(index=False))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
