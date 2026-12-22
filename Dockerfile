# ETAPA 1: Base y Dependencias (usada para Dev)
FROM node:22-alpine AS development

WORKDIR /var/www
COPY package*.json ./
RUN npm install --legacy-peer-deps
COPY . .
EXPOSE 5174
CMD ["npm", "run", "dev", "--", "--host"]


FROM development AS build

# Variables de entorno para el build de producción
ARG VITE_APP_TITLE="Pro Fantasy"
ARG VITE_API_BASE_URL
ARG VITE_APP_NAME="Pro Fantasy"
ARG VITE_APP_SHORT_NAME="ProFantasy"
ARG VITE_ABLY_KEY=
ARG VITE_ABLY_CLUSTER="mt1"

# ── 🔥 Firebase (claves públicas para el cliente) ──
ARG VITE_FIREBASE_API_KEY=
ARG VITE_FIREBASE_AUTH_DOMAIN=
ARG VITE_FIREBASE_PROJECT_ID=
ARG VITE_FIREBASE_STORAGE_BUCKET=
ARG VITE_FIREBASE_MESSAGING_SENDER_ID=
ARG VITE_FIREBASE_APP_ID=
ARG VITE_FIREBASE_VAPID_KEY=


# Pasar las variables al build
ENV VITE_APP_TITLE=$VITE_APP_TITLE
ENV VITE_API_BASE_URL=$VITE_API_BASE_URL
ENV VITE_APP_NAME=$VITE_APP_NAME
ENV VITE_APP_SHORT_NAME=$VITE_APP_SHORT_NAME
ENV VITE_ABLY_KEY=$VITE_ABLY_KEY
ENV VITE_ABLY_CLUSTER=$VITE_ABLY_CLUSTER

# ── 🔥 Firebase ENVs ──
ENV VITE_FIREBASE_API_KEY=$VITE_FIREBASE_API_KEY
ENV VITE_FIREBASE_AUTH_DOMAIN=$VITE_FIREBASE_AUTH_DOMAIN
ENV VITE_FIREBASE_PROJECT_ID=$VITE_FIREBASE_PROJECT_ID
ENV VITE_FIREBASE_STORAGE_BUCKET=$VITE_FIREBASE_STORAGE_BUCKET
ENV VITE_FIREBASE_MESSAGING_SENDER_ID=$VITE_FIREBASE_MESSAGING_SENDER_ID
ENV VITE_FIREBASE_APP_ID=$VITE_FIREBASE_APP_ID
ENV VITE_FIREBASE_VAPID_KEY=$VITE_FIREBASE_VAPID_KEY

ENV NODE_OPTIONS=--max-old-space-size=4096

RUN npm run build

FROM nginx:stable-alpine AS production
COPY config/nginx/nginx.conf /etc/nginx/conf.d/default.conf
# Retiro de fantasymx.cloud: 301 a site.profantasy.mx. Se apaga quitando esta línea.
COPY config/nginx/old-domain.conf /etc/nginx/conf.d/old-domain.conf
# Una configuración mala rompe aquí la build, y no el contenedor al arrancar en producción.
RUN nginx -t
COPY --from=build /var/www/dist /usr/share/nginx/html

EXPOSE 80
CMD ["nginx", "-g", "daemon off;"]