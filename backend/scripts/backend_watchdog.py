"""Keep this Windows development API alive; launched by the user's logon task."""
import logging
import logging.handlers
import msvcrt
import os
from pathlib import Path
import socket
import subprocess
import sys
import time
import urllib.request

ROOT = Path(__file__).resolve().parents[1]
LOGS = ROOT.parent / "tmp"
LOGS.mkdir(exist_ok=True)
lock = (LOGS / "backend-watchdog.lock").open("a+b")
lock.seek(0)
lock.write(b"1")
lock.flush()
lock.seek(0)
try:
    msvcrt.locking(lock.fileno(), msvcrt.LK_NBLCK, 1)
except OSError:
    sys.exit(0)
logger = logging.getLogger("backend-watchdog")
logger.setLevel(logging.INFO)
handler = logging.handlers.RotatingFileHandler(LOGS / "backend-watchdog.log", maxBytes=2_000_000, backupCount=3)
handler.setFormatter(logging.Formatter("%(asctime)s %(message)s"))
logger.addHandler(handler)
env = os.environ.copy()
env["PSYCOPG_IMPL"] = "python"
postgres = Path(r"C:\Program Files\PostgreSQL\18\bin")
if postgres.exists():
    env["PATH"] = str(postgres) + os.pathsep + env.get("PATH", "")
child = None
failures = 0
logger.info("Supervisor started for localhost:8001")
while True:
    try:
        if child is not None and child.poll() is not None:
            logger.warning("Backend exited (%s); restarting", child.returncode)
            child = None
        if child is None:
            with socket.socket() as probe:
                occupied = probe.connect_ex(("127.0.0.1", 8001)) == 0
            if occupied:
                # Never terminate a process this supervisor did not launch.
                time.sleep(10)
                continue
            with (LOGS / "backend-service.log").open("ab") as output:
                child = subprocess.Popen([sys.executable, "-m", "uvicorn", "app.main:app", "--host", "127.0.0.1", "--port", "8001"], cwd=ROOT, env=env, stdout=output, stderr=output, creationflags=subprocess.CREATE_NO_WINDOW)
            logger.info("Backend started (%s)", child.pid)
            failures = 0
            time.sleep(15)
        try:
            with urllib.request.urlopen("http://127.0.0.1:8001/health", timeout=8) as response:
                healthy = response.status == 200
        except (OSError, TimeoutError):
            healthy = False
        failures = 0 if healthy else failures + 1
        if failures >= 3:
            logger.warning("Backend health failed three times; restarting owned process")
            child.terminate()
            try:
                child.wait(timeout=10)
            except subprocess.TimeoutExpired:
                child.kill()
                child.wait()
            child = None
            failures = 0
    except Exception:
        logger.exception("Supervisor error; retrying")
    time.sleep(10)
