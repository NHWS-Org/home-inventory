import json
import os
from pathlib import Path
import subprocess
import sys
import time

import pytest
from sqlalchemy import create_engine
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import sessionmaker

from models import Base
import notification_worker as worker


@pytest.fixture
def health(tmp_path):
    engine = create_engine("sqlite://")
    Base.metadata.create_all(engine)
    factory = sessionmaker(bind=engine)
    path = tmp_path / "heartbeat.json"
    yield factory, path
    engine.dispose()


def test_healthcheck_requires_heartbeat_and_database(health):
    factory, path = health
    assert not worker.check_health(factory, path)
    worker.write_heartbeat(path)
    assert worker.check_health(factory, path)
    assert not path.with_suffix(".tmp").exists()
    with factory() as db:
        db.connection().exec_driver_sql("DROP TABLE notification_events")
        db.commit()
    assert not worker.check_health(factory, path)


@pytest.mark.parametrize("heartbeat", [
    lambda: {"pid": os.getpid(), "updated_at": time.monotonic() - worker.HEARTBEAT_MAX_AGE_SECONDS - 1},
    lambda: {"pid": os.getpid(), "updated_at": time.monotonic() + 100},
    lambda: {"pid": -1, "updated_at": time.monotonic()},
    lambda: {"pid": "1", "updated_at": time.monotonic()},
    lambda: {"pid": os.getpid(), "updated_at": "bad"},
    lambda: [],
    lambda: {},
])
def test_healthcheck_rejects_stale_or_invalid_heartbeat(health, heartbeat):
    factory, path = health
    path.write_text(json.dumps(heartbeat()))
    assert not worker.check_health(factory, path)


def test_healthcheck_rejects_dead_process(health, monkeypatch):
    factory, path = health
    worker.write_heartbeat(path)

    def dead_process(pid, sig):
        raise ProcessLookupError()

    monkeypatch.setattr(worker.os, "kill", dead_process)
    assert not worker.check_health(factory, path)


def test_healthcheck_does_not_log_private_exception_content(health, caplog):
    _, path = health
    worker.write_heartbeat(path)

    def unavailable():
        raise SQLAlchemyError("private database connection details")

    assert not worker.check_health(unavailable, path)
    assert "private database" not in caplog.text
    assert "SQLAlchemyError" in caplog.text


def test_running_worker_cli_healthcheck_and_clean_shutdown(tmp_path):
    database = tmp_path / "worker.db"
    engine = create_engine(f"sqlite:///{database}")
    Base.metadata.create_all(engine)
    engine.dispose()
    environment = {
        **os.environ, "DATABASE_TYPE": "SQLITE", "DATABASE_URL": f"sqlite:///{database}",
        "TMPDIR": str(tmp_path),
    }
    directory = Path(__file__).resolve().parents[1]
    command = [sys.executable, "-m", "notification_worker"]
    path = tmp_path / worker.HEARTBEAT_PATH.name
    process = subprocess.Popen(
        command, cwd=directory, env=environment, stdout=subprocess.PIPE, stderr=subprocess.PIPE,
    )
    try:
        deadline = time.monotonic() + 10
        while not path.exists():
            assert process.poll() is None, process.communicate()
            assert time.monotonic() < deadline, "Worker did not publish heartbeat"
            time.sleep(0.05)
        result = subprocess.run(
            [*command, "--healthcheck"], cwd=directory, env=environment,
            capture_output=True, timeout=10,
        )
        assert result.returncode == 0, result.stderr.decode()
    finally:
        process.terminate()
        _stdout, stderr = process.communicate(timeout=10)
    assert process.returncode == 0
    assert b"received signal 15; stopping" in stderr
    assert b"Notification worker stopped" in stderr
    assert not path.exists()
    result = subprocess.run(
        [*command, "--healthcheck"], cwd=directory, env=environment,
        capture_output=True, timeout=10,
    )
    assert result.returncode == 1


@pytest.mark.parametrize("healthy", [False, True])
def test_cli_probe_finishes_within_docker_timeout_without_delivery_imports(tmp_path, healthy):
    database = tmp_path / "probe.db"
    if healthy:
        engine = create_engine(f"sqlite:///{database}")
        Base.metadata.create_all(engine)
        engine.dispose()
        worker.write_heartbeat(tmp_path / worker.HEARTBEAT_PATH.name)
    script = """
import importlib.abc
import runpy
import sys

missing = sys.argv[1] == "missing"

class ProbeImports(importlib.abc.MetaPathFinder):
    def find_spec(self, fullname, path=None, target=None):
        forbidden = {"web_push", "push_config", "notification_outbox"}
        if missing:
            forbidden.update({"database", "models", "sqlalchemy"})
        if fullname.split(".")[0] in forbidden:
            raise AssertionError("Healthcheck loaded unnecessary module: " + fullname)

sys.meta_path.insert(0, ProbeImports())
sys.argv = ["notification_worker", "--healthcheck"]
runpy.run_module("notification_worker", run_name="__main__")
"""
    environment = {
        **os.environ, "DATABASE_TYPE": "SQLITE", "DATABASE_URL": f"sqlite:///{database}",
        "TMPDIR": str(tmp_path),
    }
    started = time.monotonic()
    result = subprocess.run(
        [sys.executable, "-c", script, "healthy" if healthy else "missing"],
        cwd=Path(__file__).resolve().parents[1], env=environment,
        capture_output=True, text=True, timeout=5,
    )
    assert time.monotonic() - started < 5
    assert result.returncode == (0 if healthy else 1), result.stderr
    assert "Traceback" not in result.stderr
    assert "Healthcheck: checking worker heartbeat" in result.stderr
    if healthy:
        assert "Healthcheck: checking database" in result.stderr
