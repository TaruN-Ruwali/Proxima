from __future__ import annotations
from pathlib import Path
from datetime import datetime
from typing import List, Dict, Any
from reportlab.lib.pagesizes import letter
from reportlab.lib.units import inch
from reportlab.lib.colors import HexColor
from reportlab.lib.utils import ImageReader
from reportlab.pdfgen import canvas
from reportlab.pdfbase.pdfmetrics import stringWidth

# kAsteria notebook palette (matches the "From Starlight to New Worlds" design system)
PAPER_CREAM = HexColor("#F6F1E4")
INK_BLACK = HexColor("#211F1C")
FIELD_BLUE = HexColor("#33587A")
CORAL = HexColor("#C1553A")
FAINT_RULE = HexColor("#D8CFB8")


def _draw_wrapped(c, text, x, y, width, font_name="Helvetica", font_size=10, leading=12, color=INK_BLACK):
    words = text.split()
    lines = []
    current = ""
    for word in words:
        trial = f"{current} {word}".strip()
        if stringWidth(trial, font_name, font_size) <= width:
            current = trial
        else:
            if current:
                lines.append(current)
            current = word
    if current:
        lines.append(current)
    c.setFillColor(color)
    c.setFont(font_name, font_size)
    for line in lines:
        c.drawString(x, y, line)
        y -= leading
    return y


def _paper_background(c, w, h):
    """Cream page with a thin notebook margin rule down the left."""
    c.setFillColor(PAPER_CREAM)
    c.rect(0, 0, w, h, fill=1, stroke=0)
    c.setStrokeColor(CORAL)
    c.setLineWidth(1)
    c.line(0.75 * inch, 0, 0.75 * inch, h)


def build_pdf_report(pdf_path: str | Path, summary: Dict[str, Any], rows: List[Dict[str, Any]], title: str = "PREDICTION REPORT", mascot_path: str | None = None, mascot_name: str = "BHAI BOT"):
    pdf_path = Path(pdf_path)
    pdf_path.parent.mkdir(parents=True, exist_ok=True)
    c = canvas.Canvas(str(pdf_path), pagesize=letter)
    w, h = letter
    left = 0.95 * inch

    # cover page
    _paper_background(c, w, h)
    c.setFillColor(INK_BLACK)
    c.setFont("Helvetica-Bold", 26)
    c.drawCentredString(w / 2, h - 1.2 * inch, title)
    c.setFillColor(FIELD_BLUE)
    c.setFont("Helvetica-Oblique", 12)
    c.drawCentredString(w / 2, h - 1.55 * inch, "Batch KOI prediction and explanation report — kAsteria")
    c.setStrokeColor(FAINT_RULE)
    c.setLineWidth(0.8)
    c.line(left, h - 1.75 * inch, w - left, h - 1.75 * inch)
    y = h - 2.15 * inch
    c.setFillColor(INK_BLACK)
    for line in [
        f"Total rows: {summary.get('rows', 0)}",
        f"Columns: {summary.get('columns', 0)}",
        f"Numeric columns: {summary.get('numeric_columns', 0)}",
        f"Categorical columns: {summary.get('categorical_columns', 0)}",
        f"Missing values before cleaning: {summary.get('missing_values', 0)}",
        f"Duplicate rows removed: {summary.get('duplicates_removed', 0)}",
        f"Generated: {datetime.now().strftime('%Y-%m-%d %H:%M:%S')}",
    ]:
        c.setFont("Helvetica", 11)
        c.drawString(left, y, line)
        y -= 0.30 * inch
    c.setFillColor(FIELD_BLUE)
    c.setFont("Helvetica-Bold", 12)
    c.drawString(left, y - 0.1 * inch, "What this report includes:")
    c.setFillColor(INK_BLACK)
    c.setFont("Helvetica", 11)
    y -= 0.42 * inch
    for bullet in ["One page per KOI object", "Two graphs per row", "Astro-style explanation", "ELI15 explanation", "Cleaned dataset export"]:
        c.drawString(left + 0.2 * inch, y, f"• {bullet}")
        y -= 0.26 * inch
    if mascot_path and Path(mascot_path).exists():
        try:
            img = ImageReader(str(mascot_path))
            c.drawImage(img, w - 2.35 * inch, 0.9 * inch, width=1.45 * inch, height=1.45 * inch, mask="auto")
        except Exception:
            pass
    else:
        c.setFillColor(FIELD_BLUE)
        c.setFont("Helvetica-Bold", 11)
        c.drawString(w - 2.35 * inch, 1.2 * inch, "Mascot slot")
        c.drawString(w - 2.35 * inch, 1.0 * inch, mascot_name)
    c.showPage()

    # row pages
    for i, row in enumerate(rows, start=1):
        _paper_background(c, w, h)
        name = str(row.get("object_name", row.get("name", f"KOI {i}")))
        oid = str(row.get("object_id", row.get("id", i)))
        pred = row.get("prediction_label", "Unknown")
        prob = float(row.get("probability", 0.0))
        astro = row.get("astro_expl", "")
        eli15 = row.get("eli15", "")
        graph1 = row.get("graph1")
        graph2 = row.get("graph2")

        pred_color = CORAL if "false" in str(pred).lower() else FIELD_BLUE

        c.setFillColor(FIELD_BLUE)
        c.setFont("Helvetica-Bold", 18)
        c.drawString(left, h - 0.8 * inch, "KOI OBJECT NAME, ID")
        c.setFillColor(INK_BLACK)
        c.setFont("Helvetica-Bold", 15)
        c.drawString(left, h - 1.1 * inch, f"{name} | {oid}")
        c.setFillColor(pred_color)
        c.setFont("Helvetica-Bold", 11)
        c.drawString(left, h - 1.45 * inch, f"Prediction: {pred}")
        c.setFillColor(INK_BLACK)
        c.drawString(left + 2.9 * inch, h - 1.45 * inch, f"Confidence: {prob:.1%}")
        c.setStrokeColor(FAINT_RULE)
        c.setLineWidth(0.8)
        c.line(left, h - 1.6 * inch, w - left, h - 1.6 * inch)

        c.setFillColor(FIELD_BLUE)
        c.setFont("Helvetica-Bold", 11)
        c.drawString(left, h - 1.75 * inch, "Graph 1")
        if graph1 and Path(graph1).exists():
            try:
                img1 = ImageReader(str(graph1))
                c.drawImage(img1, left, h - 4.55 * inch, width=3.15 * inch, height=2.45 * inch, preserveAspectRatio=True, mask="auto")
            except Exception:
                pass
        c.drawString(left + 3.35 * inch, h - 1.75 * inch, "Graph 2")
        if graph2 and Path(graph2).exists():
            try:
                img2 = ImageReader(str(graph2))
                c.drawImage(img2, left + 3.35 * inch, h - 4.55 * inch, width=3.15 * inch, height=2.45 * inch, preserveAspectRatio=True, mask="auto")
            except Exception:
                pass

        y_text = h - 4.9 * inch
        c.setFillColor(FIELD_BLUE)
        c.setFont("Helvetica-Bold", 11)
        c.drawString(left, y_text, "ASTRO EXPL")
        y_text -= 0.18 * inch
        y_text = _draw_wrapped(c, astro, left, y_text, w - 1.8 * inch, font_size=10, leading=12)
        y_text -= 0.22 * inch
        c.setFillColor(FIELD_BLUE)
        c.setFont("Helvetica-Bold", 11)
        c.drawString(left, y_text, "ELI15")
        y_text -= 0.18 * inch
        y_text = _draw_wrapped(c, eli15, left, y_text, w - 1.8 * inch, font_size=10, leading=12)

        c.setFillColor(INK_BLACK)
        c.setFont("Helvetica-Bold", 10)
        c.drawString(left, 0.55 * inch, f"Row {i} of {len(rows)}")
        c.drawRightString(w - left, 0.55 * inch, "kAsteria")
        c.showPage()
    c.save()
    return pdf_path
