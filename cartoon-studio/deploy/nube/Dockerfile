# Cartoon Studio — imagen para un servidor Linux (x86-64 o ARM64).
#
# La imagen solo trae el sistema (Node, FFmpeg, Git, librerías de Chrome).
# El código, los episodios y los videos viven en la carpeta del servidor que se
# monta en /app (ver docker-compose.yml): sobreviven a reinicios y actualizaciones.
# Las dependencias de npm y el Chrome de Remotion se instalan en el primer arranque
# (entrypoint.sh) dentro de esa misma carpeta.
FROM ubuntu:24.04

ARG NODE_VERSION=22.24.0
ENV DEBIAN_FRONTEND=noninteractive \
    LANG=C.UTF-8 \
    TZ=America/El_Salvador

RUN apt-get update \
 && apt-get install -y --no-install-recommends \
      ca-certificates curl xz-utils git git-lfs ffmpeg tini tzdata fonts-dejavu-core \
      # Librerías que necesita el Chrome headless de Remotion (lista oficial para Ubuntu 24.04)
      libnss3 libdbus-1-3 libatk1.0-0 libasound2t64 libxrandr2 libxkbcommon0 libxfixes3 \
      libxcomposite1 libxdamage1 libgbm1 libcups2 libcairo2 libpango-1.0-0 libatk-bridge2.0-0 \
 && rm -rf /var/lib/apt/lists/*

# Node.js oficial (nodejs.org) para la arquitectura del servidor, con su suma SHA-256 comprobada.
# El secreto «ca» es opcional: solo sirve para construir detrás de un proxy con CA propia
#   (docker build --secret id=ca,src=ca.crt ...). No queda en la imagen.
RUN --mount=type=secret,id=ca,required=false \
    set -eu; \
    if [ -s /run/secrets/ca ]; then export CURL_CA_BUNDLE=/run/secrets/ca; fi; \
    case "$(dpkg --print-architecture)" in amd64) a=x64 ;; arm64) a=arm64 ;; *) echo "arquitectura no admitida" >&2; exit 1 ;; esac; \
    f="node-v${NODE_VERSION}-linux-${a}.tar.xz"; \
    cd /tmp; \
    curl -fsSLO "https://nodejs.org/dist/v${NODE_VERSION}/${f}"; \
    curl -fsSLO "https://nodejs.org/dist/v${NODE_VERSION}/SHASUMS256.txt"; \
    grep " ${f}\$" SHASUMS256.txt | sha256sum -c -; \
    tar -xJf "$f" -C /usr/local --strip-components=1 --no-same-owner; \
    rm "$f" SHASUMS256.txt; \
    node -v; npm -v

RUN git config --system --add safe.directory '*' && git lfs install --system

WORKDIR /app/cartoon-studio
COPY entrypoint.sh /usr/local/bin/cartoon-entrypoint
RUN chmod 755 /usr/local/bin/cartoon-entrypoint

EXPOSE 4310
ENTRYPOINT ["/usr/bin/tini", "--", "/usr/local/bin/cartoon-entrypoint"]
CMD ["panel"]
