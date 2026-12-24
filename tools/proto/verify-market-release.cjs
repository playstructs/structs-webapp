#!/usr/bin/env node
// Usage: node tools/proto/verify-market-release.cjs /path/to/structsd
require('./release.cjs').verifySuite('market', process.argv[2]);
