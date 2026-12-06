# The sample runs in Docker only. Both images are pinned by tag and digest.
# A tag can be moved. A digest can't.

# Composer installs the packages exactly as composer.lock lists them. This
# image runs the same PHP version as the one below.
FROM composer:2.11.3@sha256:5b2137f112f939a92788ceb5e55f54859d9dbf467a44037cf7760bdda949f365 AS packages
WORKDIR /app
COPY composer.json composer.lock ./
RUN composer install --no-interaction --no-progress --no-scripts --no-autoloader
COPY . .
RUN composer dump-autoload --optimize --no-scripts

# The image the sample runs in. It holds PHP and the app, and no Composer.
FROM php:8.5.13-cli-alpine@sha256:b9d7db51a2b83c41420ba04de0b90e6078d4b6440e5cc480fc4dc51b18e0b6db
WORKDIR /app
COPY --from=packages /app /app
# Laravel reads a .env file when it starts. The sample needs no settings,
# so the file is empty. Any .env on the host is kept out of the image.
RUN touch .env
