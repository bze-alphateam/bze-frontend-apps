import styles from "./coming-soon.module.css";

/**
 * The whole app on `main` until mainnet runs chain v8.3.0 (x/dao): one static page in the
 * DAO identity (Hall glyph, indigo accent). No providers, no wallet, no chain calls.
 * The promotion of `develop` replaces this app with the real one.
 */
export function ComingSoon() {
    return (
        <main className={styles.page}>
            <div className={styles.badge}>
                {/* eslint-disable-next-line @next/next/no-img-element -- static SVG, no optimisation needed */}
                <img className={styles.icon} src="/images/app-icon.svg" alt="" width={112} height={112}/>
            </div>

            <p className={styles.kicker}>BeeZee Blockchain</p>
            <h1 className={styles.title}>DAO</h1>
            <p className={styles.sub}>
                Browse, join and run DAOs on BeeZee: follow proposals, vote, and manage a
                DAO&apos;s treasury and members. Coming soon, with the next network upgrade.
            </p>

            <div className={styles.dots} aria-hidden>
                <span/>
                <span/>
                <span/>
            </div>

            <p className={styles.foot}>
                Coming soon · <a href="https://getbze.com">getbze.com</a>
            </p>
        </main>
    );
}
