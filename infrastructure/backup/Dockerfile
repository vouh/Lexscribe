FROM postgres:18
RUN apt-get update && apt-get install -y --no-install-recommends restic python3 python3-boto3 ca-certificates && rm -rf /var/lib/apt/lists/*
COPY infrastructure/backup/backup.py /opt/backup.py
COPY infrastructure/backup/restore_check.py /opt/restore_check.py
ENTRYPOINT ["python3", "/opt/backup.py"]
