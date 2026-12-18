FROM python:3.13-slim
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1
WORKDIR /srv
COPY requirements.txt requirements-dev.txt ./
# requirements-dev.txt only limits the version of uvicorn here. On Vercel there is no uvicorn at all.
RUN pip install --no-cache-dir -r requirements.txt uvicorn -c requirements-dev.txt
COPY . .
RUN useradd --system tacticly
USER tacticly
EXPOSE 8000
CMD ["uvicorn", "main:app", "--host", "0.0.0.0", "--port", "8000"]
