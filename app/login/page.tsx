import { LoginForm } from "@/components/auth/LoginForm";

export const metadata = { title: "Sign in · Resume Optimizer" };

export default function LoginPage() {
  return (
    <main className="flex min-h-screen flex-1 items-center justify-center bg-zinc-50 px-4 py-10 dark:bg-black">
      <div className="w-full max-w-sm">
        <LoginForm />
      </div>
    </main>
  );
}
