"""Event-driven device discovery and local operator commands."""
import argparse
import asyncio
import contextlib
import json
import logging
import os
import sys
from pathlib import Path

from sqlalchemy import func, insert, select, update

from app.db import artifacts, engine, job_events, jobs, timestamp
from app.storage import path_for
from .balor import read_profile, require_commissioned

VID, PID = 0x9588, 0x9899
log = logging.getLogger("innoengrave.worker")


def device_identity(node):
    return (node.get("PRODUCT", "").lower().split("/")[:2] == ["9588", "9899"] or
            node.get("ID_VENDOR_ID") == "9588" and node.get("ID_MODEL_ID") == "9899")


def probe():
    import usb.core
    import usb.util

    devices = list(usb.core.find(find_all=True, idVendor=VID, idProduct=PID))
    if not devices:
        return "disconnected", "USB 9588:9899 отсутствует"
    if len(devices) != 1:
        return "error", "Подключено несколько плат 9588:9899"
    device = devices[0]
    try:
        with open(f"/dev/bus/usb/{device.bus:03d}/{device.address:03d}", "r+b", buffering=0):
            pass
    except OSError as error:
        return "error", f"USB недоступен: {error.strerror}"
    finally:
        usb.util.dispose_resources(device)
    return "ready", "Контроллер USB доступен"


def event(db, job_id, state, detail=None):
    db.execute(insert(job_events).values(job_id=job_id, state=state, detail=detail, created=timestamp()))


def transition(job_id, state, detail=None):
    with engine.begin() as db:
        db.execute(update(jobs).where(jobs.c.id == job_id, jobs.c.state == "running")
                   .values(state=state, detail=detail))
        event(db, job_id, state, detail)


def recover():
    with engine.begin() as db:
        detail = "Воркер был остановлен. Проверьте результат на станке."
        running = db.execute(update(jobs).where(jobs.c.state == "running").values(
            state="unknown", detail=detail).returning(jobs.c.id)).scalars().all()
        for job_id in running:
            event(db, job_id, "unknown", detail)


class Worker:
    def __init__(self, mock=False):
        self.state = {"state": "unknown", "detail": "Поиск контроллера"}
        self.status_clients = set()
        self.device_change = asyncio.Event()
        self.mock = mock
        self.mock_connected = False
        self.present = False
        self.process = None
        self.current_job = None
        self.job_task = None
        self.interrupted = False

    def update_status(self, state, detail):
        new = {"state": state, "detail": detail}
        if new == self.state:
            return
        self.state = new
        for client in tuple(self.status_clients):
            if client.transport.get_write_buffer_size() > 65_536:
                client.close()
            else:
                client.write(self.encoded_status())

    def encoded_status(self):
        return json.dumps(self.state, ensure_ascii=False).encode() + b"\n"

    async def status(self, reader, writer):
        self.status_clients.add(writer)
        try:
            writer.write(self.encoded_status())
            await writer.drain()
            await reader.read(1)
        finally:
            self.status_clients.discard(writer)
            writer.close()

    async def detect(self):
        while True:
            try:
                if self.mock:
                    state, detail = ("ready", "Виртуальный USB") if self.mock_connected else ("disconnected", "Виртуальный USB отключён")
                else:
                    state, detail = await asyncio.to_thread(probe)
            except Exception as error:
                state, detail = "error", str(error)
            self.present = state == "ready"
            if self.current_job and not self.present:
                self.interrupted = True
                if self.process and self.process.returncode is None:
                    with contextlib.suppress(ProcessLookupError):
                        self.process.terminate()
            if self.present and self.current_job:
                self.update_status("busy", "Выполняется задание")
            else:
                self.update_status(state, detail)
            try:
                await asyncio.wait_for(self.device_change.wait(), timeout=2)
            except TimeoutError:
                pass
            self.device_change.clear()

    def udev(self):
        import pyudev

        monitor = pyudev.Monitor.from_netlink(pyudev.Context())
        monitor.filter_by("usb", device_type="usb_device")
        monitor.start()
        known = {node.sys_path for node in pyudev.Context().list_devices(subsystem="usb", DEVTYPE="usb_device")
                 if node.attributes.get("idVendor") == b"9588" and node.attributes.get("idProduct") == b"9899"}

        def handle():
            while node := monitor.poll(timeout=0):
                if node.action == "add" and device_identity(node):
                    known.add(node.sys_path)
                    if not self.current_job:
                        self.update_status("connecting", "Проверка доступа к JCZ")
                elif node.action == "remove" and node.sys_path in known:
                    known.discard(node.sys_path)
                    self.update_status("disconnected", "USB отключён")
                    if self.current_job:
                        self.interrupted = True
                        if self.process and self.process.returncode is None:
                            with contextlib.suppress(ProcessLookupError):
                                self.process.terminate()
                self.device_change.set()

        asyncio.get_running_loop().add_reader(monitor.fileno(), handle)

    def reserve(self, job_id):
        if self.current_job or not self.present or self.state["state"] != "ready":
            raise ValueError("Гравер должен быть подключён и свободен")
        if not self.mock:
            require_commissioned(read_profile())
        with engine.begin() as db:
            candidates = select(jobs.c.id).where(jobs.c.state.in_(("queued", "ready")))
            if job_id:
                candidates = candidates.where(jobs.c.id == job_id)
            selection = candidates.order_by(jobs.c.position).limit(1).scalar_subquery()
            claimed = db.execute(update(jobs).where(jobs.c.id == selection, jobs.c.state.in_(("queued", "ready")))
                                 .values(state="running", detail="Передача контроллеру")
                                 .returning(jobs.c.id)).scalar()
            if not claimed:
                raise ValueError("Нет ожидающего задания")
            event(db, claimed, "ready")
            event(db, claimed, "running", "Передача контроллеру")
            digest = db.execute(select(artifacts.c.asset_id).where(
                artifacts.c.kind == "manifest", artifacts.c.job_id == claimed)).scalar_one()
        self.current_job = claimed
        self.interrupted = False
        self.update_status("busy", "Передача контроллеру")
        self.job_task = asyncio.create_task(self.execute(claimed, digest))
        return claimed

    async def execute(self, job_id, digest):
        try:
            args = [sys.executable, "-m", "worker.balor", str(path_for(digest))]
            if self.mock:
                args.append("--mock")
            self.process = await asyncio.create_subprocess_exec(*args, stdout=asyncio.subprocess.PIPE)
            if self.interrupted:
                with contextlib.suppress(ProcessLookupError):
                    self.process.terminate()
            # Adapter reports separate transfer and completion milestones.
            finished = False
            async with asyncio.timeout(600):
                while raw := await self.process.stdout.readline():
                    line = raw.decode(errors="replace").strip()
                    if line == "transferred":
                        transition(job_id, "running", "Ожидание завершения на контроллере")
                    elif line == "finished":
                        finished = True
                result = await self.process.wait()
            if self.interrupted or not finished or result:
                transition(job_id, "unknown", "Проверьте состояние и заготовку у станка")
            else:
                transition(job_id, "completed", "Симуляция" if self.mock else "Контроллер завершил задание")
        except Exception:
            log.exception("Job %s", job_id)
            if self.process and self.process.returncode is None:
                with contextlib.suppress(ProcessLookupError):
                    self.process.terminate()
                await self.process.wait()
            transition(job_id, "unknown", "Воркер не получил подтверждение завершения")
        finally:
            self.current_job = None
            self.process = None
            self.device_change.set()

    async def command(self, reader, writer):
        try:
            raw = await asyncio.wait_for(reader.readline(), timeout=3)
            payload = json.loads(raw)
            command = payload["command"]
            job_id = payload.get("job_id")
            if command == "start":
                response = {"id": self.reserve(job_id)}
            elif command == "prioritize":
                with engine.begin() as db:
                    before_first = select(func.coalesce(func.min(jobs.c.position), 0) - 1).scalar_subquery()
                    changed = db.execute(update(jobs).where(jobs.c.id == job_id, jobs.c.state.in_(("ready", "queued")))
                                         .values(position=before_first).returning(jobs.c.id)).scalar()
                    if not changed:
                        raise ValueError("Ожидающее задание не найдено")
                    event(db, job_id, "queued", "Перемещено в начало очереди")
                response = {"id": job_id}
            elif command in {"attach", "detach"} and self.mock:
                self.mock_connected = command == "attach"
                if self.current_job and not self.mock_connected:
                    self.interrupted = True
                self.device_change.set()
                response = {"simulated": True}
            elif command == "status":
                response = self.state
            else:
                raise ValueError("Неизвестная команда")
        except (ValueError, RuntimeError, KeyError, TimeoutError) as error:
            response = {"error": str(error)}
        writer.write(json.dumps(response, ensure_ascii=False).encode() + b"\n")
        await writer.drain()
        writer.close()


async def serve(mock=False):
    recover()
    worker = Worker(mock)
    if not mock:
        worker.udev()
    base = Path(os.getenv("INNO_RUN", "/run/innoengrave"))
    status_path = base / "status" / "status.sock"
    control_path = base / "control" / "control.sock"
    servers = []
    for path, callback, mode in [(status_path, worker.status, 0o660), (control_path, worker.command, 0o600)]:
        path.parent.mkdir(mode=0o750, parents=True, exist_ok=True)
        path.unlink(missing_ok=True)
        server = await asyncio.start_unix_server(callback, path, limit=4096)
        path.chmod(mode)
        servers.append(server)
    try:
        await worker.detect()
    finally:
        for server in servers:
            server.close()


async def request(command, job_id):
    base = Path(os.getenv("INNO_RUN", "/run/innoengrave"))
    reader, writer = await asyncio.open_unix_connection(base / "control" / "control.sock")
    writer.write(json.dumps({"command": command, "job_id": job_id}).encode() + b"\n")
    await writer.drain()
    result = json.loads(await reader.readline())
    writer.close()
    print(json.dumps(result, ensure_ascii=False))
    if "error" in result:
        raise SystemExit(1)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("command", choices=["serve", "start", "prioritize", "status", "attach", "detach"])
    parser.add_argument("job_id", nargs="?")
    parser.add_argument("--mock", action="store_true")
    args = parser.parse_args()
    logging.basicConfig(level=logging.INFO)
    if args.command == "serve":
        asyncio.run(serve(args.mock))
    else:
        asyncio.run(request(args.command, args.job_id))
