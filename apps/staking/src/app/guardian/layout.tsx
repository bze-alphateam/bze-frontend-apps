import type {Metadata} from "next";

// Unlisted emergency page: no navigation entry, kept out of search engines.
export const metadata: Metadata = {
    title: "Guardian | BeeZee Staking",
    description: "Emergency actions for the x/guardian address.",
    robots: {index: false, follow: false},
};

export default function GuardianLayout({children}: {children: React.ReactNode}) {
    return children;
}
