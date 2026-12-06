# Change Log

All notable changes to this project will be documented in this file.
See [Conventional Commits](https://conventionalcommits.org) for commit guidelines.

## Unreleased

### Security

- Raise the minimum Handlebars version to `4.7.10` (`^4.7.10`), keeping Mailer on the patched Handlebars 4 line.
- Upgrade the direct Nodemailer dependency from 8 to 10 (`^10.0.6`).

### Compatibility

- Mailer declares Node.js `>=20.0.0`. Upgrade older Node.js deployments before updating Mailer.
- No changes are required for existing inline, Handlebars, or EJS templates. CommonJS, ESM, and TypeScript entry points were verified from a clean installation of the packed package on Node.js 22.
- If your application uses Nodemailer directly or provides a custom transport factory, review it against Nodemailer 10 and retest delivery before upgrading.

Dependency upgrades outside Mailer are tracked in [issue #4](https://github.com/xtaskjs/xtask/issues/4).

## 1.0.10 (2026-04-06)

**Note:** Version bump only for package @xtaskjs/mailer





## 1.0.5 (2026-03-16)

**Note:** Version bump only for package @xtaskjs/mailer





## 1.0.4 (2026-03-16)

**Note:** Version bump only for package @xtaskjs/mailer





## 1.0.3 (2026-03-15)

**Note:** Version bump only for package @xtaskjs/mailer





## 1.0.2 (2026-03-14)

**Note:** Version bump only for package @xtaskjs/mailer





## 1.0.1 (2026-03-14)

**Note:** Version bump only for package @xtaskjs/mailer
