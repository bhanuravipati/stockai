"""Bar charts put back together from where their words stand on the page.

A PDF gives a chart as loose words, often not in the order they are seen: the values, then the dates, then the name. Which
value is whose is lost in the text, though each stands right above its date. A chart is written out only when nothing about
it is in doubt: one value above every date, one name above them all, and no list of colours. Any other is left as it was."""
import re
from collections.abc import Iterable
from dataclasses import dataclass

from .periods import _UNIT_NOTE, Period, find_periods

FEWEST = 3  # two dates side by side are as likely a heading
_VALUE = re.compile(r"\(?[-+]?\s?(?:₹|Rs\.?|INR|US\$|\$)?\s?\d[\d,]*(?:\.\d+)?\)?\s?(?:%|x|bps|(?:lakh )?(?:crores?|cr)|lakhs?|lacs?|mn|million|bn|billion|k|GW|MW)?\.?", re.IGNORECASE)
_GROWTH = re.compile(r"\b(?:YoY|QoQ|Y-o-Y|Q-o-Q|CAGR)\b", re.IGNORECASE)
_LETTERS = re.compile(r"[A-Za-z]{2,}")
_ONLY_A_UNIT = re.compile(r"\W*(?:days?|times|units?|nos?|numbers?|MW|GW|per ?cent)\W*", re.IGNORECASE)


@dataclass(frozen=True)
class Word:
    x: float  # where it starts
    y: float  # its line, counted up from the bottom of the page
    size: float
    text: str

    @property
    def middle(self) -> float:
        return self.x + 0.25 * self.size * len(self.text)


@dataclass(frozen=True)
class _Axis:
    dates: list[tuple[Word, Period]]

    @property
    def y(self) -> float:
        return self.dates[0][0].y

    @property
    def step(self) -> float:
        return (self.dates[-1][0].middle - self.dates[0][0].middle) / (len(self.dates) - 1)

    @property
    def left(self) -> float:
        return self.dates[0][0].middle - self.step / 2

    @property
    def right(self) -> float:
        return self.dates[-1][0].middle + self.step / 2


def _joined(words: Iterable[Word]) -> list[Word]:
    """Words of one line that touch, as one: a PDF may draw "Q2" and "FY27" apart."""
    out: list[Word] = []
    seen: set[tuple] = set()
    for w in sorted((Word(w.x, w.y, w.size, " ".join(w.text.split())) for w in words if w.text.strip()), key=lambda w: (-round(w.y), w.x)):
        if (at := (w.text, round(w.x / 3), round(w.y / 3))) in seen:
            continue  # drawn twice, for its shadow
        seen.add(at)
        last = out[-1] if out else None
        if last and abs(last.y - w.y) < 1.5 and 0 <= w.x - last.x - 0.45 * last.size * len(last.text) < 0.35 * last.size and not (find_periods(last.text) and find_periods(w.text)):
            out[-1] = Word(last.x, last.y, last.size, f"{last.text} {w.text}")
        else:
            out.append(w)
    return out


def _axes(words: list[Word]) -> list[_Axis]:
    """Rows of dates that rise evenly from left to right. Charts side by side share a row: the dates start again."""
    dates = []
    for w in words:
        found = find_periods(w.text)
        if len(found) == 1 and not w.text[: found[0][0]].strip() and not w.text[found[0][1] :].strip():
            dates.append((w, found[0][2]))
    rows: list[list[tuple[Word, Period]]] = []
    for d in sorted(dates, key=lambda d: -d[0].y):
        if rows and abs(rows[-1][0][0].y - d[0].y) < 3:
            rows[-1].append(d)
        else:
            rows.append([d])
    axes = []
    for row in rows:
        runs: list[list[tuple[Word, Period]]] = []
        for d in sorted(row, key=lambda d: d[0].x):
            last = runs[-1][-1][1] if runs else None
            if last and (d[1].year, d[1].month) > (last.year, last.month):
                runs[-1].append(d)
            else:
                runs.append([d])
        for run in runs:
            axis = _Axis(run) if len(run) >= FEWEST else None
            gaps = [b[0].middle - a[0].middle for a, b in zip(run, run[1:])]
            if axis and max(gaps) < 1.35 * min(gaps):
                axes.append(axis)
    return axes


def _named(word: Word) -> bool:
    return bool(_LETTERS.search(word.text)) and not (find_periods(word.text) or _VALUE.fullmatch(word.text) or _GROWTH.search(word.text))


def _legend(words: list[Word]) -> bool:
    """Several names on one line are the colours of a chart with several series."""
    return any(a is not b and abs(a.y - b.y) < 3 for a in words for b in words)


def _name(above: list[Word], highest: float, reach: float, axes: list[_Axis]) -> str | None:
    """The words above the values, with the lines that run on into them."""
    lines = [w for w in above if w.y > highest]
    # Far above, or with a row of dates between, it is the name of something else.
    if not lines or lines[0].y - highest > reach or any(highest < a.y < lines[0].y for a in axes):
        return None
    name = [lines[0]]
    for w in lines[1:3]:
        if w.y - name[-1].y < 1.8 * max(w.size, name[-1].size) and w.size < 1.4 * lines[0].size:  # not the title of the page
            name.append(w)
    if not all(map(_named, name)) or _legend([w for w in lines if w.y <= name[-1].y + 3]):
        return None
    text = " ".join(w.text for w in reversed(name))
    return None if _UNIT_NOTE.fullmatch(text) or _ONLY_A_UNIT.fullmatch(text) else text


def _chart(axis: _Axis, axes: list[_Axis], words: list[Word]) -> str | None:
    beside = [a for a in axes if a is not axis and a.left < axis.right and axis.left < a.right]
    top = min((a.y for a in beside if a.y > axis.y + 3), default=float("inf"))
    above = sorted((w for w in words if axis.y + 3 < w.y < top - 3 and axis.left <= w.middle <= axis.right), key=lambda w: w.y)
    values: dict[int, Word] = {}
    for w in above:
        if _GROWTH.search(w.text):
            continue
        if not _VALUE.fullmatch(w.text):
            break  # the lowest words: a name, or something that is not this chart's
        at = min(range(len(axis.dates)), key=lambda i: abs(axis.dates[i][0].middle - w.middle))
        if at in values or abs(axis.dates[at][0].middle - w.middle) > 0.3 * axis.step:
            return None
        values[at] = w
    if len(values) < len(axis.dates) or len({bool("%" in w.text) for w in values.values()}) > 1:
        return None
    highest = max(w.y for w in values.values())
    name = _name([w for w in above if not _GROWTH.search(w.text)], highest, max(1.5 * axis.step, 0.35 * (axis.right - axis.left)), axes)
    size = axis.dates[0][0].size
    if not name or _legend([w for w in words if axis.y - 6 * size < w.y < axis.y - 3 and axis.left <= w.middle <= axis.right and _named(w)]):
        return None
    return " | ".join([name, *(f"{p}: {values[i].text}" for i, (_, p) in enumerate(axis.dates))])


def charts(words: Iterable[Word]) -> list[str]:
    """Each chart of a page as one line: its name, then every date with its value."""
    joined = _joined(words)
    axes = _axes(joined)
    return [line for axis in axes if (line := _chart(axis, axes, joined))]
