FROM node:22-alpine
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund
COPY index.js supabase.js asterisk.js gravacoes.js ./
USER node
CMD ["node", "index.js"]
