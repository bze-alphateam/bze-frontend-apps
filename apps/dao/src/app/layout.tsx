import type {Metadata, Viewport} from "next";

const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL ?? "https://dao.getbze.com";
const TITLE = "DAOs | BeeZee DAO";
const DESCRIPTION = "Browse, join and run DAOs on the BeeZee blockchain. Coming soon.";

export const metadata: Metadata = {
    metadataBase: new URL(SITE_URL),
    title: TITLE,
    description: DESCRIPTION,
    icons: {
        icon: [
            {url: "/favicon.ico", sizes: "48x48"},
            {url: "/images/favicon-32.png", type: "image/png", sizes: "32x32"},
            {url: "/images/favicon-16.png", type: "image/png", sizes: "16x16"},
        ],
        apple: "/images/apple-touch-icon.png",
    },
    openGraph: {
        type: "website",
        siteName: "BeeZee DAO",
        url: "/",
        title: TITLE,
        description: DESCRIPTION,
        images: [{url: "/images/og-image.png", width: 1200, height: 630, alt: "BeeZee DAO logo, dao.getbze.com"}],
    },
    twitter: {
        card: "summary_large_image",
        title: TITLE,
        description: DESCRIPTION,
        images: ["/images/og-image.png"],
    },
};

export const viewport: Viewport = {
    width: "device-width",
    initialScale: 1,
    themeColor: "#0F1318",
};

export default function RootLayout({children}: { children: React.ReactNode }) {
    return (
        <html lang="en">
            <body style={{margin: 0}}>{children}</body>
        </html>
    );
}
