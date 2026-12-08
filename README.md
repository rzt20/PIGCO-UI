# pigco-ui

Internal management and communication platform (PIGCO). Angular 22 + Bootstrap 5.3 + ng-bootstrap.

## Requirements

- Node 24 and npm 11 (run `nvm use`, see `.nvmrc`)
- Docker and `jq` for the `make` targets

## Getting started

```bash
nvm use
npm install
make run   # http://localhost:8081 (puerto requerido por el CORS del backend)
```

## Docker

The image does not compile the app: it only serves the bundle in `dist/` with nginx. Always build first, then build the image:

```bash
make build-ui    # 1. production build into dist/pigco-ui
make build-web   # 2. build the image and start the container on http://localhost:8080
make stop-web    # stop the container
```

Run `make build-ui` again before `make build-web` whenever the code changes; otherwise the image ships the previous build.

## Commands

| Command             | Description                                    |
| ------------------- | ---------------------------------------------- |
| `make run`          | Dev server on `http://localhost:8081`          |
| `make lint`         | ESLint (angular-eslint + typescript-eslint)    |
| `make fmt`          | Prettier                                       |
| `make test`         | Unit tests (Vitest)                            |
| `make build-ui`     | Production build into `dist/pigco-ui`          |
| `make build-ui-dev` | Development build                              |
| `make build-web`    | Build the Docker image and start it on `:8080` |
| `make stop-web`     | Stop the container                             |
| `make logs-web`     | Follow the container logs                      |
| `make get-version`  | Print the version from `package.json`          |

## Structure

```
src/app/
  core/       services, guards, interceptors, layout (alias @core/*)
  shared/     reusable components and utilities (@shared/*)
  features/   screens per feature (@features/*)
src/environments/  (@env/*)
src/styles/        palette and Bootstrap variables
```

Imports across folders use path aliases; ESLint forbids parent-relative `../` imports.
