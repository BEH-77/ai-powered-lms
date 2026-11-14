// Read-only look at database rows while developing.
//
//   npx tsx scripts/db-peek.ts attempt '{"take":5,"select":{"id":true,"score":true}}'
//
// First argument: a Prisma model name (camelCase). Second (optional): the
// JSON arguments for findMany. It never writes.

import "dotenv/config";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client";

const db = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }),
});

async function main() {
  const [model, json] = process.argv.slice(2);
  const delegate = (db as unknown as Record<string, { findMany?: (args: unknown) => Promise<unknown[]> }>)[
    model ?? ""
  ];
  if (!delegate?.findMany) throw new Error(`Unknown model "${model}".`);
  const rows = await delegate.findMany(json ? JSON.parse(json) : { take: 10 });
  for (const row of rows) console.log(JSON.stringify(row));
  console.log(`${rows.length} row(s).`);
}

main()
  .catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
