import { useQuery } from "@tanstack/react-query";
import { useAuth } from "@/lib/AuthContext";
import { revenueControl } from "@/lib/revenueControl";

// Paid plans and perks for the signed-in person (Athlete Pro, SKOR+, organiser plans). Signed-out visitors and any
// failure count as the free plan, so nothing breaks on a weak network.
export function useMyPlans() {
  const { user } = useAuth();
  const { data } = useQuery({
    queryKey: ["my-plans", user?.id],
    enabled: !!user?.id,
    queryFn: () => revenueControl.myPlans(),
    staleTime: 10 * 60 * 1000,
    retry: false,
  });
  const plans = data?.plans || [];
  const features = data?.features || [];
  return { plans, features, has: (key) => features.includes(key), onPlan: (code) => plans.includes(code) };
}
