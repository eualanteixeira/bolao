FROM node:24-alpine
ENV NODE_ENV=production TZ=America/Sao_Paulo BOLAO_DADOS=/dados BOLAO_ESCUTA=0.0.0.0 BOLAO_PORT=8787
WORKDIR /app
COPY package.json ./
COPY worker ./worker
COPY drizzle ./drizzle
COPY local ./local
RUN mkdir /dados && chown node:node /dados && chmod 700 /dados
USER node
VOLUME /dados
EXPOSE 8787
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s CMD ["node", "local/saude.mjs"]
CMD ["node", "local/iniciar.mjs"]
