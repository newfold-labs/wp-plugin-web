/**
 * Temporary entry point for Newfold modules that load the host plugin's
 * Playwright helpers with require().
 *
 * This plugin's helpers are ES modules (index.mjs and friends). Shared modules
 * (wp-module-coming-soon, -deactivation, -marketplace, -patterns, ...) still do
 *   createRequire(<plugin>/package.json)('./tests/playwright/helpers/index.js')
 * (the wp-plugin-bluehost layout), which cannot load index.mjs. This file only
 * re-exports index.mjs so their tests run on this plugin; it adds nothing.
 *
 * Remove it once those modules load index.mjs themselves. Do not import it from
 * this plugin's own specs: use index.mjs.
 */
import * as helpers from './index.mjs';

export const { auth, wordpress, newfold, a11y, utils } = helpers;
