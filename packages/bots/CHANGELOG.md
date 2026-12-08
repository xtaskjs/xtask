# Changelog

## Unreleased
- Raise the optional WhatsApp peer dependency (@whiskeysockets/baileys) minimum to 6.7.24.
- Existing Slack and WhatsApp applications should update their peer versions and refresh their own lockfile. The xTaskJS workspace lockfile and dependency overrides do not carry over to consumers.
- Raise the optional `@slack/bolt` peer dependency minimum to 4.7.3 to use its patched Express dependency. No API migration is required.

## 1.0.0
- Initial release of `@xtaskjs/bots`.
