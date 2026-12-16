import os
from pathlib import Path
from datetime import datetime, timezone
from uuid import uuid4

from sqlalchemy import JSON, Float, ForeignKey, Integer, MetaData, String, create_engine, event
from sqlalchemy import Column as C, Table as T

data = Path(os.getenv("INNO_DATA", "data")).resolve()
data.mkdir(exist_ok=True, parents=True)
engine = create_engine(f"sqlite:///{data / 'database.sqlite3'}", connect_args={"timeout": 10})
metadata = MetaData()


@event.listens_for(engine, "connect")
def configure(connection, _):
    connection.execute("PRAGMA journal_mode=WAL")
    connection.execute("PRAGMA foreign_keys=ON")


def timestamp():
    return datetime.now(timezone.utc).isoformat()


def key():
    return uuid4().hex


def id_column():
    return C("id", String, primary_key=True)


def ref(column, table):
    return C(column, ForeignKey(f"{table}.id"), nullable=False)


users = T("users", metadata, id_column(), C("email", String, unique=True, nullable=False),
          C("name", String, nullable=False), C("created_at", String), C("last_login", String))
sessions = T("sessions", metadata, id_column(), ref("user_id", "users"), C("expires", Float))
assets = T("assets", metadata, id_column(), C("size", Integer, nullable=False))
projects = T("projects", metadata, id_column(), ref("owner_id", "users"), C("name", String),
             C("width", Float), C("height", Float), C("revision", Integer, nullable=False),
             C("modified", String), C("deleted", Integer, nullable=False, default=0))
versions = T("project_versions", metadata, C("project_id", ForeignKey("projects.id"), primary_key=True),
             C("revision", Integer, primary_key=True), ref("asset_id", "assets"),
             C("thumbnail_id", ForeignKey("assets.id")), C("name", String), C("width", Float),
             C("height", Float), C("created", String), C("settings", JSON))
project_assets = T("project_assets", metadata, C("project_id", ForeignKey("projects.id"), primary_key=True),
                   C("asset_id", ForeignKey("assets.id"), primary_key=True))
presets = T("presets", metadata, id_column(), ref("owner_id", "users"), C("name", String),
            C("revision", Integer), C("deleted", Integer, default=0))
preset_versions = T("preset_versions", metadata, C("preset_id", ForeignKey("presets.id"), primary_key=True),
                    C("revision", Integer, primary_key=True), C("settings", JSON))
machine_profiles = T("machine_profiles", metadata, id_column(), C("settings", JSON))
jobs = T("jobs", metadata, id_column(), ref("owner_id", "users"), C("project_id", ForeignKey("projects.id")),
         C("name", String), C("width", Float), C("height", Float), C("created", String),
         C("state", String, nullable=False), C("detail", String), C("preset", String),
         C("position", Integer, nullable=False), C("settings", JSON))
artifacts = T("job_artifacts", metadata, C("job_id", ForeignKey("jobs.id"), primary_key=True),
              C("kind", String, primary_key=True), ref("asset_id", "assets"))
job_events = T("job_events", metadata, C("id", Integer, primary_key=True), ref("job_id", "jobs"),
               C("state", String), C("detail", String), C("created", String))
