#!/usr/bin/env node
// design-watch SessionStart hook. Cron jobs don't survive a session restart, so
// when this folder has an active design watch, remind the resumed session to run
// /design-watch resume. Prints nothing otherwise, and never fails the session.
import { sessionStart } from './skills/design-watch/scripts/state.mjs';

await sessionStart();
