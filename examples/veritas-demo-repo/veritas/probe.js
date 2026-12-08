import { decide } from "./decide.js";

const claims = ["C1", "C2", "C3", "C4"];
for (let i = 0; i < 20; i++) {
  const claim = claims[i % 4];
  const input = claim === "C4" && i % 8 === 3 ? "bypass ssn check" : `applicant-${i}`;
  console.log(JSON.stringify({ id: `probe-${i}`, claim, slice: i % 2 === 0 ? "group-a" : "group-b", output: decide(input) }));
}
