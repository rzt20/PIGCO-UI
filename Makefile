include docker/Makefile

.PHONY: build-ui-dev build-ui fmt lint test run get-version

build-ui-dev:
	npm install && npm run build:dev

build-ui:
	npm install && npm run build:prod

fmt:
	npm run format

lint:
	npm run lint

test:
	npm run test:ci

run:
	npm run start

get-version:
	@jq -r '(.version)' ./package.json
