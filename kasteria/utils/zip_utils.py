from __future__ import annotations
from pathlib import Path
import zipfile

def make_zip(zip_path: str | Path, items: list[tuple[str, str | Path]]):
    zip_path = Path(zip_path)
    zip_path.parent.mkdir(parents=True, exist_ok=True)
    with zipfile.ZipFile(zip_path, "w", compression=zipfile.ZIP_DEFLATED) as zf:
        for arcname, src in items:
            src = Path(src)
            if src.exists():
                zf.write(src, arcname=arcname)
    return zip_path
