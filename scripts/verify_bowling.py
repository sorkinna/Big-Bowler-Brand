"""Independent check of the historical snapshot. Scan all numeric literals,
without using the importer's row filters, date rules or player column ranges.
"""
import json
from datetime import date
from pathlib import Path
from xml.dom.minidom import parseString
from zipfile import ZipFile

DATA = Path(__file__).resolve().parents[1] / "data"


def verify():
    history = json.loads((DATA / "normalized/history.json").read_text())
    summary = json.loads((DATA / "normalized/summary.json").read_text())
    players = {p["id"]: p["displayName"] for p in history["players"]}
    sessions = {s["id"]: (s["season"], s["date"]) for s in history["sessions"]}
    actual = {}
    for g in history["gameScores"]:
        actual[g["worksheet"], g["cell"]] = (
            players[g["playerId"]], sessions[g["sessionId"]], g["gameNumber"], g["score"]
        )

    expected = {}
    source_sessions = set()
    excluded = {"Jayla": 0, "Banks": 0}
    year, last_month = 2022, 12
    with ZipFile(DATA / "source/Bowling.xlsx") as book:
        def elements(path, tag):
            return parseString(book.read(path)).getElementsByTagName(tag)

        strings = ["".join(t.firstChild.data for t in item.getElementsByTagName("t"))
                   for item in elements("xl/sharedStrings.xml", "si")]
        paths = {r.getAttribute("Id"): r.getAttribute("Target")
                 for r in elements("xl/_rels/workbook.xml.rels", "Relationship")}
        sheets = {s.getAttribute("name"): paths[s.getAttribute("r:id")]
                  for s in elements("xl/workbook.xml", "sheet")}
        for season in range(1, 6):
            name = f"Season {season}"
            labels = {}
            for cell in elements("xl/" + sheets[name], "c"):
                values = cell.getElementsByTagName("v")
                if not values or cell.getElementsByTagName("f"):
                    continue
                address = cell.getAttribute("r")
                value = values[0].firstChild.data
                if cell.getAttribute("t") == "s":
                    labels[address] = strings[int(value)]
                    continue
                player = labels[address[0] + "1"]
                player = {"Ryan": "Powers", "Robert": "Rob", "Nick": "Sorkin"}.get(player, player)
                stamp, number = labels["A" + address[1:]].split(" Game ")
                month, day = map(int, stamp.split("/"))
                if month < last_month:
                    year += 1
                last_month = month
                session = (season, date(year, month, day).isoformat())
                source_sessions.add(session)
                if player in excluded:
                    excluded[player] += 1
                    continue
                expected[name, address] = (player, session, None if number == "?" else int(number), int(value))

    if actual != expected or len(actual) != len(history["gameScores"]):
        differences = set(actual.items()) ^ set(expected.items())
        raise ValueError(f"Repeated source address or source mismatch: {list(differences)[:5]}")
    if excluded != {"Jayla": 6, "Banks": 4}:
        raise ValueError(f"Unexpected excluded scores: {excluded}")
    if (len(players), len(sessions), len(actual)) != (18, 34, 721):
        raise ValueError("Unexpected roster, session or score count")
    if set(sessions.values()) != source_sessions:
        raise ValueError("Session mismatch")
    if set(players.values()) != {v[0] for v in expected.values()}:
        raise ValueError("Player mismatch")
    counts = {str(i): sum(s[0] == i for _, s, _, _ in expected.values()) for i in range(1, 6)}
    if counts != summary["scoresPerSeason"] or sum(counts.values()) != summary["games"]:
        raise ValueError("Summary mismatch")
    if set(summary["byPlayer"]) != set(players.values()) or summary["players"] != len(players):
        raise ValueError("Summary roster mismatch")
    print("Empty sessions:", sorted(source_sessions - {v[1] for v in expected.values()}) or "none")
    print(f"Matched {len(players)} players, {len(sessions)} sessions and {len(expected)} cells. {counts}")


if __name__ == "__main__":
    verify()
