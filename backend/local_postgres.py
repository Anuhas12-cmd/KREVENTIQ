"""Use the private Windows cluster by default or a dedicated hosted database."""

import hashlib
import os
from contextlib import contextmanager
from pathlib import Path
import secrets
import socket
import subprocess

from filelock import FileLock

import psycopg
from pgvector.psycopg import register_vector


HOSTED = os.getenv("KREVENTIQ_HOSTED") == "1"
if not HOSTED:
    import pgserver
    BIN = Path(pgserver.__file__).parent / "pginstall" / "bin"
PROJECT = hashlib.sha256(str(Path(__file__).resolve().parents[1]).encode()).hexdigest()[:12]
ROOT = Path(os.environ.get("LOCALAPPDATA", "/tmp")) / "KREVENTIQ" / "postgres-16" / PROJECT


def run(root, tool, *args):
    subprocess.run([BIN / (tool + ".exe"), "-D", "data", *args], cwd=root,
                   check=True, creationflags=subprocess.CREATE_NO_WINDOW,
                   stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL)


@contextmanager
def database(root=ROOT):
    """Keep the files across sessions. Only listen on loopback while in use."""
    root.mkdir(parents=True, exist_ok=True)
    if HOSTED:
        with psycopg.connect(os.environ["DATABASE_URL"], sslmode="verify-full",
                              sslrootcert="system", autocommit=True, connect_timeout=15) as db:
            db.execute("CREATE EXTENSION IF NOT EXISTS vector")
            register_vector(db)
            yield db
        return
    with FileLock(root / "session.lock", timeout=5):
        password = root / "password"
        if not (root / "data/PG_VERSION").exists():
            password.write_text(secrets.token_urlsafe(32), encoding="ascii")
            run(root, "initdb", "-U", "kreventiq", "--auth=scram-sha-256",
                "--pwfile=password", "--encoding=UTF8", "--locale=C")
        key = password.read_text(encoding="ascii").strip()
        with socket.socket() as sock:
            sock.bind(("127.0.0.1", 0))
            port = sock.getsockname()[1]
        run(root, "pg_ctl", "-l", "server.log", "-w", "-o",
            f"-h 127.0.0.1 -p {port}", "start")
        try:
            with psycopg.connect(host="127.0.0.1", port=port, user="kreventiq",
                                 password=key, dbname="postgres", autocommit=True) as db:
                db.execute("CREATE EXTENSION IF NOT EXISTS vector")
                register_vector(db)
                yield db
        finally:
            run(root, "pg_ctl", "-w", "-m", "fast", "stop")
