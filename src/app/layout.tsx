import type { Metadata, Viewport } from "next";
import { cookies, headers } from "next/headers";
import localFont from "next/font/local";
import { MotionProvider } from "@/components/ui/MotionProvider";
import { ThemeProvider } from "@/components/ui/ThemeProvider";
import { getThemePreferenceFromCookie, THEME_BOOT_SCRIPT, THEME_COOKIE } from "@/lib/theme";
import { spokesColor } from "@/lib/spokes-palette";
import "./globals.css";
import "./mountain-pass.css";

const outfit = localFont({
  src: "./_fonts/outfit-500.woff2",
  weight: "100 900",
  variable: "--font-body",
});

// One weight only: .font-display turns off synthetic bold (globals.css).
const dmSerifDisplay = localFont({
  src: "./_fonts/dm-serif-display-400.woff2",
  weight: "400",
  variable: "--font-display",
});

export const metadata: Metadata = {
  title: "VisionQuest — SPOKES Program Portal",
  description: "SPOKES Skills for Life student portal. Sign in to see today's next step toward a job.",
  metadataBase: new URL(process.env.APP_BASE_URL || "https://visionquest.onrender.com"),
  applicationName: "VisionQuest",
  icons: {
    icon: "/brand/icon.png",
    shortcut: "/brand/icon.png",
    apple: "/brand/apple.png",
  },
  openGraph: {
    images: [{ url: "/brand/share.png", width: 1200, height: 630, alt: "VisionQuest at sunrise over the mountains" }],
  },
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: spokesColor("muted") },
    { media: "(prefers-color-scheme: dark)", color: spokesColor("royal") },
  ],
};

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const cookieStore = await cookies();
  const preference = getThemePreferenceFromCookie(cookieStore.get(THEME_COOKIE)?.value);
  const nonce = (await headers()).get("x-csp-nonce") ?? undefined;

  return (
    <html lang="en" data-theme={preference === "system" ? undefined : preference} suppressHydrationWarning>
      <head>
        <script nonce={nonce} dangerouslySetInnerHTML={{ __html: THEME_BOOT_SCRIPT }} suppressHydrationWarning />
      </head>
      <body className={`${outfit.variable} ${dmSerifDisplay.variable} antialiased`}>
        <a
          href="#main-content"
          className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[100]
                     focus:rounded-full focus:bg-ink-strong focus:px-4 focus:py-3
                     focus:text-sm focus:text-surface-raised"
        >
          Skip to main content
        </a>
        <ThemeProvider initialPreference={preference}>
          <MotionProvider>
            {children}
          </MotionProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
