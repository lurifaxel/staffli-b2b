import { redirect } from "next/navigation";

import { isEmailAllowed } from "@/app/lib/auth";
import { getSupabaseServerClient } from "@/app/lib/supabaseServerClient";

import LoginForm from "./LoginForm";

type LoginPageProps = {
  searchParams?: Promise<{
    reason?: string;
  }>;
};

export default async function LoginPage({ searchParams }: LoginPageProps) {
  const supabase = await getSupabaseServerClient();
  const { data } = await supabase.auth.getUser();

  if (isEmailAllowed(data.user?.email)) {
    redirect("/");
  }

  const resolvedSearchParams = searchParams
    ? await searchParams
    : undefined;

  return <LoginForm reason={resolvedSearchParams?.reason} />;
}
