FROM python:3.12-slim AS models
WORKDIR /app
COPY requirements requirements
RUN pip install --no-cache-dir -r requirements/requirements-semantic.txt onnx
COPY backend backend
COPY scripts/prepare_cloud.py scripts/
RUN python backend/hybrid.py && python backend/setup_ocr.py && KREVENTIQ_IMAGE_BUILD=1 python scripts/prepare_cloud.py

FROM python:3.12-slim
WORKDIR /app
RUN apt-get update && apt-get install -y --no-install-recommends libgomp1 ca-certificates && useradd -m app
COPY requirements requirements
RUN pip install --no-cache-dir -r requirements/hosted.txt
COPY --from=models /app/.models .models
COPY backend backend
COPY docs/samples/moonleaf-policy-v*.pdf docs/samples/
COPY --chown=app:app documents documents
RUN mkdir data && chown app:app data documents
USER app
ENV KREVENTIQ_HOSTED=1 PYTHONUNBUFFERED=1 TOKENIZERS_PARALLELISM=false OPENBLAS_NUM_THREADS=1
RUN python backend/process_documents.py
CMD ["sh", "-c", "exec uvicorn api:app --app-dir backend --host 0.0.0.0 --port ${PORT:-8000} --workers 1"]
