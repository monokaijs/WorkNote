from pathlib import Path
from zipfile import ZipFile, ZIP_DEFLATED

root = Path("dist")
with ZipFile("WorkNote-v1.zip", "w", ZIP_DEFLATED) as archive:
    for file in sorted(root.rglob("*")):
        if file.is_file():
            archive.write(file, file.relative_to(root))
