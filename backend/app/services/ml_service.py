"""Service layer bridging Flask backend to the Scikit-learn ML engine in ml/scripts/."""

from pathlib import Path
import sys

BASE_DIR = Path(__file__).resolve().parents[3]
ML_SCRIPTS_DIR = str(BASE_DIR / "ml" / "scripts")
if ML_SCRIPTS_DIR not in sys.path:
    sys.path.insert(0, ML_SCRIPTS_DIR)

from detector import ThreatDetector  # noqa: E402

_detector_instance: ThreatDetector | None = None


def get_detector() -> ThreatDetector:
    global _detector_instance
    if _detector_instance is None:
        _detector_instance = ThreatDetector()
    return _detector_instance
