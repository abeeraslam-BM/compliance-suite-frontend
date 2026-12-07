# ==========================================
# Stage 1: Build the Angular Application
# ==========================================
FROM node:20-alpine AS build

WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci

COPY . .
RUN npm run build -- --configuration production

# ==========================================
# Stage 2: Serve with Nginx
# ==========================================
FROM nginx:alpine

# nginx:alpine runs envsubst over /etc/nginx/templates/*.template at start-up, so the upstreams
# can be set per deployment:
#   docker run -e IDENTITY_UPSTREAM=identity-host:8090 -e CRAWLER_API_UPSTREAM=api-host:8000 ...
# Once the suite gateway serves the built app itself (gateway/www), this image is not needed.
ENV IDENTITY_UPSTREAM=localhost:8090
ENV CRAWLER_API_UPSTREAM=localhost:8000
ENV POLICY_API_UPSTREAM=localhost:8108
# UC-15 is reached through the suite gateway, never directly (docs/13)
ENV UC15_API_UPSTREAM=localhost:8080
COPY nginx.conf /etc/nginx/templates/default.conf.template

COPY --from=build /app/dist/*/browser /usr/share/nginx/html

EXPOSE 80
CMD ["nginx", "-g", "daemon off;"]
