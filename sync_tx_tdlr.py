import os
import requests
from datetime import datetime

TDLR_ENDPOINT = "https://data.texas.gov/resource/7358-krk7.json"
SUPABASE_URL = os.environ["SUPABASE_URL"].rstrip("/")
SUPABASE_KEY = os.environ["SUPABASE_SERVICE_ROLE_KEY"]

TARGET_TYPES = [
    "Elevator Contractor",
    "Water Well Driller/Pump Installer",
    "Used Auto Parts Recycler",
    "Electrical Sign Contractor",
]


def parse_date(mmddccyy: str | None) -> str | None:
    if not mmddccyy:
        return None
    try:
        return datetime.strptime(mmddccyy.strip(), "%m/%d/%Y").strftime("%Y-%m-%d")
    except ValueError:
        return None


def fetch_tdlr_records() -> list[dict]:
    where_clause = " OR ".join(f"license_type = '{t}'" for t in TARGET_TYPES)
    all_rows = []
    limit = 1000
    offset = 0

    while True:
        params = {
            "$where": where_clause,
            "$limit": limit,
            "$offset": offset,
            "$order": "license_number ASC",
        }
        r = requests.get(TDLR_ENDPOINT, params=params, timeout=30)
        r.raise_for_status()
        batch = r.json()
        if not batch:
            break
        all_rows.extend(batch)
        offset += limit
        print(f"Fetched {len(all_rows)} records...")

    return all_rows


def transform_row(row: dict) -> dict:
    coords = (row.get("business_mailing") or {}).get("coordinates") or [None, None]
    lon = coords[0] if len(coords) == 2 else None
    lat = coords[1] if len(coords) == 2 else None

    l_type = row.get("license_type", "").strip()
    l_num = row.get("license_number", "").strip()

    return {
        "id": f"{l_type}::{l_num}",
        "license_type": l_type,
        "license_number": l_num,
        "business_name": row.get("business_name") or row.get("owner_name"),
        "owner_name": row.get("owner_name"),
        "business_county": row.get("business_county"),
        "business_address": row.get("business_address_line1"),
        "business_city_state_zip": row.get("business_city_state_zip"),
        "business_phone": row.get("business_telephone"),
        "owner_phone": row.get("owner_telephone"),
        "expiration_date": parse_date(row.get("license_expiration_date_mmddccyy")),
        "lat": lat,
        "lon": lon,
    }


def upsert_supabase(records: list[dict], batch_size: int = 500):
    url = f"{SUPABASE_URL}/rest/v1/tx_tdlr_licenses"
    headers = {
        "apikey": SUPABASE_KEY,
        "Authorization": f"Bearer {SUPABASE_KEY}",
        "Content-Type": "application/json",
        "Prefer": "resolution=merge-duplicates",
    }

    for i in range(0, len(records), batch_size):
        chunk = records[i : i + batch_size]
        r = requests.post(url, headers=headers, json=chunk, timeout=30)
        r.raise_for_status()
        print(f"Upserted {min(i + batch_size, len(records))}/{len(records)}")


if __name__ == "__main__":
    raw = fetch_tdlr_records()
    deduped = {
        rec["id"]: rec
        for rec in (transform_row(r) for r in raw)
        if rec["license_number"]
    }
    upsert_supabase(list(deduped.values()))
    print("Sync complete.")
