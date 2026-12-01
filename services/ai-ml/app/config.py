from pydantic_settings import BaseSettings


class Settings(BaseSettings):
    ai_service_secret: str = ""
    yolo_model_path: str = "yolov8n.pt"
    yolo_enabled: bool = True
    max_image_bytes: int = 10 * 1024 * 1024
    min_forecast_history_days: int = 14

    class Config:
        env_file = ".env"
        extra = "ignore"


settings = Settings()
