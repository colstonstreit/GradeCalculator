// Prints a Markdown table of test coverage, from the reports `npm run test:coverage` leaves in client/ and server/.
import { readFileSync } from "node:fs";

const reports = { Client: "client", "Server and common": "server" };
const metrics = ["statements", "branches", "functions", "lines"];

console.log("## Test coverage\n");
console.log("| | Statements | Branches | Functions | Lines |");
console.log("| --- | ---: | ---: | ---: | ---: |");
for (const [name, folder] of Object.entries(reports)) {
  const file = new URL(`../../${folder}/coverage/coverage-summary.json`, import.meta.url);
  const { total } = JSON.parse(readFileSync(file, "utf8"));
  console.log(`| ${name} | ${metrics.map((metric) => `${total[metric].pct}%`).join(" | ")} |`);
}
