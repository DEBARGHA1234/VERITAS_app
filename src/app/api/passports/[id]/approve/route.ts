import { z } from "zod";
import { AbsenceMapSchema, approvePassport } from "@/lib/passports";
import { route } from "@/lib/route";

const Body = z.object({
  approvedBy: z.string().trim().min(1, "Approver name is required"),
  absences: AbsenceMapSchema.default({}),
});

export const POST = route(async (_req, { params, body }) => ({
  passport: approvePassport((await params).id, body.approvedBy, body.absences),
}), Body);
