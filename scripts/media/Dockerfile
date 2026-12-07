# syntax=docker/dockerfile:1
# Captures the README demo GIF and screenshots in a real (headless) browser.
# Used only by `make media` / `.\tasks.ps1 media`; never part of the app images.
FROM ghcr.io/astral-sh/uv:0.13.13 AS uv

FROM mcr.microsoft.com/playwright/python:v1.65.3-noble
COPY --from=uv /uv /usr/local/bin/

# A separate environment for the tools (the system Python is externally managed).
# Browsers are already in the image (/ms-playwright).
RUN uv venv /opt/media \
    && uv pip install --python /opt/media --no-cache playwright==1.65.3 pillow==13.0.0

COPY capture_demo.py /opt/media/capture_demo.py
USER pwuser
ENTRYPOINT ["/opt/media/bin/python", "/opt/media/capture_demo.py"]
