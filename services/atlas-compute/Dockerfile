FROM python:3.14-slim
RUN pip install --no-cache-dir duckdb==2.0.1
RUN mkdir -p /opt/intmap/extensions \
    && python -c 'import duckdb; db = duckdb.connect(config={"extension_directories": ["/opt/intmap/extensions"], "allow_unsigned_extensions": "false"}); db.execute("INSTALL spatial"); db.execute("LOAD spatial"); db.execute("SELECT ST_Point(0, 0)")' \
    && chmod -R a+rX /opt/intmap/extensions
LABEL org.intmap.atlas.duckdb-spatial="2.0.1"
COPY program.py /opt/intmap/program.py
WORKDIR /work
ENV PYTHONDONTWRITEBYTECODE=1
ENTRYPOINT ["python", "-I", "/opt/intmap/program.py"]
