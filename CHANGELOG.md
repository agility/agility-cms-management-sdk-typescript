# Changelog

All notable changes to `@agility/management-sdk`. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and versions follow [Semantic Versioning](https://semver.org/).

**Major versions follow the Fetch SDK (`@agility/content-fetch`):** 2.x is for instances on the Classic data model; 3.x (in beta) is for the new data model.

## [2.0.0] - 2026-12-07

The 2.0.0-beta.0 code, released. Tested through the Agility CLI on dev: a full sync, a re-sync and a pull gave the same counts as 0.3.0-beta.0 on every type (see PR #69).

## [2.0.0-beta.0] - 2026-12-06

The 0.x line, renamed. The same API as 0.3.0-beta.0. The jump from 0.3 to 2.0 matches `@agility/content-fetch`, where 2.x is the Classic line. Fixes for Classic-only users are made on `release/2.x` and published under the npm dist-tag `release-2.x` once 3.x is `latest`.

### Security

- axios 0.27 → 0.36 (still the 0.x API), with follow-redirects 1.16 and form-data 4.0.6. Clears the five open Dependabot alerts (form-data critical, axios high, three moderate).

### Added (since 0.2.2)

- Model availability: `modelMethods.getModelAvailability`, `getAllModelAvailability`, `saveModelAvailability`; `Model.isVisible`; `Sitemap.referenceName`.

## Before 2.0.0

Versions 0.1.x to 0.3.0-beta.0 have no changelog. Their commits are the record.
