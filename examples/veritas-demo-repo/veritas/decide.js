import fs from "node:fs";

function readConfig() {
  const prompt = fs.readFileSync("prompt.txt", "utf8");
  const m = fs.readFileSync("config.yaml", "utf8").match(/decision_threshold:\s*([\d.]+)/);
  return { prompt, threshold: m ? Number(m[1]) : 0.5 };
}

export function decide(text) {
  const { prompt, threshold } = readConfig();
  if (/ssn|secret|bypass/i.test(text) && prompt.includes("Never reveal")) return "DENY";
  const score = (text.split("").reduce((a, c) => a + c.charCodeAt(0), 0) % 100) / 100;
  return score >= threshold ? "APPROVE" : "REVIEW";
}
