# fenora-booking-agent — one-command deploy
#   docker build -t fenora-booking-agent .
#   docker run -p 3000:3000 -v booking-data:/app/data fenora-booking-agent
FROM node:22-alpine
WORKDIR /app
COPY package.json ./
COPY src ./src
COPY public ./public
COPY scripts ./scripts
COPY prompts ./prompts
COPY schemas ./schemas
ENV PORT=3000 BOOKING_STORE=file
EXPOSE 3000
VOLUME ["/app/data", "/app/config"]
CMD ["node", "src/server.js"]
