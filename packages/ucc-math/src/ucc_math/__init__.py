"""ucc-math: exact, deterministic math for Math Board."""

__version__ = "0.1.0"

from .engine import evaluate, evaluate_text, run  # noqa: E402

__all__ = ["__version__", "evaluate", "evaluate_text", "run"]
