import { NextResponse } from "next/server";
import { ZodError, z } from "zod";
import { resolveAuthenticatedTenant } from "@/lib/crm/request-auth";
import { queryBusinessData } from "@/lib/mcp/client/mcpClient";

export const runtime = "nodejs";

/*
 * LEAVE ANALYTICS ACROSS ALL COMPANIES (S1, 30 Dec 2026). The route had no sign-in check, and the SQL behind it (lib/mcp/server/sql/*, `WHERE 1 = 1`) reads EVERY company: measured on the
 * development database, the 2026 leave rows it reads belong to four organisations, so employee names and leave counts of other companies come back. A sign-in check alone would only
 * limit that leak to "anyone with a login". No screen calls this route today, so it is switched off for everybody until the queries are limited to the caller's own company; a deployment
 * with ONE company can switch it on with MCP_BUSINESS_DATA_ALL_COMPANIES=true.
 */

const queryBusinessDataRouteSchema = z.object({
  analysisType: z.enum([
    "total_leave_risk",
    "monday_leave_pattern",
    "friday_leave_pattern",
    "unplanned_leave_pattern",
    "leave_clustering",
    "employee_leave_frequency",
    "employee_leave_days_consumed",
    "department_leave_burden",
    "leave_type_utilization",
    "leave_consumption_percentage",
    "leave_balance_risk",
    "leave_type_exhaustion",
    "department_leave_risk",
    "department_unplanned_leave",
  ]),
  fromDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  toDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  start_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  end_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
});

export async function POST(request: Request) {
  const session = await resolveAuthenticatedTenant(request);
  if (!session) {
    return NextResponse.json(
      { error: "Sign in to use leave analytics." },
      { status: 401 }
    );
  }
  if (process.env.MCP_BUSINESS_DATA_ALL_COMPANIES !== "true") {
    return NextResponse.json(
      {
        error:
          "Leave analytics is switched off until it is limited to your own company.",
      },
      { status: 403 }
    );
  }

  try {
    const body = await request.json();
    const input = queryBusinessDataRouteSchema.parse(body);
    const result = await queryBusinessData(input);

    return NextResponse.json(result);
  } catch (error) {
    if (error instanceof ZodError) {
      return NextResponse.json(
        {
          error: "Invalid MCP queryBusinessData payload.",
          issues: error.issues,
        },
        { status: 400 }
      );
    }

    console.error("[api/mcp/queryBusinessData] request failed", error);

    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Failed to execute the MCP queryBusinessData tool.",
      },
      { status: 500 }
    );
  }
}
