import type { Metadata } from "next";
import { Vazirmatn } from "next/font/google";
import { Toaster } from "sonner";
import "./globals.css";

const vazirmatn = Vazirmatn({
  variable: "--font-vazirmatn",
  subsets: ["arabic", "latin"],
  display: "swap",
});

export const metadata: Metadata = {
  title: "TTSwing — مربی هوشمند تنیس روی میز",
  description:
    "پلتفرم هوشمند تحلیل حرکات، عملکرد ورزشی و مربی شخصی تنیس روی میز بر پایه راکت سنسوردار.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="fa" dir="rtl" className={`${vazirmatn.variable} h-full`}>
      <body className="min-h-full antialiased">
        {children}
        <Toaster position="top-center" theme="dark" richColors closeButton />
      </body>
    </html>
  );
}
