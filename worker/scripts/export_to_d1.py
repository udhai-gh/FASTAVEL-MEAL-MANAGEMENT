"""
Safe read-only exporter from local SQLite (fastavel.db) or MySQL/TiDB to Cloudflare D1 SQL.
Preserves existing password hashes (Option A progressive upgrade on login) without assigning shared passwords.

Usage:
  python worker/scripts/export_to_d1.py --source sqlite:///backend/fastavel.db --out worker/seed_d1.sql
  npx wrangler d1 execute fastavel_db --local --file=worker/seed_d1.sql
  npx wrangler d1 execute fastavel_db --remote --file=worker/seed_d1.sql
"""

import argparse
from datetime import date, datetime, time
from pathlib import Path

from sqlalchemy import create_engine, text

TABLES_IN_ORDER = [
    "users",
    "students",
    "food_servers",
    "meal_session_configs",
    "meal_sessions",
    "meal_tokens",
    "meal_collections",
    "meal_transactions",
    "weekly_menu_entries",
    "date_meal_menus",
    "otp_verifications",
    "revoked_refresh_tokens",
    "rejected_scan_attempts",
    "audit_logs",
]


def sql_literal(val: object) -> str:
    if val is None:
        return "NULL"
    if isinstance(val, bool):
        return "1" if val else "0"
    if isinstance(val, (int, float)):
        return str(val)
    if isinstance(val, datetime):
        return f"'{val.isoformat()}'"
    if isinstance(val, date):
        return f"'{val.isoformat()}'"
    if isinstance(val, time):
        return f"'{val.strftime('%H:%M:%S')}'"
    escaped = str(val).replace("'", "''")
    return f"'{escaped}'"


def main() -> None:
    parser = argparse.ArgumentParser(description="Export Fastavel DB rows to Cloudflare D1 SQLite INSERT statements.")
    parser.add_argument("--source", default="sqlite:///backend/fastavel.db", help="SQLAlchemy source database URL")
    parser.add_argument("--out", default="worker/seed_d1.sql", help="Output SQL file path (never commit to Git)")
    args = parser.parse_args()

    engine = create_engine(args.source)
    lines: list[str] = [
        "-- Generated D1 data export (do not commit to source control)",
        "PRAGMA foreign_keys = OFF;",
    ]

    with engine.connect() as conn:
        for table in TABLES_IN_ORDER:
            rows = conn.execute(text(f"SELECT * FROM {table}")).mappings().all()
            if not rows:
                continue
            cols = list(rows[0].keys())
            col_list = ", ".join(cols)
            for row in rows:
                vals = ", ".join(sql_literal(row[c]) for c in cols)
                lines.append(f"INSERT OR IGNORE INTO {table} ({col_list}) VALUES ({vals});")

    lines.append("PRAGMA foreign_keys = ON;")
    out_path = Path(args.out)
    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_text("\n".join(lines) + "\n", encoding="utf-8")
    print(f"Exported {len(lines) - 3} SQL statements to {out_path}")


if __name__ == "__main__":
    main()
