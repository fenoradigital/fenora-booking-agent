# Contributing

Thanks for helping improve fenora-booking-agent!

## Getting started

```bash
git clone https://github.com/fenoradigital/fenora-booking-agent.git
cd fenora-booking-agent
npm test     # node:test, no dependencies, no network
npm start    # demo at http://localhost:3000
```

## Guidelines

- **Zero dependencies** is a feature — please keep it that way unless
  there is a very good reason.
- Add or update a test in `test/` for behaviour changes.
- Keep business-specific wording in config, not in the engine.
- Never commit secrets. API keys belong in environment variables only
  (see `.env.example`).
- Small, focused pull requests are easier to review than big ones.

## Ideas welcome

Calendar availability, reminders, more languages, better date parsing,
accessibility improvements to the widget — open an issue first if the
change is large so we can agree the shape together.
