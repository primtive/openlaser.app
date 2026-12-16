import os
import sqlite3
from pathlib import Path


def lookup(email):
    path = Path(os.environ["INNO_QR_DB"]).resolve()
    # Keep SQLite's WAL handling enabled so recent QR Repeater writes are visible.
    with sqlite3.connect(path.as_uri() + "?mode=ro", uri=True, timeout=3) as db:
        return db.execute(
            """SELECT email, COALESCE(NULLIF(baam_name, ''), name)
               FROM accounts WHERE lower(email) = lower(?) LIMIT 2""", (email,)
        ).fetchall()
