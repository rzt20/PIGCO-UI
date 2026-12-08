# Run `make build-ui` first: the image serves the prebuilt bundle from dist/.
FROM nginx:1.31.10-alpine-slim

COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY dist/pigco-ui/browser/ /usr/share/nginx/html/

EXPOSE 80
