###################################################
# This Dockerfile is used by the docker-compose.yml
# file to build the development container.
# Do not make any changes here unless you know what
# you are doing.
###################################################

FROM node:24-bookworm AS dev
RUN apt-get update -y && apt-get upgrade -y && apt-get install -y openssl
WORKDIR /app
ENV REACT_APP_THEME_CATALOG_URL=https://raw.githubusercontent.com/PythonGermany/actual/deploy/packages/desktop-client/src/data/customThemeCatalog.json
CMD ["sh", "./bin/docker-start"]
