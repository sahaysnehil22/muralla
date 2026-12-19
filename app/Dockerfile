# The console only. Build from the app folder: docker build -t muralla:2.1.0 .
# Pin the base image by digest in production: docker buildx imagetools inspect node:22-alpine
FROM node:22-alpine
WORKDIR /app
COPY package.json version.json server.mjs cli.mjs ./
COPY lib ./lib
COPY public ./public
RUN mkdir -p /data /secrets /audit /backups && chown node:node /data /secrets /audit /backups
USER node
ENV HOST=0.0.0.0 PORT=8080 DATA_DIR=/data SECRETS_DIR=/secrets AUDIT_DIR=/audit BACKUP_DIR=/backups
VOLUME ["/data", "/secrets", "/audit", "/backups"]
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=4s CMD wget -qO- http://127.0.0.1:8080/api/health || exit 1
CMD ["node", "--disable-warning=ExperimentalWarning", "server.mjs"]
