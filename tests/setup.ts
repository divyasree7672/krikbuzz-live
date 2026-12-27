import "dotenv/config";

// Integration tests are skipped (not failed) when no database is configured,
// so `npx vitest run` stays useful on a clean checkout.
process.env.KRIKBUZZ_TEST = "1";
