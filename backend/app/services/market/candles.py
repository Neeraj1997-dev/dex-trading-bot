"""Builds OHLC candles from the price snapshots the bot already stores."""

from __future__ import annotations

from datetime import datetime, timezone
from typing import Dict, Iterable, List, Literal, Tuple

from pydantic import BaseModel

CandleRange = Literal["1h", "6h", "24h"]

# range -> (seconds to look back, seconds per candle)
RANGES: Dict[str, Tuple[int, int]] = {
    "1h": (3600, 60),
    "6h": (6 * 3600, 300),
    "24h": (24 * 3600, 900),
}


class Candle(BaseModel):
    time: datetime
    open: float
    high: float
    low: float
    close: float


def build_candles(points: Iterable[Tuple[datetime, float]], bucket_seconds: int) -> List[Candle]:
    """Group (timestamp, price) points, oldest first. Empty periods are left out, not filled in."""
    candles: List[Candle] = []
    current = -1
    for ts, price in points:
        if ts.tzinfo is None:
            ts = ts.replace(tzinfo=timezone.utc)
        bucket = int(ts.timestamp()) // bucket_seconds
        if bucket != current:
            current = bucket
            candles.append(
                Candle(
                    time=datetime.fromtimestamp(bucket * bucket_seconds, tz=timezone.utc),
                    open=price,
                    high=price,
                    low=price,
                    close=price,
                )
            )
            continue
        candle = candles[-1]
        candle.high = max(candle.high, price)
        candle.low = min(candle.low, price)
        candle.close = price
    return candles
