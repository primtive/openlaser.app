import asyncio
import json
import os
import re
import secrets
import sqlite3
import time
from contextlib import asynccontextmanager
from hashlib import sha256
from io import BytesIO
from typing import Annotated, Literal

from fastapi import Cookie, Depends, FastAPI, HTTPException, Request, Response
from fastapi.responses import FileResponse, StreamingResponse
from PIL import Image, UnidentifiedImageError
from pydantic import BaseModel, Field
from sqlalchemy import and_, func, insert, or_, select, update, delete

from . import directory
from .db import (artifacts, assets, engine, job_events, jobs, key, preset_versions,
                 presets, project_assets, projects, sessions, timestamp, users, versions)
from .storage import path_for, stash

COOKIE = "innoengrave"
SESSION_SECONDS = 90 * 86400
DIGEST_PATTERN = r"^[a-f0-9]{64}$"
DEFAULT_SETTINGS = {"width": 86, "height": 54, "dpi": 600, "speed": 200, "power": 30,
                    "frequency": 30, "passes": 1, "algorithm": "jarvis",
                    "calibration": {"field": 175, "swapXY": True, "flipX": True, "flipY": False,
                                    "scale": [0.844, 0.778], "bulge": [0.053, -0.024],
                                    "trapezoid": [-0.003, 0.002]}}
machine = {"state": "unknown", "detail": "Ожидание USB-воркера"}
subscribers: set[asyncio.Queue] = set()
history_revision = 0
TERMINAL_JOBS = ("completed", "failed", "cancelled")


def publish():
    for queue in subscribers:
        if queue.empty():
            queue.put_nowait(None)


async def follow_machine():
    while True:
        writer = None
        try:
            reader, writer = await asyncio.open_unix_connection(
                os.getenv("INNO_WORKER_SOCKET", "/run/innoengrave/status/status.sock"))
            while raw := await reader.readline():
                machine.update(json.loads(raw))
                publish()
        except (OSError, ValueError):
            pass
        finally:
            if writer:
                writer.close()
            machine.update(state="unknown", detail="USB-воркер недоступен")
            publish()
        await asyncio.sleep(1)


@asynccontextmanager
async def lifespan(_):
    task = asyncio.create_task(follow_machine())
    try:
        yield
    finally:
        task.cancel()
        await asyncio.gather(task, return_exceptions=True)


app = FastAPI(lifespan=lifespan)


def problem(code, message):
    raise HTTPException(code, message)


def token_hash(token):
    return sha256(token.encode()).hexdigest()


def account(response: Response, token: Annotated[str | None, Cookie(alias=COOKIE)] = None):
    if not token:
        problem(401, "Требуется вход")
    session_id = token_hash(token)
    now = time.time()
    with engine.begin() as db:
        user = db.execute(select(users, sessions.c.expires).join(sessions).where(
            sessions.c.id == session_id, sessions.c.expires > now)).mappings().first()
        if not user:
            problem(401, "Сессия истекла")
        if user["expires"] < now + SESSION_SECONDS - 86400:
            db.execute(update(sessions).where(sessions.c.id == session_id).values(expires=now + SESSION_SECONDS))
            set_cookie(response, token)
    return {k: user[k] for k in ("id", "email", "name")}


User = Annotated[dict, Depends(account)]


class Login(BaseModel):
    email: str = Field(min_length=1, max_length=320)


def set_cookie(response, token):
    response.set_cookie(COOKIE, token, max_age=SESSION_SECONDS, httponly=True, samesite="lax",
                        secure=os.getenv("INNO_SECURE_COOKIE", "1") != "0")


@app.post("/api/auth/login")
def login(payload: Login, response: Response,
          previous: Annotated[str | None, Cookie(alias=COOKIE)] = None):
    email = payload.email.strip().lower()
    try:
        entries = directory.lookup(email)
    except (KeyError, OSError, sqlite3.Error):
        problem(503, "Вход временно недоступен. База QR Repeater не отвечает.")
    if not entries:
        problem(404, "Такой почты нет в базе QR Repeater")
    if len(entries) != 1:
        problem(409, "В QR Repeater найдено несколько аккаунтов с этой почтой")
    _, name = entries[0]
    token = secrets.token_urlsafe(32)
    from sqlalchemy.dialects.sqlite import insert as sqlite_insert

    with engine.begin() as db:
        now = timestamp()
        statement = sqlite_insert(users).values(id=key(), email=email, name=name, created_at=now, last_login=now)
        user_id = db.execute(statement.on_conflict_do_update(
            index_elements=["email"], set_={"name": name, "last_login": now}).returning(users.c.id)).scalar_one()
        db.execute(insert(sessions).values(id=token_hash(token), user_id=user_id, expires=time.time() + SESSION_SECONDS))
        if previous:
            db.execute(delete(sessions).where(sessions.c.id == token_hash(previous)))
    set_cookie(response, token)
    return {"id": user_id, "email": email, "name": name}


@app.post("/api/auth/logout", status_code=204)
def logout(response: Response, token: Annotated[str | None, Cookie(alias=COOKIE)] = None):
    if token:
        with engine.begin() as db:
            db.execute(delete(sessions).where(sessions.c.id == token_hash(token)))
    response.delete_cookie(COOKIE)


@app.get("/api/auth/me")
def me(user: User):
    return user


async def read_limited(request, limit):
    result = bytearray()
    async for chunk in request.stream():
        if len(result) + len(chunk) > limit:
            problem(413, "Файл слишком большой")
        result.extend(chunk)
    if not result:
        problem(422, "Пустой файл")
    return bytes(result)


@app.post("/api/assets", status_code=201)
async def upload(request: Request, user: User):
    content = await read_limited(request, 32 * 1024 * 1024)
    with engine.begin() as db:
        return {"id": stash(db, content)}


def file_response(digest, media="application/octet-stream"):
    if not re.fullmatch(DIGEST_PATTERN, digest) or not path_for(digest).is_file():
        problem(404, "Файл не найден")
    return FileResponse(path_for(digest), media_type=media, headers={"X-Content-Type-Options": "nosniff"})


@app.get("/api/assets/{digest}")
def asset(digest: str, user: User):
    return file_response(digest)


@app.get("/api/assets/{digest}/thumbnail")
def thumbnail(digest: str, user: User):
    response = file_response(digest, "image/png")
    verify_png(path_for(digest).read_bytes())
    return response


class Document(BaseModel):
    name: str = Field(min_length=1, max_length=200)
    width: float = Field(ge=1, le=175)
    height: float = Field(ge=1, le=175)
    asset_id: str = Field(pattern=DIGEST_PATTERN)
    thumbnail_id: str | None = Field(default=None, pattern=DIGEST_PATTERN)
    images: list[Annotated[str, Field(pattern=DIGEST_PATTERN)]] = Field(default_factory=list, max_length=1000)
    settings: dict = Field(default_factory=dict)
    revision: int = Field(default=0, ge=0)


def select_projects():
    return select(projects, users.c.name.label("author"), versions.c.asset_id, versions.c.thumbnail_id,
                  versions.c.settings).join(users, projects.c.owner_id == users.c.id).join(
        versions, and_(versions.c.project_id == projects.c.id, versions.c.revision == projects.c.revision)
    ).where(projects.c.deleted == 0)


def get_project(db, project_id):
    project = db.execute(select_projects().where(projects.c.id == project_id)).mappings().first()
    if project is None:
        problem(404, "Проект не найден")
    return dict(project)


def owner(row, user):
    if row["owner_id"] != user["id"]:
        problem(403, "Создайте свою копию проекта")


@app.get("/api/projects")
def project_list(user: User, scope: Literal["mine", "all"] = "all", q: str = ""):
    query = select_projects().order_by(projects.c.modified.desc())
    if scope == "mine":
        query = query.where(projects.c.owner_id == user["id"])
    if q.strip():
        query = query.where(or_(projects.c.name.icontains(q.strip(), autoescape=True),
                                users.c.name.icontains(q.strip(), autoescape=True)))
    with engine.connect() as db:
        return [dict(row) for row in db.execute(query).mappings()]


@app.get("/api/projects/{project_id}")
def project_get(project_id: str, user: User):
    with engine.connect() as db:
        return get_project(db, project_id)


def record_version(db, project_id, document, revision):
    digests = {document.asset_id, *document.images}
    if document.thumbnail_id:
        digests.add(document.thumbnail_id)
    found = set(db.execute(select(assets.c.id).where(assets.c.id.in_(digests))).scalars())
    if found != digests:
        problem(422, "Файл проекта отсутствует")
    if document.thumbnail_id:
        verify_png(path_for(document.thumbnail_id).read_bytes())
    db.execute(insert(versions).values(project_id=project_id, revision=revision, created=timestamp(),
                                      **document.model_dump(exclude={"revision", "images"})))
    from sqlalchemy.dialects.sqlite import insert as sqlite_insert
    for digest in digests:
        db.execute(sqlite_insert(project_assets).values(project_id=project_id, asset_id=digest)
                   .on_conflict_do_nothing())


def document_summary(document):
    return {"name": document.name, "width": document.width, "height": document.height, "modified": timestamp()}


def create_project(db, user, document):
    project_id = key()
    db.execute(insert(projects).values(id=project_id, owner_id=user["id"], revision=1, **document_summary(document)))
    record_version(db, project_id, document, 1)
    return get_project(db, project_id)


@app.post("/api/projects", status_code=201)
def project_create(document: Document, user: User):
    with engine.begin() as db:
        return create_project(db, user, document)


def save_version(db, project_id, user, document):
    result = db.execute(update(projects).where(
        projects.c.id == project_id, projects.c.owner_id == user["id"], projects.c.deleted == 0,
        projects.c.revision == document.revision).values(revision=document.revision + 1, **document_summary(document)))
    if not result.rowcount:
        owner(get_project(db, project_id), user)
        problem(409, "В другой вкладке есть более новая версия проекта")
    record_version(db, project_id, document, document.revision + 1)
    return get_project(db, project_id)


@app.patch("/api/projects/{project_id}")
def project_save(project_id: str, document: Document, user: User):
    with engine.begin() as db:
        return save_version(db, project_id, user, document)


@app.delete("/api/projects/{project_id}", status_code=204)
def project_delete(project_id: str, user: User):
    with engine.begin() as db:
        owner(get_project(db, project_id), user)
        db.execute(update(projects).where(projects.c.id == project_id).values(deleted=1))


@app.post("/api/projects/{project_id}/duplicate", status_code=201)
def duplicate(project_id: str, user: User):
    with engine.begin() as db:
        original = get_project(db, project_id)
        return create_project(db, user, Document(**{**original, "name": (original["name"] + " — копия")[:200]}))


@app.get("/api/projects/{project_id}/versions")
def history(project_id: str, user: User):
    with engine.connect() as db:
        get_project(db, project_id)
        return [dict(row) for row in db.execute(select(versions).where(
            versions.c.project_id == project_id).order_by(versions.c.revision.desc())).mappings()]


class Restore(BaseModel):
    version: int
    revision: int


@app.post("/api/projects/{project_id}/restore")
def restore(project_id: str, payload: Restore, user: User):
    with engine.begin() as db:
        owner(get_project(db, project_id), user)
        source = db.execute(select(versions).where(versions.c.project_id == project_id,
                                                   versions.c.revision == payload.version)).mappings().first()
        if not source:
            problem(404, "Версия не найдена")
        return save_version(db, project_id, user, Document(**{**source, "revision": payload.revision}))


class Preset(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    settings: dict


def preset_query():
    return select(presets, preset_versions.c.settings).join(preset_versions, and_(
        presets.c.id == preset_versions.c.preset_id, presets.c.revision == preset_versions.c.revision
    )).where(presets.c.deleted == 0)


@app.get("/api/presets")
def preset_list(user: User):
    with engine.connect() as db:
        return [{"id": "default", "name": "Cards", "settings": DEFAULT_SETTINGS, "revision": 1},
                *(dict(row) for row in db.execute(preset_query().order_by(presets.c.name)).mappings())]


@app.post("/api/presets", status_code=201)
def preset_create(payload: Preset, user: User):
    preset_id = key()
    with engine.begin() as db:
        db.execute(insert(presets).values(id=preset_id, owner_id=user["id"], name=payload.name, revision=1))
        db.execute(insert(preset_versions).values(preset_id=preset_id, revision=1, settings=payload.settings))
    return {**payload.model_dump(), "id": preset_id, "owner_id": user["id"], "revision": 1}


def writable_preset(db, preset_id, user):
    if preset_id == "default":
        problem(403, "Создайте копию стандартного пресета")
    row = db.execute(preset_query().where(presets.c.id == preset_id)).mappings().first()
    if not row:
        problem(404, "Пресет не найден")
    owner(row, user)
    return row


@app.patch("/api/presets/{preset_id}")
def preset_update(preset_id: str, payload: Preset, user: User):
    with engine.begin() as db:
        row = writable_preset(db, preset_id, user)
        revision = row["revision"] + 1
        db.execute(update(presets).where(presets.c.id == preset_id).values(name=payload.name, revision=revision))
        db.execute(insert(preset_versions).values(preset_id=preset_id, revision=revision, settings=payload.settings))
    return {**payload.model_dump(), "id": preset_id, "owner_id": user["id"], "revision": revision}


@app.delete("/api/presets/{preset_id}", status_code=204)
def preset_delete(preset_id: str, user: User):
    with engine.begin() as db:
        writable_preset(db, preset_id, user)
        db.execute(update(presets).where(presets.c.id == preset_id).values(deleted=1))


def verify_png(content, expected=None):
    try:
        with Image.open(BytesIO(content)) as image:
            if image.format != "PNG" or (expected and image.size != expected):
                problem(422, "Неверный PNG предпросмотра")
            image.verify()
    except (UnidentifiedImageError, OSError, SyntaxError, Image.DecompressionBombError):
        problem(422, "Неверный PNG предпросмотра")


class Run(BaseModel):
    points: list[float] = Field(min_length=4, max_length=100_000)
    power: float = Field(gt=0, le=100)


class Operation(BaseModel):
    layer: str
    kind: Literal["line", "fill", "image"]
    speed: float = Field(gt=0, le=1000)
    frequency: float = Field(gt=0, le=1000)
    runs: list[Run] = Field(min_length=1, max_length=1_000_000)


class Job(BaseModel):
    id: str = Field(pattern=r"^[a-f0-9]{32}$")
    project_id: str | None = None
    name: str = Field(min_length=1, max_length=200)
    width: float = Field(ge=1, le=175)
    height: float = Field(ge=1, le=175)
    preset: str = Field(max_length=120)
    dpi: int = Field(ge=72, le=600)
    preview_id: str = Field(pattern=DIGEST_PATTERN)
    operations: list[Operation] = Field(min_length=1, max_length=100)
    warnings: list[str] = Field(default_factory=list, max_length=100)
    settings: dict = Field(default_factory=dict)


def record_event(db, job_id, state, detail=None):
    db.execute(insert(job_events).values(job_id=job_id, state=state, detail=detail, created=timestamp()))


def jobs_query():
    return select(jobs, users.c.name.label("author")).join(users, jobs.c.owner_id == users.c.id)


def get_job(db, job_id):
    row = db.execute(jobs_query().where(jobs.c.id == job_id)).mappings().first()
    if not row:
        problem(404, "Задание не найдено")
    return dict(row)


@app.get("/api/jobs")
def job_list(user: User):
    with engine.connect() as db:
        return [dict(row) for row in db.execute(jobs_query().order_by(jobs.c.position)).mappings()]


@app.post("/api/jobs", status_code=201)
async def job_create(request: Request, user: User):
    from pydantic import ValidationError
    try:
        payload = Job.model_validate_json(await read_limited(request, 64 * 1024 * 1024))
    except ValidationError as error:
        problem(422, "Некорректное задание: " + error.errors(include_input=False)[0]["msg"])
    for op in payload.operations:
        for run in op.runs:
            if len(run.points) % 2 or any(not 0 <= v <= (payload.height if i % 2 else payload.width)
                                         for i, v in enumerate(run.points)):
                problem(422, "Траектория выходит за границы карточки")
    with engine.begin() as db:
        existing = db.execute(jobs_query().where(jobs.c.id == payload.id)).mappings().first()
        if existing:
            if existing["owner_id"] != user["id"]:
                problem(409, "Задание уже существует")
            return dict(existing)
        if payload.project_id:
            get_project(db, payload.project_id)
        if not path_for(payload.preview_id).is_file():
            problem(422, "Файл предпросмотра отсутствует")
        px_size = tuple(int(v * payload.dpi / 25.4 + .5) for v in (payload.width, payload.height))
        verify_png(path_for(payload.preview_id).read_bytes(), px_size)
        manifest = payload.model_dump(exclude={"preview_id"})
        digest = stash(db, json.dumps(manifest, allow_nan=False, separators=(",", ":")).encode())
        prev_position = select(func.coalesce(func.max(jobs.c.position), 0) + 1).scalar_subquery()
        db.execute(insert(jobs).values(**payload.model_dump(include={"id", "project_id", "name", "width", "height",
                                                                    "preset", "settings"}),
                                       owner_id=user["id"], position=prev_position, created=timestamp(), state="queued"))
        db.execute(insert(artifacts), [{"job_id": payload.id, "kind": kind, "asset_id": value}
                                      for kind, value in (("manifest", digest), ("preview", payload.preview_id))])
        for state in ("draft", "preparing", "queued"):
            record_event(db, payload.id, state)
    publish()
    with engine.connect() as db:
        return get_job(db, payload.id)


@app.get("/api/jobs/{job_id}")
def job_get(job_id: str, user: User):
    with engine.connect() as db:
        row = get_job(db, job_id)
        row["events"] = [dict(event) for event in db.execute(select(job_events).where(
            job_events.c.job_id == job_id).order_by(job_events.c.id)).mappings()]
        return row


@app.get("/api/jobs/{job_id}/preview")
def job_preview(job_id: str, user: User):
    with engine.connect() as db:
        digest = db.execute(select(artifacts.c.asset_id).where(
            artifacts.c.job_id == job_id, artifacts.c.kind == "preview")).scalar()
    if not digest:
        problem(404, "Предпросмотр не найден")
    return file_response(digest, "image/png")


@app.post("/api/jobs/{job_id}/cancel")
async def job_cancel(job_id: str, user: User):
    with engine.begin() as db:
        result = db.execute(update(jobs).where(jobs.c.id == job_id, jobs.c.owner_id == user["id"],
                                              jobs.c.state.in_(("queued", "ready"))).values(state="cancelled"))
        if not result.rowcount:
            row = get_job(db, job_id)
            owner(row, user)
            problem(409, "Это задание уже нельзя отменить")
        record_event(db, job_id, "cancelled")
    publish()
    with engine.connect() as db:
        return get_job(db, job_id)


@app.delete("/api/jobs/{job_id}", status_code=204)
async def delete_history_job(job_id: str, user: User):
    global history_revision
    with engine.begin() as db:
        job = get_job(db, job_id)
        owner(job, user)
        if job["state"] not in TERMINAL_JOBS:
            problem(409, "Удалить можно только задание из истории")
        manifest = db.execute(select(artifacts.c.asset_id).where(
            artifacts.c.job_id == job_id, artifacts.c.kind == "manifest")).scalar()
        db.execute(delete(job_events).where(job_events.c.job_id == job_id))
        db.execute(delete(artifacts).where(artifacts.c.job_id == job_id))
        db.execute(delete(jobs).where(jobs.c.id == job_id))

        # Keep uploaded preview bytes in the shared pool for other jobs and pending uploads.
        # The generated manifest, which includes the job ID, can be removed if unreferenced.
        removed_manifest = None
        if manifest:
            removed_manifest = db.execute(delete(assets).where(
                assets.c.id == manifest,
                ~select(artifacts.c.job_id).where(artifacts.c.asset_id == manifest).exists(),
                ~select(project_assets.c.project_id).where(project_assets.c.asset_id == manifest).exists(),
                ~select(versions.c.project_id).where(or_(versions.c.asset_id == manifest,
                                                       versions.c.thumbnail_id == manifest)).exists(),
            ).returning(assets.c.id)).scalar()

    history_revision += 1
    publish()
    if removed_manifest:
        try:
            path_for(removed_manifest).unlink(missing_ok=True)
        except OSError:
            import logging
            logging.getLogger(__name__).exception("Could not remove deleted job's manifest")
    return Response(status_code=204)


@app.get("/api/machine/status")
def machine_status(user: User):
    return machine


@app.get("/api/health")
def health():
    with engine.connect() as db:
        db.execute(select(func.count()).select_from(users))
    return {"status": "ok"}


@app.get("/api/events")
async def events(request: Request, user: User):
    async def stream():
        queue = asyncio.Queue(maxsize=1)
        subscribers.add(queue)
        last = None
        heartbeat = time.monotonic()
        try:
            while not await request.is_disconnected():
                with engine.connect() as db:
                    sequence = db.execute(select(func.max(job_events.c.id))).scalar()
                snapshot = {"machine": machine, "jobs_revision": sequence, "history_revision": history_revision}
                encoded = json.dumps(snapshot, ensure_ascii=False)
                if encoded != last:
                    yield f"event: state\ndata: {encoded}\n\n"
                    last = encoded
                if time.monotonic() - heartbeat >= 15:
                    yield ": heartbeat\n\n"
                    heartbeat = time.monotonic()
                try:
                    await asyncio.wait_for(queue.get(), timeout=.25)
                except TimeoutError:
                    pass
        finally:
            subscribers.discard(queue)
    return StreamingResponse(stream(), media_type="text/event-stream",
                             headers={"X-Accel-Buffering": "no", "Cache-Control": "no-cache"})


@app.post("/api/jobs/{job_id}/duplicate", status_code=201)
async def duplicate_job(job_id: str, user: User):
    with engine.begin() as db:
        old = get_job(db, job_id)
        old_artifacts = dict(db.execute(select(artifacts.c.kind, artifacts.c.asset_id)
                                        .where(artifacts.c.job_id == job_id)).all())
        new_id = key()
        manifest = json.loads(path_for(old_artifacts["manifest"]).read_bytes())
        manifest["id"] = new_id
        digest = stash(db, json.dumps(manifest, separators=(",", ":")).encode())
        position = select(func.coalesce(func.max(jobs.c.position), 0) + 1).scalar_subquery()
        db.execute(insert(jobs).values(
            **{k: old[k] for k in ("name", "width", "height", "project_id", "preset", "settings")},
            id=new_id, state="queued", owner_id=user["id"], created=timestamp(), position=position))
        db.execute(insert(artifacts), [{"job_id": new_id, "kind": kind, "asset_id": value}
                                      for kind, value in (("manifest", digest), ("preview", old_artifacts["preview"]))])
        record_event(db, new_id, "queued")
        result = get_job(db, new_id)
    publish()
    return result
