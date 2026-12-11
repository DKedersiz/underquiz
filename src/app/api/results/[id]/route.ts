import { getCurrentSession } from "@/lib/auth/current";
import { getMyResult } from "@/lib/results/service";

export async function GET(_request: Request, ctx: RouteContext<"/api/results/[id]">) {
    const { user } = await getCurrentSession();

    if (!user) {
        return Response.json({error: "unauthorized"}, { status: 401 });
    }

    const { id } = await ctx.params;
    const userResult = await getMyResult(id, user.id);

    if (!userResult) {
        return Response.json({error: "result_not_found"}, { status: 404});
    }

    return Response.json(userResult);
}