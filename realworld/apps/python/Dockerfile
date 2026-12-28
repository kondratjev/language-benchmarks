FROM python:3.15-slim
WORKDIR /app
COPY requirements.txt ./
RUN pip install --no-cache-dir -r requirements.txt
COPY server.py web_util.py db.py cache.py auth.py media.py compute.py qr.py kdf.py events_server.py events_pb2.py events_pb2_grpc.py events.proto graphql_app.py ./
# glibc keeps a ~16 MiB Argon2 arena per worker thread; cap arenas to fit 512 MiB.
ENV MALLOC_ARENA_MAX=2
EXPOSE 8000 8001
CMD ["sh", "-c", "python server.py & python server.py & wait"]
