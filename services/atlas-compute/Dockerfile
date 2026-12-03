FROM python:3.14-slim
RUN pip install --no-cache-dir duckdb==2.0.1
COPY program.py /opt/intmap/program.py
WORKDIR /work
ENV PYTHONDONTWRITEBYTECODE=1
ENTRYPOINT ["python", "-I", "/opt/intmap/program.py"]
