"""python -m tts_server  (or the `shorts-tts-server` script)."""

from __future__ import annotations

import logging


def main() -> None:
    import uvicorn

    from .app import create_app
    from .config import Settings

    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)-5s %(name)s %(message)s")
    settings = Settings()
    # One process: the model lives in memory once and the GPU lock is per process.
    uvicorn.run(create_app(settings), host=settings.host, port=settings.port, workers=1, log_level="info")


if __name__ == "__main__":
    main()
