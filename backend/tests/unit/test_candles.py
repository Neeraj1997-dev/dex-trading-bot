"""Unit tests for candle building."""

from __future__ import annotations

from datetime import datetime, timedelta, timezone

from app.services.market.candles import build_candles

START = datetime(2026, 1, 1, tzinfo=timezone.utc)


def at(seconds: int) -> datetime:
    return START + timedelta(seconds=seconds)


def test_groups_prices_into_ohlc():
    candles = build_candles([(at(0), 10), (at(15), 14), (at(30), 8), (at(45), 11), (at(60), 12)], 60)
    assert len(candles) == 2
    first = candles[0]
    assert (first.open, first.high, first.low, first.close) == (10, 14, 8, 11)
    assert first.time == START


def test_leaves_gaps_empty():
    candles = build_candles([(at(0), 10), (at(600), 12)], 60)
    assert [c.time for c in candles] == [at(0), at(600)]


def test_reads_naive_times_as_utc():
    candles = build_candles([(datetime(2026, 1, 1), 10)], 60)
    assert candles[0].time == START


def test_no_points():
    assert build_candles([], 60) == []
