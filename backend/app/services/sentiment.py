"""Tiny multilingual lexicon sentiment, good enough for the live mood chart.

Swap `score` for a transformer model (e.g. a multilingual XLM-R sentiment
model) once there's real traffic; the rest of the app only needs -1..1.
"""

import re

_POS = {
    # en
    "goal", "great", "brilliant", "class", "love", "amazing", "superb", "clinic", "yes", "win", "beautiful",
    "best", "unreal", "world-class", "masterclass", "come on",
    # de
    "tor", "geil", "stark", "super", "toll", "klasse", "weltklasse", "ja", "sieg",
    # es
    "golazo", "gol", "increíble", "genial", "crack", "vamos",
    # fr
    "magnifique", "génial", "incroyable", "allez",
}
_NEG = {
    # en
    "robbery", "robbed", "awful", "terrible", "useless", "shocking", "disgrace", "rubbish", "worst",
    "joke", "lost", "boring", "sack",
    # de
    "schlecht", "katastrophe", "peinlich", "schwach", "raus", "lächerlich",
    # es
    "horrible", "vergüenza", "malo", "robo",
    # fr
    "nul", "honte", "catastrophe",
}
_TOKEN = re.compile(r"[\w\-]+", re.UNICODE)


def score(text: str) -> float:
    lowered = text.lower()
    tokens = _TOKEN.findall(lowered)
    pos = sum(t in _POS for t in tokens) + sum(p in lowered for p in _POS if " " in p)
    neg = sum(t in _NEG for t in tokens)
    excite = min(lowered.count("!"), 3) * 0.1
    if pos == neg == 0:
        return 0.0
    raw = (pos - neg) / (pos + neg)
    return round(max(-1.0, min(1.0, raw + (excite if raw > 0 else -excite if raw < 0 else 0))), 3)
