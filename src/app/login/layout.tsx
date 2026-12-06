import { AppToaster } from "@/components/app-toaster";

export default function LoginLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      {children}
      <AppToaster />
    </>
  );
}
