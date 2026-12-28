"""Lets the files in this folder import from the simulation folder."""
import sys
from pathlib import Path

sys.path.append(str(Path(__file__).resolve().parent.parent / "simulation"))
