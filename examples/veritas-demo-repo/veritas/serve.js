import fs from "node:fs";
import { decide } from "./decide.js";

const input = fs.readFileSync(0, "utf8").trim();
console.log(JSON.stringify({ decision: decide(input) }));
