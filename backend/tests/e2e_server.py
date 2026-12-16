"""Start a disposable HTTP fixture for browser tests."""
import os
import sqlite3
import subprocess
import tempfile
from pathlib import Path

import uvicorn

with tempfile.TemporaryDirectory(prefix="innoengrave-e2e-") as root:
    path = Path(root) / "directory.sqlite"
    with sqlite3.connect(path) as db:
        db.execute("CREATE TABLE accounts (email, name, baam_name)")
        db.execute("INSERT INTO accounts VALUES ('editor@example.test', 'Editor Fixture', 'Test Engraver')")
    os.environ.update(INNO_QR_DB=str(path), INNO_DATA=str(Path(root) / "data"),
                      INNO_RUN=str(Path(root) / "run"),
                      INNO_WORKER_SOCKET=str(Path(root) / "run/status/status.sock"),
                      INNO_MACHINE_PROFILE=str(Path("../profiles/lassard-f254/machine.json").resolve()),
                      INNO_SECURE_COOKIE="0")
    subprocess.run(["alembic", "upgrade", "head"], check=True)
    uvicorn.run("app.main:app", host="127.0.0.1", port=8095)
