# Servicio de WhatsApp (whatsapp-web.js). Automatiza un Chromium real, así que
# la imagen SÍ instala Chromium y sus librerías —a diferencia de la etapa de
# Baileys, que hablaba el protocolo por WebSocket sin navegador—. Se volvió a
# este motor por estabilidad: en el servidor nuevo (16 GB) la RAM extra no es
# problema y la sesión aguanta días sin caerse.
#
# Se usa el Chromium del sistema (apt), no el que descargaría Puppeteer: por eso
# PUPPETEER_SKIP_CHROMIUM_DOWNLOAD y el executablePath apuntando a /usr/bin.
#
# node:20-slim (Debian) a propósito, no alpine: alpine usa musl en vez de glibc
# y Chromium/Puppeteer dan problemas difíciles de diagnosticar sobre musl.
FROM node:20-slim

RUN apt-get update && apt-get install -y --no-install-recommends \
      chromium \
      fonts-freefont-ttf \
      libxss1 \
      ca-certificates \
    && rm -rf /var/lib/apt/lists/*

ENV PUPPETEER_SKIP_CHROMIUM_DOWNLOAD=true
ENV PUPPETEER_SKIP_DOWNLOAD=true
ENV PUPPETEER_EXECUTABLE_PATH=/usr/bin/chromium

WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund

COPY . .

EXPOSE 3001
CMD ["node", "server.js"]
