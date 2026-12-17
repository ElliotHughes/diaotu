FROM node:22-alpine
WORKDIR /app
COPY mcp/package*.json ./
RUN npm ci --omit=dev --ignore-scripts --no-audit --no-fund && npm cache clean --force
COPY public/render.js public/template.png public/bold.woff2 public/OFL.txt public/
WORKDIR /app/mcp
COPY mcp/*.js mcp/regular.woff2 ./
USER node
CMD ["node","server.js"]
