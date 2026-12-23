# TAG CRM: production image. Build: docker build -t tag-crm .  Run: docker run -p 3000:3000 --env-file .env tag-crm
FROM node:22-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN ONNXRUNTIME_NODE_INSTALL=skip npm ci
COPY . .
RUN npm run get-voice
RUN npm run build && npm prune --omit=dev

FROM node:22-slim
WORKDIR /app
ENV NODE_ENV=production PORT=3000
RUN useradd --system --create-home app
COPY --from=build --chown=app /app/package.json ./
COPY --from=build --chown=app /app/node_modules ./node_modules
COPY --from=build --chown=app /app/.next ./.next
COPY --from=build --chown=app /app/public ./public
COPY --from=build --chown=app /app/lib/schema.sql ./lib/schema.sql
COPY --from=build --chown=app /app/lib/tag-voice-worker.mjs /app/lib/voice-symbols.json ./lib/
COPY --from=build --chown=app /app/next.config.mjs ./
COPY --from=build --chown=app /app/models ./models
USER app
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=40s CMD node -e "fetch('http://127.0.0.1:3000/api/health').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"
CMD ["npx", "next", "start", "-p", "3000"]
