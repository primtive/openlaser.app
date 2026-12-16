from hashlib import sha256
from pathlib import Path
from tempfile import NamedTemporaryFile

from sqlalchemy.dialects.sqlite import insert

from .db import assets, data


def path_for(digest: str) -> Path:
    return data / "assets" / "sha256" / digest[:2] / digest


def stash(db, content: bytes) -> str:
    digest = sha256(content).hexdigest()
    destination = path_for(digest)
    if not destination.exists():
        destination.parent.mkdir(exist_ok=True, parents=True)
        with NamedTemporaryFile(dir=destination.parent, delete=False) as tmp:
            temporary = Path(tmp.name)
            try:
                tmp.write(content)
                tmp.close()
                temporary.replace(destination)
            finally:
                temporary.unlink(missing_ok=True)
    db.execute(insert(assets).values(id=digest, size=len(content)).on_conflict_do_nothing())
    return digest
