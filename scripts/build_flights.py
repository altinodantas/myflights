#!/usr/bin/env python3
"""Gera js/flights.js a partir do CSV mais recente do diário do FlightRadar24."""

import csv
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent

FAMILY = {
    "A319": "Airbus A319",
    "A320": "Airbus A320",
    "A321": "Airbus A321",
    "A19N": "Airbus A319neo",
    "A20N": "Airbus A320neo",
    "A21N": "Airbus A321neo",
    "A332": "Airbus A330-200",
    "B737": "Boeing 737-700",
    "B738": "Boeing 737-800",
    "B38M": "Boeing 737 MAX 8",
    "B772": "Boeing 777-200",
    "B77W": "Boeing 777-300ER",
    "E195": "Embraer E195",
    "E295": "Embraer E195-E2",
    "AT76": "ATR 72-600",
    "BCS3": "Bombardier CS300",
}


def latest_csv():
    files = sorted(ROOT.glob("flightdiary_*.csv"))
    if not files:
        sys.exit("Nenhum arquivo flightdiary_*.csv na raiz do projeto.")
    return files[-1]


def iata_of(value):
    match = re.search(r"\(([A-Z]{3})/[A-Z0-9]{4}\)\s*$", value.strip())
    if not match:
        raise ValueError(f"Aeroporto ilegível: {value!r}")
    return match.group(1)


def airline_of(value):
    match = re.match(r"^(.*) \(([A-Z0-9]+)/([A-Z0-9]+)\)$", value.strip())
    if not match:
        raise ValueError(f"Companhia ilegível: {value!r}")
    return match.group(1).strip(), match.group(2)


def aircraft_of(value):
    raw = value.strip()
    match = re.match(r"^(.*?)\s*\(([^)]*)\)\s*$", raw)
    if not match:
        name, code = raw, ""
    else:
        name, code = match.group(1).strip(), match.group(2).strip()
    name = re.sub(r"\s+", " ", name).replace("Embraer Embraer", "Embraer").strip()
    family = FAMILY.get(code) or name or "Não informada"
    return name, code, family


def minutes_of(value):
    hours, mins, secs = (int(part) for part in value.split(":"))
    return hours * 60 + mins + (1 if secs >= 30 else 0)


def clock(value):
    value = value.strip()
    return value[:5] if len(value) >= 5 else value


def main():
    csv_path = latest_csv()
    with csv_path.open(newline="", encoding="utf-8") as handle:
        rows = list(csv.DictReader(handle))

    ordered = sorted(
        enumerate(rows),
        key=lambda item: (item[1]["Date"], item[1]["Dep time"], item[0]),
    )
    flights = []
    for index, (_, row) in enumerate(ordered, start=1):
        aircraft, aircraft_code, family = aircraft_of(row["Aircraft"])
        airline, airline_code = airline_of(row["Airline"])
        flights.append(
            {
                "id": index,
                "date": row["Date"],
                "flight": row["Flight number"].strip(),
                "from": iata_of(row["From"]),
                "to": iata_of(row["To"]),
                "dep": clock(row["Dep time"]),
                "arr": clock(row["Arr time"]),
                "minutes": minutes_of(row["Duration"]),
                "airline": airline,
                "airlineCode": airline_code,
                "aircraft": aircraft,
                "aircraftCode": aircraft_code,
                "family": family,
                "registration": row["Registration"].strip().upper(),
                "seat": row["Seat number"].strip().upper(),
                "seatType": int(row["Seat type"] or 0),
                "cabin": int(row["Flight class"] or 0),
                "reason": int(row["Flight reason"] or 0),
                "note": row["Note"].strip(),
            }
        )

    exported = ""
    match = re.search(r"(\d{4})_(\d{2})_(\d{2})", csv_path.name)
    if match:
        exported = "-".join(match.groups())

    payload = json.dumps(flights, ensure_ascii=False, indent=2)
    meta = json.dumps(
        {"source": csv_path.name, "exported": exported, "count": len(flights)},
        ensure_ascii=False,
    )
    out = ROOT / "js" / "flights.js"
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(
        "/* Gerado por scripts/build_flights.py. Não edite à mão. */\n"
        f"window.FLIGHT_META = {meta};\n"
        f"window.FLIGHTS = {payload};\n",
        encoding="utf-8",
    )
    print(f"{len(flights)} voos → {out.relative_to(ROOT)} ({csv_path.name})")


if __name__ == "__main__":
    main()
