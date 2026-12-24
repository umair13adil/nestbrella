# Build from the repository root: docker build -f apps/relay-docker/Dockerfile .
FROM node:26-slim
ENV NODE_ENV=production DATA_DIR=/data PORT=8787
WORKDIR /app
COPY apps/relay-docker/package.json apps/relay-docker/package-lock.json apps/relay-docker/
RUN npm ci --omit=dev --prefix apps/relay-docker
COPY packages/protocol packages/protocol
COPY apps/relay-core apps/relay-core
COPY apps/relay-docker/LICENSE ./
COPY apps/relay-docker/src apps/relay-docker/src
RUN mkdir /data && chown node:node /data
USER node
VOLUME /data
EXPOSE 8787
HEALTHCHECK --interval=30s --timeout=5s CMD ["node", "-e", "fetch('http://127.0.0.1:'+process.env.PORT+'/health').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"]
CMD ["node", "apps/relay-docker/src/server.ts"]
