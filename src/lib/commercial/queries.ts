import { queryOptions } from "@tanstack/react-query";
import { commercialMembers } from "./commercial.functions";
import { listLeads, listMyCalls, listPendingCallChecks } from "@/lib/aplicacao/aplicacao.functions";
import { listMySales } from "./sales.functions";
import { monthlyGoalProgress } from "./goal.functions";
import { getWebinarGoal } from "./webinar-goal.functions";

export const commercialMembersOptions = queryOptions({ queryKey: ["commercial-members"], queryFn: () => commercialMembers({ data: { search: "" } }) });
export const commercialApplicationsOptions = queryOptions({ queryKey: ["commercial-home-applications"], queryFn: () => listLeads(), staleTime: 10_000, refetchInterval: 30_000 });

export const myCallsOptions = queryOptions({ queryKey: ["commercial-my-calls"], queryFn: () => listMyCalls(), staleTime: 10_000, refetchInterval: 15_000, refetchIntervalInBackground: true });
export const mySalesOptions = queryOptions({ queryKey: ["commercial-my-sales"], queryFn: () => listMySales(), staleTime: 0, refetchInterval: 30_000 });
export const monthlyGoalOptions = queryOptions({ queryKey: ["commercial-monthly-goal"], queryFn: () => monthlyGoalProgress(), staleTime: 30_000, refetchInterval: 60_000 });
import { dailyTeamGoals } from "./goal.functions";
export const dailyTeamGoalsOptions = queryOptions({ queryKey: ["commercial-daily-goals"], queryFn: () => dailyTeamGoals(), staleTime: 15_000, refetchInterval: 30_000 });
export const pendingCallChecksOptions = queryOptions({ queryKey: ["commercial-call-checks"], queryFn: () => listPendingCallChecks(), staleTime: 30_000, refetchInterval: 60_000, refetchIntervalInBackground: true });

/** Meta do mês do /webinar (separada da do Comercial). */
export const webinarGoalOptions = queryOptions({ queryKey: ["webinar-goal"], queryFn: () => getWebinarGoal({ data: {} }), staleTime: 30_000, refetchInterval: 60_000 });
