"""Import the club's historical workbook using Python 3.10+ standard library."""

import json
import re
from collections import Counter
from dataclasses import asdict, dataclass
from datetime import date
from decimal import Decimal, ROUND_HALF_UP
from pathlib import Path
from xml.etree import ElementTree as ET
from zipfile import ZipFile

DATA = Path(__file__).resolve().parents[1] / "data"
SOURCE = DATA / "source/Bowling.xlsx"
OUTPUT = DATA / "normalized"
ALIASES = {"Nick": "Sorkin", "Robert": "Rob", "Ryan": "Powers"}
# Keep the original workbook columns for validation and source cell coordinates.
EXCLUDED_IDS = {"player-banks", "player-jayla"}
ROSTER = set("Aaron Griffin Jared Sorkin Rob Swerve Sara Blake Maddie Powers Banks Jayla "
             "Jack Colton Austin Brady Owen Eli Nock Dan".split())
# Fall year, last player column, first leaderboard column (including ranks).
SEASONS = {
    1: (2022, "K", "N"),
    2: (2023, "K", "N"),
    3: (2024, "K", "M"),
    4: (2025, "O", "Q"),
    5: (2026, "Q", "S"),
}


@dataclass(frozen=True)
class Player:
    id: str
    displayName: str


@dataclass(frozen=True)
class Session:
    id: str
    season: int
    date: str  # ISO calendar date, without time zone


@dataclass(frozen=True)
class GameScore:
    id: str
    playerId: str
    sessionId: str
    gameNumber: int | None
    score: int
    worksheet: str
    cell: str


def require(condition, message):
    if not condition:
        raise ValueError(message)


def read_sheet(book, path, strings, sheet):
    """Read values by address, preserving sparse columns and marking formulas."""
    rows = {}
    for cell in ET.fromstring(book.read(path)).findall(".//{*}sheetData/{*}row/{*}c"):
        ref = cell.attrib["r"]
        col, row = re.fullmatch(r"([A-Z]+)(\d+)", ref).groups()
        kind = cell.get("t", "n")
        raw = cell.findtext("{*}v")
        if cell.find("{*}f") is not None:
            value = "=" + cell.findtext("{*}f")
        elif kind == "inlineStr":
            value = "".join(cell.find("{*}is").itertext())
        elif raw is None and kind == "n":
            continue
        elif kind == "s":
            require(raw and raw.isdigit() and int(raw) < len(strings), f"{sheet}!{ref}: bad string")
            value = strings[int(raw)]
        elif kind == "n" and raw and re.fullmatch(r"-?\d+(?:\.0+)?", raw):
            value = int(Decimal(raw))
        else:
            raise ValueError(f"{sheet}!{ref}: unexpected {kind} value {raw!r}")
        record = rows.setdefault(int(row), {})
        require(col not in record, f"{sheet}!{ref}: repeated cell")
        if value != "":
            record[col] = value
    return rows


def load():
    players: dict[str, Player] = {}
    sessions: dict[str, Session] = {}
    scores: list[GameScore] = []
    previous = None
    with ZipFile(SOURCE) as book:
        workbook = ET.fromstring(book.read("xl/workbook.xml"))
        rels = {r.get("Id"): r.get("Target") for r in
                ET.fromstring(book.read("xl/_rels/workbook.xml.rels"))}
        rid = "{http://schemas.openxmlformats.org/officeDocument/2006/relationships}id"
        sheets = {s.get("name"): rels[s.attrib[rid]]
                  for s in workbook.findall(".//{*}sheet")}
        expected = {f"Season {i}" for i in SEASONS}
        require(set(sheets) - {"A&J"} == expected, f"Review worksheet names: {list(sheets)}")
        strings = ["".join(s.itertext()) for s in ET.fromstring(book.read("xl/sharedStrings.xml"))]

        for season, (fall, last, board) in SEASONS.items():
            sheet = f"Season {season}"
            rows = read_sheet(book, "xl/" + sheets[sheet], strings, sheet)
            columns = {}
            for code in range(ord("B"), ord(last) + 1):
                col = chr(code)
                raw = rows[1].get(col)
                name = ALIASES.get(raw, raw)
                require(name in ROSTER, f"{sheet}!{col}1: review player {raw!r}")
                pid = "player-" + name.lower()
                require(pid not in columns.values(), f"{sheet}!{col}1: duplicate player {name}")
                columns[col] = pid
                if pid not in EXCLUDED_IDS:
                    players[pid] = Player(pid, name)

            games = set()
            for n, row in sorted(rows.items()):
                location = f"{sheet}!A{n}"
                for col, value in row.items():
                    ref = f"{sheet}!{col}{n}"
                    require(len(col) == 1, f"{ref}: unexpected column")
                    if col >= board:
                        require(isinstance(value, str) and not value.startswith("="),
                                f"{ref}: unexpected leaderboard value {value!r}")
                    else:
                        require(col in columns or (col == "A" and n > 1), f"{ref}: unexpected data")
                if n == 1:
                    continue
                label = row.get("A")
                if label in ("Average", "Best Game"):
                    for col in columns:
                        require(str(row.get(col)).startswith("="), f"{sheet}!{col}{n}: expected formula")
                    continue
                if label is None and not columns.keys() & row.keys():
                    continue
                match = re.fullmatch(r"(\d{1,2})/(\d{1,2}) Game (\?|[1-9]\d*)", str(label))
                require(match, f"{location}: unexpected or missing game label {label!r}")
                month, day, number = match.groups()
                require(int(month) in (11, 12, 1, 2, 3, 4), f"{location}: review season date {label}")
                try:
                    when = date(fall + (int(month) < 5), int(month), int(day))
                except ValueError as error:
                    raise ValueError(f"{location}: invalid date {label}") from error
                if previous is None:
                    require((when.year, when.month) == (2022, 12), f"{location}: expected December 2022")
                else:
                    require(when >= previous, f"{location}: date out of order")
                previous = when
                game = None if number == "?" else int(number)
                if game is not None:
                    require((when, game) not in games, f"{location}: repeated numbered game")
                    games.add((when, game))
                sid = f"s{season}-{when.isoformat()}"
                sessions[sid] = Session(sid, season, when.isoformat())
                has_source_score = False
                for col, pid in columns.items():
                    value = row.get(col)
                    if value in (None, "-", "–", "—"):
                        continue
                    cell = f"{col}{n}"
                    require(type(value) is int and 0 <= value <= 300,
                            f"{sheet}!{cell}: invalid score {value!r}")
                    has_source_score = True
                    if pid in EXCLUDED_IDS:
                        continue
                    scores.append(GameScore(f"s{season}-{cell}", pid, sid, game, value, sheet, cell))
                require(has_source_score, f"{location}: no scores")
            require(games, f"{sheet}: no numbered games")

    for records in (players.values(), sessions.values(), scores):
        require(len({r.id for r in records}) == len(records), "Duplicate record ID")
    for score in scores:
        require(score.playerId in players and score.sessionId in sessions, f"Orphan: {score.id}")
    require(set(players) == {s.playerId for s in scores}, "Player without any scores")
    return list(players.values()), list(sessions.values()), scores


def stats(games):
    average = Decimal(sum(g.score for g in games)) / len(games)
    return {"games": len(games), "average": float(average.quantize(Decimal("0.01"), ROUND_HALF_UP)),
            "high": max(g.score for g in games)}


def main():
    players, sessions, scores = load()
    seasons = {s.id: s.season for s in sessions}
    empty = set(seasons) - {g.sessionId for g in scores}
    print("Empty sessions retained:", sorted(empty) or "none")
    club = stats(scores)
    summary = {
        "players": len(players), "sessions": len(sessions), **club,
        "scoresPerSeason": Counter(seasons[g.sessionId] for g in scores),
        "unknownGameNumbers": sum(g.gameNumber is None for g in scores),
        "highScores": [asdict(g) for g in scores if g.score == club["high"]],
        "byPlayer": {p.displayName: stats([g for g in scores if g.playerId == p.id])
                     for p in sorted(players, key=lambda p: p.displayName)},
    }
    history = {"players": players, "sessions": sessions, "gameScores": scores}
    OUTPUT.mkdir(parents=True, exist_ok=True)
    for name, data in (("history", history), ("summary", summary)):
        (OUTPUT / f"{name}.json").write_text(json.dumps(data, default=asdict, indent=2) + "\n")
    print(json.dumps(summary, indent=2))


if __name__ == "__main__":
    main()
