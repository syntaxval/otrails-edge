#!/usr/bin/env python3
"""
Incremental Garmin Connect -> otrails-edge sync script.

Pulls recent GPS activities from Garmin Connect, trims the start and end
for privacy, and upserts them to /api/tracks using an otrails-edge PAT.
"""

from __future__ import annotations

import datetime as dt
import math
import os
import sys
import xml.etree.ElementTree as ET
from typing import Any

import requests
from garminconnect import Garmin

EARTH_RADIUS_M = 6_371_000.0
DEFAULT_URL = "https://otrails-edge.pages.dev"


def haversine_m(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    d_lat = math.radians(lat2 - lat1)
    d_lon = math.radians(lon2 - lon1)
    r1 = math.radians(lat1)
    r2 = math.radians(lat2)
    h = math.sin(d_lat / 2) ** 2 + math.cos(r1) * math.cos(r2) * math.sin(d_lon / 2) ** 2
    return 2.0 * EARTH_RADIUS_M * math.asin(math.sqrt(h))


def trim_points(points: list[tuple[float, float]], trim_meters: float) -> list[tuple[float, float]]:
    if trim_meters <= 0 or len(points) < 2:
        return points

    cum = [0.0]
    for i in range(1, len(points)):
        lon1, lat1 = points[i - 1]
        lon2, lat2 = points[i]
        cum.append(cum[-1] + haversine_m(lat1, lon1, lat2, lon2))

    total = cum[-1]
    if total <= trim_meters * 2:
        return []

    start_idx = next((i for i, d in enumerate(cum) if d >= trim_meters), len(points))
    end_limit = total - trim_meters
    end_idx = len(points) - 1
    while end_idx > 0 and cum[end_idx] > end_limit:
        end_idx -= 1

    if start_idx >= end_idx:
        return []
    return points[start_idx : end_idx + 1]


def parse_gpx_points(gpx_bytes: bytes) -> list[tuple[float, float]]:
    root = ET.fromstring(gpx_bytes)
    points: list[tuple[float, float]] = []
    for elem in root.iter():
        if elem.tag.endswith("trkpt"):
            lat_s = elem.attrib.get("lat")
            lon_s = elem.attrib.get("lon")
            if lat_s is not None and lon_s is not None:
                points.append((float(lon_s), float(lat_s)))
    return points


def compute_bbox(points: list[tuple[float, float]]) -> list[float]:
    lons = [p[0] for p in points]
    lats = [p[1] for p in points]
    return [min(lons), min(lats), max(lons), max(lats)]


def main() -> int:
    email = os.environ.get("GARMIN_EMAIL", "").strip()
    password = os.environ.get("GARMIN_PASSWORD", "").strip()
    pat = os.environ.get("OTRAILS_PAT", "").strip()
    base_url = os.environ.get("OTRAILS_URL", DEFAULT_URL).strip().rstrip("/")
    sync_days = int(os.environ.get("SYNC_DAYS", "14"))
    trim_meters = float(os.environ.get("TRIM_METERS", "0"))

    if not email or not password or not pat:
        print(
            "Missing required environment variables: GARMIN_EMAIL, GARMIN_PASSWORD, OTRAILS_PAT",
            file=sys.stderr,
        )
        return 1

    print(f"Logging in to Garmin Connect and checking last {sync_days} days...")
    client = Garmin(email, password)
    client.login()

    end_date = dt.date.today()
    start_date = end_date - dt.timedelta(days=sync_days)
    activities: list[dict[str, Any]] = client.get_activities_by_date(
        start_date.isoformat(), end_date.isoformat()
    )
    print(f"Found {len(activities)} Garmin activities between {start_date} and {end_date}")

    payload_tracks: list[dict[str, Any]] = []

    for act in activities:
        act_id = act.get("activityId")
        if not act_id:
            continue

        act_type = (
            act.get("activityType", {}).get("typeKey")
            if isinstance(act.get("activityType"), dict)
            else str(act.get("activityType") or "walking")
        )
        is_swim = "swim" in act_type.lower()
        has_gps = (
            bool(act.get("hasPolyline", True))
            and act.get("startLatitude") is not None
            and act.get("startLongitude") is not None
        )

        trimmed: list[tuple[float, float]] = []
        if has_gps:
            try:
                gpx_bytes = client.download_activity(
                    act_id, dl_fmt=Garmin.ActivityDownloadFormat.GPX
                )
                raw_pts = parse_gpx_points(gpx_bytes)
            except Exception as exc:
                print(f"Skipping activity {act_id}: failed to download GPX ({exc})")
                continue

            trimmed = trim_points(raw_pts, trim_meters)
            if len(trimmed) < 2:
                print(
                    f"Skipping activity {act_id}: shorter than privacy trim ({trim_meters}m)"
                )
                continue
        elif not is_swim:
            print(f"Skipping non-GPS activity {act_id} ({act_type})")
            continue

        name = act.get("activityName") or "Garmin Activity"
        start_gmt = act.get("startTimeGMT") or ""
        if start_gmt and "T" not in start_gmt:
            start_iso = start_gmt.replace(" ", "T") + "Z"
        else:
            start_iso = start_gmt or dt.datetime.now(dt.timezone.utc).isoformat()

        distance_m = round(float(act.get("distance") or 0.0), 1)
        duration_s = round(float(act.get("duration") or 0.0))
        elapsed = act.get("elapsedDuration")
        elapsed_s = round(float(elapsed)) if elapsed is not None else None
        elev = act.get("elevationGain")
        elev_m = round(float(elev), 1) if elev is not None else None
        avg_hr = act.get("averageHR")
        max_hr = act.get("maxHR")
        calories = act.get("calories")
        max_speed = act.get("maxSpeed")

        bbox = compute_bbox(trimmed) if trimmed else None
        geometry: dict[str, Any] | None = (
            {
                "type": "LineString",
                "coordinates": [[lon, lat] for lon, lat in trimmed],
            }
            if trimmed
            else None
        )

        summary_obj: dict[str, Any] = {
            "id": str(act_id),
            "name": name,
            "activityType": act_type,
            "country": None,
            "startTime": start_iso,
            "distanceM": distance_m,
            "durationS": duration_s,
            "elevationGainM": elev_m,
            "pointCount": len(trimmed),
            "trimmedMeters": trim_meters if trimmed else 0,
            "visibility": "private",
            "bbox": bbox,
        }
        if elapsed_s is not None:
            summary_obj["elapsedDurationS"] = elapsed_s
        if avg_hr is not None:
            summary_obj["avgHr"] = round(float(avg_hr))
        if max_hr is not None:
            summary_obj["maxHr"] = round(float(max_hr))
        if calories is not None:
            summary_obj["calories"] = round(float(calories))
        if max_speed is not None and float(max_speed) > 0:
            summary_obj["maxSpeedMps"] = round(float(max_speed), 3)

        payload_tracks.append(
            {
                "summary": summary_obj,
                "feature": {
                    "type": "Feature",
                    "properties": {"id": str(act_id)},
                    "geometry": geometry,
                },
            }
        )

    if not payload_tracks:
        print("No new GPS tracks to upload.")
        return 0

    # Upload in batches of 25
    total_upserted = 0
    for i in range(0, len(payload_tracks), 25):
        batch = payload_tracks[i : i + 25]
        resp = requests.post(
            f"{base_url}/api/tracks",
            headers={"Authorization": f"Bearer {pat}"},
            json={"tracks": batch},
            timeout=30,
        )
        if not resp.ok:
            print(
                f"Upload failed (HTTP {resp.status_code}): {resp.text}",
                file=sys.stderr,
            )
            return 1
        data = resp.json()
        total_upserted += int(data.get("upserted", len(batch)))

    print(f"Synced {total_upserted} GPS track(s) to {base_url}.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
