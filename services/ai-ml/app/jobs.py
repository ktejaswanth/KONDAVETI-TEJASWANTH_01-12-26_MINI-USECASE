from __future__ import annotations

import json
import os
import sqlite3
import threading
import time
import uuid
from concurrent.futures import ThreadPoolExecutor, TimeoutError as FutureTimeoutError
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Callable

import httpx

from .config import settings


def _utc_now() -> str:
    return datetime.now(timezone.utc).isoformat()


class DurableJobStore:
    """
    Persistent job store supporting:
    1. Supabase PostgreSQL (`python_ml_jobs` via REST + service role key) for serverless multi-instance production
    2. Local SQLite database (`settings.job_store_path`) as durable fallback across process/instance restarts
    """

    def __init__(
        self,
        db_path: str | None = None,
        supabase_url: str | None = None,
        supabase_service_role_key: str | None = None,
    ) -> None:
        self._db_path = db_path or settings.job_store_path
        self._supabase_url = (supabase_url if supabase_url is not None else settings.supabase_url).rstrip("/")
        self._supabase_key = (
            supabase_service_role_key
            if supabase_service_role_key is not None
            else settings.supabase_service_role_key
        ).strip()
        self._lock = threading.Lock()
        self._ensure_sqlite_schema()

    @property
    def uses_supabase(self) -> bool:
        return bool(self._supabase_url and self._supabase_key)

    @property
    def backend_name(self) -> str:
        return "supabase_postgres" if self.uses_supabase else "sqlite_persistent"

    def _supabase_headers(self, prefer: str | None = None) -> dict[str, str]:
        headers = {
            "apikey": self._supabase_key,
            "Authorization": f"Bearer {self._supabase_key}",
            "Content-Type": "application/json",
        }
        if prefer:
            headers["Prefer"] = prefer
        return headers

    def _ensure_sqlite_schema(self) -> None:
        parent = Path(self._db_path).parent
        if str(parent) not in ("", "."):
            parent.mkdir(parents=True, exist_ok=True)
        with self._lock:
            conn = sqlite3.connect(self._db_path, timeout=10.0)
            try:
                conn.execute("PRAGMA journal_mode=WAL;")
                conn.execute(
                    """
                    CREATE TABLE IF NOT EXISTS python_ml_jobs (
                        job_id TEXT PRIMARY KEY,
                        job_type TEXT NOT NULL,
                        restaurant_id TEXT,
                        idempotency_key TEXT,
                        status TEXT NOT NULL,
                        progress_pct INTEGER NOT NULL DEFAULT 0,
                        attempts INTEGER NOT NULL DEFAULT 0,
                        max_attempts INTEGER NOT NULL DEFAULT 3,
                        result_json TEXT,
                        error TEXT,
                        created_at TEXT NOT NULL,
                        updated_at TEXT NOT NULL,
                        completed_at TEXT
                    )
                    """
                )
                conn.execute(
                    """
                    CREATE UNIQUE INDEX IF NOT EXISTS idx_sqlite_jobs_idempotency
                    ON python_ml_jobs(job_type, idempotency_key)
                    WHERE idempotency_key IS NOT NULL
                    """
                )
                conn.commit()
            finally:
                conn.close()

    def _normalize_row(self, row: dict[str, Any]) -> dict[str, Any]:
        result_val = row.get("result")
        if result_val is None and "result_payload" in row:
            result_val = row.get("result_payload")
        if result_val is None and isinstance(row.get("result_json"), str):
            try:
                result_val = json.loads(row["result_json"])
            except Exception:
                result_val = None
        return {
            "job_id": row["job_id"],
            "job_type": row["job_type"],
            "restaurant_id": row.get("restaurant_id"),
            "idempotency_key": row.get("idempotency_key"),
            "status": row["status"],
            "progress_pct": int(row.get("progress_pct", 0)),
            "attempts": int(row.get("attempts", 0)),
            "max_attempts": int(row.get("max_attempts", 3)),
            "result": result_val,
            "error": row.get("error") if "error" in row else row.get("error_message"),
            "created_at": row["created_at"],
            "updated_at": row.get("updated_at") or row["created_at"],
            "completed_at": row.get("completed_at"),
            "backend": self.backend_name,
        }

    def find_by_idempotency_key(self, job_type: str, idempotency_key: str) -> dict[str, Any] | None:
        if self.uses_supabase:
            try:
                with httpx.Client(timeout=4.0) as client:
                    res = client.get(
                        f"{self._supabase_url}/rest/v1/python_ml_jobs",
                        params={
                            "job_type": f"eq.{job_type}",
                            "idempotency_key": f"eq.{idempotency_key}",
                            "limit": "1",
                        },
                        headers=self._supabase_headers(),
                    )
                    if res.status_code == 200 and res.json():
                        return self._normalize_row(res.json()[0])
            except Exception:
                pass

        with self._lock:
            conn = sqlite3.connect(self._db_path, timeout=10.0)
            conn.row_factory = sqlite3.Row
            try:
                cur = conn.execute(
                    "SELECT * FROM python_ml_jobs WHERE job_type = ? AND idempotency_key = ? LIMIT 1",
                    (job_type, idempotency_key),
                )
                row = cur.fetchone()
                return self._normalize_row(dict(row)) if row else None
            finally:
                conn.close()

    def create(self, record: dict[str, Any]) -> None:
        if self.uses_supabase:
            try:
                payload = {
                    "job_id": record["job_id"],
                    "job_type": record["job_type"],
                    "restaurant_id": record.get("restaurant_id"),
                    "idempotency_key": record.get("idempotency_key"),
                    "status": record["status"],
                    "progress_pct": record["progress_pct"],
                    "attempts": record["attempts"],
                    "max_attempts": record["max_attempts"],
                    "result_payload": record.get("result"),
                    "error_message": record.get("error"),
                    "created_at": record["created_at"],
                    "updated_at": record["updated_at"],
                    "completed_at": record.get("completed_at"),
                }
                with httpx.Client(timeout=4.0) as client:
                    res = client.post(
                        f"{self._supabase_url}/rest/v1/python_ml_jobs",
                        headers=self._supabase_headers(prefer="return=minimal"),
                        json=payload,
                    )
                    if res.status_code in (200, 201, 204):
                        return
            except Exception:
                pass

        with self._lock:
            conn = sqlite3.connect(self._db_path, timeout=10.0)
            try:
                conn.execute(
                    """
                    INSERT INTO python_ml_jobs (
                        job_id, job_type, restaurant_id, idempotency_key,
                        status, progress_pct, attempts, max_attempts,
                        result_json, error, created_at, updated_at, completed_at
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    (
                        record["job_id"],
                        record["job_type"],
                        record.get("restaurant_id"),
                        record.get("idempotency_key"),
                        record["status"],
                        record["progress_pct"],
                        record["attempts"],
                        record["max_attempts"],
                        json.dumps(record["result"]) if record.get("result") is not None else None,
                        record.get("error"),
                        record["created_at"],
                        record["updated_at"],
                        record.get("completed_at"),
                    ),
                )
                conn.commit()
            finally:
                conn.close()

    def update(self, job_id: str, **fields: Any) -> None:
        fields["updated_at"] = _utc_now()
        if self.uses_supabase:
            try:
                pg_fields: dict[str, Any] = {}
                for k, v in fields.items():
                    if k == "result":
                        pg_fields["result_payload"] = v
                    elif k == "error":
                        pg_fields["error_message"] = v
                    else:
                        pg_fields[k] = v
                with httpx.Client(timeout=4.0) as client:
                    res = client.patch(
                        f"{self._supabase_url}/rest/v1/python_ml_jobs",
                        params={"job_id": f"eq.{job_id}"},
                        headers=self._supabase_headers(prefer="return=minimal"),
                        json=pg_fields,
                    )
                    if res.status_code in (200, 204):
                        return
            except Exception:
                pass

        assignments: list[str] = []
        values: list[Any] = []
        for k, v in fields.items():
            if k == "result":
                assignments.append("result_json = ?")
                values.append(json.dumps(v) if v is not None else None)
            else:
                assignments.append(f"{k} = ?")
                values.append(v)
        values.append(job_id)

        with self._lock:
            conn = sqlite3.connect(self._db_path, timeout=10.0)
            try:
                conn.execute(
                    f"UPDATE python_ml_jobs SET {', '.join(assignments)} WHERE job_id = ?",
                    tuple(values),
                )
                conn.commit()
            finally:
                conn.close()

    def get(self, job_id: str) -> dict[str, Any] | None:
        if self.uses_supabase:
            try:
                with httpx.Client(timeout=4.0) as client:
                    res = client.get(
                        f"{self._supabase_url}/rest/v1/python_ml_jobs",
                        params={"job_id": f"eq.{job_id}", "limit": "1"},
                        headers=self._supabase_headers(),
                    )
                    if res.status_code == 200 and res.json():
                        return self._normalize_row(res.json()[0])
            except Exception:
                pass

        with self._lock:
            conn = sqlite3.connect(self._db_path, timeout=10.0)
            conn.row_factory = sqlite3.Row
            try:
                cur = conn.execute(
                    "SELECT * FROM python_ml_jobs WHERE job_id = ? LIMIT 1",
                    (job_id,),
                )
                row = cur.fetchone()
                return self._normalize_row(dict(row)) if row else None
            finally:
                conn.close()


class JobManager:
    """
    Durable ML/CV job coordinator with persistent storage (PostgreSQL or SQLite),
    idempotency deduplication, bounded retries, timeouts, and restart recovery.
    """

    def __init__(
        self,
        max_workers: int = 4,
        store: DurableJobStore | None = None,
        retry_backoff_seconds: float = 0.25,
    ) -> None:
        self._executor = ThreadPoolExecutor(max_workers=max_workers)
        self._task_executor = ThreadPoolExecutor(max_workers=max_workers)
        self._store = store or DurableJobStore()
        self._retry_backoff_seconds = retry_backoff_seconds

    @property
    def backend_name(self) -> str:
        return self._store.backend_name

    def _execute_job(
        self,
        job_id: str,
        fn: Callable[[], dict[str, Any]],
        timeout_seconds: float,
        max_attempts: int,
    ) -> None:
        last_error = "Unknown job execution error"
        for attempt in range(1, max_attempts + 1):
            self._store.update(
                job_id,
                status="processing",
                progress_pct=min(90, 20 * attempt),
                attempts=attempt,
                error=None,
            )
            future = self._task_executor.submit(fn)
            try:
                result = future.result(timeout=timeout_seconds)
                self._store.update(
                    job_id,
                    status="completed",
                    progress_pct=100,
                    attempts=attempt,
                    result=result,
                    error=None,
                    completed_at=_utc_now(),
                )
                return
            except FutureTimeoutError:
                future.cancel()
                last_error = f"Job timed out after {timeout_seconds:.1f}s (attempt {attempt}/{max_attempts})."
            except ValueError as exc:
                # Validation/input errors are non-retryable
                self._store.update(
                    job_id,
                    status="failed",
                    attempts=attempt,
                    error=str(exc),
                    completed_at=_utc_now(),
                )
                return
            except Exception as exc:
                last_error = str(exc)

            if attempt < max_attempts and self._retry_backoff_seconds > 0:
                time.sleep(self._retry_backoff_seconds * attempt)

        self._store.update(
            job_id,
            status="failed",
            attempts=max_attempts,
            error=last_error,
            completed_at=_utc_now(),
        )

    def submit(
        self,
        job_type: str,
        fn: Callable[[], dict[str, Any]],
        *,
        restaurant_id: str | None = None,
        idempotency_key: str | None = None,
        timeout_seconds: float | None = None,
        max_attempts: int | None = None,
        sync_execute: bool | None = None,
    ) -> str:
        if idempotency_key:
            existing = self._store.find_by_idempotency_key(job_type, idempotency_key)
            if existing and existing["status"] in ("queued", "processing", "completed"):
                return str(existing["job_id"])

        job_id = str(uuid.uuid4())
        now = _utc_now()
        effective_max_attempts = max(1, max_attempts or settings.job_max_attempts)
        effective_timeout = max(0.05, timeout_seconds or settings.job_timeout_seconds)

        self._store.create(
            {
                "job_id": job_id,
                "job_type": job_type,
                "restaurant_id": restaurant_id,
                "idempotency_key": idempotency_key,
                "status": "queued",
                "progress_pct": 0,
                "attempts": 0,
                "max_attempts": effective_max_attempts,
                "result": None,
                "error": None,
                "created_at": now,
                "updated_at": now,
                "completed_at": None,
            }
        )

        # Vercel serverless functions cannot keep background threads alive after HTTP return.
        run_inline = (
            sync_execute
            if sync_execute is not None
            else os.getenv("VERCEL") == "1"
        )
        if run_inline:
            self._execute_job(job_id, fn, effective_timeout, effective_max_attempts)
        else:
            self._executor.submit(
                self._execute_job,
                job_id,
                fn,
                effective_timeout,
                effective_max_attempts,
            )
        return job_id

    def get(self, job_id: str) -> dict[str, Any] | None:
        return self._store.get(job_id)


job_manager = JobManager()
