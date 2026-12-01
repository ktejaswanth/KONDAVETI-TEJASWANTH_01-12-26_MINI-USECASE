from __future__ import annotations

import uuid
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
from typing import Any, Callable


class JobManager:
    """In-process background worker pool for long-running ML/CV jobs."""

    def __init__(self, max_workers: int = 4) -> None:
        self._executor = ThreadPoolExecutor(max_workers=max_workers)
        self._jobs: dict[str, dict[str, Any]] = {}

    def submit(self, job_type: str, fn: Callable[[], dict[str, Any]]) -> str:
        job_id = str(uuid.uuid4())
        self._jobs[job_id] = {
            "job_id": job_id,
            "job_type": job_type,
            "status": "queued",
            "progress_pct": 0,
            "result": None,
            "error": None,
            "created_at": datetime.now(timezone.utc).isoformat(),
            "completed_at": None,
        }

        def _run():
            self._jobs[job_id]["status"] = "processing"
            self._jobs[job_id]["progress_pct"] = 25
            try:
                res = fn()
                self._jobs[job_id]["progress_pct"] = 100
                self._jobs[job_id]["status"] = "completed"
                self._jobs[job_id]["result"] = res
            except Exception as exc:
                self._jobs[job_id]["status"] = "failed"
                self._jobs[job_id]["error"] = str(exc)
            finally:
                self._jobs[job_id]["completed_at"] = datetime.now(timezone.utc).isoformat()

        self._executor.submit(_run)
        return job_id

    def get(self, job_id: str) -> dict[str, Any] | None:
        return self._jobs.get(job_id)


job_manager = JobManager()
