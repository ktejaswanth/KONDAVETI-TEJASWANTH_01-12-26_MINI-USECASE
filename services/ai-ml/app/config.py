import os
from pydantic_settings import BaseSettings


class Settings(BaseSettings):
    ai_service_secret: str = ""
    yolo_model_path: str = "yolov8n.pt"
    yolo_enabled: bool = True
    max_image_bytes: int = 10 * 1024 * 1024
    min_forecast_history_days: int = 14
    supabase_url: str = ""
    supabase_service_role_key: str = ""
    job_store_path: str = "/tmp/traytrack_jobs.db" if os.name != "nt" else ".traytrack_jobs.db"
    job_timeout_seconds: float = 25.0
    job_max_attempts: int = 3

    class Config:
        env_file = ".env"
        extra = "ignore"


settings = Settings()
