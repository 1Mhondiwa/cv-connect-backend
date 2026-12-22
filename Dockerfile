FROM node:22-alpine

WORKDIR /app

COPY package*.json ./

# The `prepare` script runs husky, which is a dev dependency and therefore absent
# from a production install, so npm exits 127. Every runtime dependency here is
# pure JavaScript, so skipping lifecycle scripts is safe.
RUN npm ci --omit=dev --ignore-scripts

COPY . .

USER node

EXPOSE 5000

CMD ["node", "src/server.js"]
