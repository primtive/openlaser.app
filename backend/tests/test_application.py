import importlib
import io
import sqlite3
from pathlib import Path

from fastapi.testclient import TestClient
from PIL import Image
import pytest


@pytest.fixture
def service(tmp_path, monkeypatch):
    qr = tmp_path / "qr.sqlite"
    with sqlite3.connect(qr) as db:
        db.execute("CREATE TABLE accounts (email, name, baam_name)")
        db.executemany("INSERT INTO accounts VALUES (?, ?, ?)", [
            ("known@example.test", "Moodle", "Preferred"),
            ("other@example.test", "Other", ""),
            ("dupe@example.test", "One", ""),
            ("DUPE@example.test", "Two", ""),
        ])
    monkeypatch.setenv("INNO_DATA", str(tmp_path / "app"))
    monkeypatch.setenv("INNO_QR_DB", str(qr))
    monkeypatch.setenv("INNO_SECURE_COOKIE", "0")
    db = importlib.import_module("app.db")
    importlib.reload(db)
    storage = importlib.import_module("app.storage")
    importlib.reload(storage)
    app = importlib.import_module("app.main")
    importlib.reload(app)
    db.metadata.create_all(db.engine)
    with TestClient(app.app) as client:
        yield client, qr
    db.engine.dispose()


def sign_in(client, email=" known@Example.test "):
    response = client.post("/api/auth/login", json={"email": email})
    assert response.status_code == 200, response.text
    return response.json()


def test_login_readonly(service):
    client, qr = service
    before = qr.read_bytes()
    assert client.get("/api/auth/me").status_code == 401
    assert client.post("/api/auth/login", json={"email": "missing@example.test"}).status_code == 404
    assert client.post("/api/auth/login", json={"email": "dupe@example.test"}).status_code == 409
    assert sign_in(client)["name"] == "Preferred"
    assert client.get("/api/auth/me").json()["name"] == "Preferred"
    assert client.post("/api/auth/logout").status_code == 204
    assert qr.read_bytes() == before
    qr.unlink()
    assert client.post("/api/auth/login", json={"email": "known@example.test"}).status_code == 503


def test_projects_sharing_and_revision(service):
    client, _ = service
    sign_in(client)
    asset = client.post("/api/assets", content=b"version 1").json()["id"]
    assert client.post("/api/assets", content=b"version 1").json()["id"] == asset
    body = {"name": "Card", "width": 86, "height": 54, "asset_id": asset}
    first = client.post("/api/projects", json=body).json()
    path = f'/api/projects/{first["id"]}'
    assert client.patch(path, json={**body, "name": "New title", "revision": 1}).json()["revision"] == 2
    assert client.patch(path, json={**body, "revision": 1}).status_code == 409
    assert client.post(path + "/restore", json={"version": 1, "revision": 2}).json()["name"] == "Card"
    sign_in(client, "other@example.test")
    assert client.get("/api/projects?scope=mine").json() == []
    assert len(client.get("/api/projects?scope=all&q=Preferred").json()) == 1
    assert client.patch(path, json={**body, "revision": 3}).status_code == 403
    assert client.post(path + "/duplicate").status_code == 201
    assert len(client.get("/api/projects?scope=mine").json()) == 1


def test_queue_persists_artifacts_and_deduplicates(service):
    client, _ = service
    sign_in(client)
    image = io.BytesIO()
    Image.new("RGB", (1720, 1080)).save(image, "PNG")
    digest = client.post("/api/assets", content=image.getvalue()).json()["id"]
    payload = {"id": "ab" * 16, "name": "Card", "width": 86, "height": 54, "preset": "Default", "dpi": 508,
               "preview_id": digest, "operations": [{"layer": "Line", "kind": "line", "speed": 200,
                 "frequency": 30, "runs": [{"points": [1, 1, 2, 2], "power": 30}]}]}
    path = f'/api/jobs/{payload["id"]}'
    assert client.post("/api/jobs", json=payload).json()["state"] == "queued"
    assert client.post("/api/jobs", json=payload).status_code == 201
    assert len(client.get("/api/jobs").json()) == 1
    assert client.get(path + "/preview").content == image.getvalue()
    assert client.delete(path).status_code == 409
    assert client.post(path + "/cancel").json()["state"] == "cancelled"
    second = client.post(path + "/duplicate").json()
    assert second["state"] == "queued"
    sign_in(client, "other@example.test")
    assert client.delete(path).status_code == 403
    sign_in(client)
    assert client.delete(path).status_code == 204
    assert client.get(path).status_code == 404
    assert client.get(path + "/preview").status_code == 404
    assert client.post(path + "/duplicate").status_code == 404
    assert client.get(f'/api/jobs/{second["id"]}/preview').content == image.getvalue()
    assert [job["id"] for job in client.get("/api/jobs").json()] == [second["id"]]
    payload["operations"][0]["runs"][0]["points"][2] = 100
    assert client.post("/api/jobs", json=payload).status_code == 422


def test_balor_mock_never_opens_usb(monkeypatch):
    import usb.core
    from worker.balor import run

    def reject(*args, **kwargs):
        raise AssertionError("Unexpected access to physical USB")

    monkeypatch.setattr(usb.core, "find", reject)
    profile = Path(__file__).resolve().parents[2] / "profiles/lassard-f254/machine.json"
    import json
    run({"width": 86, "height": 54, "operations": [{"speed": 200, "frequency": 30,
         "runs": [{"points": [2, 3, 4, 5], "power": 30}]}]}, json.loads(profile.read_text()), mock=True)


def test_mock_hotplug_and_local_run(service, monkeypatch):
    import asyncio

    client, _ = service
    sign_in(client)
    image = io.BytesIO()
    Image.new("L", (1720, 1080)).save(image, "PNG")
    preview = client.post("/api/assets", content=image.getvalue()).json()["id"]
    job_id = "cd" * 16
    payload = {"id": job_id, "name": "Virtual card", "width": 86, "height": 54, "preset": "Default", "dpi": 508,
               "preview_id": preview, "operations": [{"layer": "Line", "kind": "line", "speed": 200,
                 "frequency": 30, "runs": [{"points": [1, 1, 2, 2], "power": 30}]}]}
    assert client.post("/api/jobs", json=payload).status_code == 201
    module = importlib.import_module("worker.service")
    importlib.reload(module)
    profile = Path(__file__).resolve().parents[2] / "profiles/lassard-f254/machine.json"
    monkeypatch.setenv("INNO_MACHINE_PROFILE", str(profile))
    monkeypatch.setenv("PYTHONPATH", str(Path(__file__).resolve().parents[1]))

    async def exercise():
        worker = module.Worker(mock=True)
        detection = asyncio.create_task(worker.detect())

        async def before_timeout(expected):
            async with asyncio.timeout(.3):
                while worker.state["state"] != expected:
                    await asyncio.sleep(.005)

        try:
            for _ in range(20):
                worker.mock_connected = True
                worker.device_change.set()
                await before_timeout("ready")
                assert worker.current_job is None
                worker.mock_connected = False
                worker.device_change.set()
                await before_timeout("disconnected")
            worker.mock_connected = True
            worker.device_change.set()
            await before_timeout("ready")
            assert worker.reserve(job_id) == job_id
            await asyncio.wait_for(worker.job_task, timeout=15)
        finally:
            detection.cancel()
            await asyncio.gather(detection, return_exceptions=True)

    asyncio.run(exercise())
    job = client.get(f"/api/jobs/{job_id}").json()
    assert job["state"] == "completed", job
    assert [e["state"] for e in job["events"]][-4:] == ["ready", "running", "running", "completed"]
