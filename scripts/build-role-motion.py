"""Build the mobile performances, editable GLBs, posters and review sheets.

Run with Python, NumPy, Pillow and Numba. Pass character names to rebuild individual
models. --overview-only refreshes the animated contact sheet from existing clips.
"""
from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parent / "character3d"))
from driver import main

if __name__ == "__main__":
    main()
